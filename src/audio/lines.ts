// Bass lines. A groove decides when the notes come and what each is for; one search over the
// whole performance then picks the pitches, so a line knows where it is going. Walking lines are
// scored with what real players do: the notes they choose on each beat, the steps between them, how
// they lead into the next root, and whole one-chord lines taken from recordings.
import { bell, bpmOf, type Rand } from './feel'
import { spanAt, type Bar, type Span, type Timeline, type Unit } from './form'
import { LINES, WALK_INTO, WALK_RANGE, WALK_STEP, WALK_TONES, WALK_TURN } from './learned'

export type Job =
  | 'root' // the bass note of the chord
  | 'next' // the next chord's, played early
  | 'fifth'
  | 'octave' // the note before, an octave away
  | 'tone' // any chord tone
  | 'walk'
  | 'lead' // a step into the next note
  | 'same' // the note before again

interface Slot { p: number; len: number; job: Job; vel: number; raw?: boolean; ghost?: boolean; span: number; bar: Bar; piece?: Piece }
/** the walked notes over one chord inside one bar */
interface Piece { first: number; len: number; key: string }

export interface BassNote { p: number; len: number; midi: number; vel: number; bar: Bar; raw?: boolean; ghost?: boolean }

const lines = new Map<string, Map<string, number>>()
for (const [k, v] of Object.entries(LINES)) {
  const m = new Map<string, number>()
  for (const x of v.split('|')) {
    const [notes, n] = x.split(':')
    m.set(notes, Number(n))
  }
  lines.set(k, m)
}
const logp = (a: number[], i: number, floor = 4) => -Math.log(((a[i] ?? 0) + floor) / 1000)
const STEP = WALK_STEP.map((_, i) => logp(WALK_STEP, i))
const INTO = WALK_INTO.map((_, i) => logp(WALK_INTO, i))
// A search for the likeliest line settles into steps; this evens the leaps out to what is played.
const EVEN = (d: number) => (d === 2 ? 0.22 : d === 1 ? -0.05 : d === 3 || d === 4 ? 0.08 : d >= 5 && d <= 7 ? -0.22 : d === 12 ? -0.5 : 0)
// the pitch histogram, smoothed over three semitones either side
const RANGE = WALK_RANGE.map((_, i) => -Math.log(([-3, -2, -1, 0, 1, 2, 3].reduce((a, d) => a + (WALK_RANGE[i + d] ?? 0) * (4 - Math.abs(d)), 0) + 1) / 16000))
const RANGE_MIN = Math.min(...RANGE)

/** rhythm of one unit: position, length, job, velocity, chance; t: position counted in triplets, not swung */
export type Fig = [at: number, len: number, job: Job, vel: number, chance?: number, raw?: 1][]

