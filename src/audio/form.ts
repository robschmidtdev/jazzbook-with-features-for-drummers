// The timeline a performance is played on: bars in play order with their tempo, key, feel and
// energy, the chords laid over them, and the clock that turns a position into seconds.
import { buildMeasures, expandForm, parseMusic, playOrder, resolvedChords, type Measure } from '../lib/chart'
import { keyRoot, pitchClass, type Chord } from '../lib/chords'
import type { Song } from '../lib/ireal'
import type { PlaySettings } from './engine'
import { practiceShift, practiceTempoAt } from './practice'
import type { Family, StyleDef } from './styles'
import { harmony, type Harmony } from './theory'

/** how the band plays a stretch of bars */
export type Groove = Exclude<Family, 'twofeel'> | 'two' | 'rock128' | 'smooth' | 'bluegrass' | 'chacha' | 'montuno' | 'rnb'

export type Role = 'intro' | 'head' | 'solo' | 'out' | 'loop'

export interface Bar {
  i: number
  /** index in play order, -1 in the intro */
  order: number
  measure: number
  chorus: number
  role: Role
  transpose: number
  tempo: number
  /** seconds from the start of the performance */
  time: number
  /** length in quarter notes, as played */
  beats: number
  /** quarter notes per pulse: the beat the players count (a dotted quarter in 12/8, an eighth in 7/8) */
  pulse: number
  /** pulses in the bar and how they group (5/4 is 3+2) */
  n: number
  groups: number[]
  /** pulses since the start of the performance */
  p: number
  groove: Groove
  energy: number
  /** the drums play these bars alone; which of their four bars this is */
  trade: boolean
  tradeBar: number
  section?: string
  /** bars since the section began, and until the next one begins (1: the last bar before it) */
  pos: number
  toEnd: number
  chorusStart: boolean
}

export interface Span {
  p: number
  len: number
  root: number // pitch class, -1 for N.C.
  bass: number
  slash: boolean
  q: string
  h: Harmony
  cell: number
}

export interface Unit { bar: Bar; p: number; n: number; at: number }

export interface Timeline {
  measures: Measure[]
  bars: Bar[]
  spans: Span[]
  units: Unit[]
  end: number
  /** pulses in total */
  pulses: number
  nextPass?: number
  loop: boolean
  /** the performance reaches the end of the tune */
  ends: boolean
}

/** seconds before the first beat */
export const LEAD = 0.05

export function grooveOf(style: StyleDef): Groove {
  switch (style.id) {
    case 'Pop-Rock 12/8': return 'rock128'
    case 'Pop-Smooth': return 'smooth'
    case 'Pop-Bluegrass': return 'bluegrass'
    case 'Latin-Cuba: Cha Cha Cha': return 'chacha'
    case 'Latin-Cuba: Son Montuno 2–3': return 'montuno'
    case 'Pop-RnB': return 'rnb'
  }
  return style.family === 'twofeel' ? 'two' : style.family
}

function grouping(n: number): number[] {
  if (n <= 4) return [n]
  if (n === 5) return [3, 2]
  if (n === 6) return [3, 3]
  if (n === 7) return [4, 3]
  if (n === 9) return [3, 3, 3]
  if (n % 4 === 0) return Array(n / 4).fill(4)
  return [4, ...grouping(n - 4)]
}

function pulses(time: string, beats: number, length: number): { pulse: number; n: number; groups: number[] } {
  const played = beats * length
  if (time === '12' || time === '68' || time === '98') {
    const n = beats / 1.5
    if (length === 0.5 && n % 2) return { pulse: 0.75, n, groups: grouping(n) }
    return { pulse: 1.5, n: n * length, groups: length === 2 ? [...grouping(n), ...grouping(n)] : grouping(n * length) }
  }
  if (time[1] === '8') {
    const n = Math.round(played * 2)
    const g = Number(time[0]) === 7 ? [2, 2, 3] : grouping(Math.round(beats * 2))
    if (length === 0.5) return { pulse: 0.25, n: Math.round(beats * 2), groups: g }
    return { pulse: 0.5, n, groups: length === 2 ? [...g, ...g] : g }
  }
  if (played % 1) return { pulse: 0.5, n: played * 2, groups: grouping(played * 2) }
  if (time === '32') return { pulse: 1, n: played, groups: length === 1 ? [4, 2] : grouping(played) }
  if (length === 2) return { pulse: 1, n: played, groups: [...grouping(beats), ...grouping(beats)] }
  return { pulse: 1, n: played, groups: grouping(played) }
}

/** the chords sounding in a bar: a bar without any carries on the one before it, as played or as written */
function chordsOf(measures: Measure[], idx: number, held: Chord | null): { chord: Chord | null; beat: number; beats: number; cell: number }[] {
  const own = resolvedChords(measures, idx)
  if (own.length) return own
  let c = held
  for (let i = idx - 1; !c && i >= 0; i--) {
    const l = resolvedChords(measures, i).filter((x) => x.chord && x.chord.root !== 'W')
    c = l[l.length - 1]?.chord ?? null
  }
  // the first chord of the tune, if nothing came before
  for (let i = 0; !c && i < measures.length; i++) c = measures[i].chords.find((x) => x.chord)?.chord ?? null
  return [{ chord: c, beat: 0, beats: measures[idx].beats, cell: -1 }]
}

