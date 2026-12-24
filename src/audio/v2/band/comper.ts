// The chords: piano, guitar, keys, vibes or organ. First the rhythm (a motif, its answer, some air),
// then the grips, led so the top voice makes a tune, then the hands.
import { guitarGrips, leadVoices, mod, pianoGrips, type Color, type Harm } from './harmony'
import { chordAt, choosePart, frac, levelOf, line, sameChord, steps, when, type Comping, type Note, type Run } from './play'
import type { Groove, Hands } from './parts'
import type { Rng } from './rng'

export interface Strike {
  i: number
  beat: number
  /** beats it lasts; null: to the next strike */
  len: number | null
  vel: number
  /** how the hand plays it */
  how: 'chord' | 'strum' | 'up' | 'chop' | 'roll' | 'low' | number
  token?: string
  harm: Harm | null
}

type Cell = [beat: number, len: number][]
/** one-bar comping rhythms in swung eighths, and how busy they are is how many strikes they have */
const FOUR: [Cell, number][] = [
  [[[0, 1.3], [1.5, 0.45]], 3], // the Charleston
  [[[1.5, 0.45]], 2.2],
  [[[1.5, 1.8]], 2],
  [[[0.5, 0.45], [2, 1.2]], 1.6],
  [[[1.5, 0.45], [3.5, 0.5]], 2.6],
  [[[3.5, 1.4]], 1.4],
  [[[0, 2.8]], 1.6],
  [[[2.5, 1]], 1.7],
  [[[1, 0.4], [2.5, 1]], 1.8],
  [[[0, 0.45], [2.5, 0.9]], 1.6],
  [[[1.5, 0.45], [2.5, 0.8]], 1.3],
  [[[0, 0.45], [1.5, 0.45], [3, 0.6]], 1.2],
  [[[0.5, 0.45], [1.5, 0.45], [3.5, 0.5]], 0.9],
  [[[1, 0.35], [3, 0.35]], 0.7],
  [[[0.5, 0.4], [2, 0.4], [3.5, 0.5]], 1],
  [[[2, 0.4], [3.5, 0.5]], 1.2],
  [[], 0.7],
]
const THREE: [Cell, number][] = [
  [[[0, 1.2], [1.5, 0.9]], 2.4],
  [[[1.5, 1]], 2.2],
  [[[1, 1.6]], 2],
  [[[0, 2.5]], 1.6],
  [[[1, 0.4], [2, 0.6]], 1.4],
  [[[0, 0.45], [1.5, 0.45], [2.5, 0.45]], 0.9],
  [[[0.5, 0.45], [2, 0.7]], 1.2],
  [[[2.5, 0.8]], 0.9],
  [[], 0.6],
]
const OPEN: [Cell, number][] = [
  [[[0, 3.6]], 2.4],
  [[[0, 1.4], [1.5, 2.2]], 2.2],
  [[[1.5, 2.3]], 1.8],
  [[[0, 2.4], [2.5, 1.3]], 1.8],
  [[[0.5, 1.8], [2.5, 1.2]], 1],
  [[[0, 1.4], [1.5, 1.4], [3, 0.9]], 1.2],
  [[[2, 1.8]], 0.7],
  [[[0, 0.9], [1.5, 0.9], [2.5, 1], [3.5, 1]], 0.5],
]

const count = (c: Cell) => c.length

/** a phrase of up to four bars: a motif, its echo, something else, a breath */
function phrase(cells: [Cell, number][], n: number, want: number, rng: Rng): Cell[] {
  const draw = (target: number, not?: Cell) =>
    rng.weigh(cells.filter(([c]) => c !== not).map(([c, w]) => [c, w * Math.exp(-1.1 * Math.abs(count(c) - target))] as [Cell, number]))
  const a = draw(want)
  const b = draw(want, a)
  const c = draw(want + 0.4, b)
  const rest = draw(Math.max(0, want - 1.1))
  const plan = rng.weigh([[[a, b, a, c], 3], [[a, a, b, rest], 2.2], [[a, rest, b, c], 1.6], [[rest, a, b, a], 1.2], [[a, b, rest, c], 1.3]] as [Cell[], number][])
  return plan.slice(0, n)
}

