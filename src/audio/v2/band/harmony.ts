// What each chord symbol means to the players: its tones, the scale around it, the colours that
// suit it where it stands, and ways to voice it at the piano and on the guitar.
import { chordNotes } from '../../voicing'
import { chordIntervals, chordTones, keyRoot, pitchClass, type Chord } from '../../../lib/chords'
import type { Rng } from './rng'

export const mod = (n: number, m = 12) => ((n % m) + m) % m

export type Kind = 'major' | 'dominant' | 'minor' | 'halfdim' | 'dim' | 'sus' | 'power'

export interface Harm {
  root: number
  /** pitch class the bass plays on the chord's first beat (a slash chord's bass) */
  bass: number
  slash: boolean
  kind: Kind
  /** a plain triad or power chord */
  triad: boolean
  /** above the root */
  third: number | null
  fifth: number
  seventh: number | null
  /** pitch classes above the root */
  tones: number[]
  scale: number[]
  allowed: Set<number>
  required: number[]
  anyOf: number[]
  /** a dominant going home to a minor chord, to a major one, or down a half step */
  goes: 'minor' | 'major' | 'tritone' | null
  quality: string
}

const inKey = (keyPc: number, minor: boolean, pc: number) =>
  (minor ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11]).includes(mod(pc - keyPc))

/** a chord in its place: what comes after it and the song's key decide the scale around it */
export function readChord(chord: Chord, next: Chord | null, key: string, shift: number): Harm {
  const q = chord.quality
  const t = chordTones(q)
  const root0 = pitchClass(chord.root)
  const bass0 = chord.bass ? pitchClass(chord.bass) : root0
  const slash = bass0 !== root0
  const tones = chordIntervals(q)
  const named = chordNotes(q, slash ? mod(bass0 - root0) : null)
  const kind: Kind =
    t.sus && t.third === null ? 'sus'
      : t.third === null ? 'power'
        : t.third === 3 ? (t.fifth === 6 ? (t.seventh === 10 ? 'halfdim' : 'dim') : 'minor')
          : t.seventh === 10 ? 'dominant' : 'major'
  const triad = t.seventh === null && t.tensions.length === 0
  let goes: Harm['goes'] = null
  if (next && next.root !== 'W' && (kind === 'dominant' || kind === 'sus')) {
    const step = mod(pitchClass(next.root) - root0)
    const nt = chordTones(next.quality)
    if (step === 5) goes = nt.third === 3 ? 'minor' : 'major'
    else if (step === 11) goes = 'tritone'
  }
  const k = keyRoot(key || 'C')
  const major = k.minor ? mod(k.pc + 3) : k.pc
  const degree = mod(root0 - major)
  // seven notes around the chord: its own, and between them the key's or the usual colour
  const has = (x: number) => tones.includes(x)
  const flat9 = has(1) || (goes === 'minor' && !has(2) && !has(9))
  const flat13 = has(8) || (goes === 'minor' && !has(9))
  let scale: number[]
  switch (kind) {
    case 'dominant':
      scale = /alt/.test(q) ? [0, 1, 3, 4, 6, 8, 10]
        : [0, ...(flat9 ? [1] : [2]), 4, has(6) || goes === 'tritone' ? 6 : 5, t.fifth === 7 ? 7 : t.fifth, flat13 ? 8 : 9, 10]
      break
    case 'sus':
      scale = [0, has(1) ? 1 : 2, 5, 7, has(8) ? 8 : 9, 10]
      break
    case 'minor':
      scale = t.seventh === 11 ? [0, 2, 3, 5, 7, 9, 11]
        : has(9) ? [0, 2, 3, 5, 7, 9, 10]
          : [0, !k.minor && degree === 4 ? 1 : 2, 3, 5, 7, has(8) || (inKey(major, false, root0 + 8) && !inKey(major, false, root0 + 9)) ? 8 : 9, 10]
      break
    case 'halfdim':
      scale = [0, inKey(major, false, root0 + 2) ? 2 : 1, 3, 5, 6, 8, 10]
      break
    case 'dim':
      scale = [0, 2, 3, 5, 6, 8, 9, 11]
      break
    case 'power':
      scale = [0, 2, 5, 7, 9, 10]
      break
    default:
      scale = [0, 2, 4, has(6) || degree === 5 ? 6 : 5, t.fifth, 9, inKey(major, false, root0 + 10) && triad ? 10 : 11]
  }
  for (const x of tones) if (!scale.includes(x)) scale.push(x)
  return {
    root: mod(root0 + shift), bass: mod(bass0 + shift), slash, kind, triad,
    third: t.third ?? t.sus, fifth: t.fifth, seventh: t.seventh ?? (t.tensions.includes(9) ? 9 : null),
    tones, scale: [...new Set(scale)].sort((a, b) => a - b),
    allowed: named.allowed, required: named.required, anyOf: named.anyOf, goes, quality: q,
  }
}

