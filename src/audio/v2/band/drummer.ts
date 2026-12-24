// The drummer: keeps time, listens to the chords, marks the form, and takes the solo when trading.
import type { Drum } from '../../drums'
import type { Strike } from './comper'
import type { DrumPart } from './parts'
import type { Span } from './plan'
import { choosePart, frac, levelOf, line, steps, when, type Hit, type Run } from './play'
import type { Rng } from './rng'

const TOMS: Record<string, { drum: Drum; tune: number }> = {
  tomHi: { drum: 'tom', tune: 7 }, tomMid: { drum: 'tom', tune: 3 }, tomLow: { drum: 'tom', tune: -1 }, surdo: { drum: 'tom', tune: -8 },
}
const voice = (name: string): { drum: Drum; tune?: number } => TOMS[name] ?? { drum: name as Drum }

/** fills over two beats, by grid: s snare, h m l toms, k kick, o open hat, r rim, b brush; lower rows play together */
type Fill = Record<string, string>
const STRAIGHT: { light: Fill[]; full: Fill[] } = {
  light: [{ snare: '......57' }, { snare: '....4.67' }, { snare: '...4..6.', hatOpen: '......5.' }, { tomHi: '....6.. .'.replace(/ /g, ''), tomLow: '......7.' }, { snare: '.....567' }],
  full: [
    { snare: '7.6.7788' }, { snare: '78......', tomHi: '..78....', tomMid: '....78..', tomLow: '......89' }, { snare: '7..7..8.', kick: '..6..6.7' },
    { snare: '7878....', tomHi: '....78..', tomLow: '......89' }, { tomHi: '7.7.....', tomLow: '....8.8.', snare: '.5.5.5.7' }, { snare: '56677889' }, { snare: '8..8....', tomLow: '......88', kick: '......8.' },
  ],
}
const TRIPLET: { light: Fill[]; full: Fill[] } = {
  light: [{ snare: '....46' }, { snare: '...4.6' }, { snare: '.....6', kick: '...5..' }, { snare: '..4..6' }, { tomHi: '...5..', tomLow: '.....6' }, { snare: '...345' }],
  full: [
    { snare: '7.67.6' }, { snare: '667...', tomLow: '...778' }, { snare: '6..6..', tomHi: '.6....', tomLow: '..6.78' }, { snare: '7.7...', tomHi: '...7..', tomLow: '.....8', kick: '....6.' },
    { snare: '456678' }, { snare: '.7..7.', kick: '7..7..' }, { tomHi: '67....', tomMid: '..67..', tomLow: '....78' },
  ],
}
const BRUSH: { light: Fill[]; full: Fill[] } = {
  light: [{ brushTap: '....46' }, { brushTap: '...4.6' }, { brushTap: '..4..5' }],
  full: [{ brushTap: '5.45.6' }, { brushTap: '445566' }, { brushTap: '...666' }],
}
const LATIN: { light: Fill[]; full: Fill[] } = {
  light: [{ rim: '....5.6.' }, { snare: '......5.' }, { tomHi: '....6.6.' }],
  full: [{ rim: '34455667' }, { tomHi: '7.77....', tomLow: '....7.78' }, { snare: '6..6..7.', tomHi: '...5.5..' }, { snare: '7.7.....', tomHi: '...77...', tomLow: '......88' }],
}
const FILLS = { straight: STRAIGHT, triplet: TRIPLET, brush: BRUSH, latin: LATIN }

