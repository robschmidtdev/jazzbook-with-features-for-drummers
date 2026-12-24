// The road map: turns a chart and the player's settings into bars on a clock, and the bars into
// spans the musicians read, each with its chords, its place in the phrase and how hard to play.
import { expandForm, resolvedChords, type Measure } from '../../../lib/chart'
import { keyRoot, transposeNote, type Chord } from '../../../lib/chords'
import type { Song } from '../../../lib/ireal'
import type { StyleDef } from '../styles'
import { readChord, settled, type Harm } from './harmony'

export type Role = 'intro' | 'head' | 'solo' | 'last' | 'loop'
/** which band plays: the style's own, or the swing (or double time) it moves to */
export type Feel = 'own' | 'swing' | 'double'

export interface BarChord {
  /** null: no chord, the harmony rests */
  harm: Harm | null
  beat: number
  beats: number
  cell: number | null
  /** the same chord as before it, still going */
  held: boolean
}

export interface Bar {
  order: number
  measure: number
  chorus: number
  time: number
  end: number
  /** quarter notes in the bar, as played */
  beats: number
  /** quarter notes in one pulse (1.5 in 6/8 and 12/8) */
  unit: number
  pulses: number
  tempo: number
  /** how much the bar slows down by its end (0 = in time) */
  slow: number
  transpose: number
  chords: BarChord[]
  section: string
  /** bars since the section started, and bars left in it after this one */
  into: number
  left: number
  role: Role
  feel: Feel
  energy: number
  trade: boolean
  /** the last chord of the tune rings through this bar */
  stop: boolean
}

export interface SpanChord {
  harm: Harm | null
  start: number
  end: number
  held: boolean
}

export interface Span {
  bar: Bar
  /** the beats of the groove (a dotted quarter in 12/8, an eighth in double time) */
  beats: number
  /** seconds from a groove beat, which may run past the span */
  at: (beat: number) => number
  spb: number
  chords: SpanChord[]
  /** which half of a two-bar pattern */
  odd: 0 | 1
  /** groove spans to the end of the section after this one, and since its start */
  left: number
  into: number
  /** the last span of a group of four bars */
  four: boolean
  compound: boolean
  triple: boolean
  energy: number
  role: Role
  feel: Feel
  trade: boolean
  /** first and last span of a drum trade */
  tradeAt: number
  stop: boolean
  /** first bar of a take: state the chord, no guessing */
  opening: boolean
}

export interface Ending {
  time: number
  harm: Harm
  /** the last chord lands on the last bar rather than after it */
  inside: boolean
}

export interface Plan {
  bars: Bar[]
  intro: number
  start: number
  end: number
  ending: Ending | null
  nextPass?: number
}

export interface PlanInput {
  song: Song
  measures: Measure[]
  style: StyleDef
  repeats: number
  transpose: number
  barLength: number
  arrange: boolean
  intro: boolean
  trade4: boolean
  loop: [number, number] | null
  startAt: number
  firstPass: number
  start: number
  tempoOf: (chorus: number) => number
  shiftOf: (chorus: number) => number
}

/** the pulse of a bar: dotted quarters in 6/8, 9/8 and 12/8, eighths in 5/8 and 7/8 */
export function pulseOf(m: Measure, style: StyleDef): number {
  if (m.time[1] !== '8' && m.time !== '12') return 1
  if (m.time !== '12' && Number(m.time[0]) % 3) return 0.5
  if (m.time[0] === '3') return 0.5
  return waltzing(m, style) ? 1 : 1.5
}

/** six-eight written for a jazz waltz or fast swing is a bar of three quarters */
const waltzing = (m: Measure, style: StyleDef) =>
  m.time === '68' && (style.family === 'waltz' || style.family === 'swing')

/** quarter notes in one beat of the tempo marking: dotted quarters in 12/8, but quarters in 7/8 */
export const beatOf = (unit: number) => Math.max(1, unit)

