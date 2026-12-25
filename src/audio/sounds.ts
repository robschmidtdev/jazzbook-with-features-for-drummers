// The piano, Rhodes, guitar and brush recordings, shared by the player (sampler.ts) and
// scripts/build-voices.ts, which says where each one comes from. They live in public/samples/v4.

export type Guitar = 'nylon' | 'steel' | 'archtop'

/** a piano note every third semitone, each at six strengths, soft to hard */
export const PIANO = { lo: 36, hi: 84, step: 3, layers: 6 }
/** the electric piano was recorded on these keys, at four strengths */
export const RHODES = { keys: [35, 40, 45, 50, 55, 59, 62, 65, 71, 76, 81, 86], layers: 4 }

/** open strings, low to high */
export const STRINGS = [40, 45, 50, 55, 59, 64]
/** frets recorded on each string of the nylon and steel guitars; the ones between are a semitone away */
export const FRETS = [1, 4, 7, 10]
/** strokes: 1 the thumb or a soft finger, 2 the comping stroke, 3 an accent */
export const STROKES = [1, 2, 3]
/** the lowest string each stroke is needed on, and the highest */
export const STROKE_STRINGS: Record<number, [number, number]> = { 1: [0, 3], 2: [0, 5], 3: [1, 5] }
/** the archtop: notes across the neck, three strengths, two takes of each */
export const ARCHTOP = { keys: [40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75], layers: 3, takes: 2 }
/** strings deadened by the left hand */
export const SCRATCHES = 4

/** brushes: six seconds each of stirring the snare, shaped into strokes as they are played, and taps from soft to hard */
export const STIRS = { takes: 4, seconds: 6 }
export const TAPS = { layers: 4, takes: 4 }

export const pianoId = (key: number, layer: number) => `v4/piano/${key}-${layer}`
export const rhodesId = (key: number, layer: number) => `v4/rhodes/${key}-${layer}`
export const stringId = (guitar: Guitar, string: number, fret: number, stroke: number) => `v4/${guitar}/${string}-${fret}-${stroke}`
export const archtopId = (key: number, layer: number, take: number) => `v4/archtop/${key}-${layer}-${take}`
export const scratchId = (n: number) => `v4/archtop/scratch-${n}`
export const stirId = (take: number) => `v4/brush/stir-${take}`
export const tapId = (layer: number, take: number) => `v4/brush/tap-${layer}-${take}`

/** every file, for the build script and the tests */
export function allSounds(): string[] {
  const range = (n: number) => Array.from({ length: n }, (_, i) => i)
  const out: string[] = []
  for (let k = PIANO.lo; k <= PIANO.hi; k += PIANO.step) for (const l of range(PIANO.layers)) out.push(pianoId(k, l))
  for (const k of RHODES.keys) for (const l of range(RHODES.layers)) out.push(rhodesId(k, l))
  for (const g of ['nylon', 'steel'] as const) for (const s of STROKES) for (let i = STROKE_STRINGS[s][0]; i <= STROKE_STRINGS[s][1]; i++) for (const f of FRETS) out.push(stringId(g, i, f, s))
  for (const k of ARCHTOP.keys) for (const l of range(ARCHTOP.layers)) for (const t of range(ARCHTOP.takes)) out.push(archtopId(k, l, t))
  for (const n of range(SCRATCHES)) out.push(scratchId(n))
  for (const t of range(STIRS.takes)) out.push(stirId(t))
  for (const l of range(TAPS.layers)) for (const t of range(TAPS.takes)) out.push(tapId(l, t))
  return out
}