/** one bar of solo, by grid; a trade strings four of them together */
const SOLO12: Fill[] = [
  { snare: '7.57..7.57..', kick: '...6.....6..', tomLow: '.....7.....7' },
  { snare: '7..6.67..6.6', tomHi: '..5.....5...', kick: '6.....6.....' },
  { tomHi: '76.......76.', tomLow: '...76.......', snare: '......76...8' },
  { snare: '.67.67.67.67', kick: '7..7..7..7..' },
  { snare: '8.....8..8..', kick: '..7..7.....7', tomLow: '....8.......' },
  { snare: '567567......', tomHi: '......567...', tomLow: '.........678' },
  { tomLow: '7..7.7......', tomHi: '......7..7.7', snare: '..5...5.5...', kick: '7.....7.....' },
  { snare: '7...7...7...', tomHi: '.6...6...6..', tomLow: '..6...6...6.', kick: '...7...7...7' },
]
const SOLO12_END: Fill[] = [
  { snare: '667788......', tomLow: '......778899', kick: '............' },
  { snare: '8.78.78.7...', tomLow: '.........788', kick: '...7.....7..' },
  { snare: '8..8..8.....', kick: '..7..7..7...', tomHi: '........7...', tomLow: '.........889' },
]
const SOLO16: Fill[] = [
  { snare: '7..7..7.7..7..7.', kick: '..6..6....6..6..' },
  { snare: '7.557.55........', tomHi: '........7.55....', tomLow: '............7.77' },
  { tomLow: '7..7..7.........', tomHi: '........7..7..7.', snare: '.4.4.4.4.4.4.4.4', kick: '7.......7.......' },
  { snare: '8...7.7.8...7.77', kick: '..7..... ..7.....'.replace(' ', '').slice(0, 16) },
  { snare: '78787878........', tomHi: '........7878....', tomLow: '............7878' },
  { snare: '7.77.77.........', tomLow: '........7.77.77.', kick: '....7.......7...' },
]
const SOLO16_END: Fill[] = [
  { snare: '7878787......... '.slice(0, 16), tomLow: '........7.7.7899', kick: '........7.7.....' },
  { snare: '8..8..8.8.8.....', kick: '..7..7.........7', tomLow: '............7889' },
  { snare: '4455667788998899' },
]

/** at a fast tempo hands play every other step of the grid, or the long and short of the triplet */
const thin = (rows: Fill): Fill =>
  Object.fromEntries(Object.entries(rows).map(([name, row]) => [name, [...row].map((c, i) => (row.length % 3 ? i % 2 : i % 3 === 1) ? '.' : c).join('')]))

export interface DrumOptions {
  /** let the drummer mark sections with a crash */
  crash: boolean
  fills: boolean
}

export function playDrums(run: Run, strikes: Strike[], rng: Rng, o: DrumOptions): Hit[] {
  const g = run.groove
  const hits: Hit[] = []
  const late: Partial<Record<Drum, number>> = { snare: g.late?.snare, rim: g.late?.snare, hat: g.late?.hat, brushTap: 0 }
  const add = (s: Span, beat: number, name: string, vel: number, dur?: number) => {
    if (vel < 0.03) return
    const v = voice(name)
    const t = when(g, s, beat) + (late[v.drum] ?? 0) / 1000 + rng.bell(v.drum === 'kick' || v.drum === 'ride' ? 0.0016 : 0.0024)
    hits.push({ time: t, drum: v.drum, vel: Math.min(1, vel * (1 + rng.bell(0.05))), ...(v.tune !== undefined && { tune: v.tune }), ...(dur !== undefined && { dur }) })
  }
  // what the chords do, for the snare and kick to talk with
  const heard = new Map<number, Strike[]>()
  for (const s of strikes) if (s.how === 'chord') heard.set(s.i, [...(heard.get(s.i) ?? []), s])

  let part: DrumPart | undefined
  let landing = false
  run.spans.forEach((s, i) => {
    const e = s.energy
    const loud = 0.6 + 0.42 * e
    const next = run.spans[i + 1] ?? run.after
    const ends = s.left === 0 && (!next || next.into === 0)
    // the shape of the form: a real fill into a new section, a nod at the end of four bars
    const grid = g.fills === 'none' ? null : FILLS[g.fills]
    let fill: { from: number; rows: Fill; gain: number; full: boolean } | null = null
    if (grid && o.fills && !s.stop && s.beats >= 2 && Number.isInteger(s.beats)) {
      const full = ends && rng.chance(e < 0.5 ? 0.35 : 0.8)
      const light = !full && s.four && rng.chance(0.18 + e * 0.35)
      if (full || light) {
        const rows = rng.pick(full && e > 0.5 ? grid.full : grid.light)
        fill = { from: s.beats - 2, rows: 60 / s.spb > (grid === TRIPLET ? 200 : 150) ? thin(rows) : rows, gain: loud * (full ? 1 : 0.8), full: full && e > 0.5 }
      }
    }
    const firstFill = fill ? Math.min(...Object.values(fill.rows).map((r) => (r.search(/[^.]/) < 0 ? 99 : (r.search(/[^.]/) / r.length) * 2))) + fill.from : 99

    const style = s.beats === 3 && g.drums3 ? g.drums3 : g.drums
    const top = s.into === 0 && s.role !== 'intro' && !s.stop
    if (style === 'ride') rideTime(run, i, rng, add, heard.get(i) ?? [], firstFill, landing)
    else if (style === 'brushes') brushTime(run, i, rng, add, firstFill)
    else {
      if (s.into === 0 || !part || i === 0 || (s.beats === 3) !== (run.spans[i - 1]?.beats === 3)) part = choosePart(style, levelOf(e), rng, part)
      const beats = s.beats === 3 && g.drums3 ? 3 : 4
      for (const [name, two] of Object.entries(part)) {
        const spacious = name === 'snare' || name === 'ghost' || name === 'rim' || name === 'hat' || name === 'hatOpen' || name === 'brushTap'
        for (const x of steps(line(two, s.odd), beats, s)) {
          const maybe = x.ch >= 'a' && x.ch <= 'i'
          if (maybe && !rng.chance(0.4)) continue
          if (spacious && fill?.full && x.beat >= firstFill - 0.01) continue
          const n = maybe ? x.ch.charCodeAt(0) - 96 : Number(x.ch)
          if (landing && x.beat < 0.01 && (name === 'hat' || name === 'ride')) continue
          add(s, x.beat, name, (n / 9) * loud * rng.range(0.93, 1.04))
        }
      }
    }
    if (landing && top && g.fills !== 'brush') {
      add(s, 0, g.crash && o.crash && e > 0.55 ? 'crash' : style === 'ride' || Array.isArray(style) ? 'ride' : 'brushTap', 0.6 * loud)
      add(s, 0, 'kick', 0.7 * loud)
    }
    landing = false
    if (fill) {
      for (const [name, row] of Object.entries(fill.rows))
        for (let k = 0; k < row.length; k++) {
          if (row[k] === '.') continue
          const beat = fill.from + (k / row.length) * 2
          add(s, beat, name, (Number(row[k]) / 9) * fill.gain * 0.92)
        }
      landing = ends
    }
  })
  return hits
}

