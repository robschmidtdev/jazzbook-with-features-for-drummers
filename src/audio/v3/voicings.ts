// Which notes a pianist or guitarist could put on a chord, each with a cost: voicings from recordings
// where they fit the symbol, and combinations of its guide tones and colours where they do not.
import { VOICINGS } from './learned'
import type { Harmony } from './theory'

export interface Shape { notes: number[]; cost: number } // semitones above the root

const played = new Map<string, { notes: number[]; n: number }[]>()
for (const [k, v] of Object.entries(VOICINGS)) played.set(k, v.split('|').map((x) => { const [a, n] = x.split(':'); return { notes: a.split(' ').map(Number), n: Number(n) } }))

export type Hands = 'piano' | 'guitar'

const pcs = (notes: number[]) => new Set(notes.map((x) => x % 12))

function spells(h: Harmony, notes: number[], strict: boolean): boolean {
  const p = pcs(notes)
  for (const x of p) if (!h.allowed.has(x)) return false
  const need = strict ? h.required : h.required.filter((x) => x === h.tones.third || x === h.tones.seventh || x === h.tones.sus || (h.tones.fifth !== 7 && x === h.tones.fifth))
  for (const x of need) if (!p.has(x)) return false
  return !h.anyOf.length || h.anyOf.some((x) => p.has(x))
}

const cache = new Map<string, Shape[]>()

export function shapes(q: string, h: Harmony, hands: Hands, rich: boolean): Shape[] {
  const key = `${q}/${hands}/${rich}`
  let out = cache.get(key)
  if (out) return out
  out = []
  const seen = new Set<string>()
  const max = rich ? 6 : 5
  if (hands === 'piano') {
    const list = played.get(h.cls) ?? []
    const top = Math.max(1, ...list.map((x) => x.n))
    for (const { notes, n } of list) {
      if (notes.length > max || !spells(h, notes, false)) continue
      // written colours that are missing cost a little, so C7#11 usually sounds like one
      const missing = h.required.filter((x) => !pcs(notes).has(x)).length
      out.push({ notes, cost: Math.log(top / n) * 0.42 + missing * 1.3 + (rich ? Math.max(0, 5 - notes.length) * 0.7 : 0) })
      seen.add(notes.join())
    }
  }
  // built from the symbol: needed notes first, then colours, in every close or opened-up order
  const t = h.tones
  const need = [...new Set(h.required)]
  if (h.anyOf.length && !h.anyOf.some((x) => need.includes(x))) need.push(h.anyOf.includes(8) ? 8 : h.anyOf[0])
  const plain = t.seventh === null && !t.tensions.length
  const extra = [...h.allowed].filter((x) => !need.includes(x) && !(plain && !rich && ![0, 7, 2, 9].includes(x)) && !(x === 11 && t.seventh !== 11))
  const sets: { set: number[]; cost: number }[] = []
  const grow = (set: number[], from: number, cost: number) => {
    if (set.length >= 3 || (set.length >= 2 && !extra.length)) sets.push({ set, cost: cost + (set.length === 3 ? 0.5 : set.length === 4 ? 0 : 0.6) })
    if (set.length >= (rich ? 5 : 4)) return
    for (let i = from; i < extra.length; i++) {
      const x = extra[i]
      const c = x === 0 ? (plain ? 0.1 : 0.9) : x === 7 ? 0.35 : x === 2 || x === 9 ? 0.25 : 0.7
      grow([...set, x], i + 1, cost + c)
    }
  }
  if (need.length <= 5) grow(need.length ? need : [0, 7], 0, 0)
  else sets.push({ set: need.slice(0, 5), cost: 0 })
  const base = hands === 'piano' ? (out.length > 24 ? 2.6 : 1.2) : 0.4
  for (const { set, cost } of sets) {
    const s = [...set].sort((a, b) => a - b)
    for (let i = 0; i < s.length; i++) {
      const close = [...s.slice(i), ...s.slice(0, i).map((x) => x + 12)]
      const forms = [close]
      // second voice from the top dropped an octave, and the third
      for (const k of [2, 3]) if (close.length >= 4 && close.length >= k + 1) {
        const d = [...close]
        const [x] = d.splice(close.length - k, 1)
        forms.push([x - 12, ...d].sort((a, b) => a - b))
      }
      forms.forEach((f, k) => {
        const low = Math.floor(f[0] / 12) * 12
        const notes = f.map((x) => x - low)
        if (seen.has(notes.join())) return
        seen.add(notes.join())
        if (hands === 'guitar' && !reachable(notes)) return
        let c = base + cost + (hands === 'piano' ? k * 0.3 : k ? 0 : 0.8)
        for (let j = 1; j < notes.length; j++) if (notes[j] - notes[j - 1] === 1) c += j === 1 ? 1.2 : j === notes.length - 1 ? 0.8 : 0.4
        // a flat ninth between two voices grinds unless the chord asks for it
        for (let a = 0; a < notes.length; a++) for (let b2 = a + 1; b2 < notes.length; b2++) if (notes[b2] - notes[a] === 13 && !(notes[a] % 12 === 0 && notes[b2] % 12 === 1)) c += 1.5
        out!.push({ notes, cost: c })
      })
    }
  }
  out.sort((a, b) => a.cost - b.cost)
  out = out.slice(0, 64)
  cache.set(key, out)
  return out
}

const STRINGS = [40, 45, 50, 55, 59, 64]
/** can some position of these notes (moved anywhere on the neck) be fretted on neighbouring strings within four frets? */
function reachable(notes: number[]): boolean {
  for (let shift = 45; shift < 60; shift++) if (fret(notes.map((x) => x + shift))) return true
  return false
}
const frets = new Map<string, boolean>()
/** a fretting of absolute pitches: one string each, going up, at most four frets apart, low on the neck */
export function fret(notes: number[]): boolean {
  const key = notes.join()
  let ok = frets.get(key)
  if (ok !== undefined) return ok
  ok = false
  for (let s = 6 - notes.length; s >= 0 && !ok; s--) {
    const at = notes.map((n, i) => n - STRINGS[s + i])
    const stopped = at.filter((x) => x > 0)
    if (at.every((x) => x >= 0 && x <= 12) && (!stopped.length || Math.max(...stopped) - Math.min(...stopped) <= 3)) ok = true
  }
  if (frets.size > 20000) frets.clear()
  frets.set(key, ok)
  return ok
}