function improvised(run: Run, rng: Rng, kind: 'swing' | 'ballad' | 'open', comping: Comping): Strike[] {
  const out: Strike[] = []
  const spans = run.spans
  let k = 0
  while (k < spans.length) {
    // phrases follow the form: up to the end of the group of four
    let n = 1
    while (k + n < spans.length && n < 4 && !spans[k + n - 1].four && spans[k + n].beats === spans[k].beats) n++
    const e = spans[k].energy
    const fast = Math.max(0, (60 / spans[k].spb - 190) / 90)
    const want = (comping === 'sparse' ? 0.7 : comping === 'busy' ? 2.5 : 1.1 + 1.25 * Math.max(0, e - 0.35) * 2) - fast * 0.5
    const cells = spans[k].beats === 3 ? THREE : kind === 'open' ? OPEN : FOUR
    const cellsOf = phrase(cells, n, want, rng)
    for (let j = 0; j < n; j++) {
      const i = k + j
      const s = spans[i]
      const last = out[out.length - 1]
      const pushed = !!last && last.i === i - 1 && last.beat >= spans[i - 1].beats - 0.6
      let cell = cellsOf[j] ?? []
      if (kind === 'ballad') cell = balladCell(run, i, rng, e, comping)
      // an early chord already said this downbeat
      if (pushed) cell = cell.filter(([b]) => b >= 1)
      if (s.opening && !cell.some(([b]) => b < 0.01)) cell = [[0, 1.4], ...cell.filter(([b]) => b >= 1.5)]
      const hits: [number, number][] = cell.filter(([b]) => b < s.beats - 0.3).map(([b, l]) => [b, Math.min(l, s.beats + 1 - b)])
      // no chord goes by unheard for long
      for (const c of s.chords) {
        if (!c.harm || c.held || c.end - c.start < 1.5) continue
        const heard = hits.some(([b]) => b >= c.start - 0.55 && b < c.end - 0.55) || (c.start < 0.1 && pushed)
        if (!heard && !rng.chance(comping === 'sparse' ? 0.4 : 0.14)) {
          const at = rng.weigh([[c.start, 1.4], [c.start + 0.5, 1], [c.start + 1.5, c.end - c.start > 2.5 ? 1.2 : 0]] as [number, number][])
          hits.push([at, kind === 'swing' ? rng.pick([0.45, 1.2]) : 1.4])
        }
      }
      hits.sort((a, b) => a[0] - b[0])
      const tune = 0.5 + 0.42 * e
      for (const [b, l] of hits) {
        const off = frac(b) > 0.3
        out.push({ i, beat: b, len: l, vel: tune * (off ? 1.04 : 0.95) * (l < 0.6 ? 1.05 : 0.96) * rng.range(0.9, 1.08), how: kind === 'ballad' && l > 1.5 && rng.chance(0.4) ? 'roll' : 'chord', harm: null })
      }
    }
    k += n
  }
  return out
}

/** ballads: the chord on the beat, held, with a soft answer inside it */
function balladCell(run: Run, i: number, rng: Rng, energy: number, comping: Comping): Cell {
  const s = run.spans[i]
  const out: Cell = []
  for (const c of s.chords) {
    if (!c.harm) continue
    const len = c.end - c.start
    out.push([c.start, len * 0.97])
    const more = comping === 'busy' ? 0.85 : comping === 'sparse' ? 0.1 : 0.25 + energy * 0.6
    if (len >= 3 && rng.chance(more)) {
      const at = rng.weigh([[1.5, 2], [2, 1.4], [2.5, 1.6]] as [number, number][])
      out[out.length - 1][1] = at * 0.98
      out.push([c.start + at, len - at])
    } else if (len === 2 && rng.chance(more * 0.45)) {
      out[out.length - 1][1] = 1.45
      out.push([c.start + 1.5, 0.5])
    }
  }
  return out
}

const KIND: Record<string, { len: number | null; vel: number; how: Strike['how'] }> = {
  s: { len: 0.4, vel: 0.8, how: 'chord' }, S: { len: 0.45, vel: 1, how: 'chord' },
  m: { len: 0.9, vel: 0.8, how: 'chord' }, M: { len: 0.95, vel: 1, how: 'chord' },
  l: { len: null, vel: 0.82, how: 'chord' }, L: { len: null, vel: 0.98, how: 'chord' },
  X: { len: 0.22, vel: 0.98, how: 'chop' }, u: { len: 0.3, vel: 0.5, how: 'up' }, d: { len: null, vel: 0.86, how: 'strum' },
  B: { len: null, vel: 0.8, how: 'low' }, F: { len: null, vel: 0.74, how: 'low' }, O: { len: null, vel: 0.78, how: 'low' },
}

