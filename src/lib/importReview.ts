// Compares songs in a shared link or file with the library before importing them: which are new,
// which are already there, and how the versions of the same tune differ.
import { styleFor } from '../audio/styles'
import { prettyKey } from './chords'
import { buildMeasures, parseMusic, serializeMusic } from './chart'
import type { Song } from './ireal'

export type NewSong = Omit<Song, 'id'>

export interface ReviewItem {
  song: NewSong
  /** same: nothing to add. differs: the library has the tune, with the differences listed */
  kind: 'new' | 'differs' | 'same'
  /** the library's version */
  match?: Song
  /** same as an earlier song of this import (its index) */
  repeatOf?: number
  diffs: string[]
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const words = (s: string) => fold(s).match(/[\p{L}\p{N}]+/gu) ?? []
const titleKey = (s: string) => words(s).join(' ') || s.trim()
/** the link format has no "=" inside a field: a shared copy comes back with "-" */
const linked = (s: string) => s.replace(/=/g, '-').trim()

/** two different tunes can share a title: they are the same tune unless both name composers with no word in common */
function sameTune(a: NewSong, b: NewSong): boolean {
  const x = words(a.composer)
  const y = new Set(words(b.composer))
  return !x.length || !y.size || x.some((w) => y.has(w))
}

const chart = (s: NewSong) => serializeMusic(parseMusic(linked(s.music)))
const chords = (s: NewSong) => JSON.stringify(buildMeasures(parseMusic(s.music)).map((m) => [m.beats, m.chords.map((c) => [c.beat, c.chord && [c.chord.root, c.chord.quality, c.chord.bass]])]))
const tempo = (s: NewSong) => s.bpm || styleFor(s.groove, s.style).tempo

/** how `a` differs from the library's `b`, in words; empty when they are the same chart */
export function songDiffs(a: NewSong, b: NewSong): string[] {
  const out: string[] = []
  if (chart(a) !== chart(b)) out.push(chords(a) !== chords(b) ? 'different chords' : 'different layout or text')
  if (a.key !== b.key) out.push(`key ${prettyKey(a.key)}, yours is ${prettyKey(b.key)}`)
  if (a.transpose !== b.transpose) out.push('different transposition')
  if (words(a.composer).sort().join() !== words(b.composer).sort().join()) out.push(`composer ${a.composer || 'missing'}, yours is ${b.composer || 'missing'}`)
  const [sa, sb] = [styleFor(a.groove, a.style), styleFor(b.groove, b.style)]
  if (sa.id !== sb.id) out.push(`plays as ${sa.name}, yours as ${sb.name}`)
  else if (fold(linked(a.style)) !== fold(linked(b.style))) out.push(`labelled ${a.style || 'nothing'}, yours ${b.style || 'nothing'}`)
  if (tempo(a) !== tempo(b)) out.push(`${tempo(a)} bpm, yours is ${tempo(b)}`)
  if (a.repeats !== b.repeats) out.push('different repeats')
  return out
}

export function reviewImport(songs: NewSong[], library: Song[]): ReviewItem[] {
  const byTitle = new Map<string, Song[]>()
  for (const s of library) {
    const k = titleKey(s.title)
    const l = byTitle.get(k)
    if (l) l.push(s)
    else byTitle.set(k, [s])
  }
  const seen = new Map<string, number[]>()
  return songs.map((song, i) => {
    const k = titleKey(song.title)
    const earlier = seen.get(k) ?? []
    const repeatOf = earlier.find((j) => sameTune(song, songs[j]) && !songDiffs(song, songs[j]).length)
    if (repeatOf === undefined) seen.set(k, [...earlier, i])
    // of several versions in the library, the closest one
    const [best] = (byTitle.get(k) ?? [])
      .filter((s) => sameTune(song, s))
      .map((match) => ({ match, diffs: songDiffs(song, match) }))
      .sort((a, b) => a.diffs.length - b.diffs.length)
    if (best && !best.diffs.length) return { song, kind: 'same', match: best.match, diffs: [] }
    if (repeatOf !== undefined) return { song, kind: 'same', repeatOf, diffs: [] }
    return best ? { song, kind: 'differs', ...best } : { song, kind: 'new', diffs: [] }
  })
}
