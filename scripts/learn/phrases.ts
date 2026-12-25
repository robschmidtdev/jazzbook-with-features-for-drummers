// comp-v4's comping rhythms, into src/audio/v4/learned.ts: four-bar phrases drawn from the play-alongs
// as often as they were played. comp-v3's set (build.ts) took the most common bars, and those lean on
// beat one. Also where the first hit on a new chord falls.
// Usage: TRANSCRIPTIONS=<folder> bun scripts/learn/phrases.ts
import { writeFileSync } from 'node:fs'
import { loadComps } from './comp'
import { placed } from './voicings'

const PER = 150
let seed = 11
const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32)
const comps = loadComps()
const phrases: Record<string, string[]> = {}
const arrive: Record<string, number[]> = {}
for (const fam of ['medium', 'mediumup', 'up', 'ballad', 'bossa', 'waltz']) {
  const all: string[][] = []
  const freq = new Map<string, number>()
  const where = Array(10).fill(0)
  const plain = (b: string) => b.replace(/[a-z]/gi, 'x')
  for (const c of comps.filter((x) => x.family === fam)) {
    const S = c.meter * 2
    const rows = new Map<number, string[]>()
    const vels = c.hits.map((h) => h.vel).sort((a, b) => a - b)
    const loud = vels[Math.floor(vels.length * 0.72)]
    c.chart.forEach((b) => b && b.beats === c.meter && rows.set(b.bar, Array(S).fill('.')))
    const on = new Map(placed(c).map((p) => [p.slot, p]))
    for (const p of on.values()) {
      const b = c.chart[p.slot >> 1]
      const row = b && rows.get(b.bar)
      if (!row) continue
      const k = p.hit.dur < 0.5 ? 'a' : p.hit.dur < 1.2 ? 'b' : 'c'
      row[b.beat * 2 + (p.slot % 2)] = p.hit.vel >= loud ? k.toUpperCase() : k
    }
    // half beats from the change to the first hit: -1 to 7, the last for none
    c.chart.forEach((b, i) => {
      if (!b || b.root < 0 || b.from !== 0) return
      let at = 8
      for (let s = -1; s < Math.min(8, b.len * 2 - 1) && at === 8; s++) if (on.has(i * 2 + s) && (s >= 0 || on.get(i * 2 + s)!.push)) at = s
      where[at + 1]++
    })
    const bars = [...rows.keys()].sort((a, b) => a - b).map((k) => rows.get(k)!.join(''))
    for (const b of bars) freq.set(plain(b), (freq.get(plain(b)) ?? 0) + 1)
    for (let i = 0; i + 4 <= bars.length; i += 4) all.push(bars.slice(i, i + 4))
  }
  const total = [...freq.values()].reduce((a, b) => a + b, 0)
  const good = all.filter((p) => {
    const hits = p.join('').replace(/\./g, '').length
    // rare bars are mostly split or doubled notes; three hits in a row crowd whoever is soloing
    return hits >= 2 && p.every((b) => freq.get(plain(b))! / total >= 0.0025) && !/[a-z]{3}/i.test(p.join(''))
  })
  const used = new Set<string>()
  const out: string[] = []
  while (good.length && out.length < PER) {
    const [p] = good.splice(Math.floor(rand() * good.length), 1)
    if (used.has(plain(p.join('')))) continue
    used.add(plain(p.join('')))
    out.push(p.join(''))
  }
  phrases[fam] = out
  const n = where.reduce((a, b) => a + b, 0)
  arrive[fam] = where.map((x) => Math.round((1000 * x) / n))
  const S = out[0].length / 4
  const hist = Array.from({ length: S }, (_, s) => (out.reduce((a, p) => a + [0, 1, 2, 3].filter((b) => p[b * S + s] !== '.').length, 0) / out.length / 4).toFixed(2))
  console.log(fam, 'of', all.length, 'kept', out.length, 'hits a bar', (out.join('').replace(/\./g, '').length / out.length / 4).toFixed(2), hist.join(' '), '| arrive', arrive[fam].join(' '))
}
writeFileSync(new URL('../../src/audio/v4/learned.ts', import.meta.url), `// Written by scripts/learn/phrases.ts from transcriptions of real players. Do not edit by hand.

/** Four-bar comping rhythms on swung (or even) eighths. a short, b about a beat, c held; capitals are accents. */
export const COMPING: Record<string, string[]> = ${JSON.stringify(phrases, null, 1)}

/** where the first hit on a new chord falls, per thousand changes: half a beat early, on it, then every half beat after; the last is never */
export const ARRIVE: Record<string, number[]> = ${JSON.stringify(arrive)}
`)
