// Puts the band together: the timeline, the players, the ending, the count-in and the clicks, as
// events in seconds.
import type { Song } from '../lib/ireal'
import { playBass, type BassNote } from './bass'
import { playChords, playPad, rhythm, voice, type ChordNote } from './comp'
import { playDrums } from './drummer'
import { clickDrum } from './drums'
import { guitarFor } from './guitar'
import type { Touch } from './sampler'
import { bell, bpmOf, clock, hash, pianoLag, type Rand } from './feel'
import { buildTimeline, LEAD, tonic, type Bar, type Span, type Timeline } from './form'
import { countInClick, effectiveTempo, INSTRUMENTS, resolveStyle, type Ev, type Performance, type PlaySettings, type Visual } from './engine'
import type { Guitar } from './sounds'
import { currentKeySeed, mulberry } from './practice'
import { currentSoloSeed, isBassSolo, isDrumSolo, playSolo, soloIndexOf, soloInstFor, solosBar } from './solo'
import { isTradeMelodyBar, playMelody, playTradeMelody } from './melody'

/** the instrument a track plays: '' when it is off */
export function instrumentOf(s: PlaySettings, style: Performance['style'], track: 'chords' | 'pad' | 'bass'): string {
  const chosen = s.instruments[track]
  const inst = chosen || style[track]
  return inst === 'off' ? '' : inst
}