/** at rest: the band can stop on it */
export const settled = (h: Harm) => h.kind === 'major' || h.kind === 'minor'

// ---------- voicings ----------

export interface Voicing {
  notes: number[]
  /** how far it is from an ideal grip, before voice leading */
  cost: number
}

export type Color = 'plain' | 'jazz' | 'rich'

/** the note sets a comping instrument picks from, as intervals above the root, with a cost each */
function palettes(h: Harm, color: Color): [number[], number][] {
  const third = h.third ?? 7
  const must = new Set(h.required.filter((x) => x !== 7 && x !== 0))
  must.add(third)
  if (h.anyOf.length) must.add(h.anyOf.includes(8) ? 8 : h.anyOf[0])
  const base = [...must]
  const out: [number[], number][] = []
  const add = (extra: number[], cost: number) => {
    const set = [...new Set([...base, ...extra])]
    // a written or legal colour only, and never the 5th against an altered one
    if (extra.some((x) => x !== 0 && !h.allowed.has(x) && !(color === 'rich' && h.scale.includes(x)))) return
    if (set.length < 3 && h.kind !== 'power') return
    out.push([set, cost + (set.length > 5 ? 3 * (set.length - 5) : 0)])
  }
  if (h.kind === 'power') return [[[0, 7], 0]]
  if (h.triad || (h.seventh === null && color === 'plain')) {
    add([0, h.fifth], 0)
    if (color !== 'plain') {
      if (h.kind === 'major') {
        add([2, h.fifth], 0.8)
        add([9, 2], 0.8)
        add([h.fifth, 9], 0.7)
      } else if (h.kind === 'minor') {
        add([2, h.fifth], 0.6)
        add([h.fifth, 10], 1)
      }
    }
    return out
  }
  add([h.fifth], color === 'plain' ? 0 : 1.2)
  add([0, h.fifth], color === 'plain' ? 0 : 2)
  if (color === 'plain') {
    if (!out.length) add([0], 0)
    return out
  }
  if (h.kind === 'dim') {
    add([0, h.fifth], 0)
    if (color === 'rich') {
      add([h.fifth, 2], 0.4)
      add([h.fifth, 11], 0.6)
    }
    return out
  }
  if (h.kind === 'halfdim') {
    add([0, h.fifth], 0)
    add([h.fifth, 5], color === 'rich' ? 0 : 0.7)
    return out
  }
  const nine = h.tones.includes(1) ? 1 : h.tones.includes(3) && h.third === 4 ? 3 : 2
  if (h.kind === 'dominant' || h.kind === 'sus') {
    const thirteen = h.scale.includes(8) ? 8 : 9
    add([nine, h.fifth], 0.2)
    add([nine], 0.4)
    if (thirteen === 9) {
      add([nine, 9], 0)
      add([9], 0.5)
    }
    // a plain seventh going to a minor chord leans that way when embellished
    if (color === 'rich') {
      const b9 = h.scale.includes(1) ? 1 : 2
      add([b9, thirteen], -0.6)
      if (thirteen === 8) add([3, 8], -0.3)
      if (h.scale.includes(6)) add([6, nine], -0.3)
      if (h.goes === 'major' && h.allowed.has(9)) out.push([[...new Set([...base, 1, 9])].filter((x) => x !== 2), -0.2])
    }
  } else if (h.kind === 'major') {
    add([2, h.fifth], 0)
    add([2], 0.3)
    add([2, 9], 0.3)
    if (color === 'rich') {
      add([2, 6], h.scale.includes(6) ? -0.5 : 1.5)
      add([9, 2, h.fifth], -0.4)
    }
  } else {
    const nat9 = h.scale.includes(2) || h.tones.includes(2)
    if (nat9) {
      add([2, h.fifth], 0)
      add([2], 0.3)
    }
    add([h.fifth, 5], nat9 ? 0.8 : 0)
    if (color === 'rich') add([5, ...(nat9 ? [2] : [])], -0.5)
  }
  if (!out.length) out.push([base, 0])
  return out
}