type Add = (s: Span, beat: number, name: string, vel: number, dur?: number) => void

/** ride cymbal time, with the hi-hat on two and four and a conversation underneath */
function rideTime(run: Run, i: number, rng: Rng, add: Add, chords: Strike[], quietFrom: number, landing: boolean) {
  const s = run.spans[i]
  const bpm = 60 / s.spb
  const e = s.energy
  const loud = 0.58 + 0.44 * e
  const n = s.beats
  const three = n === 3
  // a soft head sits on the hi-hat or a gentle ride
  const hatTime = run.groove.bass === 'two' && s.role !== 'solo' && e < 0.5
  const skips = new Set<number>()
  const spice = Math.max(0, 1 - Math.max(0, bpm - 200) / 120)
  if (three) {
    if (rng.chance(0.85)) skips.add(1.5)
    if (rng.chance(0.14 + 0.25 * e)) skips.add(2.5)
    if (rng.chance(0.08 * e)) skips.add(0.5)
  } else {
    for (const b of [1.5, 3.5]) if (b < n && rng.chance(bpm > 250 ? 0.62 : 0.86)) skips.add(b)
    if (rng.chance(0.1 * e * spice)) skips.add(2.5)
    if (rng.chance(0.07 * e * spice)) skips.add(0.5)
  }
  for (let b = 0; b < n - 0.01; b++) {
    const back = three ? b === 1 : b % 2 === 1
    if (hatTime) {
      // the old way: open on one and three, closed on two and four
      add(s, b, back ? 'hat' : 'hatOpen', (back ? 0.62 : 0.42) * loud)
      if (back && b + 0.5 < n) add(s, b + 0.5, 'hat', 0.4 * loud)
    } else {
      if (!(landing && b === 0)) add(s, b, 'ride', (back ? 0.74 : 0.62) * loud * rng.range(0.92, 1.05))
      if (skips.has(b + 0.5)) add(s, b + 0.5, 'ride', 0.45 * loud * rng.range(0.85, 1.1))
      if (three ? b === 1 || (b === 2 && rng.chance(0.25)) : back) add(s, b, 'hatFoot', (three && b === 2 ? 0.4 : 0.62) * loud)
    }
    // the bass drum, felt more than heard
    if (bpm < 230 && (!three || b === 0) && rng.chance(0.85)) add(s, b, 'kick', (b === 0 ? 0.3 : 0.24) * (0.75 + 0.5 * e))
  }
  // answers: with the chords, or in the holes they leave
  const talk = Math.max(0, e - 0.3) * (three ? 0.8 : 1) * (0.45 + 0.55 * spice)
  const used = new Set<number>()
  for (const c of chords) {
    if (c.beat >= quietFrom - 0.2 || frac(c.beat) < 0.3) continue
    used.add(c.beat)
    if (rng.chance(0.16 + talk * 0.55)) add(s, c.beat, rng.chance(0.6) ? 'snare' : 'kick', (0.3 + 0.35 * e) * loud)
  }
  if (rng.chance(talk * 1.15)) {
    const spots = (three ? [0.5, 1.5, 2.5] : [0.5, 1.5, 2.5, 3.5]).filter((b) => b < quietFrom - 0.2 && !used.has(b))
    const first = rng.weigh(spots.map((b) => [b, b === 1.5 || b === 3.5 ? 1.6 : 1] as [number, number]).concat([[-1, spots.length ? 0 : 1]]))
    if (first >= 0) {
      add(s, first, rng.chance(0.75) ? 'ghost' : 'kick', 0.55 * loud)
      // a triplet pickup, or a second word
      if (bpm < 190 && rng.chance(0.3 * e)) add(s, Math.floor(first) + 1 / 3, 'ghost', 0.4 * loud)
      else if (rng.chance(0.35 * e)) {
        const other = spots.filter((b) => b > first)
        if (other.length) add(s, rng.pick(other), rng.chance(0.5) ? 'snare' : 'kick', 0.34 * loud)
      }
    }
  }
  // cross-stick on four: a medium groove that has settled in
  if (!three && n === 4 && !hatTime && s.role === 'last' && bpm < 170 && e < 0.72 && 3 < quietFrom) add(s, 3, 'rim', 0.42 * loud)
}

