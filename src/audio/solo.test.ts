import { expect, test } from 'bun:test'
import { buildPerformance, DEFAULT_SETTINGS, effectiveTempo, INSTRUMENTS, resolveStyle, type Ev, type PlaySettings } from './engine'
import { buildTimeline, spanAt, type Bar, type Span } from './form'
import { playSolo, solosBar, currentSoloSeed, newSoloSeed, soloIndexOf } from './solo'
import { choose } from './sampler'
import type { Song } from '../lib/types'

const lib = (await Bun.file(new URL('../../public/data/library.json', import.meta.url)).json()) as { songs: [string, string, string, string, number, string, string, number, number, string][] }
const byTitle = (t: string): Song => {
  const r = lib.songs.find((x) => x[0] === t)!
  return { id: r[9], title: r[0], composer: r[1], style: r[2], key: r[3], transpose: r[4], music: r[5], groove: r[6], bpm: r[7], repeats: r[8] }
}
const leaves = byTitle('Autumn Leaves')
type NoteEv = Ev & { kind: 'note' }
const onTrack = (events: Ev[], track: string) => events.filter((e): e is NoteEv => e.kind === 'note' && e.track === track)
const shape = (ns: NoteEv[]) => ns.map((e) => [e.time.toFixed(6), e.dur.toFixed(5), e.midi, e.vel.toFixed(4), e.inst])

function timeline(s: PlaySettings) {
  const style = resolveStyle(leaves, s)
  return buildTimeline(leaves, s, style, effectiveTempo(leaves, s), { startAt: 0, firstPass: 0, tempoOrigin: 0 })
}

function barsIn(notes: NoteEv[], t: ReturnType<typeof timeline>, pred: (b: Bar) => boolean) {
  const inside = (e: NoteEv) => {
    const b = t.bars.find((bar) => e.time >= bar.time - 1e-3 && e.time < bar.time + (bar.beats * 60) / bar.tempo - 1e-3)
    return b ? pred(b) : false
  }
  return notes.filter(inside)
}

test('solo off by default: no solo track and nothing else changes', () => {
  const base = buildPerformance(leaves, { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 5 })
  const off = buildPerformance(leaves, { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 5, solo: 'off' })
  expect(DEFAULT_SETTINGS.solo).toBe('off')
  expect(onTrack(off.events, 'solo')).toHaveLength(0)
  expect(off.visuals.every((v) => v.solo === undefined)).toBe(true)
  expect(shape(onTrack(off.events, 'bass'))).toEqual(shape(onTrack(base.events, 'bass')))
  expect(off.events.length).toBe(base.events.length)
  // solo track muted: nothing on the solo track, and the walking bass does not sit out
  const muted = buildPerformance(leaves, { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 5, solo: 'trade', instruments: { ...DEFAULT_SETTINGS.instruments, solo: 'off' } })
  expect(onTrack(muted.events, 'solo')).toHaveLength(0)
  expect(shape(onTrack(muted.events, 'bass'))).toEqual(shape(onTrack(base.events, 'bass')))
})

test('chord player and bass take solo choruses by turns, walking bass sits out in bass choruses', () => {
  const s: PlaySettings = { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 5, solo: 'trade' }
  newSoloSeed(77)
  const perf = buildPerformance(leaves, s)
  const t = timeline(s)
  const solo = onTrack(perf.events, 'solo')
  const bass = onTrack(perf.events, 'bass')
  expect(solo.length).toBeGreaterThan(100)
  for (const e of solo) expect(e.time >= 0 && e.dur >= 0.05 && e.vel > 0 && e.vel <= 1).toBe(true)

  for (const chorus of [1, 2, 3]) {
    const idx = chorus - 1
    const wantInst = idx % 2 === 0 ? 'piano' : 'bass'
    const inChorus = barsIn(solo, t, (b) => b.chorus === chorus)
    expect(inChorus.length).toBeGreaterThan(50)
    expect(new Set(inChorus.map((e) => e.inst))).toEqual(new Set([wantInst]))
    expect(barsIn(solo, t, (b) => b.role !== 'solo' && b.role !== 'loop')).toHaveLength(0)
    const solosVs = perf.visuals.filter((v) => v.chorus === chorus && v.solo !== undefined)
    expect(solosVs.length).toBeGreaterThan(0)
    expect(new Set(solosVs.map((v) => v.solo))).toEqual(new Set([wantInst]))
  }

  const inWalk = (ch: number) => barsIn(bass, t, (b) => b.chorus === ch && !b.trade).length
  expect(inWalk(1)).toBeGreaterThan(50)
  expect(inWalk(2)).toBe(0)
  expect(inWalk(3)).toBeGreaterThan(50)

  const notes = playSolo(t, s, 'piano', 'bass', 42)
  const idx = (n: { bar: Bar }) => soloIndexOf(n.bar, t.bars)
  const leadMidis = notes.filter((n) => idx(n) % 2 === 0).map((n) => n.midi)
  const bassMidis = notes.filter((n) => idx(n) % 2 === 1).map((n) => n.midi)
  expect(Math.min(...leadMidis)).toBeGreaterThanOrEqual(INSTRUMENTS.piano.lo)
  expect(Math.max(...leadMidis)).toBeLessThanOrEqual(INSTRUMENTS.piano.hi)
  expect(Math.min(...bassMidis)).toBeGreaterThanOrEqual(INSTRUMENTS.bass.lo)
  expect(Math.max(...bassMidis)).toBeLessThanOrEqual(INSTRUMENTS.bass.hi)
})