/** semitone rubs and low thirds cost; open, clear grips are free */
function texture(notes: number[]): number {
  let c = 0
  for (let i = 1; i < notes.length; i++) {
    const gap = notes[i] - notes[i - 1]
    if (gap === 1) c += i === notes.length - 1 ? 5 : 0.8
    if (gap === 2 && i === 1 && notes[0] < 55) c += 0.6
    if (gap < 5 && notes[i - 1] < 48) c += (48 - notes[i - 1]) * 0.7
    if (gap > 9) c += (gap - 9) * (i === 1 ? 0.25 : 0.8)
  }
  for (let i = 2; i < notes.length; i++) if (notes[i] - notes[i - 1] <= 2 && notes[i - 1] - notes[i - 2] <= 2) c += 2.5
  // a minor ninth between two voices sounds like a wrong note, except over a flat nine
  for (let i = 0; i < notes.length; i++) for (let j = i + 1; j < notes.length; j++) if (notes[j] - notes[i] === 13) c += 3
  return c
}

const pianoCache = new Map<string, Voicing[]>()

/** two-hand-sized piano (or vibes, organ, strings) grips of a chord between `lo` and `hi` */
export function pianoGrips(h: Harm, color: Color, lo: number, hi: number, open = false): Voicing[] {
  const id = `${h.quality}:${h.root}:${h.slash ? h.bass : ''}:${h.goes}:${h.scale}:${color}:${lo}:${hi}:${open}`
  const hit = pianoCache.get(id)
  if (hit) return hit
  const seen = new Map<string, Voicing>()
  for (const [set, cost] of palettes(h, color)) {
    const pcs = [...new Set(set.map((x) => mod(x + h.root)))]
    for (let low = lo; low <= lo + 16; low++) {
      if (!pcs.includes(mod(low))) continue
      const close = pcs.map((p) => low + mod(p - low)).sort((a, b) => a - b)
      const shapes = [close]
      if (close.length >= 4) {
        const n = close.length
        const drop = (k: number) => close.map((x, i) => (i === n - k ? x - 12 : x)).sort((a, b) => a - b)
        shapes.push(drop(2), drop(3))
      } else if (close.length === 3) shapes.push([close[0], close[2], close[1] + 12])
      for (const [i, notes] of shapes.entries()) {
        if (notes[0] < lo || notes[notes.length - 1] > hi) continue
        const v = { notes, cost: cost + texture(notes) + (i ? (open ? 0 : 0.9) : open ? 0.9 : 0) }
        const k = notes.join()
        const old = seen.get(k)
        if (!old || old.cost > v.cost) seen.set(k, v)
      }
    }
  }
  const all = [...seen.values()].sort((a, b) => a.cost - b.cost).slice(0, 20)
  if (pianoCache.size > 3000) pianoCache.clear()
  pianoCache.set(id, all)
  return all
}

const STRINGS = [40, 45, 50, 55, 59, 64]
const guitarCache = new Map<string, Voicing[]>()

