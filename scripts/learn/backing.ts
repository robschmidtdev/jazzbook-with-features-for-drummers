// Backing tracks lined up with the library chart of the tune named in their title: a constant-tempo
// beat fit from the bass and drums, then the key, tempo level and first bar that suit the harmony best.
import { readdirSync, readFileSync } from 'node:fs'
import { align, chartBeats, ROOT, songs, type BeatChord, type Note } from './data'

export interface Backing { id: string; title: string; song: string; groove: string; tempo: number; beats: number[]; chart: (BeatChord | undefined)[]; piano: Note[]; bass: Note[]; drums: Note[]; score: number; fit: number }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ'’‘]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

/** how sharply the onsets pile up on one phase of period p */
function comb(on: [number, number][], p: number): { mag: number; phase: number } {
  let [re, im, w] = [0, 0, 0]
  for (const [t, v] of on) {
    const a = (2 * Math.PI * t) / p
    re += v * Math.cos(a)
    im += v * Math.sin(a)
    w += v
  }
  return { mag: Math.hypot(re, im) / w, phase: (Math.atan2(im, re) / (2 * Math.PI)) * p }
}

export function candidates(title: string) {
  const t = ` ${norm(title)} `
  const seen = new Set<string>()
  return songs.filter((s) => {
    const n = norm(s.title)
    if (n.length < 5 || !t.includes(` ${n} `) || seen.has(n)) return false
    seen.add(n)
    return true
  }).sort((a, b) => b.title.length - a.title.length).slice(0, 2)
}

export function readBacking(id: string) {
  const n = JSON.parse(readFileSync(`${ROOT}/backings/${id}/notes.json`, 'utf8')) as Record<string, [number, number, number, number][]>
  const m = JSON.parse(readFileSync(`${ROOT}/backings/${id}/metadata.json`, 'utf8'))
  const f = (k: string) => (n[k] ?? []).map(([t, d, p, v]) => ({ t, d, p, v })).sort((a, b) => a.t - b.t)
  return { id, title: m.row.title as string, levels: m.segments[0].levels as Record<string, number>, piano: f('piano'), bass: f('bass'), drums: f('drums') }
}

/** the steadiest quarter-note grids (period, phase) of a track, best first */
export function grids(bass: Note[], drums: Note[]) {
  const on: [number, number][] = [...bass.map((n): [number, number] => [n.t, 1.5]), ...drums.filter((n) => n.p !== 38).map((n): [number, number] => [n.t, n.v / 100])]
  const T = Math.max(...on.map((x) => x[0]))
  // coarse on a third of the onsets, then fine around the peaks
  const peaks: { p: number; mag: number }[] = []
  for (let p = 0.22; p < 1.1; p += (p * p) / T / 5) peaks.push({ p, mag: comb(on, p).mag })
  const top = peaks.filter((x, i) => x.mag >= (peaks[i - 1]?.mag ?? 0) && x.mag >= (peaks[i + 1]?.mag ?? 0)).sort((a, b) => b.mag - a.mag).slice(0, 6)
  return { T, top: top.map((x) => ({ ...x, phase: comb(on, x.p).phase })) }
}

export function alignBacking(id: string): Backing | null {
  const b = readBacking(id)
  const cands = candidates(b.title)
  if (!cands.length || b.bass.length < 60 || b.drums.length < 20) return null
  const { T, top } = grids(b.bass, b.drums)
  const notes = [...b.piano, ...b.bass]
  let best: Backing | null = null
  for (const song of cands) {
    const charts = Array.from({ length: 12 }, (_, sh) => chartBeats(song.music, 10, sh))
    for (const g of top.slice(0, 4)) {
      const beats: number[] = []
      for (let t = ((g.phase % g.p) + g.p) % g.p; t < T + g.p; t += g.p) beats.push(t)
      for (let sh = 0; sh < 12; sh++) {
        const a = align(notes, beats, charts[sh], 36)
        if (!best || a.score > best.score + 0.01) best = { ...b, song: song.title, groove: song.groove || song.style, tempo: 60 / g.p, beats, chart: beats.map((_, i) => charts[sh][i + a.offset]), score: a.score, fit: g.mag }
      }
    }
  }
  return best
}

if (import.meta.main) {
  const ids = readdirSync(`${ROOT}/backings`)
  const [part, of] = [Number(process.argv[2] ?? 0), Number(process.argv[3] ?? 1)]
  for (let i = part; i < ids.length; i += of) {
    const r = alignBacking(ids[i])
    if (r) console.log([r.score.toFixed(2), r.fit.toFixed(2), r.tempo.toFixed(0), r.id, r.song, r.groove, r.beats.length].join('|'))
  }
}