/** how far ahead an offbeat chord leans (beats): it plays the harmony it leads into */
const push = (g: Groove, beat: number) => (g.square || frac(beat) <= 0.3 ? 0 : frac(beat) > 0.7 ? 0.25 : 0.5)

function written(run: Run, rng: Rng, comping: Comping, inst: string): Strike[] {
  const g = run.groove
  const out: Strike[] = []
  let part: Hands | undefined
  const shift = comping === 'sparse' ? -1 : comping === 'busy' ? 1 : 0
  run.spans.forEach((s, i) => {
    const three = s.beats === 3 && Array.isArray(g.comp3)
    const levels = three ? g.comp3 : g.comp
    if (!Array.isArray(levels)) return
    if (s.into === 0 || !part || i === 0 || three !== (run.spans[i - 1]?.beats === 3)) part = choosePart(levels, levelOf(s.energy) + shift, rng, part)
    const tune = 0.52 + 0.4 * s.energy
    const beats = three ? 3 : 4
    // the bass player has the low notes; only a guitar or an unbusy piano doubles them
    const low = part.low && (inst === 'guitar' || inst === 'piano') ? steps(line(part.low, s.odd), beats, s) : []
    // the thumb's fifth gives way to the root of a chord that starts there
    for (const x of low) if (x.ch === 'F' && s.chords.some((c) => c.harm && !c.held && Math.abs(c.start - x.beat) < 0.3)) x.ch = 'B'
    const hand = steps(line(part.hand, s.odd), beats, s)
    const lands = (x: { beat: number; ch: string }) => x.beat + (/\d/.test(x.ch) ? 0 : push(g, x.beat))
    const heard = (c: { start: number; end: number }) =>
      hand.some((x) => lands(x) >= c.start - 0.05 && lands(x) < c.end - 0.05)
      || (c.start < 0.1 && out.some((x) => x.i === i - 1 && x.how !== 'low' && typeof x.how !== 'number' && x.beat + push(g, x.beat) >= run.spans[i - 1].beats - 0.05))
    for (const c of s.chords) if (c.harm && (!c.held || s.opening) && !heard(c)) hand.push({ beat: c.start, ch: inst === 'guitar' ? 'm' : 'l' })
    if (s.opening && !hand.some((x) => x.beat < 0.6) && !low.length) hand.push({ beat: 0, ch: 'm' })
    for (const x of [...low, ...hand]) {
      if (/\d/.test(x.ch)) {
        out.push({ i, beat: x.beat, len: null, vel: tune * 0.72 * rng.range(0.92, 1.06), how: Number(x.ch) - 1, harm: null })
        continue
      }
      const k = KIND[x.ch]
      if (!k) continue
      // an offbeat stab may stay home when the band is told to leave room
      if (comping === 'sparse' && k.how === 'chord' && frac(x.beat) > 0.1 && rng.chance(0.35)) continue
      out.push({ i, beat: x.beat, len: k.len, vel: tune * k.vel * rng.range(0.94, 1.05), how: k.how, token: x.ch, harm: null })
    }
    // the root moves with a chord that changes between the thumb's notes
    if (low.length) for (const c of s.chords) if (c.harm && !c.held && !low.some((x) => Math.abs(x.beat - c.start) < 0.6)) out.push({ i, beat: c.start, len: null, vel: tune * 0.78, how: 'low', token: 'B', harm: null })
  })
  return out.sort((a, b) => a.i - b.i || a.beat - b.beat)
}

