// What the band plays, laid out for a piano roll that reads down the page: time in beats, so that
// every bar of a tune is as tall as the next whatever the tempo does.
import type { Performance, Visual } from '../audio/engine'
import { resolvedChords, type Measure } from './chart'
import { chordIntervals, chordTones, pitchClass, type Chord } from './chords'

export interface RollNote { midi: number; y: number; len: number; vel: number }
/** notes struck together */
export interface RollHit { y: number; notes: RollNote[]; /** the chord they play, which may be the next one a little early */ chord: Chord | null; transpose: number; inst: string }
export interface RollBar { y: number; beats: number; order: number; measure: number; chorus: number; transpose: number; intro: boolean; chords: { y: number; chord: Chord | null }[]; section?: string }
export interface Roll { bars: RollBar[]; hits: RollHit[]; bass: RollNote[]; beats: number; /** beats at a time in the performance */ at: (time: number) => number }

/** strummed or rolled notes this close (seconds) belong to one chord */
const TOGETHER = 0.036

export function buildRoll(perf: Performance): Roll {
  const { measures } = perf
  const played = perf.visuals.filter((v) => v.order >= 0 && v.measure >= 0)
  const downs: Visual[] = []
  for (const v of played) {
    const q = downs[downs.length - 1]
    // a bar taken up in the middle still starts one
    if (!q || v.beat === 0 || v.order !== q.order || v.measure !== q.measure) downs.push(v)
  }
  const bars: RollBar[] = []
  const times: number[] = []
  let y = 0
  downs.forEach((v, i) => {
    const until = downs[i + 1]?.time ?? perf.end
    const beats = Math.max(1, Math.round(((until - v.time) * v.tempo) / 60))
    const m = measures[v.measure]
    const scale = m.beats ? beats / m.beats : 1
    bars.push({
      y, beats, order: v.order, measure: v.measure, chorus: v.chorus, transpose: v.transpose, intro: !!v.intro, section: m.section,
      chords: resolvedChords(measures, v.measure).map((c) => ({ y: y + c.beat * scale, chord: named(measures, v.measure, c.chord) })),
    })
    times.push(v.time)
    y += beats
  })
  times.push(perf.end)

  const at = (time: number) => {
    if (!bars.length) return 0
    let [lo, hi] = [0, bars.length - 1]
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (times[mid] <= time) lo = mid
      else hi = mid - 1
    }
    const b = bars[lo]
    const f = (time - times[lo]) / Math.max(0.001, times[lo + 1] - times[lo])
    // the last chord rings on past the last bar
    return b.y + b.beats * f
  }

  const changes = bars.flatMap((b) => b.chords.map((c) => ({ ...c, transpose: b.transpose })))
  let k = 0
  const note = (e: { midi: number; time: number; dur: number; vel: number }): RollNote => {
    const top = at(e.time)
    return { midi: e.midi, y: top, len: Math.max(0.05, at(e.time + e.dur) - top), vel: e.vel }
  }
  const hits: RollHit[] = []
  const bass: RollNote[] = []
  let last = -Infinity
  for (const e of perf.events) {
    if (e.kind !== 'note') continue
    if (e.track === 'bass') bass.push(note(e))
    if (e.track !== 'chords') continue
    const hit = hits[hits.length - 1]
    const n = note(e)
    if (hit && e.time - last < TOGETHER) hit.notes.push(n)
    else hits.push({ y: n.y, notes: [n], chord: null, transpose: 0, inst: e.inst })
    last = e.time
  }
  for (const h of hits) {
    h.notes.sort((a, b) => a.midi - b.midi)
    // on the beat, give or take the player's feel
    while (k + 1 < changes.length && changes[k + 1].y <= h.y + 0.12) k++
    let c = changes[k]
    const next = changes[k + 1]
    if (next && next.y - h.y < 0.62 && fit(h.notes, next) > fit(h.notes, c)) c = next
    h.chord = c?.chord ?? null
    h.transpose = c?.transpose ?? 0
  }
  return { bars, hits, bass, beats: y, at }
}

/** a chord written only as a new bass note keeps the root before it */
function named(measures: Measure[], index: number, chord: Chord | null): Chord | null {
  if (chord?.root !== 'W') return chord
  for (let i = index; i >= 0; i--) for (const c of [...measures[i].chords].reverse()) {
    if (c.chord && c.chord.root !== 'W') return { ...c.chord, bass: chord.bass }
  }
  return null
}

/** how well notes suit a chord: its own tones count, a clash with its third or seventh counts against */
function fit(notes: RollNote[], c: { chord: Chord | null; transpose: number }): number {
  if (!c.chord) return -99
  const root = pitchClass(c.chord.root) + c.transpose
  const own = chordIntervals(c.chord.quality)
  const { third, seventh } = chordTones(c.chord.quality)
  let n = 0
  for (const x of notes) {
    const i = (((x.midi - root) % 12) + 12) % 12
    if (own.includes(i)) n += 1
    else if ((third !== null && (i === 3 || i === 4)) || (seventh !== null && (i === 10 || i === 11))) n -= 2
  }
  return n / notes.length
}

/** a note as part of its chord: 1, ♭3, 5, ♭7, 9, ♯11, 13 */
export function chordDegree(midi: number, chord: Chord, transpose: number): string {
  const { third, fifth, seventh, sus } = chordTones(chord.quality)
  const i = (((midi - pitchClass(chord.root) - transpose) % 12) + 12) % 12
  switch (i) {
    case 0: return '1'
    case 1: return '♭9'
    case 2: return sus === 2 ? '2' : '9'
    case 3: return third === 3 ? '♭3' : '♯9'
    case 4: return '3'
    case 5: return sus === 5 ? '4' : '11'
    case 6: return fifth === 6 ? '♭5' : '♯11'
    case 7: return '5'
    case 8: return fifth === 8 ? '♯5' : '♭13'
    case 9: return seventh === 9 ? '°7' : seventh === null ? '6' : '13'
    case 10: return '♭7'
    default: return '7'
  }
}

const BLACK = new Set([1, 3, 6, 8, 10])
export const isBlack = (midi: number) => BLACK.has(((midi % 12) + 12) % 12)
export interface Key { midi: number; /** left edge and width, as shares of the keyboard */ x: number; w: number; black: boolean }
/** real piano keys from lo to hi, widened to white keys at both ends */
export function pianoKeys(lo: number, hi: number): Key[] {
  if (isBlack(lo)) lo--
  if (isBlack(hi)) hi++
  let whites = 0
  for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites++
  const w = 1 / whites
  let i = 0
  return Array.from({ length: hi - lo + 1 }, (_, k) => {
    const midi = lo + k
    return isBlack(midi) ? { midi, x: (i - 0.32) * w, w: 0.64 * w, black: true } : { midi, x: i++ * w, w, black: false }
  })
}

/** the keys to show: two octaves at least, and room for everything played */
export function rollRange(roll: Roll, withBass: boolean): [number, number] {
  let [lo, hi] = [Infinity, -Infinity]
  for (const h of roll.hits) for (const n of h.notes) (lo = Math.min(lo, n.midi), hi = Math.max(hi, n.midi))
  if (withBass) for (const n of roll.bass) (lo = Math.min(lo, n.midi), hi = Math.max(hi, n.midi))
  if (lo > hi) return [48, 72]
  while (hi - lo < 24) (lo--, hi++)
  return [lo, hi]
}
