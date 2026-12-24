// Shared by the players: note types, reading the notation, and where a beat falls in time.
import type { Drum } from '../../drums'
import type { Harm } from './harmony'
import type { Groove, Levels, Two } from './parts'
import type { Span } from './plan'
import type { Rng } from './rng'

export interface Note {
  time: number
  dur: number
  midi: number
  vel: number
  /** played with a pick rather than fingers (guitar) */
  pick?: boolean
}
export interface Hit {
  time: number
  drum: Drum
  vel: number
  /** semitones up or down from the recording */
  tune?: number
  /** seconds a brush sweeps, or an open hi-hat rings before it closes */
  dur?: number
}

export type Comping = 'sparse' | 'normal' | 'busy' | 'long'

/** neighbouring spans that share a groove, played as one stretch */
export interface Run {
  spans: Span[]
  /** the span after the run, to lead into */
  after: Span | null
  groove: Groove
}

export const frac = (x: number) => x - Math.floor(x + 1e-6)

/** a written beat placed by the groove's swing */
export function swung(g: Groove, s: Span, beat: number): number {
  const f = frac(beat)
  const base = beat - f
  if (g.swing && Math.abs(f - 0.5) < 0.01) return base + (s.compound ? 2 / 3 : g.swing(60 / s.spb))
  if (g.swing16) {
    if (Math.abs(f - 0.25) < 0.01) return base + g.swing16 / 2
    if (Math.abs(f - 0.75) < 0.01) return base + 0.5 + g.swing16 / 2
  }
  return beat
}

export const when = (g: Groove, s: Span, beat: number) => s.at(swung(g, s, beat))

export const line = (two: Two, odd: 0 | 1) => (typeof two === 'string' ? two : two[odd])

/** the steps of a pattern that fall inside the span; `beats` is what the whole string covers */
export function steps(text: string, beats: number, span: Span): { beat: number; ch: string }[] {
  const per = text.length / beats
  const out: { beat: number; ch: string }[] = []
  for (let i = 0; i < text.length; i++) {
    const beat = i / per
    if (beat >= span.beats - 0.01) break
    if (text[i] !== '.') out.push({ beat, ch: text[i] })
  }
  return out
}

export const levelOf = (energy: number) => (energy < 0.5 ? 0 : energy < 0.7 ? 1 : 2) as 0 | 1 | 2

/** each section keeps one part; the next may take another */
export function choosePart<T>(levels: Levels<T>, level: number, rng: Rng, last?: T): T {
  const xs = levels[Math.max(0, Math.min(2, level))]
  const fresh = xs.filter((x) => x !== last)
  return rng.pick(fresh.length && rng.chance(0.6) ? fresh : xs)
}

/** the chord sounding at a beat of span `i`, reading on into the spans after it */
export function chordAt(run: Run, i: number, beat: number): Harm | null {
  let s: Span | null = run.spans[i]
  let k = i
  while (s && beat >= s.beats - 0.02) {
    beat -= s.beats
    k++
    s = run.spans[k] ?? (k === run.spans.length ? run.after : null)
  }
  if (!s) return run.spans[run.spans.length - 1].chords.at(-1)?.harm ?? null
  return (s.chords.findLast((c) => c.start <= beat + 0.02) ?? s.chords[0])?.harm ?? null
}

export const sameChord = (a: Harm | null, b: Harm | null) => a === b || (!!a && !!b && a.root === b.root && a.quality === b.quality && a.bass === b.bass)
