// Time feel, measured on piano trio recordings (scripts/learn/feel.ts): where the swung off-beat
// falls at each tempo, who leans back, and the small unevenness of people.
import type { Bar, Groove } from './form'

/** off-beat position in the beat by tempo: nearly a dotted eighth at 100, close to even at 300 */
const SWING: [number, number][] = [[50, 0.67], [80, 0.69], [105, 0.705], [130, 0.7], [150, 0.69], [170, 0.68], [190, 0.665], [210, 0.64], [230, 0.615], [250, 0.595], [270, 0.58], [300, 0.56], [360, 0.54]]

export function swingAt(tempo: number): number {
  if (tempo <= SWING[0][0]) return SWING[0][1]
  for (let i = 1; i < SWING.length; i++) {
    const [[t0, s0], [t1, s1]] = [SWING[i - 1], SWING[i]]
    if (tempo <= t1) return s0 + ((s1 - s0) * (tempo - t0)) / (t1 - t0)
  }
  return SWING[SWING.length - 1][1]
}

const SWUNG = new Set<Groove>(['swing', 'two', 'balladSwing', 'waltz'])

/** off-beat eighths (and sixteenths) of a groove as fractions of their beat (half beat) */
export function ratios(groove: Groove, bpm: number): { s8: number; s16: number } {
  if (SWUNG.has(groove)) return { s8: swingAt(bpm), s16: 0.5 }
  if (groove === 'shuffle') return { s8: 0.665, s16: 0.5 }
  if (groove === 'slowBlues' || groove === 'chicago' || groove === 'texas' || groove === 'gospel') return { s8: 2 / 3, s16: 0.5 }
  if (groove === 'gypsy') return { s8: 0.62, s16: 0.5 }
  if (groove === 'rnb') return { s8: 0.5, s16: 0.57 }
  if (groove === 'soul') return { s8: 0.5, s16: 0.54 }
  if (groove === 'funk' || groove === 'smooth') return { s8: 0.5, s16: 0.525 }
  if (groove === 'country') return { s8: 0.53, s16: 0.5 }
  if (groove === 'samba' || groove === 'partido' || groove === 'baiao' || groove === 'maracatu') return { s8: 0.515, s16: 0.5 }
  return { s8: 0.5, s16: 0.5 }
}

/** pulses a minute */
export const bpmOf = (b: Bar) => b.tempo / b.pulse

/** seconds of a position given in pulses inside a bar; `raw` skips the swing (triplets) */
export function clock(b: Bar, x: number, raw = false): number {
  const spp = (60 / b.tempo) * b.pulse
  if (raw) return b.time + x * spp
  const { s8, s16 } = ratios(b.groove, bpmOf(b))
  const k = Math.floor(x + 1e-6)
  let f = x - k
  if (s16 !== 0.5) {
    const half = f >= 0.5 - 1e-6 ? 0.5 : 0
    const g = (f - half) * 2
    f = half + (g < 0.5 ? g * 2 * s16 : s16 + (g - 0.5) * 2 * (1 - s16)) / 2
  }
  if (s8 !== 0.5) f = f < 0.5 ? f * 2 * s8 : s8 + (f - 0.5) * 2 * (1 - s8)
  return b.time + (k + f) * spp
}

/** seconds the piano sits behind the drums: about 20 ms, less when it gets fast */
export const pianoLag = (bpm: number) => (bpm < 190 ? 0.016 : bpm < 230 ? 0.011 : 0.007)

export type Rand = () => number
/** a bell-shaped number around 0, almost always within -1 to 1 */
export const bell = (r: Rand) => (r() + r() + r() - 1.5) / 1.5
export const pick = <T>(r: Rand, a: readonly T[]): T => a[Math.floor(r() * a.length)]
export function weighted<T>(r: Rand, items: readonly T[], w: (x: T) => number): T {
  const ws = items.map(w)
  let x = r() * ws.reduce((a, b) => a + b, 0)
  for (let i = 0; i < items.length; i++) if ((x -= ws[i]) <= 0) return items[i]
  return items[items.length - 1]
}
export function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
