// Drum bars of the backing tracks that line up with a chart: how often each piece sounds on every
// twelfth of a beat, by feel. Usage: bun scripts/learn/drums.ts <part> <parts>
import { readdirSync, writeFileSync } from 'node:fs'
import { alignBacking } from './backing'
import { ROOT } from './data'

const [part, of] = [Number(process.argv[2] ?? 0), Number(process.argv[3] ?? 1)]
const ids = readdirSync(`${ROOT}/backings`)
const out: { id: string; song: string; groove: string; tempo: number; meter: number; bars: number; hist: Record<number, number[]>; vel: Record<number, number[]>; snare: Record<string, number>; cym: Record<string, number>; levels: Record<string, number> }[] = []
const { readBacking } = await import('./backing')
for (let i = part; i < ids.length; i += of) {
  const b = alignBacking(ids[i])
  if (!b || b.score < 0.3) continue
  const P = b.beats[1] - b.beats[0]
  const meter = b.chart.find((c) => c)?.beats ?? 4
  const S = meter * 12
  const hist: Record<number, number[]> = {}
  const vel: Record<number, number[]> = {}
  const bars = new Set<number>()
  const sn = new Map<number, Set<number>>()
  const cy = new Map<number, Set<number>>()
  for (const d of b.drums) {
    const pos = Math.round(((d.t - b.beats[0]) / P) * 12)
    const c = b.chart[Math.floor(pos / 12)]
    if (!c) continue
    const s = c.beat * 12 + (pos % 12)
    ;(hist[d.p] ??= Array(S).fill(0))[s]++
    ;(vel[d.p] ??= Array(S).fill(0))[s] += d.v
    bars.add(c.bar)
    const m = d.p === 38 ? sn : d.p === 42 || d.p === 49 ? cy : null
    if (m) (m.get(c.bar) ?? m.set(c.bar, new Set()).get(c.bar)!).add(Math.round(s / 4))
  }
  const pat = (m: Map<number, Set<number>>) => {
    const r: Record<string, number> = {}
    for (const bar of bars) {
      const k = [...(m.get(bar) ?? [])].sort((a, z) => a - z).join(' ')
      r[k] = (r[k] ?? 0) + 1
    }
    return r
  }
  out.push({ id: b.id, song: b.song, groove: b.groove, tempo: b.tempo, meter, bars: bars.size, hist, vel, snare: pat(sn), cym: pat(cy), levels: readBacking(b.id).levels })
}
writeFileSync(`/tmp/learn-drums.${part}.json`, JSON.stringify(out))