export const BLOCK_SECONDS = 120

interface Slot { measure: number; chorus: number; order: number }

function route(p: PlanInput): { slots: Slot[]; nextPass?: number; total: number } {
  const { measures, repeats, loop, startAt, firstPass } = p
  const n = measures.length
  if (!n) return { slots: [], total: 0 }
  const barSeconds = (mi: number, chorus: number) => (measures[mi].beats * p.barLength * 60) / p.tempoOf(chorus) / beatOf(pulseOf(measures[mi], p.style))
  const block = (first: number, skip: number, form: (pass: number) => { bars: number[]; base: number }) => {
    const slots: Slot[] = []
    let seconds = 0, pass = first, from = skip
    while (seconds < BLOCK_SECONDS || pass === first) {
      const { bars, base } = form(pass)
      for (let i = from; i < bars.length; i++) {
        slots.push({ measure: bars[i], chorus: pass, order: base + i })
        seconds += barSeconds(bars[i], pass)
      }
      from = 0
      pass++
    }
    return { slots, nextPass: pass, total: Infinity }
  }
  if (loop) {
    const a = Math.max(0, Math.min(n - 1, loop[0])), b = Math.max(a, Math.min(n - 1, loop[1]))
    const bars = Array.from({ length: b - a + 1 }, (_, i) => a + i)
    return block(firstPass, startAt % bars.length, () => ({ bars, base: 0 }))
  }
  const first = expandForm(measures, { first: true, last: false })
  const middle = expandForm(measures, { first: false, last: false })
  if (repeats <= 0) {
    const base = (pass: number) => (pass ? first.length + (pass - 1) * middle.length : 0)
    let pass = firstPass, skip = startAt
    if (startAt > 0) {
      pass = startAt < first.length ? 0 : 1 + Math.floor((startAt - first.length) / Math.max(1, middle.length))
      skip = startAt - base(pass)
    }
    return block(pass, skip, (k) => ({ bars: k ? middle : first, base: base(k) }))
  }
  const slots: Slot[] = []
  let order = 0
  for (let c = 0; c < repeats; c++) {
    const last = c === repeats - 1
    const form = last ? expandForm(measures, { first: c === 0, last }) : c ? middle : first
    for (const measure of form) slots.push({ measure, chorus: c, order: order++ })
  }
  return { slots: slots.slice(Math.min(startAt, slots.length - 1)), total: repeats }
}

/** section letters over the bars as played; a chart without them is read in eights */
function sections(p: PlanInput, slots: Slot[]): { section: string; into: number; left: number }[] {
  const { measures } = p
  const starts = slots.map((s, i) => {
    const prev = slots[i - 1]
    if (!prev || s.chorus !== prev.chorus) return !p.loop || slots.length < 2 || !prev || p.loop[1] - p.loop[0] >= 7
    return !!measures[s.measure].section || s.measure !== prev.measure + 1
  })
  const name = (mi: number) => {
    for (let k = mi; k >= 0; k--) if (measures[k].section) return measures[k].section!
    return ''
  }
  const out = slots.map((s) => ({ section: name(s.measure), into: 0, left: 0 }))
  let from = 0
  for (let i = 1; i <= slots.length; i++) {
    if (i < slots.length && !starts[i]) continue
    // long sections still breathe every eight bars
    const n = i - from
    for (let k = 0; k < n; k++) {
      const rest = n % 8
      const group = Math.floor(k / 8)
      const size = Math.min(8, n - group * 8)
      const merge = rest > 0 && rest <= 4 && n > 8 && group >= Math.floor(n / 8) - 1
      const start = merge ? (Math.floor(n / 8) - 1) * 8 : group * 8
      const len = merge ? 8 + rest : size
      out[from + k].into = k - start
      out[from + k].left = len - 1 - (k - start)
    }
    from = i
  }
  return out
}