test('solo lines sit on swung eighths, follow the changes, and trade fours belong to the drums', () => {
  const s: PlaySettings = { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 6, solo: 'trade', trade4: true, arrange: true }
  const t = timeline(s)
  const notes = playSolo(t, s, 'piano', 'bass', 9)
  expect(notes.length).toBeGreaterThan(100)
  let hint = 0
  let allowed = 0
  let strongAllowed = 0
  let strong = 0
  for (const n of notes) {
    expect(solosBar(n.bar)).toBe(true)
    expect(n.bar.trade).toBe(false)
    expect(n.p).toBeGreaterThanOrEqual(n.bar.p - 1e-6)
    expect(n.p).toBeLessThan(n.bar.p + n.bar.n - 1e-6)
    hint = spanAt(t.spans, n.p, hint)
    const c: Span = t.spans[hint]
    if (c.root < 0) continue
    const rel = (n.midi - c.root + 120) % 12
    if (c.h.allowed.has(rel)) {
      allowed++
      if (Math.abs((n.p - Math.round(n.p)) ) < 1e-6) strongAllowed++
    }
    if (Math.abs(n.p - Math.round(n.p)) < 1e-6) strong++
  }
  expect(allowed / notes.length).toBeGreaterThan(0.9)
  expect(strongAllowed / Math.max(1, strong)).toBeGreaterThan(0.85)
  const perf = buildPerformance(leaves, s)
  expect(t.bars.some((b) => b.trade)).toBe(true)
  expect(barsIn(onTrack(perf.events, 'solo'), t, (b) => b.trade)).toHaveLength(0)
  expect(barsIn(onTrack(perf.events, 'solo'), t, (b) => b.role === 'solo' && !b.trade).length).toBeGreaterThan(50)
})

test('a fresh seed plays a different solo, the same seed plays the same solo', () => {
  const s: PlaySettings = { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 4, solo: 'trade' }
  newSoloSeed(1001)
  const firstSeed = currentSoloSeed()
  const a1 = buildPerformance(leaves, s)
  const a2 = buildPerformance(leaves, s)
  expect(currentSoloSeed()).toBe(firstSeed)
  expect(shape(onTrack(a1.events, 'solo'))).toEqual(shape(onTrack(a2.events, 'solo')))

  newSoloSeed(2002)
  const b = buildPerformance(leaves, s)
  expect(currentSoloSeed()).toBe(2002)
  expect(shape(onTrack(b.events, 'solo'))).not.toEqual(shape(onTrack(a1.events, 'solo')))

  newSoloSeed()
  expect(currentSoloSeed()).not.toBe(2002)
})

test('works in loops, endless choruses, without arrangement, and with an instrument override', () => {
  const loopS: PlaySettings = { ...DEFAULT_SETTINGS, countIn: 'off', solo: 'trade', loop: [0, 7] }
  const loopPerf = buildPerformance(leaves, loopS)
  const loopNotes = onTrack(loopPerf.events, 'solo')
  expect(loopNotes.length).toBeGreaterThan(10)
  for (const e of loopNotes) expect(e.time >= 0).toBe(true)

  const endless = buildPerformance(leaves, { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 0, solo: 'trade' }, 0, 1)
  expect(onTrack(endless.events, 'solo').length).toBeGreaterThan(50)

  const plain = buildPerformance(leaves, { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 4, arrange: false, solo: 'trade' })
  expect(onTrack(plain.events, 'solo').length).toBeGreaterThan(50)

  for (const inst of ['vibes', 'guitar', 'epiano', 'ebass']) {
    const perf = buildPerformance(leaves, { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 5, solo: 'trade', instruments: { ...DEFAULT_SETTINGS.instruments, solo: inst } })
    const notes = onTrack(perf.events, 'solo')
    expect(notes.length).toBeGreaterThan(100)
    expect(new Set(notes.map((e) => e.inst))).toEqual(new Set([inst]))
    for (const e of notes) { expect(e.midi).toBeGreaterThanOrEqual(INSTRUMENTS[inst].lo); expect(e.midi).toBeLessThanOrEqual(INSTRUMENTS[inst].hi) }
  }
})

