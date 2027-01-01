// Parse and play a simple melody notation.
// Bars separated by |. Top-level tokens/groups in a bar share its beats evenly; ( ... ) subdivides a slot.
// Token: note name A-G + optional accidental (#/b) + optional octave (3-6, default 4). "."/"r" = rest, "-" = hold.
import { pitchClass } from '../lib/chords'
import { type Bar, type Timeline } from './form'
import { INSTRUMENTS, type PlaySettings } from './engine'
import type { Song } from '../lib/ireal'

export interface MelodyNote { p: number; len: number; midi: number; vel: number; bar: Bar }

type Tok = { midi: number } | 'rest' | 'hold'
type Node = { kind: 'tok'; tok: Tok } | { kind: 'group'; items: Node[] }

function parseToken(tok: string): Tok | null {
  const t = tok.trim()
  if (!t) return null
  if (t === '.' || t.toLowerCase() === 'r') return 'rest'
  if (t === '-' || t === '_') return 'hold'
  const m = /^([A-Ga-g])([#b]?)(-?\d)?$/.exec(t)
  if (!m) return null
  const pc = pitchClass(m[1].toUpperCase() + (m[2] ?? ''))
  const oct = m[3] ? Number(m[3]) : 4
  return { midi: (oct + 1) * 12 + pc }
}

function parseBar(bar: string): Node[] {
  const tokens = bar.match(/\(|\)|[^\s()]+/g) ?? []
  let i = 0
  const readGroup = (): Node[] => {
    const items: Node[] = []
    while (i < tokens.length) {
      const t = tokens[i++]
      if (t === ')') break
      if (t === '(') { items.push({ kind: 'group', items: readGroup() }); continue }
      const tok = parseToken(t)
      if (tok) items.push({ kind: 'tok', tok })
    }
    return items
  }
  return readGroup()
}

export function parseMelody(text: string): Node[][] {
  return text
    .split('|')
    .map((bar) => bar.trim())
    .filter((bar, i, a) => !(i === a.length - 1 && bar === '') && !(i === 0 && bar === ''))
    .map(parseBar)
}

function placeForBar(bar: Bar, nodes: Node[], transpose: number, inst: string): MelodyNote[] {
  const out: MelodyNote[] = []
  if (!nodes.length) return out
  let cur: MelodyNote | null = null
  const { lo, hi } = INSTRUMENTS[inst] ?? INSTRUMENTS.piano
  const place = (list: Node[], start: number, dur: number) => {
    if (!list.length) return
    const step = dur / list.length
    for (let i = 0; i < list.length; i++) {
      const p = start + i * step
      const node = list[i]
      if (node.kind === 'group') { place(node.items, p, step); continue }
      const tok = node.tok
      if (tok === 'hold') { if (cur) cur.len += step; continue }
      if (cur) out.push(cur)
      cur = null
      if (tok === 'rest') continue
      let midi = tok.midi + transpose
      while (midi < lo) midi += 12
      while (midi > hi) midi -= 12
      cur = { p, len: step * 0.95, midi, vel: 0.72, bar }
    }
  }
  place(nodes, bar.p, bar.n)
  if (cur) out.push(cur)
  return out
}

export function playMelody(song: Song, t: Timeline, s: PlaySettings, inst: string): MelodyNote[] {
  if (!s.melody || !song.melody?.trim() || !inst || inst === 'off') return []
  const bars = parseMelody(song.melody)
  if (!bars.length) return []
  const out: MelodyNote[] = []
  const headBars = t.bars.filter((b) => b.role === 'head' || b.role === 'out' || b.role === 'loop')
  const choruses: number[] = []
  for (const b of headBars) if (!choruses.includes(b.chorus)) choruses.push(b.chorus)
  for (const ch of choruses) {
    const ordered = headBars.filter((b) => b.chorus === ch).sort((a, b) => a.p - b.p)
    let mi = 0
    for (const b of ordered) {
      const slots = bars[mi % bars.length]
      mi++
      for (const n of placeForBar(b, slots, b.transpose, inst)) out.push(n)
    }
  }
  return out
}

/** open (non-drum) bars of a solo chorus set to trade fours with the melody ('trade' kept for older links/prefs) */
export function isTradeMelodyBar(b: Bar, all: Bar[], s: PlaySettings): boolean {
  if (b.role !== 'solo' || b.trade || s.solo !== 'trade' || !Array.isArray(s.soloists) || !s.soloists.length) return false
  let n = 0
  let seen = -1
  for (const x of all) {
    if (x.role !== 'solo' || x.chorus === seen) continue
    seen = x.chorus
    if (x.chorus === b.chorus) break
    n++
  }
  const pick = s.soloists[n % s.soloists.length] ?? ''
  return pick === 'trade:melody' || pick === 'trade'
}

/** plays the form's melody bars on the open bars of 'trade:melody' choruses, leaving drum trade bars silent */
export function playTradeMelody(song: Song, t: Timeline, s: PlaySettings, inst: string): MelodyNote[] {
  if (!song.melody?.trim() || !inst || inst === 'off') return []
  const bars = parseMelody(song.melody)
  if (!bars.length || !bars.some((b) => b.length)) return []
  const indexInChorus = new Map<Bar, number>()
  const counts = new Map<number, number>()
  for (const b of t.bars) {
    if (b.role !== 'solo') continue
    const k = counts.get(b.chorus) ?? 0
    indexInChorus.set(b, k)
    counts.set(b.chorus, k + 1)
  }
  const out: MelodyNote[] = []
  for (const b of t.bars) {
    if (!isTradeMelodyBar(b, t.bars, s)) continue
    const mi = indexInChorus.get(b) ?? 0
    for (const n of placeForBar(b, bars[mi % bars.length], b.transpose, inst)) out.push(n)
  }
  return out
}