function energyOf(p: PlanInput, role: Role, chorus: number): number {
  if (role === 'loop') return 0.54 + 0.1 * Math.sin(chorus * 0.9)
  if (!p.arrange) return 0.58
  if (role === 'intro') return 0.42
  if (role === 'head') return p.repeats === 1 ? 0.52 : 0.42
  if (role === 'last') return 0.64
  if (p.repeats <= 0) return [0.52, 0.64, 0.76, 0.86, 0.6][(chorus - 1) % 5]
  const solos = p.repeats - 2
  return solos === 1 ? 0.68 : 0.52 + (0.34 * (chorus - 1)) / (solos - 1)
}

export function makePlan(p: PlanInput): Plan {
  const { song, measures, style } = p
  const { slots, nextPass, total } = route(p)
  const bars: Bar[] = []
  const place = sections(p, slots)
  const ballad = style.family === 'ballad' || style.family === 'balladSwing' || style.family === 'bolero' || style.id === 'Pop-Ballad'
  // a groove tune starts with the groove; the quiet versions are for songs that open softly
  const lively = !ballad && style.family !== 'popBallad' && (style.group === 'Pop' || ['funk', 'samba', 'latin', 'shuffle', 'afro'].includes(style.family))

  const make = (s: Slot, where: { section: string; into: number; left: number }, role: Role): Bar => {
    const m = measures[s.measure]
    const unit = pulseOf(m, style)
    const beats = m.beats * p.barLength
    const tempo = p.tempoOf(s.chorus)
    let feel: Feel = 'own'
    if (style.switches === 'section' && /^[B-Z]$/.test(where.section)) feel = 'swing'
    if (style.switches === 'chorus' && role === 'solo') feel = 'double'
    let energy = energyOf(p, role, s.chorus) + (!lively || !p.arrange || role === 'loop' ? 0 : role === 'head' || role === 'intro' ? 0.1 : 0.04)
    if (role !== 'intro') {
      energy += /^[B-Z]$/.test(where.section) ? 0.05 : 0
      energy += where.left < 2 ? 0.05 : where.into < 2 ? 0 : 0.02
    }
    return {
      order: s.order, measure: s.measure, chorus: s.chorus, time: 0, end: 0, beats, unit, pulses: Math.max(1, Math.round(beats / unit)),
      tempo, slow: 0, transpose: p.transpose + p.shiftOf(s.chorus), chords: [], ...where, role, feel,
      energy: Math.min(1, energy), trade: false, stop: false,
    }
  }
  const roleOf = (c: number): Role => (p.loop ? 'loop' : c === 0 ? 'head' : c === total - 1 ? 'last' : 'solo')
  slots.forEach((s, i) => bars.push(make(s, place[i], roleOf(s.chorus))))

  // drums answer every other four bars of the solos, counted from the top of each chorus
  if (p.trade4 && p.arrange && !p.loop && (p.repeats <= 0 || p.repeats >= 3)) {
    const firstOrder = new Map<number, number>()
    const head = expandForm(measures, { first: true, last: false }).length
    const mid = expandForm(measures, { first: false, last: false }).length
    for (const b of bars) {
      if (b.role !== 'solo') continue
      if (!firstOrder.has(b.chorus)) firstOrder.set(b.chorus, head + (b.chorus - 1) * mid)
      b.trade = Math.floor((b.order - head) / 4) % 2 === 1
    }
  }

  // the band's way in: the last four bars of the form
  let intro = 0
  if (p.intro && !p.loop && slots.length && p.startAt === 0 && p.firstPass === 0) {
    const form = expandForm(measures, { first: false, last: false })
    const tail = form.slice(-Math.min(4, form.length))
    intro = tail.length
    const c = slots[0].chorus
    bars.unshift(...tail.map((measure, i) => make({ measure, chorus: c, order: -1 }, { section: '', into: i, left: tail.length - 1 - i }, 'intro')))
  }

  // the chords, each read against the one that follows
  const raw: { bar: Bar; chord: Chord | null; beat: number; beats: number; cell: number | null }[] = []
  let current: Chord | null = null
  if (bars.length) {
    // a take that starts on a held bar needs the chord written before it
    for (let k = bars[0].measure - 1; k >= 0 && !current; k--) current = resolvedChords(measures, k).findLast((c) => c.chord && c.chord.root !== 'W')?.chord ?? null
  }
  for (const bar of bars) {
    const m = measures[bar.measure]
    const own = m.chords.length > 0
    const found = resolvedChords(measures, bar.measure)
    if (!found.length) {
      raw.push({ bar, chord: current, beat: 0, beats: bar.beats, cell: m.cellStart })
      continue
    }
    for (const c of found) {
      let chord = c.chord
      if (chord?.root === 'W') chord = current ? { ...(current as Chord), bass: chord.bass } : null
      else if (chord) current = chord
      const beat = c.beat * p.barLength
      // a repeat sign can point at a bar of another length
      if (beat >= bar.beats - 1e-6) continue
      raw.push({ bar, chord, beat, beats: Math.min(c.beats * p.barLength, bar.beats - beat), cell: own ? c.cell : m.cellStart })
    }
  }
  const sig = (c: Chord | null, tp: number) => (c ? `${(keyRoot(c.root).pc + tp + 120) % 12}${c.quality}/${c.bass ? (keyRoot(c.bass).pc + tp + 120) % 12 : ''}` : '-')
  const sigs = raw.map((r) => sig(r.chord, r.bar.transpose))
  raw.forEach((r, i) => {
    let harm: Harm | null = null
    if (r.chord) {
      let j = i + 1
      while (j < raw.length && (sigs[j] === sigs[i] || !raw[j].chord)) j++
      const nx = raw[j]
      const next = nx?.chord ? { ...nx.chord, root: transposeNote(nx.chord.root, nx.bar.transpose - r.bar.transpose, false) } : null
      harm = readChord(r.chord, next, song.key, r.bar.transpose)
    }
    r.bar.chords.push({ harm, beat: r.beat, beats: r.beats, cell: r.cell, held: i > 0 && sigs[i] === sigs[i - 1] })
  })

  // how it ends
  const final = bars[bars.length - 1]
  let ending: Ending | null = null
  const finite = !p.loop && p.repeats > 0 && nextPass === undefined
  if (finite && p.arrange && final) {
    const lastChord = final.chords[final.chords.length - 1]?.harm ?? null
    const alone = new Set(final.chords.map((c) => c.harm?.root)).size === 1
    const k = keyRoot(song.key || 'C')
    const top = bars.find((b) => b.order >= 0)?.chords[0]?.harm
    const home = (k.pc + final.transpose + 120) % 12
    // a last bar that leads back to the top is no place to stop: only the key's own chords, or the one the tune began on
    const rests = (h: Harm) => {
      const degree = (h.root - home + 12) % 12
      return settled(h) && !h.slash && (degree === 0 || (k.minor ? degree === 3 && h.kind === 'major' : degree === 9 && h.kind === 'minor') || (h.root === top?.root && h.kind === top.kind))
    }
    const inside = !!lastChord && rests(lastChord) && alone && bars.length > 2
    let harm = lastChord
    if (!harm || !rests(harm)) {
      const bluesy = top?.kind === 'dominant' && top.root === home
      const open = top?.kind === 'sus' && top.root === home
      const pop = style.group === 'Pop'
      harm = readChord({ root: transposeNote('C', k.pc, false), quality: open ? top.quality : bluesy ? '9' : k.minor ? (pop ? '-' : '-6') : pop ? '' : '69' }, null, song.key, final.transpose)
    }
    if (inside) final.stop = true
    const slowing = inside ? bars[bars.length - 2] : final
    if (ballad && bars.length > 4) slowing.slow = 0.3
    ending = { time: 0, harm, inside }
  }

  // the clock
  let t = p.start
  for (const b of bars) {
    b.time = t
    t += ((b.beats / beatOf(b.unit)) * 60) / b.tempo * (1 + b.slow / 2)
    b.end = t
  }
  if (ending) ending.time = ending.inside ? final.time : t
  return { bars, intro, start: p.start, end: t, ending, nextPass }
}