test('every recording the solo asks for exists', async () => {
  const perf = buildPerformance(leaves, { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 5, solo: 'trade' })
  const soloEvents = perf.events.filter((e) => (e.kind === 'note' && e.track === 'solo') || e.kind === 'drum')
  const ids = new Set<string>()
  for (const x of choose(soloEvents)) ids.add(x)
  expect(ids.size).toBeGreaterThan(10)
  for (const id of ids) expect([id, await Bun.file(new URL(`../../public/samples/${id}.mp3`, import.meta.url)).exists()]).toEqual([id, true])
})

test('soloists can be chosen per chorus, cycle, and include non-piano/bass instruments', () => {
  const s: PlaySettings = { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 5, solo: 'trade', soloists: ['guitar', 'ebass', 'vibes'] }
  const perf = buildPerformance(leaves, s)
  const t = timeline(s)
  const solo = onTrack(perf.events, 'solo')
  const bass = onTrack(perf.events, 'bass')
  const by: Record<number, string> = { 0: 'guitar', 1: 'ebass', 2: 'vibes' }
  for (const chorus of [1, 2, 3]) {
    const want = by[chorus - 1]
    const inChorus = barsIn(solo, t, (b) => b.chorus === chorus)
    expect(inChorus.length).toBeGreaterThan(30)
    expect(new Set(inChorus.map((e) => e.inst))).toEqual(new Set([want]))
  }
  // bass solo chorus sits out walking bass; guitar/vibes choruses keep it
  expect(barsIn(bass, t, (b) => b.chorus === 1 && !b.trade).length).toBeGreaterThan(50)
  expect(barsIn(bass, t, (b) => b.chorus === 2 && !b.trade).length).toBe(0)
  expect(barsIn(bass, t, (b) => b.chorus === 3 && !b.trade).length).toBeGreaterThan(50)
})

test('Trade Fours (Melody) plays the matching form melody bars on open bars only, even with Head with melody off', () => {
  const names = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
  const basePc = [0, 2, 4, 5, 7, 9, 11]
  const melody = Array.from({ length: 32 }, (_, i) => `${names[i % 7]}4`).join(' | ')
  const tune: Song = { ...leaves, melody }
  const s: PlaySettings = {
    ...DEFAULT_SETTINGS, countIn: 'off', repeats: 5, solo: 'trade',
    soloists: ['guitar', 'trade:melody', 'vibes'], trade4: false, arrange: false, melody: false,
    instruments: { ...DEFAULT_SETTINGS.instruments, melody: 'vibes' },
  }
  const style = resolveStyle(tune, s)
  const t = buildTimeline(tune, s, style, effectiveTempo(tune, s), { startAt: 0, firstPass: 0, tempoOrigin: 0 })
  const perf = buildPerformance(tune, s)
  const solo = onTrack(perf.events, 'solo')
  const mel = onTrack(perf.events, 'melody')
  // only the 2nd solo chorus (soloists[1]) trades fours
  expect(t.bars.filter((b) => b.role === 'solo' && b.chorus !== 2 && b.trade)).toHaveLength(0)
  const ch2 = t.bars.filter((b) => b.chorus === 2).sort((a, b) => a.p - b.p)
  for (let i = 0; i < ch2.length; i++) {
    expect(ch2[i].trade).toBe(Math.floor(i / 4) % 2 === 1)
    expect(ch2[i].tradeBar).toBe(i % 4)
  }
  // no generated solo in the melody-trade chorus; other solo choruses use their chosen instrument
  expect(barsIn(solo, t, (b) => b.chorus === 2)).toHaveLength(0)
  expect(barsIn(solo, t, (b) => b.chorus === 1).length).toBeGreaterThan(30)
  expect(new Set(barsIn(solo, t, (b) => b.chorus === 1).map((e) => e.inst))).toEqual(new Set(['guitar']))
  // melody plays on every open bar with the melody of that form bar, and never on drum trade bars
  expect(barsIn(mel, t, (b) => b.trade)).toHaveLength(0)
  expect(barsIn(mel, t, (b) => b.chorus !== 2)).toHaveLength(0)
  const open = ch2.filter((b) => !b.trade)
  expect(barsIn(mel, t, (b) => b.chorus === 2 && !b.trade)).toHaveLength(open.length)
  for (const b of open) {
    const mi = ch2.indexOf(b)
    const notes = barsIn(mel, t, (bar) => bar === b)
    expect(notes.length).toBeGreaterThan(0)
    expect(notes[0].inst).toBe('vibes')
    expect(notes[0].midi % 12).toBe((basePc[mi % 7] + b.transpose + 120) % 12)
  }
  // open bars of that chorus are flagged as melody in visuals, drum bars as trade
  expect(perf.visuals.some((v) => v.melody && v.chorus === 2)).toBe(true)
  expect(perf.visuals.some((v) => v.trade && v.chorus === 2)).toBe(true)
})

