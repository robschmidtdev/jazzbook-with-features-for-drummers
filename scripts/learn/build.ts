// Distils the transcriptions into src/audio/learned.ts: voicings, walking lines and
// feel as counts and short shuffled patterns, never a recording as played.
// Usage: TRANSCRIPTIONS=<folder> bun scripts/learn/build.ts
import { readFileSync, writeFileSync } from 'node:fs'
import { chordClass, harmony } from '../../src/audio/theory'
import { loadComps } from './comp'
import { placed } from './voicings'

const PARTS = 8
const feel = Bun.spawn(['nice', 'bun', new URL('./feel.ts', import.meta.url).pathname], { stdout: 'ignore' }).exited
await Promise.all(Array.from({ length: PARTS }, (_, i) => Bun.spawn(['nice', 'bun', new URL('./bass.ts', import.meta.url).pathname, String(i), String(PARTS)], { stdout: 'ignore' }).exited))

await feel
// ---------- piano ----------
const comps = loadComps()
const tables: Record<string, Map<string, number>> = {}
const steps: Record<string, number> = {}
for (const c of comps) {
  let prev: number | null = null
  let at = 0
  for (const p of placed(c)) {
    const top = p.hit.notes.at(-1)!.p
    if (prev !== null && p.slot - at <= 8 && Math.abs(top - prev) <= 9) steps[top - prev] = (steps[top - prev] ?? 0) + 1
    ;[prev, at] = [top, p.slot]
    const h = harmony(p.chord.q)
    const pc = p.hit.notes.map((n) => (n.p - p.chord.root + 120) % 12)
    const guides = h.required.filter((x) => x === h.tones.third || x === h.tones.seventh)
    if (!pc.every((x) => h.allowed.has(x)) || !guides.every((x) => pc.includes(x)) || pc.length > 6) continue
    // a semitone at the bottom, or notes a hand cannot reach together, are transcription slips
    const base = p.hit.notes[0].p - pc[0]
    const rel = p.hit.notes.map((n) => n.p - base)
    if (new Set(rel).size !== rel.length || rel[rel.length - 1] - rel[0] > 28 || rel.some((x, i) => i > 0 && x - rel[i - 1] > 12)) continue
    const t = (tables[chordClass(p.chord.q)] ??= new Map())
    t.set(rel.join(' '), (t.get(rel.join(' ')) ?? 0) + 1)
  }
}
const voicings = Object.fromEntries(Object.entries(tables).map(([k, t]) => [k, [...t].filter(([, n]) => n >= (t.size > 300 ? 4 : 2)).sort((a, b) => b[1] - a[1]).slice(0, 110).map(([v, n]) => `${v}:${n}`).join('|')]))

// ---------- bass ----------
const cells: Record<string, number> = {}
const n: Record<string, number> = {}
for (let i = 0; i < PARTS; i++) {
  const j = JSON.parse(readFileSync(`/tmp/learn-bass.${i}.json`, 'utf8'))
  for (const k in j.cells) cells[k] = (cells[k] ?? 0) + j.cells[k]
  for (const k in j.n) n[k] = (n[k] ?? 0) + j.n[k]
}
const lines: Record<string, string> = {}
for (const [k, v] of Object.entries(cells).sort((a, b) => b[1] - a[1])) {
  const [g, c] = k.split('|')
  if (v < 2) continue
  lines[g] = (lines[g] ? lines[g] + '|' : '') + `${c.replace(/,/g, ' ').replace('>', ' ')}:${v}`
}
const hist = (prefix: string, lo: number, hi: number) => {
  const a = Array.from({ length: hi - lo + 1 }, (_, i) => n[`${prefix}:${i + lo}`] ?? 0)
  const T = a.reduce((x, y) => x + y, 0) || 1
  return a.map((x) => Math.round((1000 * x) / T))
}
const tones = Object.fromEntries(['M', 'D', 'm', 'h', 'o'].map((c) => [c, [0, 1, 2, 3].map((q) => hist(`tone:${c}:${q}`, 0, 11))]))

const stepList = Array.from({ length: 19 }, (_, i) => steps[i - 9] ?? 0)
const sT = stepList.reduce((a, b) => a + b, 0)

const out = `// Written by scripts/learn/build.ts from transcriptions of real players. Do not edit by hand.

/** voicings by chord class: semitones above the root (its lowest note within the first octave) and how often they were played */
export const VOICINGS: Record<string, string> = ${JSON.stringify(voicings, null, 1)}

/** how far the top note of the piano moves between chords, -9 to 9 semitones, per thousand */
export const TOP_STEPS = ${JSON.stringify(stepList.map((x) => Math.round((1000 * x) / sT)))}

/**
 * Walking lines over one chord by "class, beats, c when it carries on over the bar line > semitones to the next root (x: same chord)".
 * Semitones above the root, the last number is the note they lead to.
 */
export const LINES: Record<string, string> = ${JSON.stringify(lines, null, 1)}

/** notes of walking bass lines above the root, per thousand: on the chord's first beat, second beats, third beats, the beat before a change */
export const WALK_TONES: Record<string, number[][]> = ${JSON.stringify(tones)}
/** steps between beats, -12 to 12 semitones, per thousand: inside a chord, and into the next */
export const WALK_STEP = ${JSON.stringify(hist('step', -12, 12))}
export const WALK_INTO = ${JSON.stringify(hist('into', -12, 12))}
/** how often a line turns around instead of carrying on */
export const WALK_TURN = ${(n['turn:1'] / (n['turn:0'] + n['turn:1'])).toFixed(3)}
/** how often each pitch from MIDI 24 to 60 is played, per thousand */
export const WALK_RANGE = ${JSON.stringify(hist('abs', 24, 60))}

/**
 * Which off-beats of a 4/4 bar trio drummers play (any drum), per thousand bars. Each row: tempo, then
 * the sixteen combinations as binary numbers, beat 1 first (0b0101: after 2 and 4, the ride pattern).
 */
export const OFFBEATS = ${readFileSync('/tmp/learn-feel.json', 'utf8')}
`
writeFileSync(new URL('../../src/audio/learned.ts', import.meta.url), out)
console.log('bytes', out.length, 'voicings', Object.entries(voicings).map(([k, v]) => `${k}:${v.split('|').length}`).join(' '), 'lines', Object.values(lines).map((x) => x.split('|').length).reduce((a, b) => a + b, 0))
