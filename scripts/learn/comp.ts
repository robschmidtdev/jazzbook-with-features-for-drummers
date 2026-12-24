// Comping of the play-alongs as chord hits on the beat grid, next to the chord of the chart.
import { readFileSync } from 'node:fs'
import { align, chartBeats, fit, playalongs, readMidi, ROOT, songs, type BeatChord, type Note } from './data'

export interface Hit { at: number; phase: number; dur: number; vel: number; notes: Note[] }
export interface Comp { title: string; family: string; tempo: number; meter: number; hits: Hit[]; chart: (BeatChord | undefined)[]; beats: number[]; score: number }

export function family(style: string, tempo: number): string {
  if (/Bossa/.test(style)) return 'bossa'
  if (/Latin/.test(style)) return 'latin'
  if (/Waltz/.test(style)) return 'waltz'
  if (/Ballad/.test(style)) return 'ballad'
  return tempo > 195 ? 'up' : tempo < 135 ? 'medium' : 'mediumup'
}

export function hitsOf(notes: Note[], beats: number[], gap = 0.045): Hit[] {
  const out: Hit[] = []
  let i = 0
  let k = 0
  while (i < notes.length) {
    const g = [notes[i]]
    let j = i + 1
    while (j < notes.length && notes[j].t - g[g.length - 1].t < gap && notes[j].t - g[0].t < gap * 2) g.push(notes[j++])
    i = j
    const t = [...g].sort((a, b) => a.t - b.t)[g.length >> 1].t
    while (k + 1 < beats.length && beats[k + 1] <= t + 0.03) k++
    while (k > 0 && beats[k] > t + 0.03) k--
    if (t < beats[0] - 0.03 || k + 1 >= beats.length) continue
    const len = beats[k + 1] - beats[k]
    const phase = (t - beats[k]) / len
    const durs = g.map((n) => n.d).sort((a, b) => a - b)
    out.push({ at: k, phase, dur: durs[durs.length >> 1] / len, vel: g.reduce((a, n) => a + n.v, 0) / g.length, notes: g.sort((a, b) => a.p - b.p) })
  }
  return out
}

/**
 * Pianists play the next chord early on the off-beat, so matching notes alone tends to put the chart a
 * beat ahead of the band. Judge each hit by the chord it could be playing instead, late charts first.
 */
function refine(hits: Hit[], chart: BeatChord[], from: number): number {
  let [best, at] = [-Infinity, from]
  for (let o = from - 3; o <= from + 2; o++) {
    let [s, n] = [0, 0]
    for (const h of hits) {
      const cur = chart[h.at + o]
      if (h.notes.length < 2 || !cur || cur.root < 0) continue
      const f = (c: BeatChord) => h.notes.reduce((a, x) => a + fit(c.q)[(x.p - c.root + 120) % 12], 0) / h.notes.length
      const next = chart[h.at + o + 1]
      s += h.phase > 0.4 && next && next.from === 0 && next.root >= 0 ? Math.max(f(cur), f(next)) : f(cur)
      n++
    }
    if (n && s / n > best + 0.004) (best = s / n, at = o)
  }
  return at
}

export function loadComps(minScore = 0.41): Comp[] {
  const out: Comp[] = []
  for (const p of playalongs()) {
    const song = songs.find((s) => s.id === p.songId)!
    const notes = readMidi(`${ROOT}/playalongs/${p.folder}/piano.mid`)
    const beats: number[] = JSON.parse(readFileSync(`${ROOT}/playalongs/${p.folder}/beats.json`, 'utf8')).beats
    let best: { sh: number; a: ReturnType<typeof align>; chart: BeatChord[] } | null = null
    for (const sh of p.title === 'Blue Bossa' ? [0] : [0, 9, 5]) {
      const chart = chartBeats(song.music, 12, sh)
      const a = align(notes, beats, chart, 12)
      if (!best || a.score > best.a.score + 0.03) best = { sh, a, chart }
    }
    if (best!.a.score < minScore) continue
    const iv = beats.slice(1).map((x, i) => x - beats[i]).sort((a, b) => a - b)
    const tempo = 60 / iv[iv.length >> 1]
    const all = hitsOf(notes, beats)
    const offset = refine(all, best!.chart, best!.a.offset)
    const at = beats.map((_, i) => best!.chart[i + offset])
    const meter = at.find((c) => c)?.beats ?? 4
    out.push({ title: p.title, family: family(p.style, tempo), tempo, meter, hits: all, chart: at, beats, score: best!.a.score })
  }
  return out
}
