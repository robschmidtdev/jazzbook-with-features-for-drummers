import { expect, test } from 'bun:test'
import { buildPerformance, DEFAULT_SETTINGS, type PlaySettings } from '../audio/v4/engine'
import * as v1 from '../audio/engineV1'
import * as v2 from '../audio/v2/engine'
import type { Song } from './ireal'
import { buildRoll, chordDegree, pianoKeys, rollRange } from './pianoRoll'

const song = (over: Partial<Song> = {}): Song => ({ id: 't', title: 'T', composer: '', style: 'Medium Swing', key: 'C', transpose: 0, music: '[*AT44D-7   |G7   |C^7   |E-7   |E-7b5 A7b9 |D-7   |G7sus   |C6   Z', groove: '', bpm: 0, repeats: 2, ...over })
const roll = (s: Partial<PlaySettings> = {}, over: Partial<Song> = {}) => {
  const perf = buildPerformance(song(over), { ...DEFAULT_SETTINGS, repeats: 2, arrange: false, ...s })
  return { perf, roll: buildRoll(perf) }
}

test('bars are as long as they are written, without the count-in', () => {
  const { roll: r } = roll({ countIn: '2' })
  expect(r.bars).toHaveLength(16)
  expect(r.bars.map((b) => b.y)).toEqual(Array.from({ length: 16 }, (_, i) => i * 4))
  expect(r.beats).toBe(64)
  expect(r.bars[4].chords.map((c) => c.y)).toEqual([16, 18])
  const waltz = roll({}, { style: 'Jazz Waltz', music: '[*AT34D-7   |G7   |C^7   |C6   Z' }).roll
  expect(waltz.bars.map((b) => b.beats)).toEqual(Array(8).fill(3))
})

test('every engine: all its chord notes are there, inside the tune, under a chord', () => {
  for (const build of [v1.buildPerformance, v2.buildPerformance, buildPerformance] as (typeof buildPerformance)[]) {
    const perf = build(song(), { ...DEFAULT_SETTINGS, repeats: 2, arrange: false })
    const r = buildRoll(perf)
    expect(r.hits.flatMap((h) => h.notes)).toHaveLength(perf.events.filter((e) => e.kind === 'note' && e.track === 'chords').length)
    expect(r.hits.length).toBeGreaterThan(12)
    for (const h of r.hits) {
      expect(h.y).toBeWithin(-0.6, r.beats + 0.6)
      expect(h.chord).not.toBeNull()
      expect(new Set(h.notes.map((n) => n.midi)).size).toBe(h.notes.length)
    }
  }
})

test('a chord played early is named after the chord it belongs to', () => {
  // Db7 and C^7 share little: whatever is played just before a bar line has to be one or the other
  const rolls = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => roll({ repeats: 8 }, { id, music: '[*AT44Db7   |C^7   |Db7   |C^7   Z' }).roll)
  let early = 0
  for (const r of rolls) for (const h of r.hits) {
    const degrees = h.notes.map((n) => chordDegree(n.midi, h.chord!, h.transpose))
    expect(degrees.includes('3')).toBe(true)
    const under = r.bars.findLast((b) => b.y <= h.y + 0.12)!
    if (under.chords[0].chord!.root !== h.chord!.root) early++
  }
  expect(early).toBeGreaterThan(2)
})

test('notes are named by their place in the chord', () => {
  const of = (quality: string, notes: number[], root = 'C') => notes.map((n) => chordDegree(n, { root, quality }, 0)).join(' ')
  expect(of('7', [52, 57, 58, 62])).toBe('3 13 ♭7 9')
  expect(of('-7', [51, 55, 58, 65])).toBe('♭3 5 ♭7 11')
  expect(of('7#9', [52, 58, 63])).toBe('3 ♭7 ♯9')
  expect(of('h7', [51, 54, 58])).toBe('♭3 ♭5 ♭7')
  expect(of('o7', [51, 54, 57])).toBe('♭3 ♭5 °7')
  expect(of('6', [52, 57, 62])).toBe('3 6 9')
  expect(of('7sus', [53, 58, 60])).toBe('4 ♭7 1')
  expect(chordDegree(64, { root: 'C', quality: '7' }, 2)).toBe('9')
})

test('the keyboard starts and ends on white keys and holds everything played', () => {
  const { roll: r } = roll()
  const [lo, hi] = rollRange(r, true)
  const keys = pianoKeys(lo, hi)
  expect([keys[0].black, keys[keys.length - 1].black]).toEqual([false, false])
  expect(keys[keys.length - 1].x + keys[keys.length - 1].w).toBeCloseTo(1)
  const midis = new Set(keys.map((k) => k.midi))
  for (const n of [...r.bass, ...r.hits.flatMap((h) => h.notes)]) expect(midis.has(n.midi)).toBe(true)
})

test('a loop lays its passes out one after another', () => {
  const { perf, roll: r } = roll({ loop: [1, 1] })
  expect(perf.nextPass).toBeDefined()
  expect(r.bars.length).toBeGreaterThan(1)
  expect(r.bars.every((b, i) => b.y === i * 4 && b.measure === 1)).toBe(true)
  expect(new Set(r.hits.map((h) => h.chord!.root))).toEqual(new Set(['G']))
})
