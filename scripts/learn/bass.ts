// Walking bass, one chord at a time: which notes real lines play over each kind of chord on the way
// to the next root. Usage: bun scripts/learn/bass.ts <part> <parts>  (merged by build.ts)
import { readdirSync, writeFileSync } from 'node:fs'
import { alignBacking } from './backing'
import { fit, ROOT } from './data'
import { chordClass, harmony } from '../../src/audio/v3/theory'

export interface BassStats { cells: Record<string, number>; beat: Record<string, number>; songs: string[]; n: Record<string, number> }

if (import.meta.main) {
  const [part, of] = [Number(process.argv[2] ?? 0), Number(process.argv[3] ?? 1)]
  const cells: Record<string, number> = {}
  const n: Record<string, number> = {}
  const add = (k: string, v = 1) => (n[k] = (n[k] ?? 0) + v)
  const used: string[] = []
  const ids = readdirSync(`${ROOT}/backings`)
  for (let i = part; i < ids.length; i += of) {
    const b = alignBacking(ids[i])
    if (!b || b.score < 0.26 || b.fit < 0.3) continue
    const P = b.beats[1] - b.beats[0]
    // the note on each beat, and what comes after it
    const on: (number | null)[] = b.beats.map(() => null)
    const off: (number | null)[] = b.beats.map(() => null)
    const len: number[] = b.beats.map(() => 0)
    for (const x of b.bass) {
      const pos = (x.t - b.beats[0]) / P
      const k = Math.round(pos)
      const d = pos - k
      if (k < 0 || k >= on.length) continue
      if (Math.abs(d) < 0.2) (on[k] = x.p, len[k] = x.d / P)
      else if (d < 0 && k > 0) off[k - 1] = x.p
      else off[k] = x.p
    }
    const meter = b.chart.find((c) => c)?.beats ?? 4
    let good = 0
    for (let k = 0; k + 1 < b.beats.length; k++) {
      const c = b.chart[k]
      if (!c || c.root < 0 || c.beat !== 0) continue
      // only where the harmony of these bars matches the chart
      let [s, w] = [0, 0]
      for (let j = k; j < k + meter * 2 && j < on.length; j++) {
        const cj = b.chart[j]
        if (cj && on[j] !== null) (s += fit(cj.q)[(on[j]! - cj.root + 120) % 12], w++)
      }
      if (w < meter || s / w < 0.25) continue
      const bar = on.slice(k, k + meter)
      const played = bar.filter((x) => x !== null).length
      add(`${meter}bars`)
      if (played <= 2) add(`${meter}two`)
      if (played < meter) continue
      add(`${meter}walk`)
      good++
      for (let j = 0; j < meter; j++) {
        if (off[k + j] !== null) add(`${meter}skip${j}`)
        // steps inside a chord, and into the next one
        const [a, z] = [on[k + j]!, on[k + j + 1]]
        const nb = b.chart[k + j + 1]
        if (nb && z !== null && z !== undefined && Math.abs(z - a) <= 12) add(`${nb.from === 0 ? 'into' : 'step'}:${z - a}`)
        if (nb && nb.root >= 0 && nb.from === 0) add(`lead:${(a - nb.root + 126) % 12 - 6}`)
        if (j > 0 && z !== null && z !== undefined && a !== on[k + j - 1] && z !== a) add(Math.sign(z - a) === Math.sign(a - on[k + j - 1]!) ? 'turn:0' : 'turn:1')
        add(`abs:${a}`)
        const cc = b.chart[k + j]
        if (cc && cc.root >= 0) add(`tone:${chordClass(cc.q)}:${cc.from === 0 ? 0 : cc.from === cc.len - 1 ? 3 : cc.from % 2 ? 1 : 2}:${(a - cc.root + 120) % 12}`)
        const cj = b.chart[k + j]
        if (cj) add(`${meter}pc${j}:${cj.from === 0 ? 'new' : 'old'}:${(on[k + j]! - cj.root + 120) % 12}`)
      }
      add(`${meter}len`, len.slice(k, k + meter).reduce((a, x) => a + Math.min(1.1, x), 0) / meter)
      // cells: each chord of the bar
      for (let j = 0; j < meter; ) {
        const cj = b.chart[k + j]
        if (!cj || cj.root < 0) break
        const L = Math.min(cj.len - cj.from, meter - j)
        const nx = b.chart[k + j + L]
        const notes = on.slice(k + j, k + j + L) as number[]
        const next = on[k + j + L]
        const start = j
        j += L
        if (!nx || nx.root < 0 || next === null || next === undefined || cj.bass !== cj.root || L === 1) continue
        const iv = [...notes, next]
        if (iv.some((x, q) => q > 0 && Math.abs(x - iv[q - 1]) > 9)) continue
        const cont = cj.from > 0
        // pitches above the root nearest the first note (a line may start on any chord tone)
        const base = notes[0] - ((notes[0] - cj.root + 120) % 12)
        const rel = notes.map((x) => x - base)
        // inner notes stay in the chord's scale, the last one may approach by step
        const sc = new Set(harmony(cj.q).scale)
        const clean = rel.every((x, q) => sc.has(((x % 12) + 12) % 12) || (q === rel.length - 1 && Math.abs(next - notes[q]) <= 2) || (q > 0 && q < rel.length - 1 && Math.abs(rel[q + 1] - x) === 1 && Math.abs(x - rel[q - 1]) <= 2))
        if (!clean) continue
        if (!cont && rel[0] % 12 !== 0 && ![3, 4, 7].includes(rel[0] % 12)) continue
        const to = (nx.root - cj.root + 12) % 12
        const same = nx.from > 0 ? 'x' : String(to)
        const key = `${chordClass(cj.q)}${L}${cont ? 'c' : ''}>${same}|${rel.join(',')}>${next - base}`
        cells[key] = (cells[key] ?? 0) + 1
        void start
      }
    }
    if (good > 8) used.push(`${b.song}:${good}`)
  }
  writeFileSync(`/tmp/learn-bass.${part}.json`, JSON.stringify({ cells, n, used }))
}
