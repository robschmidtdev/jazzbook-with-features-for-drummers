// What the band knows about a chord symbol.
import { chordIntervals, chordTones, type ChordTones } from '../lib/chords'

/** M major, D dominant, m minor, h half-diminished, o diminished, s suspended */
export type ChordClass = 'M' | 'D' | 'm' | 'h' | 'o' | 's'

export interface Harmony {
  cls: ChordClass
  tones: ChordTones
  /** pitch classes above the root a voicing may use */
  allowed: Set<number>
  /** pitch classes a voicing must have */
  required: number[]
  /** altered chords: at least one of these */
  anyOf: number[]
  /** the scale a bass line walks through, above the root */
  scale: number[]
  /** written alterations or a plain chord: no voicing may be read as another chord */
  altered: boolean
}

export function chordClass(quality: string): ChordClass {
  const t = chordTones(quality)
  if (t.third === null) return t.sus ? 's' : 'M'
  if (t.third === 3) return t.fifth === 6 ? (t.seventh === 10 ? 'h' : 'o') : 'm'
  return t.seventh === 10 ? 'D' : 'M'
}

const cache = new Map<string, Harmony>()

export function harmony(quality: string): Harmony {
  let h = cache.get(quality)
  if (h) return h
  const tones = chordTones(quality)
  const cls = chordClass(quality)
  const { allowed, required, anyOf } = chordNotes(quality)
  const base = { M: [0, 2, 4, 5, 7, 9, 11], D: [0, 2, 4, 5, 7, 9, 10], m: [0, 2, 3, 5, 7, 9, 10], h: [0, 1, 3, 5, 6, 8, 10], o: [0, 2, 3, 5, 6, 8, 9, 11], s: [0, 2, 5, 7, 9, 10] }[cls]
  const s = new Set(base)
  if (tones.fifth === 6 && s.has(7)) (s.delete(7), s.add(6))
  if (tones.fifth === 8 && s.has(7)) (s.delete(7), s.add(8), s.delete(9))
  if (tones.seventh === 11) (s.delete(10), s.add(11))
  if (tones.tensions.includes(1) || tones.tensions.includes(3)) {
    s.delete(2)
    for (const x of [1, 3]) if (tones.tensions.includes(x)) s.add(x)
  }
  if (tones.tensions.includes(8)) (s.delete(9), s.add(8))
  if (tones.tensions.includes(6)) (s.delete(5), s.add(6))
  h = { cls, tones, allowed, required, anyOf, scale: [...s].sort((a, b) => a - b), altered: tones.tensions.some((x) => [1, 3, 6, 8].includes(x)) || (cls === 'D' && tones.fifth !== 7) }
  cache.set(quality, h)
  return h
}

/**
 * What a voicing of this chord symbol may and must hold, as pitch classes above the root. Every note the symbol
 * writes sounds (bar the root and a plain fifth; "alt" needs any one alteration), and added colours never
 * contradict it. A plain triad also takes the seventh a jazz pianist adds to it.
 */
export function chordNotes(q: string, bass: number | null = null): { allowed: Set<number>; required: number[]; anyOf: number[] } {
  const t = chordTones(q)
  const written = chordIntervals(q)
  const alt = /alt/.test(q)
  const altered = [...t.tensions.filter((x) => x === 1 || x === 3 || x === 6 || x === 8), ...(t.fifth !== 7 ? [t.fifth] : [])]
  const plain = t.seventh === null && t.tensions.length === 0
  const colours = t.third === 3 && t.fifth === 6 ? [2, 5, 8, ...(t.seventh === 10 ? [] : [9, 11])] // half-diminished, diminished
    : alt ? [1, 3, 6, 8]
      : t.third === 4 && t.seventh === 10 ? [2, 9] // dominant: 9, 13
        : t.third === 4 ? [2, 9, ...(plain ? [11] : [])] // major: 9, 6, a triad's major 7th
          : t.third === 3 ? [2, 5, ...(plain ? [9, 10] : [])] // minor: 9, 11, a triad's 6th or 7th
            : []
  const allowed = new Set([0, ...written])
  for (const x of colours) {
    if (x === 2 && !alt && (t.tensions.includes(1) || t.tensions.includes(3))) continue
    if (x === 9 && (t.fifth === 8 || t.tensions.includes(8))) continue
    if (x === 8 && t.tensions.includes(9)) continue
    allowed.add(x)
  }
  if (t.fifth !== 7) allowed.delete(7)
  const required = written.filter((x) => x !== 0 && x !== 7 && !(alt && altered.includes(x)))
  // a slash chord's bass (as an interval above the root): no added note a half step from it
  if (bass !== null) for (const x of allowed) if (!written.includes(x) && ((x - bass + 12) % 12 === 1 || (bass - x + 12) % 12 === 1)) allowed.delete(x)
  return { allowed, required, anyOf: alt ? altered : [] }
}