/** the piano's guajeo: octaves and inner voices weaving around the clave, two bars at a time */
function montuno(run: Run, rng: Rng, comping: Comping, lo: number, hi: number, color: Color): { strikes: Strike[]; notes: Note[] } {
  const g = run.groove
  const notes: Note[] = []
  const strikes: Strike[] = []
  // the two-side sits on the beat, the three-side runs off it
  const full: [number[], number[]] = [[0, 1, 1.5, 2.5, 3.5], [0.5, 1.5, 2.5, 3.5]]
  const airy: [number[], number[]] = [[0, 1, 1.5, 2.5], [0.5, 1.5, 3.5]]
  const dense: [number[], number[]] = [[0, 1, 1.5, 2.5, 3, 3.5], [0.5, 1, 1.5, 2.5, 3.5]]
  let top = 72, older = 0
  run.spans.forEach((s, i) => {
    const lvl = comping === 'sparse' ? airy : comping === 'busy' ? dense : s.energy < 0.5 ? airy : s.energy > 0.8 ? dense : full
    let beats = lvl[s.odd].filter((b) => b < s.beats - 0.1)
    if (s.opening && s.odd) beats = [0, ...beats]
    beats.forEach((b, k) => {
      const h = chordAt(run, i, frac(b) > 0.3 ? b + 0.5 : b)
      if (!h) return
      strikes.push({ i, beat: b, len: 0.45, vel: 0.7, how: 'chord', harm: h })
      const t = when(g, s, b) + (g.late?.comp ?? 0) / 1000
      const dur = s.spb * (b === 0 ? 0.8 : 0.44)
      const v = (0.5 + 0.38 * s.energy) * (frac(b) > 0.3 ? 1 : 0.92)
      const voices = pianoGrips(h, color, 53, 72)[0]?.notes ?? []
      // the outer line moves by step through chord tones; the inner voices answer it
      const line = h.tones.filter((x) => x !== 0 || h.triad).concat(h.scale.includes(9) && !h.triad ? [9] : [])
      const near = Array.from({ length: 15 }, (_, d) => 65 + d).filter((m) => line.includes(mod(m - h.root)))
      const outer = k % 2 === 0
      if (outer) {
        const pick = near.map((m) => ({ m, c: Math.abs(Math.abs(m - top) - 2) + (m === top ? 4 : 0) + (m === older ? 1.2 : 0) + Math.abs(m - 72) * 0.3 + rng.next() * 1.2 })).sort((x, y) => x.c - y.c)[0]
        older = top
        if (pick) top = pick.m
        for (const m of [top, top - 12, ...(s.energy > 0.7 ? [top + 12] : [])]) if (m >= lo && m <= hi) notes.push({ time: t, dur, midi: m, vel: v * (m === top ? 1 : 0.85) })
      } else {
        const inner = voices.filter((m) => m < top - 1 && m > top - 12).slice(-3)
        for (const m of inner.length > 1 ? inner : voices.slice(0, 3)) notes.push({ time: t, dur, midi: m, vel: v * 0.8 })
      }
    })
  })
  return { strikes, notes }
}

export interface CompOptions {
  inst: string
  lo: number
  hi: number
  comping: Comping
  rich: boolean
}