/** brushes: one hand stirs, the other taps the time */
function brushTime(run: Run, i: number, rng: Rng, add: Add, quietFrom: number) {
  const s = run.spans[i]
  const e = s.energy
  const loud = 0.62 + 0.42 * e
  const straight = !run.groove.swing
  const n = s.beats
  for (let b = 0; b < n - 0.01; b++) {
    const back = n === 3 ? b === 1 : b % 2 === 1
    add(s, b, 'brush', (back ? 0.72 : 0.56) * loud, Math.min(1, n - b) * s.spb * 1.06)
    if (back) add(s, b, 'hatFoot', 0.42 * loud)
    if (b >= quietFrom - 0.01) continue
    if (back || b === 0) add(s, b, 'brushTap', (back ? 0.6 : 0.34) * loud)
    else if (rng.chance(0.6)) add(s, b, 'brushTap', 0.3 * loud)
    if (b + 0.5 < n && rng.chance(back ? 0.35 + 0.5 * e : straight ? 0.4 : 0.08)) add(s, b + 0.5, 'brushTap', 0.3 * loud)
    if (b === 0 || (b === 2 && n === 4 && rng.chance(0.6))) add(s, b, 'kick', 0.3 * loud)
  }
}

/** four bars alone: state something, say it again, twist it, bring the band back in */
export function playTrade(run: Run, rng: Rng): Hit[] {
  const g = run.groove
  const hits: Hit[] = []
  const triplet = !!g.swing
  const bank = triplet ? SOLO12 : SOLO16
  const ends = triplet ? SOLO12_END : SOLO16_END
  const a = rng.pick(bank)
  const b = rng.pick(bank.filter((x) => x !== a))
  const c = rng.pick(bank.filter((x) => x !== a && x !== b))
  const end = rng.pick(ends)
  const n = run.spans.length
  run.spans.forEach((s, i) => {
    const at = i % 4
    const bar = i === n - 1 ? end : at === 0 ? a : at === 1 ? (rng.chance(0.6) ? a : b) : at === 2 ? b : c
    const grow = 0.72 + 0.26 * (i / Math.max(1, n - 1))
    const add = (beat: number, name: string, vel: number) => {
      const v = voice(name)
      hits.push({ time: when(g, s, beat) + rng.bell(0.003), drum: v.drum, vel: Math.min(1, Math.max(0.05, vel * (1 + rng.bell(0.06)))), ...(v.tune !== undefined && { tune: v.tune }) })
    }
    for (const [name, row] of Object.entries(bar)) for (const x of steps(row, 4, s)) add(x.beat, name, (Number(x.ch) / 9) * grow)
    // the foot keeps the place for everyone counting
    for (let k = 0; k < s.beats - 0.01; k++) if (s.beats === 3 ? k === 1 : k % 2 === 1) add(k, 'hatFoot', 0.7)
    if (i === 0) add(0, 'crash', 0.4)
  })
  return hits
}
