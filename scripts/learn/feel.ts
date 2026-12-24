// Feel of 1,294 piano trio recordings: the swing ratio, who plays ahead of or behind the beat, and
// how the ride, the bass skips and the comping thin out as the tempo goes up.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { csv, ROOT } from './data'

const dir = `${ROOT}/jazz-trio-database`
const bins = [60, 80, 100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 320]
const binOf = (t: number) => bins.findLastIndex((b) => t >= b)
interface B { n: number; swing: number[]; drumOff: number[][]; bassOff: number[]; bassLag: number[]; pianoLag: number[]; barHits: Record<string, number>; bassEighth: number[]; bassEighthN: number }
const acc: B[] = bins.map(() => ({ n: 0, swing: [], drumOff: [[], [], [], []], bassOff: [], bassLag: [], pianoLag: [], barHits: {}, bassEighth: [0, 0, 0, 0], bassEighthN: 0 }))
const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN)
let meters: Record<string, number> = {}
for (const d of readdirSync(dir)) {
  if (!d.includes('-')) continue
  const meta = readFileSync(`${dir}/${d}/metadata.json`, 'utf8')
  const tempo = Number(/"tempo": ([\d.]+)/.exec(meta)?.[1])
  const meter = Number(/"time_signature": (\d)/.exec(meta)?.[1])
  meters[meter] = (meters[meter] ?? 0) + 1
  if (!(tempo > 60) || meter !== 4) continue
  const rows = csv(`${dir}/${d}/beats.csv`).slice(1).map((r) => r.slice(1).map((x) => (x === '' ? NaN : Number(x))))
  const on = (f: string) => readFileSync(`${dir}/${d}/${f}_onsets.csv`, 'utf8').trim().split(/\s+/).map(Number)
  const drums = on('drums')
  const bass = on('bass')
  const b = acc[binOf(tempo)]
  b.n++
  const beatPos: number[] = []
  const [dl, pl]: number[][] = [[], []]
  let di = 0
  let bi = 0
  for (let i = 0; i + 1 < rows.length; i++) {
    const [t, p, bs, dr, m] = rows[i]
    const len = rows[i + 1][0] - t
    if (len < 0.12 || len > 1.2) continue
    // against the drummer, who is the clock of the band
    if (dr === dr && bs === bs) dl.push(bs - dr)
    if (dr === dr && p === p) pl.push(p - dr)
    let hit = 0
    while (di < drums.length && drums[di] < t + len * 0.25) di++
    for (let j = di; j < drums.length && drums[j] < t + len * 0.9; j++) {
      const ph = (drums[j] - t) / len
      if (ph > 0.42 && ph < 0.85) {
        hit = 1
        b.swing.push(ph)
      }
    }
    if (m >= 1 && m <= 4) b.drumOff[m - 1].push(hit)
    beatPos.push(m)
    let bh = 0
    while (bi < bass.length && bass[bi] < t + len * 0.25) bi++
    for (let j = bi; j < bass.length && bass[j] < t + len * 0.85; j++) bh = 1
    if (m >= 1 && m <= 4) {
      b.bassEighth[m - 1] += bh
      if (m === 1) b.bassEighthN++
    }
    // off-beat pattern of the bar
    if (m === 4 && b.drumOff[3].length && beatPos.slice(-4).join() === '1,2,3,4') {
      const k = [0, 1, 2, 3].map((q) => b.drumOff[q][b.drumOff[q].length - 1]).join('')
      b.barHits[k] = (b.barHits[k] ?? 0) + 1
    }
  }
  b.bassLag.push(med(dl))
  b.pianoLag.push(med(pl))
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1)
console.log('meters', JSON.stringify(meters))
for (let i = 0; i < bins.length; i++) {
  const b = acc[i]
  if (!b.n) continue
  const h = Array(9).fill(0)
  for (const s of b.swing) h[Math.min(8, Math.floor((s - 0.4) / 0.05))]++
  const pats = Object.entries(b.barHits).sort((x, y) => y[1] - x[1])
  const T = pats.reduce((a, x) => a + x[1], 0)
  console.log(bins[i], 'n', b.n, 'offbeat', med(b.swing).toFixed(3), 'hist.4+.05', h.map((x) => Math.round((100 * x) / b.swing.length)).join(' '), '| drum off 1-4', b.drumOff.map((x) => mean(x).toFixed(2)).join(' '), '| bass-drum ms', (med(b.bassLag.filter((x) => x === x)) * 1000).toFixed(0), 'piano-drum ms', (med(b.pianoLag.filter((x) => x === x)) * 1000).toFixed(0), '| bass 8ths', b.bassEighth.map((x) => (x / b.bassEighthN).toFixed(2)).join(' '))
  console.log('   ride bars', pats.slice(0, 8).map(([k, v]) => `${k}:${Math.round((100 * v) / T)}`).join(' '))
}

// the off-beats of a whole bar, "1101" being swung eighths after beats 1, 2 and 4, per thousand bars
const zones: [number, number, number][] = [[90, 100, 139], [150, 140, 179], [200, 180, 219], [250, 220, 400]]
const table = zones.map(([at, lo, hi]) => {
  const sum = Array(16).fill(0)
  acc.forEach((b, i) => {
    if (bins[i] >= lo && bins[i] <= hi) for (const k in b.barHits) sum[parseInt(k, 2)] += b.barHits[k]
  })
  const T = sum.reduce((a, x) => a + x, 0)
  return [at, ...sum.map((x) => Math.round((1000 * x) / T))]
})
writeFileSync('/tmp/learn-feel.json', JSON.stringify(table))
