// Holds the band next to the recordings it learned from: the same measurements on both.
// Usage: bun scripts/learn/check.ts [v3 | v4] [family...], medium and mediumup also print the walking bass
import * as v3 from '../../src/audio/v3/engine'
import * as v4 from '../../src/audio/v4/engine'
import { learnedTables } from './tables'
import { songs } from './data'
import { loadComps } from './comp'
import { placed } from './voicings'

interface Row { hits: number[]; bars: number; size: number[]; low: number[]; top: number[]; step: number[]; moved: number; again: number }
const row = (n: number): Row => ({ hits: Array(n).fill(0), bars: 0, size: [], low: [], top: [], step: [], moved: 0, again: 0 })
const q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))]
const show = (name: string, r: Row) => console.log(name.padEnd(18), (r.hits.reduce((a, b) => a + b, 0) / r.bars).toFixed(2), 'hits/bar |', r.hits.map((x) => (x / r.bars).toFixed(2)).join(' '), '| notes', (r.size.reduce((a, b) => a + b, 0) / r.size.length).toFixed(1), 'low', [0.1, 0.5, 0.9].map((p) => q(r.low, p)).join('/'), 'top', [0.1, 0.5, 0.9].map((p) => q(r.top, p)).join('/'), '| top note stays', Math.round((100 * r.step.filter((x) => x === 0).length) / r.step.length) + '%', 'by step', Math.round((100 * r.step.filter((x) => x && Math.abs(x) <= 2).length) / r.step.length) + '%', 'leaps>4', Math.round((100 * r.step.filter((x) => Math.abs(x) > 4).length) / r.step.length) + '%', '| new voicing on the same chord', Math.round((100 * r.moved) / (r.moved + r.again)) + '%')

const real: Record<string, Row> = {}
for (const c of loadComps()) {
  const r = (real[c.family] ??= row(c.meter * 2))
  r.bars += c.chart.filter((b) => b && b.beat === 0).length
  let prev: ReturnType<typeof placed>[number] | null = null
  for (const p of placed(c)) {
    const b = c.chart[p.slot >> 1]!
    if (b.beats !== c.meter) continue
    r.hits[b.beat * 2 + (p.slot % 2)]++
    const n = p.hit.notes.map((x) => x.p)
    r.size.push(n.length)
    r.low.push(n[0])
    r.top.push(n[n.length - 1])
    if (prev && p.slot - prev.slot <= 8) {
      r.step.push(n[n.length - 1] - prev.hit.notes.at(-1)!.p)
      if (prev.chord.root === p.chord.root && prev.chord.q === p.chord.q) prev.hit.notes.map((x) => x.p).join() === n.join() ? r.again++ : r.moved++
    }
    prev = p
  }
}