/** playable guitar grips: a fret window of four, open strings only for `open` (strummed) chords */
export function guitarGrips(h: Harm, color: Color, open: boolean): Voicing[] {
  const id = `${h.quality}:${h.root}:${h.slash ? h.bass : ''}:${h.goes}:${h.scale}:${color}:${open}`
  const hit = guitarCache.get(id)
  if (hit) return hit
  const seen = new Map<string, Voicing>()
  const sets = open ? [[0, 1, 2, 3, 4, 5], [1, 2, 3, 4, 5], [2, 3, 4, 5]] : [[1, 2, 3, 4], [2, 3, 4, 5], [0, 2, 3, 4], [1, 2, 3], [2, 3, 4]]
  for (const [set, cost] of palettes(h, color)) {
    const pcs = new Set(set.map((x) => mod(x + h.root)))
    if (open && h.triad) pcs.add(h.root)
    const need = set.filter((x) => x !== 0 && !(x === 7 && set.length > 3)).map((x) => mod(x + h.root))
    for (const strings of sets)
      for (let pos = open ? 0 : 2; pos <= (open ? 7 : 10); pos++) {
        const choices = strings.map((s) => {
          const fr: number[] = []
          if (open && pos > 0 && pcs.has(mod(STRINGS[s]))) fr.push(0)
          for (let f = pos; f <= pos + 3; f++) if (pcs.has(mod(STRINGS[s] + f))) fr.push(f)
          return fr
        })
        if (choices.some((c) => !c.length)) continue
        const walk = (i: number, frets: number[]) => {
          if (i === strings.length) {
            const notes = frets.map((f, k) => STRINGS[strings[k]] + f)
            for (let k = 1; k < notes.length; k++) if (notes[k] <= notes[k - 1]) return
            const have = new Set(notes.map((n) => mod(n)))
            if (need.some((p) => !have.has(p))) return
            const fretted = frets.filter((f) => f > 0)
            const fingers = fretted.length - (fretted.filter((f) => f === Math.min(...fretted)).length - 1)
            if (fingers > 4) return
            const low = mod(notes[0])
            const bassOk = low === h.bass ? 0 : low === mod(h.root + h.fifth) ? 0.8 : 1.6
            const doubled = notes.length - have.size
            const c = cost + texture(notes) * 0.6 + (open ? bassOk * 1.5 + pos * 0.7 - strings.length * 0.5 : Math.abs(pos - 5) * 0.25 + doubled * 0.8)
            const k = notes.join()
            const old = seen.get(k)
            if (!old || old.cost > c) seen.set(k, { notes, cost: c })
            return
          }
          for (const f of choices[i]) walk(i + 1, [...frets, f])
        }
        walk(0, [])
      }
  }
  let all = [...seen.values()].sort((a, b) => a.cost - b.cost).slice(0, 20)
  if (!all.length) all = pianoGrips(h, color, 50, 74)
  if (guitarCache.size > 3000) guitarCache.clear()
  guitarCache.set(id, all)
  return all
}

/** the average distance each voice of a new grip is from the nearest one of the old */
function motion(a: number[], b: number[]): number {
  let sum = 0
  for (let i = 0; i < b.length; i++) {
    let near = 7
    for (let j = 0; j < a.length; j++) {
      const d = Math.abs(b[i] - a[j])
      if (d < near) near = d
    }
    sum += near
  }
  return sum / b.length
}
const equal = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i])

export interface LeadOptions {
  /** where the top voice wants to be for each slot */
  top: (i: number) => number
  /** how much a repeated grip bothers the player */
  restless: number
  start?: number[] | null
}

/** Choose one grip per slot so the hand moves little and the top voice sings. */
export function leadVoices(slots: Voicing[][], rng: Rng, o: LeadOptions): number[][] {
  type Node = { v: Voicing; cost: number; prev: number; dir: number }
  const rows: Node[][] = []
  slots.forEach((grips, i) => {
    const last = rows[rows.length - 1]
    const want = o.top(i)
    rows.push(grips.map((v) => {
      const top = v.notes[v.notes.length - 1]
      const own = v.cost + Math.abs(top - want) * 0.16 + Math.max(0, Math.abs(top - want) - 6) * 0.5 + rng.next() * 0.9
      if (!last) {
        const from = o.start?.length ? motion(o.start, v.notes) * 0.7 : 0
        return { v, cost: own + from, prev: -1, dir: 0 }
      }
      let best = Infinity, prev = 0, dir = 0
      last.forEach((n, k) => {
        const was = n.v.notes[n.v.notes.length - 1]
        const d = top - was
        const step = Math.abs(d)
        const same = step === 0 && (n.v === v || equal(n.v.notes, v.notes))
        const melody = step === 0 ? 0.8 : step <= 2 ? 0 : step <= 4 ? 0.5 : step * 0.3
        const c = n.cost + motion(n.v.notes, v.notes) * 0.75 + melody + (same ? o.restless : 0) + (d && n.dir && Math.sign(d) !== n.dir && step > 4 ? 0.5 : 0)
        if (c < best) {
          best = c
          prev = k
          dir = d ? Math.sign(d) : n.dir
        }
      })
      return { v, cost: own + best, prev, dir }
    }))
  })
  if (!rows.length) return []
  const out: number[][] = []
  let row = rows[rows.length - 1]
  let at = row.reduce((b, n, i) => (n.cost < row[b].cost ? i : b), 0)
  for (let i = rows.length - 1; i >= 0; i--) {
    row = rows[i]
    out.unshift(row[at].v.notes)
    at = row[at].prev
  }
  return out
}