const BLOCK = 120

export interface FormOptions { startAt: number; firstPass: number; tempoOrigin: number }

export function buildTimeline(song: Song, s: PlaySettings, style: StyleDef, baseTempo: number, o: FormOptions): Timeline {
  const measures = buildMeasures(parseMusic(song.music))
  const bars: Bar[] = []
  const spans: Span[] = []
  const units: Unit[] = []
  let time = LEAD
  let p = 0
  let held: Chord | null = null
  const loop = !!s.loop && measures.length > 0
  const endless = loop || s.repeats <= 0
  const total = endless ? Infinity : s.repeats
  const base = grooveOf(style)
  const swinging = base === 'swing'
  const lettered = /\*[A-Z]/.test(song.music)

  const energyOf = (chorus: number, along: number) => {
    if (loop) return 0.5 + 0.06 * Math.sin(chorus * 0.9)
    if (!s.arrange) return 0.55
    const rise = 0.07 * along
    if (chorus === 0) return (total === 1 ? 0.48 : 0.4) + rise
    if (chorus === total - 1) return 0.56 + rise
    if (total === Infinity) return [0.5, 0.6, 0.7, 0.8, 0.56][(chorus - 1) % 5] + rise
    return 0.52 + 0.3 * (total > 3 ? (chorus - 1) / (total - 3) : 0.4) + rise
  }

  const add = (measure: number, order: number, chorus: number, role: Role, along: number, section: string) => {
    const m = measures[measure]
    const tempo = practiceTempoAt(baseTempo, s, Math.max(0, chorus - o.tempoOrigin))
    const transpose = s.transpose + practiceShift(s.practiceTranspose, chorus)
    let { pulse, n, groups } = pulses(m.time, m.beats, s.barLength)
    let groove = base
    const compound = pulse === 1.5 || pulse === 0.75
    // as in iReal: B, C and D swing, and so does every chorus between the first and the last
    if (style.switches === 'section' && lettered && (role === 'solo' || (section && !/[Aiv]/.test(section)))) groove = 'swing'
    if (style.switches === 'chorus' && role === 'solo' && chorus > 0) {
      // double-time feel: the band plays twice as fast over the same bars
      groove = 'swing'
      ;[pulse, n, groups] = [pulse / 2, n * 2, groups.flatMap((g) => (g % 2 ? [g, g] : [4, ...(g === 4 ? [4] : [])]))]
    }
    if (s.twoFeel && s.arrange && swinging && !loop && (role === 'head' || role === 'out' || role === 'intro')) groove = 'two'
    if (compound && !['afro', 'rock128', 'waltz', 'swing', 'two', 'ballad', 'balladSwing', 'shuffle', 'slowBlues', 'chicago', 'texas', 'gospel'].includes(groove)) groove = 'rock128'
    const bar: Bar = {
      i: bars.length, order, measure, chorus, role, transpose, tempo, time, beats: m.beats * s.barLength, pulse, n, groups, p, groove,
      energy: Math.min(0.95, energyOf(chorus, along)), trade: false, tradeBar: 0, section: m.section, pos: 0, toEnd: 1, chorusStart: false,
    }
    for (const c of chordsOf(measures, measure, held)) {
      let ch = c.chord
      if (ch?.root === 'W') ch = held ? { ...held, bass: ch.bass } : ch.bass ? { root: ch.bass, quality: '5' } : null
      if (ch) held = { root: ch.root, quality: ch.quality }
      const at = p + (c.beat * s.barLength) / pulse
      const len = (c.beats * s.barLength) / pulse
      const root = ch ? (pitchClass(ch.root) + transpose + 120) % 12 : -1
      const bass = ch?.bass ? (pitchClass(ch.bass) + transpose + 120) % 12 : root
      const q = ch?.quality ?? ''
      const last = spans[spans.length - 1]
      if (last && last.root === root && last.bass === bass && last.q === q && Math.abs(last.p + last.len - at) < 1e-6) last.len += len
      else spans.push({ p: at, len, root, bass, slash: bass !== root, q, h: harmony(q), cell: c.cell })
    }
    let at = 0
    for (const g of groups) {
      units.push({ bar, p: p + at, n: g, at })
      at += g
    }
    bars.push(bar)
    time += (bar.beats * 60) / tempo
    p += n
  }

  const sectionAt = (order: number[], i: number) => {
    for (let k = i; k >= 0; k--) if (measures[order[k]].section) return measures[order[k]].section!
    return ''
  }
  const addPass = (list: number[], chorus: number, role: Role, orderAt: number, from = 0) => {
    for (let i = from; i < list.length; i++) add(list[i], orderAt + i, chorus, role, i / list.length, sectionAt(list, i))
  }

  let nextPass: number | undefined
  let ends = false
  if (loop) {
    const [a, b] = [Math.max(0, Math.min(...s.loop!)), Math.min(measures.length - 1, Math.max(...s.loop!))]
    const list = Array.from({ length: b - a + 1 }, (_, i) => a + i)
    let pass = o.firstPass
    let from = o.startAt % list.length
    do {
      addPass(list, pass, 'loop', pass * list.length, from)
      from = 0
      pass++
    } while (time < BLOCK)
    nextPass = pass
  } else if (measures.length) {
    const first = expandForm(measures, { first: true, last: total === 1 })
    if (endless) {
      const middle = expandForm(measures, { first: false, last: false })
      let chorus = o.firstPass
      let from = 0
      if (o.startAt >= first.length && !o.firstPass) {
        chorus = 1 + Math.floor((o.startAt - first.length) / Math.max(1, middle.length))
        from = (o.startAt - first.length) % Math.max(1, middle.length)
      } else if (!o.firstPass) from = o.startAt
      if (s.intro && from === 0 && chorus === 0 && o.startAt === 0) for (const m of first.slice(-4)) add(m, -1, 0, 'intro', 0, 'i')
      do {
        const list = chorus ? middle : first
        if (!list.length) break
        addPass(list, chorus, chorus ? 'solo' : 'head', chorus ? first.length + (chorus - 1) * middle.length : 0, from)
        from = 0
        chorus++
      } while (time < BLOCK)
      nextPass = chorus
    } else {
      const order = playOrder(measures, s.repeats)
      const start = o.startAt < order.length ? o.startAt : 0
      if (s.intro && start === 0) for (const m of first.slice(-4)) add(m, -1, 0, 'intro', 0, 'i')
      const starts: number[] = []
      order.forEach((x, i) => { if (i === 0 || order[i - 1].chorus !== x.chorus) starts[x.chorus] = i })
      for (let i = start; i < order.length; i++) {
        const c = order[i].chorus
        const from = starts[c]
        const len = (starts[c + 1] ?? order.length) - from
        let section = ''
        for (let k = i; k >= from && !section; k--) section = measures[order[k].measure].section ?? ''
        add(order[i].measure, i, c, c === 0 ? 'head' : c === s.repeats - 1 ? 'out' : 'solo', (i - from) / len, section)
      }
      ends = true
    }
  }

  // phrases: a section letter, a new chorus or the end of eight bars starts one
  let from = 0
  for (let i = 0; i < bars.length; i++) {
    const [b, prev] = [bars[i], bars[i - 1]]
    b.chorusStart = !prev || prev.chorus !== b.chorus || prev.role !== b.role
    const cut = b.chorusStart || (b.section !== undefined && !(prev && prev.measure === b.measure)) || i - from >= 8
    if (cut) from = i
    b.pos = i - from
  }
  for (let i = bars.length - 1, left = 0; i >= 0; i--) {
    left = i === bars.length - 1 || bars[i + 1].pos === 0 ? 1 : left + 1
    bars[i].toEnd = left
  }
  // trading fours through the solo choruses: four for you, four for the drums
  if (s.trade4 && s.arrange && !loop) {
    let k = 0
    for (const b of bars) {
      if (b.role !== 'solo') continue
      b.trade = Math.floor(k / 4) % 2 === 1
      b.tradeBar = k % 4
      k++
    }
  } else if (!loop && s.solo === 'trade' && Array.isArray(s.soloists)) {
    // per-chorus trade fours picked as 'trade:<instrument>' or 'trade:melody' in the solo instrument list
    const ord = new Map<number, number>()
    for (const b of bars) if (b.role === 'solo' && !ord.has(b.chorus)) ord.set(b.chorus, ord.size)
    const local = new Map<number, number>()
    for (const b of bars) {
      if (b.role !== 'solo') continue
      const o = ord.get(b.chorus) ?? 0
      const pick = (s.soloists[o % s.soloists.length] ?? '')
      if (pick !== 'trade' && !pick.startsWith('trade:')) continue
      const k = local.get(b.chorus) ?? 0
      b.trade = Math.floor(k / 4) % 2 === 1
      b.tradeBar = k % 4
      local.set(b.chorus, k + 1)
    }
  }
  return { measures, bars, spans, units, end: time, pulses: p, nextPass, loop, ends }
}

/** the tonic chord a tune comes to rest on */
export function tonic(song: Song, t: Timeline): Span {
  const last = t.bars[t.bars.length - 1]
  const { pc, minor } = keyRoot(song.key || 'C')
  const root = (pc + (last?.transpose ?? 0) + 120) % 12
  const seen = [...t.spans].reverse().find((s) => s.root === root && !s.slash && (s.h.cls === 'M' || s.h.cls === 'm') && !/sus/.test(s.q))
  const q = seen?.q ?? (minor ? '-6' : '6')
  return { p: t.pulses, len: 4, root, bass: root, slash: false, q, h: harmony(q), cell: -1 }
}

export function spanAt(spans: Span[], p: number, hint = 0): number {
  let i = Math.min(hint, spans.length - 1)
  while (i > 0 && spans[i].p > p + 1e-6) i--
  while (i + 1 < spans.length && spans[i + 1].p <= p + 1e-6) i++
  return i
}
