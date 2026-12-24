// Seeded randomness: the same tune, chorus and settings always give the same performance.
export type Rng = ReturnType<typeof makeRng>

export function hash(...parts: (string | number)[]): number {
  let h = 2166136261
  for (const c of parts.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  return (h ^ (h >>> 13)) >>> 0
}

export function makeRng(seed: number) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x9e3779b9) >>> 0
    let t = a ^ (a >>> 16)
    t = Math.imul(t, 0x21f0aaad)
    t ^= t >>> 15
    t = Math.imul(t, 0x735a2d97)
    return ((t ^ (t >>> 15)) >>> 0) / 4294967296
  }
  /** a bell curve, clipped at two and a half deviations */
  const bell = (sd = 1) => {
    const g = Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next())
    return sd * Math.max(-2.5, Math.min(2.5, g))
  }
  return {
    next,
    bell,
    chance: (p: number) => next() < p,
    range: (lo: number, hi: number) => lo + (hi - lo) * next(),
    pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)],
    /** pick by weight; weights of zero or less never win unless all are */
    weigh: <T>(xs: readonly (readonly [T, number])[]): T => {
      let total = 0
      for (const [, w] of xs) total += Math.max(0, w)
      let r = next() * total
      for (const [x, w] of xs) if (w > 0 && (r -= w) < 0) return x
      return xs[xs.length - 1][0]
    },
  }
}
