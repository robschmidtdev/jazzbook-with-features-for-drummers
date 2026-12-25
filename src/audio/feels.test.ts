import { expect, test } from 'bun:test'
import type { Song } from '../lib/ireal'
import { textToCells } from '../lib/textchart'
import { serializeMusic } from '../lib/chart'
import { buildPerformance, DEFAULT_SETTINGS, type PlaySettings } from './engine'
import { styleFor } from './styles'

const AABA = `[A] { C-7 | F7 | Bb^7 | Eb^7 } [B] A-7b5 | D7 | G-7 | G-7 |] [A] C-7 | F7 | Bb^7 | Eb^7 |]`
const song = (chart = AABA): Song => ({
  id: 'x', title: 'Feels', composer: '', style: '', key: 'Bb', transpose: 0,
  music: serializeMusic(textToCells(chart).cells), groove: '', bpm: 0, repeats: 0,
})
type Bar = { chorus: number; section: string; bass: number; drums: Set<string> }
/** what the bass and drums do in every written bar */
function bars(style: string, s: Partial<PlaySettings> = {}, chart?: string): Bar[] {
  const perf = buildPerformance(song(chart), { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 4, style, ...s })
  const starts = perf.visuals.filter((v) => v.beat === 0)
  let section = ''
  return starts.map((v, i) => {
    section = perf.measures[v.measure].section ?? section
    const to = starts[i + 1]?.time ?? perf.end
    const inBar = perf.events.filter((e) => e.time >= v.time - 0.02 && e.time < to - 0.02)
    return {
      chorus: v.chorus, section,
      bass: inBar.filter((e) => e.kind === 'note' && e.track === 'bass').length,
      drums: new Set(inBar.flatMap((e) => (e.kind === 'drum' ? [e.drum as string] : []))),
    }
  })
}
const outer = (b: Bar) => b.chorus === 0 || b.chorus === 3

test('Latin/Swing and Bossa/Swing: A in the first feel, B and every middle chorus in swing', () => {
  for (const style of ['Jazz-Latin/Swing', 'Jazz-Bossa/Swing']) {
    const played = bars(style)
    expect(played.length).toBe(64)
    for (const b of played) {
      const first = outer(b) && b.section === 'A'
      expect([style, b.chorus, b.section, b.drums.has('ride')]).toEqual([style, b.chorus, b.section, !first])
      if (style === 'Jazz-Latin/Swing') expect(b.drums.has('congaHigh')).toBe(first)
      if (!first) expect(b.bass).toBeGreaterThanOrEqual(4)
    }
  }
})
test('Swing Two/Four: half notes in two, a walking bass in four', () => {
  const mean = (x: Bar[]) => x.reduce((n, b) => n + b.bass, 0) / x.length
  for (const arrange of [true, false]) {
    const all = bars('Jazz-Swing Two/Four', { arrange })
    const two = all.filter((b) => outer(b) && b.section === 'A')
    for (const b of all) if (!two.includes(b)) expect([b.bass >= 4, b.drums.has('ride')]).toEqual([true, true])
    expect(mean(two)).toBeLessThan(3.2)
  }
})
test('a chart without section letters never switches', () => {
  const plain = AABA.replace(/\[[AB]\]/g, '')
  for (const b of bars('Jazz-Latin/Swing', {}, plain)) expect(b.drums.has('congaHigh')).toBe(true)
})
test('an intro opens in the first feel, C and D take the second', () => {
  const played = bars('Jazz-Bossa/Swing', { repeats: 1 }, '[intro] C^7 | C^7 |] [A] F^7 | F^7 |] [C] G7 | G7 |] [D] C^7 | C^7 |]')
  expect(played.map((b) => b.drums.has('ride'))).toEqual([false, false, false, false, true, true, true, true])
})
test('a loop follows its letters on every pass; an endless performance returns to swing after the head', () => {
  const loop = bars('Jazz-Latin/Swing', { loop: [0, 7] })
  expect(new Set(loop.map((b) => b.chorus)).size).toBeGreaterThan(2)
  for (const b of loop) expect(b.drums.has('congaHigh')).toBe(b.section === 'A')
  const endless = bars('Jazz-Latin/Swing', { repeats: 0 })
  for (const b of endless) expect(b.drums.has('congaHigh')).toBe(b.chorus === 0 && b.section === 'A')
})
test('Ballad Double Time Feel: brushes throughout, walking at double the tempo in the middle choruses', () => {
  for (const barLength of [1, 0.5] as const) {
    const played = bars('Jazz-Ballad Double Time Feel', { barLength })
    for (const b of played) {
      expect(b.drums.has('brush')).toBe(true)
      if (!outer(b)) expect(b.bass).toBeGreaterThanOrEqual(8 * barLength)
      else expect(b.bass).toBeLessThan(8 * barLength)
    }
  }
  // the form keeps its length and the chords stay where they are written
  const end = (style: string) => buildPerformance(song(), { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 3, tempo: 60, style }).end
  expect(end('Jazz-Ballad Double Time Feel')).toBeCloseTo(end('Jazz-Ballad Swing'), 3)
})
test('no chord is struck outside its own time in the double-time choruses', () => {
  const two = '[A] C-7 F7 | Bb^7 G7 | C-7 F7 | Bb^7 |]'
  const perf = buildPerformance(song(two), { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 3, style: 'Jazz-Ballad Double Time Feel' })
  const mid = perf.visuals.filter((v) => v.chorus === 1)
  const chords = perf.events.filter((e) => e.kind === 'note' && e.track === 'chords' && e.time > mid[0].time && e.time < mid.at(-1)!.time)
  expect(new Set(chords.map((e) => e.time.toFixed(1))).size).toBeGreaterThan(6)
})
test('labels and grooves for the switching styles', () => {
  const id = (g: string, l = '') => styleFor(g, l).id
  for (const g of ['Jazz-Latin/Swing', 'Jazz-Bossa/Swing', 'Jazz-Swing Two/Four', 'Jazz-Ballad Double Time Feel']) expect(id(g)).toBe(g)
  expect(id('', 'Latin-Swing')).toBe('Jazz-Latin/Swing')
  expect(id('', 'Bossa/Swing')).toBe('Jazz-Bossa/Swing')
  expect(id('', 'Double Time Ballad')).toBe('Jazz-Ballad Double Time Feel')
})
test('plain swing keeps to sticks at any tempo, as in iReal Pro', () => {
  for (const style of ['Jazz-Slow Swing', 'Jazz-Medium Swing']) for (const b of bars(style, { tempo: 80 })) {
    expect(b.drums.has('brush') || b.drums.has('brushTap')).toBe(false)
  }
})
test('the double-time bass lands on the root of every written change', () => {
  const two = '[A] C-7 F7 | Bb^7 G7 | C-7 F7 | Bb^7 |]'
  const perf = buildPerformance(song(two), { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 3, style: 'Jazz-Ballad Double Time Feel' })
  const roots = [0, 5, 10, 7, 0, 5, 10]
  const changes = perf.visuals.filter((v) => v.chorus === 1 && (v.beat === 0 || (v.beat === 2 && v.measure < 3)))
  expect(changes.length).toBe(7)
  changes.forEach((v, i) => {
    const near = perf.events.filter((e) => e.kind === 'note' && e.track === 'bass' && Math.abs(e.time - v.time) < 0.06)
    expect(near.some((e) => e.kind === 'note' && e.midi % 12 === roots[i])).toBe(true)
  })
})
