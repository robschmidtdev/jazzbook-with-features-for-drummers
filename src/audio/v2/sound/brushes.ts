// Sounds made here rather than recorded: wire brushes on a coated snare, and the room.
import { makeRng } from '../band/rng'

type Bi = { b0: number; b1: number; b2: number; a1: number; a2: number }
function biquad(kind: 'low' | 'high' | 'band', f: number, q: number, rate: number): Bi {
  const w = (2 * Math.PI * Math.min(f, rate * 0.45)) / rate
  const c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al
  const [b0, b1, b2] = kind === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : kind === 'high' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2] : [al, 0, -al]
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * c) / a0, a2: (1 - al) / a0 }
}
function run(x: Float32Array, k: Bi): Float32Array {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i++) {
    const v = x[i]
    const y = k.b0 * v + k.b1 * x1 + k.b2 * x2 - k.a1 * y1 - k.a2 * y2
    x2 = x1
    x1 = v
    y2 = y1
    y1 = y
    x[i] = y
  }
  return x
}
function level(x: Float32Array, peak: number) {
  let m = 1e-9
  for (const v of x) m = Math.max(m, Math.abs(v))
  for (let i = 0; i < x.length; i++) x[i] *= peak / m
  return x
}

/** a sweep: many wires dragging over a rough head, long enough for the slowest ballad */
export function brushSweep(rate: number, seed: number, seconds = 2.2): [Float32Array, Float32Array] {
  const n = Math.floor(rate * seconds)
  const side = (s: number) => {
    const rng = makeRng(seed * 31 + s)
    const x = new Float32Array(n)
    // wires catch and slip: noise whose strength flickers a few hundred times a second
    let grain = 0, hold = 0
    for (let i = 0; i < n; i++) {
      if (--hold <= 0) {
        hold = rate / (180 + 500 * rng.next())
        grain = 0.35 + 0.65 * rng.next()
      }
      x[i] = (rng.next() * 2 - 1) * grain
    }
    run(x, biquad('high', 900, 0.6, rate))
    run(x, biquad('low', 6500, 0.6, rate))
    const body = run(x.slice(), biquad('band', 2400, 0.9, rate))
    for (let i = 0; i < n; i++) x[i] = x[i] * 0.6 + body[i] * 1.1
    return level(x, 0.5)
  }
  return [side(1), side(2)]
}

/** a tap: the fan of wires landing, the head under it, the snares answering */
export function brushTap(rate: number, seed: number): [Float32Array, Float32Array] {
  const n = Math.floor(rate * 0.34)
  const side = (s: number) => {
    const rng = makeRng(seed * 131 + 7)
    const own = makeRng(seed * 131 + s * 17)
    const slap = new Float32Array(n), wires = new Float32Array(n)
    // the wires do not land together
    const lands = Array.from({ length: 9 }, () => rng.next() * 0.011)
    for (let i = 0; i < n; i++) {
      const t = i / rate
      let e = 0
      for (const at of lands) if (t > at) e += Math.exp(-(t - at) / 0.009)
      slap[i] = (own.next() * 2 - 1) * e * 0.24
      wires[i] = (own.next() * 2 - 1) * Math.exp(-t / 0.055) * Math.min(1, t / 0.004)
    }
    run(slap, biquad('high', 700, 0.6, rate))
    run(slap, biquad('low', 7500, 0.6, rate))
    run(wires, biquad('band', 4300, 0.7, rate))
    const tune = 1 + (rng.next() - 0.5) * 0.05
    const out = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const t = i / rate
      const head = Math.sin(2 * Math.PI * 196 * tune * t) * Math.exp(-t / 0.045) * 0.16 + Math.sin(2 * Math.PI * 331 * tune * t) * Math.exp(-t / 0.028) * 0.09
      out[i] = slap[i] + wires[i] * 0.5 + head * Math.min(1, t / 0.002)
    }
    return level(out, 0.6)
  }
  return [side(1), side(2)]
}

/** a small wooden club: a handful of early reflections, then a short warm tail */
export function room(rate: number, seconds = 1.1): [Float32Array, Float32Array] {
  const n = Math.floor(rate * seconds)
  const side = (s: number) => {
    const rng = makeRng(900 + s)
    const out = new Float32Array(n)
    const bands: [Bi | null, Bi | null, number, number][] = [
      [biquad('low', 500, 0.6, rate), null, 0.19, 0.55],
      [biquad('high', 500, 0.6, rate), biquad('low', 2800, 0.6, rate), 0.16, 1],
      [biquad('high', 2800, 0.6, rate), biquad('low', 8000, 0.6, rate), 0.09, 0.7],
    ]
    for (const [a, b, tau, gain] of bands) {
      const x = new Float32Array(n)
      for (let i = 0; i < n; i++) x[i] = rng.next() * 2 - 1
      if (a) run(x, a)
      if (b) run(x, b)
      for (let i = 0; i < n; i++) {
        const t = i / rate
        out[i] += x[i] * gain * Math.exp(-t / tau) * Math.min(1, t / 0.03)
      }
    }
    for (let k = 0; k < 11; k++) {
      const t = 0.006 + 0.052 * Math.pow((k + rng.next()) / 11, 1.2)
      const i = Math.floor(t * rate)
      const g = 1.9 * Math.exp(-t / 0.03) * (rng.next() < 0.5 ? -1 : 1)
      for (let j = 0; j < 24 && i + j < n; j++) out[i + j] += g * Math.exp(-j / 5) * 0.6
    }
    let energy = 0
    for (const v of out) energy += v * v
    const k = 1 / Math.sqrt(energy)
    for (let i = 0; i < n; i++) out[i] *= k
    return out
  }
  return [side(1), side(2)]
}