export function figure(u: Unit, r: Rand, spans: Span[], hint: number): Fig {
  const b = u.bar
  const e = b.energy
  const bpm = bpmOf(b)
  const n = u.n
  const lastBar = b.toEnd === 1 && u.at + n >= b.n
  const change = spans[spanAt(spans, u.p + n - 0.01, hint) + 1]
  const changes = change && change.p <= u.p + n + 0.01
  const walkAll: Fig = Array.from({ length: n }, (_, i): Fig[number] => [i, 0.94, 'walk', i % 2 ? 0.66 : 0.62])
  switch (b.groove) {
    case 'swing':
      return walkAll
    case 'shuffle':
      if (n === 4 && e > 0.6 && r() < 0.35) return [[0, 0.6, 'root', 0.7], [0.5, 0.4, 'same', 0.5], [1, 0.6, 'tone', 0.66], [1.5, 0.4, 'same', 0.5], [2, 0.6, 'tone', 0.7], [2.5, 0.4, 'same', 0.5], [3, 0.9, 'walk', 0.66]]
      return walkAll
    case 'waltz': {
      if (n !== 3) return walkAll
      const x = r()
      if (e > 0.52 && x < 0.35 + e * 0.5) return walkAll
      if (x < 0.62 || !changes) return x < 0.3 ? [[0, 2.9, 'root', 0.66]] : [[0, 1.9, 'root', 0.66], [2, 0.9, changes ? 'lead' : 'tone', 0.56]]
      return [[0, 1.45, 'root', 0.66], [1.5, 0.45, 'tone', 0.5], [2, 0.9, 'lead', 0.58]]
    }
    case 'two': {
      if (n === 3) return [[0, 1.9, 'root', 0.64], [2, 0.9, changes ? 'lead' : 'fifth', 0.55]]
      if (n === 2) return [[0, 1.85, 'root', 0.64]]
      const x = r()
      if (lastBar && e > 0.5) return walkAll
      if (x < 0.55) return [[0, 1.85, 'root', 0.66], [2, 1.85, 'fifth', 0.6]]
      if (x < 0.72) return [[0, 1.85, 'root', 0.66], [2, 1.4, 'fifth', 0.6], [3.5, 0.42, 'lead', 0.5]]
      if (x < 0.9) return [[0, 1.85, 'root', 0.66], [2, 0.92, 'tone', 0.6], [3, 0.92, changes ? 'lead' : 'tone', 0.58]]
      return [[0, 1.4, 'root', 0.66], [1.5, 0.42, 'same', 0.46], [2, 1.85, 'fifth', 0.6]]
    }
    case 'balladSwing':
    case 'ballad': {
      if (n === 3) return [[0, 1.95, 'root', 0.6], [2, 0.95, changes ? 'lead' : 'fifth', 0.5]]
      if (n === 2) return [[0, 1.95, 'root', 0.6]]
      const x = r()
      if (b.groove === 'balladSwing' && e > 0.62 && x < e - 0.35) return walkAll
      if (x < 0.42) return [[0, 1.95, 'root', 0.62], [2, 1.95, 'fifth', 0.54]]
      if (x < 0.62) return [[0, 2.4, 'root', 0.62], [2.5, 0.45, 'tone', 0.42], [3, 0.95, changes ? 'lead' : 'fifth', 0.52]]
      if (x < 0.84) return [[0, 1.95, 'root', 0.62], [2, 1.45, 'fifth', 0.55], [3.5, 0.45, 'lead', 0.44]]
      return [[0, 1.95, 'root', 0.62], [2, 0.95, 'tone', 0.54], [3, 0.95, 'lead', 0.52]]
    }
    case 'bossa': {
      if (n === 3) return [[0, 1.45, 'root', 0.66], [1.5, 1.4, 'fifth', 0.55]]
      if (n === 2) return [[0, 1.45, 'root', 0.66], [1.5, 0.45, 'lead', 0.5]]
      const x = r()
      if (x < 0.62) return [[0, 1.42, 'root', 0.68], [1.5, 0.45, 'fifth', 0.5], [2, 1.42, 'fifth', 0.63], [3.5, 0.45, changes ? 'next' : 'root', 0.52]]
      if (x < 0.86) return [[0, 1.9, 'root', 0.68], [2, 1.42, 'fifth', 0.63], [3.5, 0.45, changes ? 'next' : 'root', 0.52]]
      return [[0, 1.42, 'root', 0.68], [1.5, 0.45, 'fifth', 0.5], [2, 0.92, 'fifth', 0.63], [3, 0.45, 'tone', 0.5], [3.5, 0.45, 'lead', 0.52]]
    }
    case 'partido':
    case 'baiao':
    case 'maracatu':
    case 'samba': {
      if (n === 3) return [[0, 0.95, 'root', 0.6], [1, 1.9, 'fifth', 0.72]]
      if (n === 2) return [[0, 0.7, 'root', 0.58], [1, 0.9, 'fifth', 0.72]]
      const x = r()
      // the surdo's weight is on three
      if (x < 0.7) return [[0, 1.4, 'root', 0.58], [1.5, 0.42, 'fifth', 0.46], [2, 1.4, 'fifth', 0.74], [3.5, 0.42, changes ? 'next' : 'root', 0.52]]
      return [[0, 0.9, 'root', 0.58], [1, 0.4, 'tone', 0.46], [1.5, 0.42, 'fifth', 0.5], [2, 1.4, 'fifth', 0.74], [3.5, 0.42, changes ? 'next' : 'root', 0.52]]
    }
    case 'latin':
    case 'songo':
    case 'timba':
    case 'montuno':
    case 'chacha': {
      if (n !== 4) return [[0, n * 0.6, 'root', 0.68], [n - 0.5, 0.45, 'next', 0.6]]
      // tumbao: the "and" of two and an early four that already belongs to the next bar
      if (b.pos === 0 && u.at === 0 && b.chorusStart) return [[0, 1.4, 'root', 0.7], [1.5, 1.4, 'fifth', 0.62], [3, 0.95, changes ? 'next' : 'root', 0.68]]
      if (b.groove === 'latin' && e < 0.58 && r() < 0.5) return [[0, 1.4, 'root', 0.68], [1.5, 1.4, 'fifth', 0.6], [3, 0.95, changes ? 'next' : 'root', 0.62]]
      if (b.groove === 'chacha') return r() < 0.6 ? [[0, 0.9, 'root', 0.66], [1.5, 0.45, 'fifth', 0.55], [2, 0.8, 'tone', 0.6], [3, 0.9, changes ? 'next' : 'root', 0.66]] : [[0, 1.4, 'root', 0.66], [1.5, 1.4, 'fifth', 0.62], [3, 0.45, 'tone', 0.6], [3.5, 0.45, 'lead', 0.55]]
      return [[1.5, 1.45, 'fifth', 0.66], [3, 1.45, changes ? 'next' : 'root', 0.72]]
    }
    case 'bolero':
      if (n !== 4) return [[0, n * 0.95, 'root', 0.62]]
      return r() < 0.7 ? [[0, 1.9, 'root', 0.66], [2, 0.95, 'fifth', 0.56], [3, 0.95, changes ? 'lead' : 'tone', 0.56]] : [[0, 1.45, 'root', 0.66], [1.5, 0.45, 'same', 0.46], [2, 0.95, 'fifth', 0.56], [3, 0.95, 'lead', 0.56]]
    case 'afro':
      if (n !== 4) return [[0, 1.3, 'root', 0.68], [n - 1 + 1 / 3, 0.62, 'fifth', 0.55, 1, 1]]
      return r() < 0.65
        ? [[0, 1.3, 'root', 0.7], [4 / 3, 0.62, 'fifth', 0.54, 1, 1], [2, 1.6, 'octave', 0.6], [11 / 3, 0.32, changes ? 'next' : 'fifth', 0.55, 1, 1]]
        : [[0, 0.62, 'root', 0.7], [2 / 3, 0.62, 'fifth', 0.5, 1, 1], [4 / 3, 0.62, 'octave', 0.56, 1, 1], [2, 1.6, 'root', 0.64], [11 / 3, 0.32, 'lead', 0.5, 1, 1]]
    case 'even8': {
      if (n === 3) return [[0, 1.4, 'root', 0.66], [1.5, 1.4, 'fifth', 0.55]]
      if (n === 2) return [[0, 1.8, 'root', 0.66]]
      const x = r()
      if (x < 0.4) return [[0, 1.42, 'root', 0.68], [1.5, 1.4, 'fifth', 0.56], [3, 0.95, 'tone', 0.56]]
      if (x < 0.7) return [[0, 2.4, 'root', 0.68], [2.5, 0.95, 'tone', 0.54], [3.5, 0.45, changes ? 'lead' : 'fifth', 0.5]]
      return [[0, 1.42, 'root', 0.68], [1.5, 0.95, 'octave', 0.56], [2.5, 1.4, 'fifth', 0.58]]
    }
    case 'smooth':
    case 'rnb':
    case 'soul': {
      if (n !== 4) return [[0, n * 0.7, 'root', 0.72], [n - 0.5, 0.42, 'lead', 0.5]]
      const x = r()
      if (b.groove === 'soul') {
        if (x < 0.4) return [[0, 0.7, 'root', 0.76], [0.75, 0.22, 'same', 0.5], [1.5, 0.45, 'tone', 0.6], [2, 0.7, 'root', 0.7], [2.75, 0.22, 'same', 0.5], [3, 0.45, 'tone', 0.6], [3.5, 0.42, 'lead', 0.58]]
        if (x < 0.75) return [[0, 1.4, 'root', 0.76], [1.75, 0.22, 'same', 0.5], [2, 0.45, 'root', 0.7], [2.5, 0.45, 'fifth', 0.6], [3.5, 0.42, 'lead', 0.58]]
        return [[0, 0.45, 'root', 0.76], [0.5, 0.4, 'same', 0.5], [1.5, 0.45, 'octave', 0.6], [2.5, 0.45, 'fifth', 0.62], [3, 0.45, 'tone', 0.58], [3.5, 0.42, 'lead', 0.56]]
      }
      if (x < 0.45) return [[0, 1.6, 'root', 0.72], [1.75, 0.22, 'same', 0.44], [2, 1.2, 'root', 0.64], [3.5, 0.42, changes ? 'lead' : 'fifth', 0.52]]
      if (x < 0.8) return [[0, 0.7, 'root', 0.72], [0.75, 1.1, 'same', 0.56], [2.5, 0.9, 'fifth', 0.6], [3.5, 0.42, 'lead', 0.52]]
      return [[0, 2.3, 'root', 0.72], [2.5, 0.45, 'octave', 0.54], [3, 0.45, 'tone', 0.52], [3.5, 0.42, 'lead', 0.52]]
    }
    case 'funk': {
      if (n !== 4) return [[0, 0.45, 'root', 0.8], [0.75, 0.2, 'same', 0.5], [n - 0.5, 0.4, 'lead', 0.6]]
      const x = r()
      if (x < 0.34) return [[0, 0.42, 'root', 0.84], [0.75, 0.2, 'octave', 0.6], [1.5, 0.4, 'root', 0.68], [2.25, 0.2, 'same', 0.4, 0.7], [2.5, 0.42, 'fifth', 0.7], [3.25, 0.2, 'tone', 0.56], [3.5, 0.4, 'lead', 0.64]]
      if (x < 0.67) return [[0, 0.7, 'root', 0.84], [1.25, 0.2, 'same', 0.42, 0.7], [1.5, 0.22, 'octave', 0.64], [1.75, 0.5, 'root', 0.62], [2.75, 0.22, 'fifth', 0.6], [3, 0.4, 'tone', 0.66], [3.75, 0.2, 'lead', 0.56]]
      return [[0, 0.42, 'root', 0.84], [0.5, 0.3, 'same', 0.54], [1.75, 0.22, 'tone', 0.58], [2, 0.4, 'root', 0.7], [2.75, 0.22, 'octave', 0.6], [3.5, 0.42, 'lead', 0.64]]
    }
    case 'disco':
      return Array.from({ length: n * 2 }, (_, i): Fig[number] => [i / 2, 0.36, i % 2 ? 'octave' : i === n * 2 - 2 && changes ? 'lead' : 'root', i % 2 ? 0.6 : 0.74])
    case 'rock': {
      const drive = e > 0.55
      if (n !== 4 || drive) return Array.from({ length: n * 2 }, (_, i): Fig[number] => [i / 2, 0.44, i === 0 ? 'root' : i === n * 2 - 1 && changes ? 'lead' : 'root', i % 2 ? 0.56 : i % 4 ? 0.64 : 0.74])
      return r() < 0.6
        ? [[0, 1.4, 'root', 0.76], [1.5, 0.45, 'same', 0.56], [2, 1.4, 'root', 0.7], [3.5, 0.44, changes ? 'lead' : 'fifth', 0.56]]
        : [[0, 0.95, 'root', 0.76], [1.5, 0.45, 'same', 0.58], [2.5, 0.45, 'same', 0.6], [3, 0.9, 'fifth', 0.6]]
    }
    case 'popBallad':
      if (n !== 4) return [[0, n * 0.9, 'root', 0.66]]
      return r() < 0.6 ? [[0, 1.45, 'root', 0.7], [1.5, 0.45, 'same', 0.5], [2, 1.9, 'root', 0.62]] : [[0, 2.4, 'root', 0.7], [2.5, 0.95, 'fifth', 0.52], [3.5, 0.45, 'lead', 0.5]]
    case 'rock128':
      if (n !== 4) return [[0, n * 0.6, 'root', 0.7], [n - 1 / 3, 0.3, changes ? 'lead' : 'fifth', 0.5, 1, 1]]
      return r() < 0.6 ? [[0, 1.6, 'root', 0.72], [5 / 3, 0.3, 'same', 0.5, 1, 1], [2, 1.6, 'root', 0.66], [11 / 3, 0.3, changes ? 'lead' : 'fifth', 0.52, 1, 1]] : [[0, 1.9, 'root', 0.72], [2, 0.95, 'fifth', 0.6], [3, 0.6, 'tone', 0.58], [11 / 3, 0.3, 'lead', 0.52, 1, 1]]
    case 'reggae': {
      if (n !== 4) return [[0, n * 0.7, 'root', 0.74]]
      const x = b.i % 2
      return x === 0 ? [[0, 0.7, 'root', 0.78], [0.75, 0.6, 'tone', 0.6], [1.5, 0.45, 'fifth', 0.68], [2.5, 0.45, 'root', 0.7], [3, 0.9, 'tone', 0.6]] : [[0.5, 0.45, 'root', 0.72], [1, 0.45, 'root', 0.74], [1.5, 0.45, 'tone', 0.62], [2.5, 0.9, 'fifth', 0.68]]
    }
    case 'country':
    case 'bluegrass':
      if (n !== 4) return [[0, n > 2 ? 1.8 : 0.9, 'root', 0.7], ...(n > 2 ? [] : [[1, 0.8, 'fifth', 0.6] as Fig[number]])]
      if (changes && r() < 0.3) return [[0, 0.95, 'root', 0.72], [2, 0.95, 'walk', 0.64], [3, 0.95, 'lead', 0.62]]
      return [[0, 1.1, 'root', 0.72], [2, 1.1, 'fifth', 0.66]]
    case 'gypsy':
      if (e > 0.6 || n === 3) return walkAll
      return changes && r() < 0.35 ? [[0, 0.95, 'root', 0.72], [2, 0.95, 'walk', 0.66], [3, 0.95, 'lead', 0.62]] : [[0, 1.2, 'root', 0.72], [2, 1.2, 'fifth', 0.68]]
    case 'tango': {
      if (n !== 4) return [[0, 0.7, 'root', 0.74], ...Array.from({ length: n - 1 }, (_, i): Fig[number] => [i + 1, 0.6, 'tone', 0.6])]
      const x = r()
      if (x < 0.55) return [[0, 0.6, 'root', 0.78], [1, 0.5, 'fifth', 0.6], [2, 0.6, 'root', 0.72], [3, 0.5, changes ? 'lead' : 'fifth', 0.62]]
      if (x < 0.8) return [[0, 1.3, 'root', 0.78], [1.5, 0.45, 'fifth', 0.66], [2, 0.8, 'root', 0.66], [3, 0.8, 'lead', 0.62]]
      return [[0, 0.45, 'root', 0.76], [0.5, 1.1, 'fifth', 0.76], [2, 0.6, 'root', 0.66], [3, 0.6, 'lead', 0.62]]
    }
  }
  void bpm
  return walkAll
}

