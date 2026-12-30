import { expect, test } from 'bun:test'
import type { Song } from '../lib/ireal'
import { serializeMusic } from '../lib/chart'
import { textToCells } from '../lib/textchart'
import { buildPerformance, DEFAULT_SETTINGS } from './engine'
import { STYLES } from './styles'

const BLUES = '[A] C7 | F7 | C7 | C7 | F7 | F7 | C7 | A7 | D-7 | G7 | C7 | G7 |]'
const song = (chart: string): Song => ({
  id: 'x', title: 'Twelve', composer: '', style: '', key: 'C', transpose: 0,
  music: serializeMusic(textToCells(chart).cells), groove: '', bpm: 0, repeats: 0,
})
/** hits of a drum by their place in a bar of 4/4, in twelfths of a beat */
function places(style: string, drums: string[], chart = BLUES) {
  const perf = buildPerformance(song(chart), { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 3, style })
  const beat = 60 / perf.visuals[0].tempo
  const bars = perf.visuals.filter((v) => v.beat === 0)
  const at = new Map<number, number>()
  for (const e of perf.events) {
    if (e.kind !== 'drum' || !drums.includes(e.drum)) continue
    const bar = bars.findLast((b) => b.time <= e.time + 0.03)!
    const k = Math.round(((e.time - bar.time) / beat) * 12)
    at.set(k, (at.get(k) ?? 0) + 1)
  }
  return { at, bars: bars.length }
}
/** the strokes played in most of the bars */
const regular = (style: string, ...drums: string[]) => {
  const { at, bars } = places(style, drums)
  return [...at].filter(([, n]) => n > bars * 0.7).map(([k]) => k).sort((a, b) => a - b)
}

test('the blues feels are triplets, with nothing straight between the beats', () => {
  for (const { id } of STYLES.filter((s) => s.group === 'Blues')) {
    const { at } = places(id, ['hat', 'ride', 'ghost', 'snare', 'kick', 'rim', 'tambourine'])
    const all = [...at.values()].reduce((a, b) => a + b, 0)
    const off = [...at].filter(([k]) => ![0, 4, 8].includes(((k % 12) + 12) % 12)).reduce((a, [, n]) => a + n, 0)
    expect([id, off / all < 0.05]).toEqual([id, true])
  }
})
test('shuffles: the cymbal plays both strokes of every beat, the backbeat is on two and four', () => {
  for (const id of ['Blues-Chicago Shuffle', 'Blues-Flat Tire']) {
    expect([id, regular(id, 'hat', 'ride')]).toEqual([id, [0, 8, 12, 20, 24, 32, 36, 44]])
    expect([id, regular(id, 'snare')]).toEqual([id, [12, 36]])
  }
  // four on the floor in Texas
  expect(regular('Blues-Flat Tire', 'kick')).toEqual([0, 12, 24, 36])
})
test('songo and baião keep their bass drum', () => {
  expect(regular('Salsa-Cuba: Songo', 'kick')).toEqual([18, 36])
  expect(regular('Brazilian-Baião', 'kick')).toEqual([0, 18])
})
test('the new styles keep their own feel in 12/8', () => {
  const chart = BLUES.replace('[A]', '[A] 12/8')
  for (const id of ['Blues-Slo-Mo', 'Blues-Flat Tire']) {
    const drums = (style: string) => {
      const p = buildPerformance(song(chart), { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 2, style })
      return p.events.flatMap((e) => (e.kind === 'drum' ? [`${e.drum}@${e.time.toFixed(2)}`] : [])).join()
    }
    expect(drums(id)).not.toBe(drums('Pop-Rock 12/8'))
  }
})