export function playChords(run: Run, rng: Rng, o: CompOptions, startGrip: number[] | null): { notes: Note[]; strikes: Strike[]; grip: number[] | null } {
  const g = run.groove
  const guitar = o.inst === 'guitar'
  const color: Color = g.color === 'jazz' ? (o.rich ? 'rich' : 'jazz') : o.rich ? 'jazz' : 'plain'
  const three = run.spans.filter((s) => s.beats === 3).length > run.spans.length / 2
  const comp = three && g.comp3 ? g.comp3 : g.comp
  let strikes: Strike[]
  if (o.comping === 'long') {
    strikes = []
    run.spans.forEach((s, i) => s.chords.forEach((c) => {
      if (c.harm && (!c.held || (s.opening && c.start < 0.01))) strikes.push({ i, beat: c.start, len: null, vel: 0.5 + 0.35 * s.energy, how: 'chord', harm: c.harm })
    }))
  } else if (comp === 'montuno' && !guitar && o.inst !== 'organ') {
    const m = montuno(run, rng, o.comping, o.lo, o.hi, color)
    return { ...m, grip: null }
  } else if (comp === 'swing' || comp === 'ballad' || comp === 'open' || comp === 'montuno') strikes = improvised(run, rng, comp === 'montuno' ? 'swing' : comp, o.comping)
  else strikes = written(run, rng, o.comping, o.inst)

  // each strike hears the chord it leads into
  for (const s of strikes) {
    if (s.harm) continue
    const f = frac(s.beat)
    const early = !(g.square && Array.isArray(comp)) && f > 0.3 && s.how !== 'low' && (typeof s.how !== 'number') ? (f > 0.7 ? 0.25 : 0.5) : 0
    s.harm = chordAt(run, s.i, s.beat + early)
  }
  strikes = strikes.filter((s) => s.harm)

  // grips: a new one for each chord, and a fresh one when a chord stays around
  const slots: { harm: Harm; i: number; uses: number }[] = []
  const slotOf = strikes.map((s) => {
    const last = slots[slots.length - 1]
    if (s.how === 'low') return -1
    const still = last && sameChord(last.harm, s.harm)
    const patient = typeof s.how === 'number' || Array.isArray(comp) ? run.spans[s.i].beats === 4 ? 2 : 4 : 1
    if (still && (s.i - last.i < patient && (last.uses < 2 || Array.isArray(comp) || rng.chance(0.4)))) {
      last.uses++
      return slots.length - 1
    }
    slots.push({ harm: s.harm!, i: s.i, uses: 1 })
    return slots.length - 1
  })
  const range = guitar ? [40, 76] : o.inst === 'vibes' ? [53, 82] : o.inst === 'organ' ? [50, 77] : o.inst === 'epiano' ? [50, 77] : [50, 79]
  // while the thumb has the bass, the fingers keep to the upper strings
  const fingers = guitar && !g.strum && strikes.some((x) => x.how === 'low')
  const upper = (gs: ReturnType<typeof guitarGrips>) => {
    const high = gs.filter((x) => x.notes[0] >= 52 && x.notes.length > 2)
    return high.length > 2 ? high : [...high, ...gs.filter((x) => x.notes.length > 3).map((x) => ({ ...x, notes: x.notes.slice(-3) }))].concat(high.length ? [] : gs)
  }
  const grips = slots.map((x) => (guitar ? (fingers ? upper : (y: ReturnType<typeof guitarGrips>) => y)(guitarGrips(x.harm, color, !!g.strum)) : pianoGrips(x.harm, color, Math.max(o.lo, range[0]), Math.min(o.hi, range[1]), comp === 'ballad' || comp === 'open')))
  const phase = rng.range(0, 6)
  const middle = guitar ? (g.strum ? 63 : 65) : o.inst === 'organ' ? 66 : 68
  const led = leadVoices(grips, rng, {
    top: (k) => middle + 3 * Math.sin(phase + slots[k].i * 0.55) + (run.spans[slots[k].i].energy - 0.5) * 9,
    restless: Array.isArray(comp) ? 0.4 : 1.4,
    start: startGrip,
  })

  // the hands
  const notes: Note[] = []
  const late = (g.late?.comp ?? 0) / 1000
  strikes.forEach((s, k) => {
    const span = run.spans[s.i]
    const h = s.harm!
    const t = when(g, span, s.beat) + late + rng.bell(0.005)
    let peer: Strike | null = null
    for (let j = k + 1; j < strikes.length && !peer; j++) {
      const x = strikes[j]
      if ((s.how === 'low') !== (x.how === 'low')) continue
      // single voices ring on under the others until the hand moves
      if (typeof s.how === 'number' && typeof x.how === 'number' && slotOf[j] === slotOf[k] && x.how !== s.how) continue
      peer = x
    }
    const limit = peer ? when(g, run.spans[peer.i], peer.beat) : span.at(span.beats)
    let end = s.len === null ? limit - 0.02 : when(g, span, s.beat) + s.len * span.spb
    // hold no chord over a change, and leave the next strike room
    const change = nextChange(run, s, h)
    end = Math.min(end, change + 0.03, Math.max(limit, t + 0.09))
    if (s.len === null) end = Math.min(end, t + (s.how === 'strum' ? span.spb * 1.15 : 6))
    const dur = Math.max(0.07, end - t)
    if (s.how === 'low') {
      let m = 36 + mod((s.token === 'F' && !h.slash ? h.root + h.fifth : h.bass) - 36)
      if (guitar) {
        m = 40 + mod((s.token === 'F' && !h.slash ? h.root + h.fifth : h.bass) - 40)
        notes.push({ time: t, dur: Math.min(dur, span.spb * 1.9), midi: m, vel: s.vel * 0.82, pick: !!g.strum })
        return
      }
      notes.push({ time: t, dur, midi: m, vel: s.vel * 0.66 })
      if (s.token === 'O') notes.push({ time: t, dur, midi: m + 12, vel: s.vel * 0.56 })
      return
    }
    const grip = led[slotOf[k]]
    if (typeof s.how === 'number') {
      // one voice of the grip, left ringing under the others
      const up = [...grip]
      while (up.length < 6) up.push(up[up.length - grip.length] + 12)
      const m = up[Math.min(s.how, up.length - 1)]
      const ring = Math.min(change, t + span.spb * 2.2) - t
      if (m <= o.hi) notes.push({ time: t, dur: Math.max(0.1, ring), midi: m, vel: s.vel })
      return
    }
    let voices = grip
    if (s.how === 'up') voices = grip.slice(-3).reverse()
    if (s.how === 'strum' || s.how === 'chop') voices = grip.slice(guitar && g.strum && grip.length > 4 ? 1 : 0)
    const spread = guitar ? (s.how === 'chop' ? 0.004 : s.how === 'up' ? 0.007 : 0.006 + 0.012 * (1 - s.vel)) : s.how === 'roll' ? 0.028 : 0.0025
    voices.forEach((m, j) => {
      const top = m === grip[grip.length - 1]
      const v = s.vel * (top ? 1.06 : 0.86 + rng.next() * 0.07)
      notes.push({ time: t + j * spread + (guitar || s.how === 'roll' ? 0 : rng.next() * 0.006), dur: Math.max(0.06, dur - j * spread), midi: m, vel: Math.min(1, v), pick: guitar && (!!g.strum || s.how === 'chop') })
    })
    // a full band gets the top note doubled on its accents
    if (!guitar && o.inst === 'piano' && span.energy > 0.78 && g.color === 'jazz' && comp === 'swing' && grip[grip.length - 1] + 12 <= o.hi && rng.chance(0.35)) notes.push({ time: t, dur, midi: grip[grip.length - 1] + 12, vel: s.vel * 0.8 })
  })
  return { notes, strikes, grip: led.length ? led[led.length - 1] : startGrip }
}