test('trade fours work with a specific instrument per chorus', () => {
  const s: PlaySettings = { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 5, solo: 'trade', soloists: ['trade:bass', 'trade:guitar', 'trade:vibes'], trade4: false, arrange: false }
  const t = timeline(s)
  const perf = buildPerformance(leaves, s)
  const solo = onTrack(perf.events, 'solo')
  const bass = onTrack(perf.events, 'bass')
  expect(t.bars.some((b) => b.role !== 'solo' && b.trade)).toBe(false)
  for (const [ch, inst] of [[1, 'bass'], [2, 'guitar'], [3, 'vibes']] as const) {
    const chBars = t.bars.filter((b) => b.chorus === ch)
    for (let i = 0; i < chBars.length; i++) expect(chBars[i].trade).toBe(Math.floor(i / 4) % 2 === 1)
    expect(barsIn(solo, t, (b) => b.trade)).toHaveLength(0)
    const played = barsIn(solo, t, (b) => b.chorus === ch)
    expect(played.length).toBeGreaterThan(30)
    expect(new Set(played.map((e) => e.inst))).toEqual(new Set([inst]))
  }
  // bass solo trading sits out walking bass, guitar trading keeps walking bass on non-trade bars
  expect(barsIn(bass, t, (b) => b.chorus === 1)).toHaveLength(0)
  expect(barsIn(bass, t, (b) => b.chorus === 2 && !b.trade).length).toBeGreaterThan(30)
})

test('drums chorus solo: band silent, one click per bar on 1', () => {
  const s: PlaySettings = { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 4, solo: 'trade', soloists: ['piano', 'drums'], metronome: false }
  const perf = buildPerformance(leaves, s)
  const t = timeline(s)
  const solo = onTrack(perf.events, 'solo')
  const bass = onTrack(perf.events, 'bass')
  const chords = onTrack(perf.events, 'chords')
  const drums = perf.events.filter((e) => e.kind === 'drum')
  // chorus 2 (second solo chorus) is drums-only
  expect(barsIn(solo, t, (b) => b.chorus === 2)).toHaveLength(0)
  expect(barsIn(bass, t, (b) => b.chorus === 2 && !b.trade)).toHaveLength(0)
  expect(barsIn(chords, t, (b) => b.chorus === 2 && !b.trade)).toHaveLength(0)
  expect(barsIn(drums as any, t, (b) => b.chorus === 2 && !b.trade).length).toBeGreaterThan(0)
  // one click per bar, on beat 1
  const chorus2Bars = t.bars.filter((b) => b.chorus === 2 && !b.trade)
  const clicks = drums.filter((e) => chorus2Bars.some((b) => Math.abs(e.time - b.time) < 0.02))
  expect(clicks.length).toBe(chorus2Bars.length)
  // other chorus still plays normally
  expect(barsIn(solo, t, (b) => b.chorus === 1).length).toBeGreaterThan(30)
  expect(barsIn(bass, t, (b) => b.chorus === 1 && !b.trade).length).toBeGreaterThan(30)
})

test('all trade fours variants click beat 1 of the drum trade bars', () => {
  const variants: Partial<PlaySettings>[] = [
    { trade4: true, arrange: true, solo: 'trade', soloists: ['piano', 'bass'] },
    { trade4: false, arrange: false, solo: 'trade', soloists: ['trade:melody', 'piano'] },
    { trade4: false, arrange: false, solo: 'trade', soloists: ['trade:vibes', 'trade:guitar'] },
  ]
  for (const patch of variants) {
    const s: PlaySettings = { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 4, metronome: false, ...patch }
    const perf = buildPerformance(leaves, s)
    const t = timeline(s)
    const tradeBars = t.bars.filter((b) => b.trade)
    expect(tradeBars.length).toBeGreaterThan(0)
    const clicks = perf.events.filter((e) => e.kind === 'drum' && e.click)
    expect(clicks.length).toBe(tradeBars.length)
    for (const b of tradeBars) {
      const inBar = clicks.filter((e) => e.time >= b.time - 1e-3 && e.time < b.time + (b.beats * 60) / b.tempo - 1e-3)
      expect(inBar).toHaveLength(1)
      expect(inBar[0].time).toBeCloseTo(b.time, 6)
      expect(inBar[0].kind === 'drum' && inBar[0].drum).toBe('sticks')
    }
  }
})
