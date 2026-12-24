// Practice tempo and practice keys, chorus by chorus.
import type { PlaySettings } from './engine'

/**
 * The practice tempo of a chorus (or loop pass): it climbs, drops, or climbs for
 * `practiceTempoUp` choruses and comes back down to the start (120, 140, 160, 140, 120, 140...),
 * staying between a playable floor and ceiling.
 */
export const MAX_PRACTICE_TEMPO = 360
/** the slowest a tempo slows down to: the bottom of a metronome, still a pulse you can feel (a slower tune starts and stays at its own tempo) */
export const MIN_PRACTICE_TEMPO = 40
export function practiceTempoAt(base: number, s: Pick<PlaySettings, 'practiceTempo' | 'practiceTempoMode' | 'practiceTempoUp'>, chorus: number): number {
  const step = s.practiceTempo
  if (!(step > 0)) return base
  if (s.practiceTempoMode === 'down') return Math.max(base - step * chorus, Math.min(base, MIN_PRACTICE_TEMPO))
  let n = chorus
  if (s.practiceTempoMode === 'updown') {
    const up = Math.max(1, Math.round(s.practiceTempoUp) || 1)
    n = chorus % (2 * up)
    if (n > up) n = 2 * up - n
  }
  return Math.min(base + step * n, Math.max(base, MAX_PRACTICE_TEMPO))
}

/** `practiceTranspose` value that moves to a random key each chorus */
export const RANDOM_KEY = 12
let keySeed = 1
export const currentKeySeed = () => keySeed
/** a new random order of keys (each play from the top); the blocks of the same performance share it */
export function newKeySeed(seed = Math.floor(Math.random() * 2 ** 31)) {
  keySeed = seed
}
export function mulberry(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const decks = new Map<string, number[]>()
/**
 * Semitones practice transposition adds in chorus `chorus`. Random keys come as shuffled
 * rounds of all twelve: the written key first, then the other eleven, then new rounds that
 * never repeat the key just played.
 */
export function practiceShift(step: number, chorus: number, seed = keySeed): number {
  if (step !== RANDOM_KEY) return step * chorus
  if (chorus <= 0) return 0
  const round = Math.floor(chorus / 12)
  const id = `${seed}:${round}`
  let deck = decks.get(id)
  if (!deck) {
    const rand = mulberry(seed * 31 + round * 7919)
    deck = round === 0 ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[deck[i], deck[j]] = [deck[j], deck[i]]
    }
    if (round === 0) deck.unshift(0)
    else {
      const before = (((practiceShift(step, round * 12 - 1, seed) % 12) + 12) % 12)
      if (deck[0] === before) [deck[0], deck[1]] = [deck[1], deck[0]]
    }
    if (decks.size > 64) decks.clear()
    decks.set(id, deck)
  }
  const pc = deck[chorus % 12]
  return pc > 6 ? pc - 12 : pc
}
