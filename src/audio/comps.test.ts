import { expect, test } from 'bun:test'
import type { Song } from '../lib/ireal'
import { buildPerformance, currentComp, DEFAULT_SETTINGS, player, setComp } from './engine'
import * as v1 from './engineV1'
import * as v2 from './v2/engine'

const song: Song = { id: 't', title: 'T', composer: '', style: '', key: 'C', transpose: 0, music: '[*AT44C^7   |A-7   |D-7   |G7   Z', groove: '', bpm: 0, repeats: 0 }
const settings = { ...DEFAULT_SETTINGS, repeats: 2 }

test('the select changes who plays', () => {
  expect(currentComp()).toBe('comp-v1')
  const first = buildPerformance(song, settings).events
  setComp('comp-v2')
  const second = buildPerformance(song, settings).events
  setComp('comp-v1')
  expect(second.length).toBeGreaterThan(0)
  expect(second.map((e) => e.time)).not.toEqual(first.map((e) => e.time))
})

test('switching while playing hands over at the same bar', () => {
  const calls: unknown[][] = []
  const [play, stop] = [v2.player.play, v1.player.stop]
  v2.player.play = (async (...a: unknown[]) => void calls.push(a)) as never
  v1.player.stop = () => void (v1.player.playing = false)
  Object.assign(v1.player, { playing: true, song, settings, last: { order: 5, measure: 1, chorus: 1, loop: false } })
  setComp('comp-v2')
  expect(calls).toEqual([[song, { ...settings, countIn: 'off', intro: false }, 5]])
  expect(v1.player.playing).toBe(false)
  Object.assign(v1.player, { last: null, song: null })
  v2.player.play = play
  v1.player.stop = stop
  setComp('comp-v1')
})

test('listeners hear both bands', () => {
  let heard = 0
  const off = player.subscribe(() => void heard++)
  const emit = (p: object) => (p as { emit(): void }).emit()
  emit(v1.player)
  emit(v2.player)
  off()
  emit(v1.player)
  emit(v2.player)
  expect(heard).toBe(2)
})