export function build(song: Song, s: PlaySettings, startAt: number, firstPass: number, tempoOrigin: number): Performance {
  const style = resolveStyle(song, s)
  const t = buildTimeline(song, s, style, effectiveTempo(song, s), { startAt, firstPass, tempoOrigin })
  const events: Ev[] = []
  const visuals: Visual[] = []
  if (!t.bars.length) return { events, visuals, duration: 0, end: 0, measures: t.measures, style }

  // the count: beats of the first bar, once or twice
  const first = t.bars[0]
  const counts = s.countIn === 'off' ? 0 : Number(s.countIn)
  if (counts) {
    const beat = (first.beats * 60) / first.tempo / first.n
    for (let i = 0; i < counts * first.n; i++) {
      visuals.push({ loop: t.loop, time: LEAD + i * beat, order: -1, measure: -1, cell: null, chorus: first.chorus, transpose: first.transpose, tempo: first.tempo, beat: i })
      if (!countInClick(counts, first.n, i)) continue
      const accent = i % first.n === 0
      events.push({ time: LEAD + i * beat, kind: 'drum', drum: clickDrum(accent ? s.click1 : s.click2, accent), vel: accent ? 0.9 : 0.68, click: true })
    }
    const wait = counts * first.n * beat
    for (const b of t.bars) b.time += wait
    t.end += wait
  }

  const chordInstEarly = instrumentOf(s, style, 'chords')
  const bassInstEarly = instrumentOf(s, style, 'bass')
  const soloInstAt = (b: Bar): string => soloInstFor(soloIndexOf(b, t.bars), s, chordInstEarly, bassInstEarly)
  const melodyInst = s.melody && song.melody?.trim() && s.instruments.melody !== 'off' ? (s.instruments.melody || 'piano') : ''
  const melodyTradeInst = song.melody?.trim() && s.instruments.melody !== 'off' ? (s.instruments.melody || 'piano') : ''

  for (const b of t.bars) {
    const beats = new Set<number>()
    for (let q = 0; q < b.beats - 1e-6; q++) beats.add(q)
    const inside = t.spans.filter((c) => c.p < b.p + b.n - 1e-6 && c.p + c.len > b.p + 1e-6)
    for (const c of inside) if (c.p > b.p) beats.add(Math.round((c.p - b.p) * b.pulse * 1000) / 1000)
    for (const q of [...beats].sort((x, y) => x - y)) {
      const c = [...inside].reverse().find((x) => x.p <= b.p + q / b.pulse + 1e-4)
      const v: Visual = { loop: t.loop, time: b.time + (q * 60) / b.tempo, order: b.order, measure: b.measure, cell: cellAt(t, b, q, c), chorus: b.chorus, transpose: b.transpose, tempo: b.tempo, beat: q }
      if (b.role === 'intro') v.intro = true
      if (b.trade) v.trade = true
      if (s.solo === 'trade' && solosBar(b) && !b.trade) {
        const si = soloInstAt(b)
        if (si) v.solo = si
      }
      if (melodyInst && (b.role === 'head' || b.role === 'out' || b.role === 'loop')) v.melody = true
      else if (melodyTradeInst && isTradeMelodyBar(b, t.bars, s)) v.melody = true
      visuals.push(v)
    }
    const drumSolo = s.solo === 'trade' && solosBar(b) && isDrumSolo(soloInstAt(b))
    if (drumSolo || b.trade) {
      // drum solo chorus or trade-fours drum bars: one click on 1 per bar
      events.push({ time: b.time, kind: 'drum', drum: clickDrum(s.click1, true), vel: 0.8, click: true })
    } else if (s.metronome) {
      for (let i = 0; i < b.n; i++) {
        if (s.clickBackbeat && i % 2 === 0) continue
        events.push({ time: b.time + (i * b.pulse * 60) / b.tempo, kind: 'drum', drum: clickDrum(i ? s.click2 : s.click1, i === 0), vel: i ? 0.62 : 0.8, click: true })
      }
    }
  }

  // the end: rest on the last bar if it is already home, otherwise one more chord after it
  let closing: Span | null = null
  const last = t.bars[t.bars.length - 1]
  if (t.ends && s.arrange) {
    const home = tonic(song, t)
    const c = t.spans[t.spans.length - 1]
    const there = c.root === home.root && (c.h.cls === 'M' || c.h.cls === 'm') && c.p <= last.p + 1e-6 && t.bars.length > 1
    closing = there ? { ...c, p: last.p, len: 4 } : home
  }

  const seed = hash(`${song.id}/${style.id}/${currentKeySeed()}/${firstPass}`)
  const rand = (k: number): Rand => mulberry(seed + k * 7919)
  const spans = closing ? [...t.spans, closing] : t.spans
  const bpm = bpmOf(first)

  const barAt = (() => {
    let i = 0
    return (p: number) => {
      while (i > 0 && t.bars[i].p > p + 1e-6) i--
      while (i + 1 < t.bars.length && t.bars[i + 1].p <= p + 1e-6) i++
      return t.bars[i]
    }
  })()
  const time = (p: number, raw?: boolean) => {
    const b = barAt(p)
    return clock(b, p - b.p, raw)
  }
  const ring = (n: { p: number }) => !!closing && n.p >= closing.p - 1e-6

  const chordInst = instrumentOf(s, style, 'chords')
  const guitar = chordInst === 'guitar' ? guitarFor(style) : undefined
  const hits = rhythm(t, s, rand(1), !!guitar, closing)
  // two chords in a row on organ or strings blur into each other: same rhythm, tied where it can be
  const still = !!guitar && s.bossaGuitar !== 'free'
  const voicings = voice(hits, spans, chordInst || 'piano', s.rich, rand(2), guitar, still)
  const lag = pianoLag(bpm)
  const note = (n: ChordNote | BassNote | { p: number; len: number; midi: number; vel: number; raw?: boolean; delay?: number; guitar?: Guitar; string?: number; stroke?: number }, track: 'chords' | 'pad' | 'bass' | 'solo' | 'melody', inst: string, late: number, loose: number, r: Rand) => {
    const at = Math.max(0, time(n.p, n.raw) + late + ('delay' in n ? (n.delay ?? 0) : 0) + bell(r) * loose)
    const end = ring(n) ? at + 3.4 : time(n.p + n.len) + late
    // a low thumb note on an instrument that does not reach it goes up an octave
    const midi = n.midi < (INSTRUMENTS[inst] ?? INSTRUMENTS.piano).lo ? n.midi + 12 : n.midi
    const e: Ev & Touch = { time: at, kind: 'note', track, inst, midi, dur: Math.max(0.05, end - at), vel: n.vel }
    if ('guitar' in n) Object.assign(e, { guitar: n.guitar, string: n.string, stroke: n.stroke, ...('scratch' in n ? { scratch: n.scratch } : {}) })
    events.push(e)
  }
  if (chordInst) {
    const r = rand(3)
    // the hand comes down as one: loosen each hit, not each note
    const loose = new Map<number, number>()
    for (const n of playChords(hits, spans, voicings, chordInst, rand(4), guitar, still)) {
      if (s.solo === 'trade' && solosBar(n.bar) && isDrumSolo(soloInstAt(n.bar))) continue
      if (!loose.has(n.p)) loose.set(n.p, bell(r) * 0.007)
      note(n, 'chords', chordInst, (guitar ? 0.004 : lag) + loose.get(n.p)!, 0, r)
    }
  }
  const pad = instrumentOf(s, style, 'pad')
  if (pad) {
    const r = rand(5)
    for (const n of playPad(t, pad, rand(6), closing)) {
      if (s.solo === 'trade' && solosBar(n.bar) && isDrumSolo(soloInstAt(n.bar))) continue
      note(n, 'pad', pad, 0, 0, r)
    }
  }
  const bass = instrumentOf(s, style, 'bass')
  const line = playBass(t, rand(7), closing)
  if (bass) {
    const r = rand(8)
    // in a bass or drum solo chorus the walking bass sits out
    for (const n of line) {
      if (s.solo === 'trade' && solosBar(n.bar)) {
        const si = soloInstAt(n.bar)
        if (isBassSolo(si) || isDrumSolo(si)) continue
      }
      note(n, 'bass', bass, 0.002, 0.005, r)
    }
  }
  if (s.solo === 'trade') {
    const r = rand(11)
    const soloSeed = hash(`${seed}/solo/${currentSoloSeed()}`)
    for (const n of playSolo(t, s, chordInstEarly, bassInstEarly, soloSeed)) {
      const inst = soloInstAt(n.bar)
      if (!inst) continue
      const base = { p: n.p, len: n.len, midi: n.midi, vel: n.vel, raw: n.raw }
      note(inst === 'guitar' ? { ...base, guitar: guitarFor(style), string: n.string, stroke: n.stroke } : base, 'solo', inst, pianoLag(bpmOf(n.bar)), 0.004, r)
    }
  }
  if (melodyInst) {
    const r = rand(12)
    for (const n of playMelody(song, t, s, melodyInst)) note({ p: n.p, len: n.len, midi: n.midi, vel: n.vel }, 'melody', melodyInst, pianoLag(bpmOf(n.bar)), 0.003, r)
  }
  if (melodyTradeInst) {
    const r = rand(13)
    for (const n of playTradeMelody(song, t, s, melodyTradeInst)) note({ p: n.p, len: n.len, midi: n.midi, vel: n.vel }, 'melody', melodyTradeInst, pianoLag(bpmOf(n.bar)), 0.003, r)
  }
  if (s.instruments.drums !== 'off') {
    const r = rand(10)
    for (const d of playDrums(t, hits, line, !!style.brushes, rand(9), closing)) {
      if (s.solo === 'trade' && solosBar(d.bar) && isDrumSolo(soloInstAt(d.bar))) continue
      const back = d.drum === 'snare' && (d.bar.groove === 'soul' || d.bar.groove === 'rnb') ? 0.009 : 0
      const at = time(d.p, d.raw) + back + (d.delay ?? 0) + bell(r) * (d.drum === 'ride' || d.drum === 'hat' ? 0.0025 : 0.004)
      const e: Ev & Touch = { time: Math.max(0, at), kind: 'drum', drum: d.drum, vel: d.vel }
      if (d.sweep) e.sweep = time(d.p + d.sweep) - time(d.p)
      events.push(e)
    }
  }
  events.sort((a, b) => a.time - b.time)
  return { events, visuals, duration: t.end + (closing ? 3.4 : 1.2), end: t.end, nextPass: t.nextPass, measures: t.measures, style }
}

/** the chart cell to light up: the chord sounding, if it is written in this bar */
function cellAt(t: Timeline, b: Bar, q: number, c: Span | undefined): number | null {
  const m = t.measures[b.measure]
  const scale = b.beats / m.beats
  const own = [...m.chords].reverse().find((x) => x.beat * scale <= q + 1e-6)
  if (own) return own.cell
  return c && c.cell >= m.cellStart && c.cell < m.cellEnd ? c.cell : null
}
