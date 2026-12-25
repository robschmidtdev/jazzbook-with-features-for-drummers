import { expect, test } from 'bun:test'
import type { Song } from '../lib/ireal'
import { buildPerformance, COMPS, currentComp, DEFAULT_SETTINGS, player, setComp } from './engine'
import * as v1 from './engineV1'
import * as v2 from './v2/engine'
import * as v3 from './v3/engine'
import * as v4 from './v4/engine'

const song: Song = { id: 't', title: 'T', composer: '', style: '', key: 'C', transpose: 0, music: '[*AT44C^7   |A-7   |D-7   |G7   Z', groove: '', bpm: 0, repeats: 0 }
const settings = { ...DEFAULT_SETTINGS, repeats: 2 }

test('the select changes who plays', () => {
  expect(currentComp()).toBe('comp-v1')
  const heard = COMPS.map((c) => {
    setComp(c)
    return buildPerformance(song, settings).events.map((e) => e.time)
  })
  setComp('comp-v1')
  expect(heard.every((times) => times.length > 0)).toBe(true)
  expect(new Set(heard.map(String)).size).toBe(COMPS.length)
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

test('listeners hear every band', () => {
  let heard = 0
  const off = player.subscribe(() => void heard++)
  const emit = (p: object) => (p as { emit(): void }).emit()
  emit(v1.player)
  emit(v2.player)
  emit(v3.player)
  emit(v4.player)
  off()
  emit(v1.player)
  emit(v2.player)
  emit(v3.player)
  emit(v4.player)
  expect(heard).toBe(4)
})