/** seconds at which the chord a strike plays gives way to another */
function nextChange(run: Run, s: Strike, h: Harm): number {
  for (let i = s.i; i < run.spans.length && i < s.i + 12; i++)
    for (const c of run.spans[i].chords) {
      if (i === s.i && c.start <= s.beat + 0.55) continue
      if (!sameChord(c.harm, h)) return run.spans[i].at(c.start)
    }
  const last = run.spans[Math.min(run.spans.length - 1, s.i + 11)]
  return last.at(last.beats)
}

/** strings or organ behind the band: long tones, moving as little as they can */
export function playPad(run: Run, rng: Rng, o: CompOptions, startGrip: number[] | null): { notes: Note[]; grip: number[] | null } {
  const slots: { harm: Harm; from: number; to: number; energy: number }[] = []
  run.spans.forEach((s) => s.chords.forEach((c) => {
    const last = slots[slots.length - 1]
    const from = s.at(c.start), to = s.at(c.end)
    if (!c.harm) return
    if (last && sameChord(last.harm, c.harm) && from - last.to < 0.05 && to - last.from < 7) last.to = to
    else slots.push({ harm: c.harm, from, to, energy: s.energy })
  }))
  const color: Color = run.groove.color === 'jazz' ? 'jazz' : 'plain'
  const led = leadVoices(slots.map((x) => pianoGrips(x.harm, color, Math.max(o.lo, 52), Math.min(o.hi, 79), true)), rng, {
    top: (k) => 70 + slots[k].energy * 5,
    restless: 0.2,
    start: startGrip,
  })
  const notes: Note[] = []
  slots.forEach((x, k) => {
    // a common tone stays down
    for (const m of led[k]) {
      const tied = notes.findLast((n) => n.midi === m && Math.abs(n.time + n.dur - x.from) < 0.12)
      if (tied && tied.dur < 8) tied.dur = x.to - tied.time + 0.05
      else notes.push({ time: x.from + rng.next() * 0.012, dur: x.to - x.from + 0.05, midi: m, vel: 0.42 + 0.3 * x.energy })
    }
  })
  return { notes, grip: led.length ? led[led.length - 1] : startGrip }
}
