// Voicings and comping rhythm of the play-alongs.
import { chordClass, harmony } from '../../src/audio/v3/theory'
import { fit, type BeatChord } from './data'
import { loadComps, type Comp, type Hit } from './comp'

export const slotsPerBeat = 2
/** 0 on the beat, 1 the off-beat, null somewhere between (ghosts, grace notes, rolls) */
export function slotOf(phase: number, fam: string): number | null {
  if (phase < 0.2) return 0
  if (phase > 0.86) return 2
  if (fam === 'bossa' || fam === 'latin' || fam === 'up') return phase > 0.3 && phase < 0.72 ? 1 : null
  return phase > 0.44 && phase < 0.84 ? 1 : null
}
const fitOf = (c: BeatChord, h: Hit) => h.notes.reduce((a, n) => a + fit(c.q)[(n.p - c.root + 120) % 12], 0) / h.notes.length

export interface Placed { slot: number; hit: Hit; chord: BeatChord; push: boolean }
/** hits of three notes or more on the grid, each with the chord it voices (an off-beat may play the next one early) */
export function placed(c: Comp): Placed[] {
  const out: Placed[] = []
  for (const h of c.hits) {
    const s = slotOf(h.phase, c.family)
    if (s === null || h.notes.length < 3) continue
    const slot = h.at * 2 + s
    const cur = c.chart[slot >> 1]
    if (!cur || cur.root < 0) continue
    const next = c.chart[(slot >> 1) + 1]
    let [chord, push] = [cur, false]
    if (slot % 2 === 1 && next && next.root >= 0 && next.from === 0 && fitOf(next, h) > fitOf(cur, h) + 0.05) [chord, push] = [next, true]
    out.push({ slot, hit: h, chord, push })
  }
  return out
}

if (import.meta.main) {
  const comps = loadComps()
  const table: Record<string, Map<string, { n: number; low: number }>> = {}
  let [offBefore, pushed, kept, total] = [0, 0, 0, 0]
  const rep: Record<string, number> = {}
  const steps: Record<number, number> = {}
  const tops: number[] = []
  for (const c of comps) {
    const ps = placed(c)
    let prev: Placed | null = null
    for (const p of ps) {
      const nx = c.chart[(p.slot >> 1) + 1]
      if (p.slot % 2 === 1 && nx?.from === 0) (offBefore++, p.push && pushed++)
      const h = harmony(p.chord.q)
      const pc = p.hit.notes.map((n) => (n.p - p.chord.root + 120) % 12)
      total++
      const ok = pc.every((x) => h.allowed.has(x)) && h.required.filter((x) => [h.tones.third, h.tones.seventh].includes(x)).every((x) => pc.includes(x))
      if (prev && prev.chord.root === p.chord.root && prev.chord.q === p.chord.q && p.slot - prev.slot <= 8) {
        const same = prev.hit.notes.map((n) => n.p).join() === p.hit.notes.map((n) => n.p).join()
        const top = prev.hit.notes.at(-1)!.p === p.hit.notes.at(-1)!.p
        const k = same ? 'same' : top ? 'sametop' : 'moved'
        rep[k] = (rep[k] ?? 0) + 1
      }
      if (prev && p.slot - prev.slot <= 8) {
        const d = p.hit.notes.at(-1)!.p - prev.hit.notes.at(-1)!.p
        steps[d] = (steps[d] ?? 0) + 1
      }
      tops.push(p.hit.notes.at(-1)!.p)
      prev = p
      if (!ok || p.hit.notes.length > 6) continue
      kept++
      const low = p.hit.notes[0].p
      const base = low - pc[0]
      const key = p.hit.notes.map((n) => n.p - base).join(',')
      const t = (table[chordClass(p.chord.q)] ??= new Map())
      const e = t.get(key) ?? { n: 0, low: 0 }
      e.n++
      e.low += low
      t.set(key, e)
    }
  }
  console.log('hits', total, 'clean', kept, 'off-beats before a change', offBefore, 'played early', (pushed / offBefore).toFixed(2), JSON.stringify(rep))
  console.log('top steps', Object.entries(steps).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k}:${v}`).join(' '))
  for (const [k, t] of Object.entries(table)) {
    const l = [...t].sort((a, b) => b[1].n - a[1].n)
    console.log(k, 'distinct', l.length, 'total', l.reduce((a, x) => a + x[1].n, 0), l.slice(0, 14).map(([v, e]) => `${v}×${e.n}@${Math.round(e.low / e.n)}`).join('  '))
  }
  // rhythm: where hits fall in the bar, by family
  const fams: Record<string, { bars: number; h: number[]; pat: Record<string, number> }> = {}
  for (const c of comps) {
    const f = (fams[c.family] ??= { bars: 0, h: Array(c.meter * 2).fill(0), pat: {} })
    const on = new Set(placed(c).map((p) => p.slot))
    for (let i = 0; i < c.chart.length; i++) {
      const b = c.chart[i]
      if (!b || b.beat !== 0 || b.beats !== c.meter) continue
      f.bars++
      let s = ''
      for (let k = 0; k < c.meter * 2; k++) {
        const hit = on.has(i * 2 + k)
        s += hit ? 'x' : '.'
        if (hit) f.h[k]++
      }
      f.pat[s] = (f.pat[s] ?? 0) + 1
    }
  }
  for (const [k, f] of Object.entries(fams)) console.log(k, f.bars, f.h.map((x) => (x / f.bars).toFixed(2)).join(' '), '|', Object.entries(f.pat).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([p, n]) => `${p}:${Math.round((100 * n) / f.bars)}`).join(' '))
}