const tests: [string, string, number, (s: (typeof songs)[number]) => boolean][] = [
  ['medium', 'Jazz-Medium Swing', 118, (s) => /Medium Swing/.test(s.groove + s.style)],
  ['mediumup', 'Jazz-Medium Up Swing', 160, (s) => /Medium (Up )?Swing/.test(s.groove + s.style)],
  ['up', 'Jazz-Up Tempo Swing', 235, (s) => /Up Tempo/.test(s.groove + s.style)],
  ['ballad', 'Jazz-Ballad Swing', 70, (s) => /Ballad/.test(s.groove + s.style)],
  ['bossa', 'Jazz-Bossa Nova', 145, (s) => /Bossa/.test(s.groove + s.style)],
  ['waltz', 'Jazz-Waltz', 145, (s) => /Waltz/.test(s.groove + s.style)],
]
const bass = { step: Array(25).fill(0), abs: [] as number[], turn: 0, turns: 0 }
const { buildPerformance, DEFAULT_SETTINGS } = process.argv.includes('v3') ? v3 : v4
const only = process.argv.slice(2).filter((x) => x !== 'v3' && x !== 'v4')
for (const [fam, style, tempo, pick] of tests) {
  if (only.length && !only.includes(fam)) continue
  const meter = fam === 'waltz' ? 3 : 4
  const r = row(meter * 2)
  const list = songs.filter((s) => pick(s) && !/T(?!44|34)/.test(s.music) && (/T34/.test(s.music) === (meter === 3)))
  for (const song of list.filter((_, i) => i % Math.ceil(list.length / 24) === 0)) {
    const p = buildPerformance(song, { ...DEFAULT_SETTINGS, countIn: 'off', style, tempo, repeats: 3, instruments: { chords: 'piano', pad: 'off', bass: 'bass', drums: 'off' } })
    const spb = 60 / tempo
    const bars = p.visuals.filter((v) => v.beat === 0)
    const groups: { t: number; n: number[] }[] = []
    for (const e of p.events) {
      if (e.kind !== 'note' || e.track !== 'chords') continue
      const g = groups[groups.length - 1]
      if (g && e.time - g.t < 0.06) g.n.push(e.midi)
      else groups.push({ t: e.time, n: [e.midi] })
    }
    let i = 0
    let prev: { t: number; n: number[] } | null = null
    r.bars += bars.length
    for (const g of groups) {
      while (i + 1 < bars.length && bars[i + 1].time <= g.t + 0.02) i++
      const x = (g.t - bars[i].time) / spb
      if (x >= meter) continue
      const beat = Math.floor(x + 0.05)
      r.hits[Math.min(meter * 2 - 1, beat * 2 + (x - beat > 0.35 ? 1 : 0))]++
      g.n.sort((a, b) => a - b)
      r.size.push(g.n.length)
      r.low.push(g.n[0])
      r.top.push(g.n[g.n.length - 1])
      if (prev && g.t - prev.t <= 4 * spb) {
        r.step.push(g.n[g.n.length - 1] - prev.n[prev.n.length - 1])
        const m = p.measures[bars[i].measure]
        if (m.chords.length === 1 && prev.t > bars[i].time - 0.02) prev.n.join() === g.n.join() ? r.again++ : r.moved++
      }
      prev = g
    }
    if (fam === 'medium' || fam === 'mediumup') {
      const line = p.events.filter((e) => e.kind === 'note' && e.track === 'bass' && e.vel > 0.42) as { time: number; midi: number }[]
      for (let k = 2; k < line.length; k++) {
        const d = line[k].midi - line[k - 1].midi
        const e = line[k - 1].midi - line[k - 2].midi
        if (Math.abs(d) <= 12) bass.step[d + 12]++
        if (d && e) (bass.turns++, Math.sign(d) !== Math.sign(e) && bass.turn++)
        bass.abs.push(line[k].midi)
      }
    }
  }
  if (real[fam]) show(`${fam} recorded`, real[fam])
  show(`${fam} ours`, r)
}
const T = bass.step.reduce((a, b) => a + b, 0)
if (!T) process.exit(0)
const L = learnedTables()
const pct = (a: number[]) => {
  const t = a.reduce((x, y) => x + y, 0)
  const sum = (f: (d: number) => boolean) => Math.round((100 * a.reduce((x, y, i) => x + (f(i - 12) ? y : 0), 0)) / t) + '%'
  return `same ${sum((d) => d === 0)} half ${sum((d) => Math.abs(d) === 1)} whole ${sum((d) => Math.abs(d) === 2)} thirds ${sum((d) => Math.abs(d) === 3 || Math.abs(d) === 4)} fourths/fifths ${sum((d) => Math.abs(d) >= 5 && Math.abs(d) <= 7)} wider ${sum((d) => Math.abs(d) > 7)}`
}
console.log('walking recorded  ', pct(L.steps), '| turns', L.turn)
console.log('walking ours      ', pct(bass.step), '| turns', (bass.turn / bass.turns).toFixed(2), '| range', [0.02, 0.1, 0.5, 0.9, 0.98].map((p) => q(bass.abs, p)).join('/'), 'of', T)