/** seconds at a quarter-note beat of a bar */
export function barTime(b: Bar, beat: number): number {
  const spq = 60 / b.tempo / beatOf(b.unit)
  const x = Math.max(0, Math.min(1, beat / b.beats))
  // slowing down: each beat a little longer than the one before
  return b.time + beat * spq * (1 + (b.slow * x) / 2) + (beat > b.beats ? (beat - b.beats) * spq * b.slow : 0)
}

/** how a bar of `n` groove beats divides into spans of two, three and four */
function divide(n: number, triple: boolean): number[] {
  if (triple && n % 3 === 0) return Array(n / 3).fill(3)
  const out: number[] = []
  while (n > 4) {
    if (n === 5 || n === 6) {
      out.push(n === 6 && !triple ? 4 : 3)
      n -= out[out.length - 1]
    } else {
      out.push(4)
      n -= 4
    }
  }
  if (n > 0) out.push(n)
  return out
}

export function makeSpans(plan: Plan, style: StyleDef): Span[] {
  const spans: Span[] = []
  const triple = style.family === 'waltz' || style.family === 'afro'
  const { bars } = plan
  let i = 0
  let tradeRun = 0
  while (i < bars.length) {
    const b = bars[i]
    const ratio = (b.feel === 'double' ? 2 : 1) / b.unit
    const eighths = b.unit === 0.5
    const n = eighths ? b.beats : b.beats * ratio
    const next = bars[i + 1]
    const pair = n === 2 && b.into % 2 === 0 && next && next.beats === b.beats && next.unit === b.unit && next.chorus === b.chorus
      && next.role === b.role && next.trade === b.trade && next.feel === b.feel && next.into === b.into + 1 && !b.slow && !next.slow && !next.stop && !b.stop
    const group = pair ? [b, next] : [b]
    const r = eighths ? 1 : ratio
    const pieces = pair ? [4] : divide(n, triple)
    let from = 0
    pieces.forEach((beats, k) => {
      const chords: SpanChord[] = []
      group.forEach((g, gi) => {
        const base = gi * n
        for (const c of g.chords) {
          const s = base + c.beat * r, e = s + c.beats * r
          if (e <= from + 1e-6 || s >= from + beats - 1e-6) continue
          chords.push({ harm: c.harm, start: Math.max(0, s - from), end: Math.min(beats, e - from), held: c.held || s < from - 1e-6 })
        }
      })
      const offset = from
      const at = (beat: number) => {
        const q = offset + beat
        if (pair && q >= n) return barTime(next, (q - n) / r)
        return barTime(b, q / r)
      }
      const last = k === pieces.length - 1
      const tail = pair ? next : b
      const perBar = pieces.length
      spans.push({
        bar: b, beats, at, spb: 60 / b.tempo / beatOf(b.unit) / r, chords,
        odd: ((pair ? b.into / 2 : perBar % 2 === 0 ? k : b.into) % 2) as 0 | 1,
        left: tail.left * perBar + (perBar - 1 - k), into: b.into * perBar + k,
        four: last && (tail.into % 4 === 3 || tail.left === 0), compound: b.unit === 1.5, triple: beats === 3,
        energy: b.energy, role: b.role, feel: b.feel, trade: b.trade, tradeAt: 0, stop: b.stop, opening: false,
      })
      from += beats
    })
    i += group.length
  }
  if (spans.length) spans[0].opening = true
  for (const [k, s] of spans.entries()) {
    tradeRun = s.trade ? tradeRun + 1 : 0
    s.tradeAt = tradeRun
    if (!s.trade && spans[k - 1]?.trade) s.opening = true
  }
  return spans
}