const LO = 28 // the open E
const HI = 53

interface Beam { cost: number; midi: number; dir: number; slot: number; prev: Beam | null }

export function playBass(t: Timeline, r: Rand, closing: Span | null, figureOf = figure): BassNote[] {
  const { spans } = t
  const slots: Slot[] = []
  let hint = 0
  for (const u of t.units) {
    if (u.bar.trade || (closing && u.p >= closing.p)) continue
    hint = spanAt(spans, u.p, hint)
    const f = figureOf(u, r, spans, hint)
    const own: Slot[] = []
    for (const [at, len, job, vel, chance, raw] of f) {
      if (chance !== undefined && chance < 1 && r() > chance) continue
      const p = u.p + at
      own.push({ p, len, job, vel, raw: !!raw, span: spanAt(spans, p, hint), bar: u.bar })
    }
    // every chord gets its bass note where it starts, except where the groove played it early
    for (let k = hint; k < spans.length && spans[k].p < u.p + u.n - 1e-6; k++) {
      const c = spans[k]
      if (c.p < u.p - 1e-6) continue
      const i = own.findIndex((x) => Math.abs(x.p - c.p) < 0.01)
      const tumbao = (u.bar.groove === 'montuno' || u.bar.groove === 'latin') && c.p === u.p && f[0]?.[0] > 0
      if (i >= 0) {
        if (own[i].job !== 'walk') own[i].job = 'root'
      } else if (!tumbao || !slots.length || k === 0) own.push({ p: c.p, len: Math.min(c.len, 1) * 0.92, job: 'root', vel: 0.66, span: k, bar: u.bar })
    }
    own.sort((a, b) => a.p - b.p)
    for (const s of own) slots.push(s)
  }
  if (closing) slots.push({ p: closing.p, len: 4, job: 'root', vel: 0.7, span: spans.length, bar: t.bars[t.bars.length - 1] })
  const all = closing ? [...spans, closing] : spans
  const sounding = slots.filter((s) => all[s.span].root >= 0)
  // lengths never run into the next note
  for (let i = 0; i + 1 < sounding.length; i++) sounding[i].len = Math.max(0.12, Math.min(sounding[i].len, sounding[i + 1].p - sounding[i].p - 0.02))

  // group walked notes into one-chord pieces to compare with real lines
  for (let i = 0; i < sounding.length; ) {
    const s = sounding[i]
    if (s.job !== 'walk') {
      i++
      continue
    }
    let j = i + 1
    while (j < sounding.length && sounding[j].job === 'walk' && sounding[j].span === s.span && sounding[j].bar === s.bar && Math.abs(sounding[j].p - sounding[j - 1].p - 1) < 0.01) j++
    const [c, n, len] = [all[s.span], sounding[j], j - i]
    if (n && len > 1) {
      const next = all[n.span]
      const key = `${c.h.cls}${len}${s.p - c.p > 0.01 ? 'c' : ''}>${n.span === s.span ? 'x' : (next.root - c.root + 12) % 12}`
      const piece = { first: i, len, key }
      for (let k = i; k < j; k++) sounding[k].piece = piece
    }
    i = j
  }

  const WIDTH = 18
  let beams: Beam[] = [{ cost: 0, midi: 0, dir: 0, slot: -1, prev: null }]
  for (let i = 0; i < sounding.length; i++) {
    const s = sounding[i]
    const c = all[s.span]
    const nextSlot = sounding[i + 1]
    const nextSpan = s.job === 'next' ? all[Math.min(all.length - 1, s.span + 1)] : null
    const target = nextSlot ? (nextSlot.job === 'root' || nextSlot.job === 'walk' || nextSlot.span !== s.span ? all[nextSlot.span].bass : -1) : -1
    const first = Math.abs(s.p - c.p) < 0.01
    const lastOf = !!nextSlot && nextSlot.span !== s.span
    const from = Math.round(s.p - c.p)
    const table = (WALK_TONES[c.h.cls] ?? WALK_TONES.D)[first ? 0 : lastOf ? 3 : from % 2 ? 1 : 2]
    const scale = c.h.scale
    const tones = [c.h.tones.third ?? c.h.tones.sus ?? 4, c.h.tones.fifth, c.h.tones.seventh ?? 9]
    const done = sounding[i - 1]?.piece && sounding[i - 1].piece !== s.piece ? sounding[i - 1].piece! : null
    const cands: { midi: number; cost: number }[] = []
    for (let m = LO; m <= HI; m++) {
      const rel = (m - c.root + 120) % 12
      const pc = m % 12
      let cost = (RANGE[m - 24] - RANGE_MIN) * 0.55
      if (s.job === 'root' || (c.slash && first)) {
        if (pc !== c.bass) continue
      } else if (s.job === 'next') {
        if (pc !== nextSpan!.bass) continue
      } else if (s.job === 'fifth') {
        if (rel === c.h.tones.fifth) cost += 0
        else if (pc === c.bass) cost += 1.4
        else continue
      } else if (s.job === 'tone') {
        const k = tones.indexOf(rel)
        if (k < 0 && pc !== c.bass) continue
        cost += k < 0 ? 0.7 : [0.25, 0.1, 0.5][k]
      } else if (s.job === 'lead') {
        if (target < 0) {
          if (!tones.includes(rel) && pc !== c.bass) continue
        } else {
          const d = (pc - target + 12) % 12
          const inScale = scale.includes(rel)
          if (d === 11) cost += inScale ? 0 : 0.35
          else if (d === 1) cost += inScale ? 0.1 : 0.4
          else if ((d === 2 || d === 10) && inScale) cost += 0.25
          else if (d === 7) cost += inScale ? 0.5 : 1.4
          else continue
        }
      } else if (s.job === 'walk') {
        // recordings start one chord in four away from its root; a play-along spells the harmony out a little more
        if (first) {
          if (pc !== c.bass) cost += rel === tones[0] || rel === tones[1] ? 2.6 : 9
        } else {
          cost += logp(table, rel) * 0.75
          if (!scale.includes(rel)) {
            const d = target >= 0 && lastOf ? (pc - target + 12) % 12 : 5
            cost += d === 1 || d === 11 ? 0.2 : 4.5
          }
        }
      }
      cands.push({ midi: m, cost: cost + r() * 1.2 })
    }
    cands.sort((a, b) => a.cost - b.cost)
    if (cands.length > 12) cands.length = 12
    // the best few ways to reach every note, cheapest first
    const kept: Beam[] = []
    const keep = (cost: number, midi: number, dir: number, prev: Beam) => {
      if (kept.length === WIDTH && cost >= kept[WIDTH - 1].cost) return
      let at = kept.length
      let same = 0
      let last = -1
      for (let k = kept.length - 1; k >= 0; k--) {
        if (kept[k].cost > cost) at = k
        if (kept[k].midi === midi) {
          same++
          if (last < 0) last = k
        }
      }
      if (same >= 3) {
        if (last < at) return
        kept.splice(last, 1)
      } else if (kept.length === WIDTH) kept.pop()
      kept.splice(at, 0, { cost, midi, dir, slot: i, prev })
    }
    for (const b of beams) {
      if (s.job === 'same' && b.midi) {
        keep(b.cost, b.midi, 0, b)
        continue
      }
      // nothing takes more than this off a note
      if (kept.length === WIDTH && b.cost - 5 > kept[WIDTH - 1].cost) break
      // a finished chord: does it read like a line someone has played?
      let known: Map<string, number> | undefined
      let read = ''
      let low = 0
      if (done && (known = lines.get(done.key))) {
        const notes: number[] = []
        for (let k = 0, q: Beam | null = b; k < done.len && q; k++, q = q.prev) notes.unshift(q.midi)
        low = notes[0] - ((notes[0] - all[sounding[done.first].span].root + 120) % 12)
        read = notes.map((m) => m - low).join(' ') + ' '
      }
      const before = b.prev?.midi ?? 0
      const barAgo = b.prev?.prev?.prev?.midi ?? 0
      // steps only add to the cost, and a line somebody played takes less than 5 off it
      const off = known ? 5 : 0.2
      for (const x of cands) {
        let cost = b.cost + x.cost
        if (kept.length === WIDTH && cost - off > kept[WIDTH - 1].cost) break
        if (b.midi) {
          const d = x.midi - b.midi
          if (s.job === 'octave') {
            if (d % 12) continue
            cost += d === 12 ? 0 : d === -12 ? 0.4 : 3
          } else {
            const prev = sounding[i - 1]
            const walking = s.job === 'walk' || prev.job === 'walk' || s.job === 'lead' || prev.job === 'lead'
            if (Math.abs(d) > 12) cost += 6
            else if (walking) cost += (first ? INTO : STEP)[d + 12] * 0.62 + EVEN(Math.abs(d)) + (Math.abs(d) > 7 && Math.abs(d) < 12 ? 0.9 : 0)
            else cost += Math.abs(d) * 0.1 + (Math.abs(d) > 9 ? 1.2 : 0) + (d === 0 && s.job !== 'root' ? 0.6 : 0)
            if (s.job === 'walk') {
              const dir = Math.sign(d)
              if (dir && b.dir) cost += -Math.log(dir === b.dir ? 1 - WALK_TURN : WALK_TURN)
              // two leaps in a row the same way
              if (Math.abs(d) > 4 && before && Math.abs(b.midi - before) > 4 && dir === b.dir) cost += 1.6
              if (d === 0) cost += 0.9
              // back and forth between two notes
              if (before === x.midi) cost += 0.7
              // the same note on this beat as a bar ago
              if (barAgo === x.midi && !first) cost += 0.5
            }
          }
        }
        if (known) {
          const n = known.get(read + (x.midi - low))
          if (n) cost -= 0.7 + 0.45 * Math.log(n)
        }
        keep(cost, x.midi, b.midi && x.midi !== b.midi ? Math.sign(x.midi - b.midi) : b.dir, b)
      }
    }
    if (kept.length) beams = kept
  }
  const midi: number[] = Array(sounding.length).fill(0)
  for (let b: Beam | null = beams[0]; b; b = b.prev) if (b.slot >= 0) midi[b.slot] = b.midi

  const out: BassNote[] = []
  for (let i = 0; i < sounding.length; i++) {
    const s = sounding[i]
    if (!midi[i]) continue
    const e = s.bar.energy
    const vel = Math.max(0.2, Math.min(0.95, s.vel + (e - 0.5) * 0.22 + bell(r) * 0.05))
    const note: BassNote = { p: s.p, len: s.len, midi: midi[i], vel, bar: s.bar, raw: s.raw }
    out.push(note)
    // the skipped note between two walked beats, more of them at medium tempos and when it heats up
    const bpm = bpmOf(s.bar)
    const n = sounding[i + 1]
    if (s.job === 'walk' && n && midi[i + 1] && Math.abs(n.p - s.p - 1) < 0.01) {
      const chance = Math.max(0.015, 0.12 - Math.max(0, bpm - 110) * 0.0007) * (0.4 + 1.1 * e)
      if (r() < chance) {
        note.len = 0.5
        out.push({ p: s.p + 0.5, len: 0.34, midi: r() < 0.55 ? midi[i] : midi[i + 1], vel: vel * 0.62, bar: s.bar, ghost: true })
      }
    }
  }
  return out
}
