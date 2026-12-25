// comp-v4: comp-v3's player and form with a new band (band.ts, comp.ts, drummer.ts) and new sounds
// (sampler.ts). The app only uses what this file exports.
import type { Song } from '../../lib/ireal'
import * as v3 from '../v3/engine'
import type { Parts, Performance, PlaySettings } from '../v3/engine'
import { build } from './band'
import { choose, isFetching, load, mixer, trigger } from './sampler'

export * from '../v3/engine'

const PARTS: Parts = { build, choose, load, mixer, trigger }

export function buildPerformance(song: Song, s: PlaySettings, startAt = 0, firstPass = 0, tempoOrigin = 0): Performance {
  return build(song, s, startAt, firstPass, tempoOrigin)
}
export const fetchingSounds = (): boolean => isFetching()
export const player = new v3.Player(PARTS)
export const renderWav = (song: Song, s: PlaySettings, onProgress?: (p: number) => void): Promise<Blob> => v3.renderWav(song, s, onProgress, PARTS)
export const renderMidi = (song: Song, s: PlaySettings): Blob => v3.renderMidi(song, s, PARTS)
