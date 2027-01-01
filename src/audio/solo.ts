// A solo over the changes: one player takes a chorus, the chord player and the bass by turns.
// Figures of eighths that breathe between them; the pitches come from one search over a
// chorus so the line goes somewhere, the way the bass line does (lines.ts). Positions are
// in pulses, half a pulse per eighth, so the band's clock swings them like the comping.
import { bell, bpmOf, hash, type Rand } from './feel'
import { spanAt, type Bar, type Span, type Timeline } from './form'
import { stringFor } from './guitar'
import { mulberry } from './practice'
import { DEFAULT_SETTINGS, INSTRUMENTS, type PlaySettings } from './engine'
import type { Guitar } from './sounds'

export interface SoloNote { p: number; len: number; midi: number; vel: number; bar: Bar; raw?: boolean; guitar?: Guitar; string?: number; stroke?: number }

let soloSeed = 1
export const currentSoloSeed = () => soloSeed
/** a fresh seed, so the next playing is a new solo; a seed given makes it reproducible */
export function newSoloSeed(seed = Math.floor(Math.random() * 2 ** 31)) {
  soloSeed = seed
}

/** which solo chorus this is (first = 0), counting only solo/loop choruses */
export function soloIndexOf(bar: Bar, bars: Bar[]): number {
  let n = 0
  let seen = -1
  for (const b of bars) {
    if (!solosBar(b) || b.chorus === seen) continue
    seen = b.chorus
    if (b.chorus === bar.chorus) return n
    n++
  }
  return n
}

/** the instrument taking this solo chorus, by its position in the solo order */
export function soloInstFor(index: number, settings: PlaySettings, _chordInst: string, _bassInst: string): string {
  const global = settings.instruments.solo
  if (global === 'off') return ''
  if (global) return global
  const list = settings.soloists.length ? settings.soloists : DEFAULT_SETTINGS.soloists
  const pick = list[index % list.length] ?? ''
  if (!pick || pick === 'off' || pick === 'trade:melody' || pick === 'trade') return ''
  if (pick.startsWith('trade:')) return pick.slice(6)
  return pick
}

export function isBassSolo(inst: string): boolean {
  return inst === 'bass' || inst === 'ebass'
}

/** a chorus where the band drops out and only a count click remains (user solos on drums) */
export function isDrumSolo(inst: string): boolean {
  return inst === 'drums'
}

export function solosBar(b: Bar): boolean {
  return b.role === 'solo' || b.role === 'loop'
}

interface Slot { p: number; len: number; vel: number; bar: Bar; strong: boolean; held: boolean; raw?: boolean; span: number; lastInSpan: boolean }
interface Beam { cost: number; midi: number; dir: number; prev: Beam | null }

const WIDTH = 16

function center(inst: string): number {
  const i = INSTRUMENTS[inst] ?? INSTRUMENTS.piano
  if (isBassSolo(inst)) return 50
  return Math.round((i.lo + i.hi) / 2 + 4)
}

function limits(inst: string): [number, number] {
  const i = INSTRUMENTS[inst] ?? INSTRUMENTS.piano
  const c = center(inst)
  return [Math.max(i.lo, c - 20), Math.min(i.hi, c + 20)]
}

/** cost of a step of `d` semitones from the note before */
function stepCost(d: number): number {
  const a = Math.abs(d)
  if (a === 0) return 1.4
  if (a === 1) return 0.35
  if (a === 2) return 0.2
  if (a === 3) return 0.55
  if (a === 4) return 0.7
  if (a === 5) return 0.8
  if (a === 7) return 1.1
  if (a === 6) return 1.9
  if (a === 9 || a === 10) return 2.2
  if (a === 12) return 2.6
  return 4.5 + a * 0.3
}

function homeFit(rel: number, c: Span, strong: boolean): number {
  if (c.h.required.includes(rel)) return strong ? 0 : 0.25
  if (c.h.allowed.has(rel)) return rel === 0 ? (strong ? 0.35 : 0.2) : (strong ? 0.4 : 0.3)
  if (c.h.scale.includes(rel)) return strong ? 2.2 : 1.1
  return strong ? 3.6 : 2.4
}

/** figures across a chorus: mostly eighths, with rests and occasional triplet or sixteenth color (positions in pulses) */
function figures(group: Bar[], spans: Span[], r: Rand): Slot[] {
  const out: Slot[] = []
  let hint = 0
  for (const [bi, b] of group.entries()) {
    if (b.trade) continue
    const cap = Math.round(b.n * 2)
    const busy = 0.5 + 0.5 * b.energy
    const bpm = bpmOf(b)
    const maxRun = bpm > 215 ? 4 : bpm > 180 ? 6 : 8
    const lastTwo = bi >= group.length - 2
    let at = 0
    while (at < cap) {
      const room = cap - at
      const beatRoom = Math.floor(room / 2)
      if (at === 0 && r() > 0.75) {
        at = 1
        continue
      }
      const gap = at > 0 && (lastTwo && r() < 0.35 || r() < 0.28 + 0.25 * (1 - busy))
      if (gap) {
        at += 1 + Math.floor(r() * Math.min(4, room))
        continue
      }
      // rare eighth-note triplet over one beat (straight thirds)
      if (beatRoom >= 1 && at % 2 === 0 && busy > 0.45 && r() < (bpm > 200 ? 0.03 : 0.07)) {
        for (let i = 0; i < 3; i++) {
          const p = b.p + at * 0.5 + i / 3
          hint = spanAt(spans, p, hint)
          const strong = i === 0
          out.push({ p, len: 0.32, vel: Math.max(0.28, Math.min(0.85, 0.5 + 0.12 * b.energy + (strong ? 0.04 : -0.03) + bell(r) * 0.03)), bar: b, strong, held: false, raw: true, span: hint, lastInSpan: false })
        }
        at += 2
        continue
      }
      // rare sixteenth pair (quick neighbor) on an off-beat, at moderate tempo
      if (beatRoom >= 1 && at % 2 === 1 && busy > 0.55 && bpm < 210 && r() < 0.06) {
        for (let i = 0; i < 2; i++) {
          const p = b.p + at * 0.5 + i * 0.25
          hint = spanAt(spans, p, hint)
          out.push({ p, len: 0.24, vel: Math.max(0.26, Math.min(0.78, 0.44 + 0.1 * b.energy + bell(r) * 0.03)), bar: b, strong: false, held: false, raw: true, span: hint, lastInSpan: false })
        }
        at += 1
        continue
      }
      const n = Math.min(room, 2 + Math.floor(r() * Math.max(1, busy * maxRun * 0.5)))
      const heldTail = n < room - 1 && r() < 0.3 ? 4 : 2
      for (let i = 0; i < n; i++) {
        const e = at + i
        const p = b.p + e * 0.5
        const strong = e % 2 === 0
        const downbeat = e % 4 === 0
        const vel = Math.max(0.3, Math.min(0.9, 0.52 + 0.16 * b.energy + (downbeat ? 0.09 : strong ? 0.04 : -0.05) + bell(r) * 0.03))
        const len = (i === n - 1 ? heldTail : 1.9) * 0.5
        hint = spanAt(spans, p, hint)
        out.push({ p, len, vel, bar: b, strong, held: i === n - 1 && heldTail > 2, span: hint, lastInSpan: false })
      }
      at += n
    }
  }
  out.sort((a, b) => a.p - b.p)
  for (let i = 0; i < out.length; i++) {
    if (i + 1 < out.length) out[i].len = Math.max(0.08, Math.min(out[i].len, out[i + 1].p - out[i].p - 0.02))
    out[i].lastInSpan = i + 1 === out.length || out[i + 1].span !== out[i].span
  }
  return out
}

function pitches(slots: Slot[], spans: Span[], inst: string, r: Rand): number[] {
  if (!slots.length || slots.some((s) => !spans[s.span])) return []
  const [lo, hi] = limits(inst)
  const c0 = center(inst)
  const home = (s: Slot, m: number, c: Span, next: Span) => {
    let cost: number
    if (c.root < 0) cost = 0.5
    else {
      const rel = (m - c.root + 120) % 12
      cost = homeFit(rel, c, s.strong)
      if (next !== c && next.root >= 0 && s.lastInSpan) {
        // reaching the next chord: its tones, or a half step away from one
        const nrel = (m - next.root + 120) % 12
        if (next.h.allowed.has(nrel)) cost -= 0.35
        else if (next.h.required.length) {
          const close = Math.min(...next.h.required.map((t) => Math.min((t - nrel + 12) % 12, (nrel - t + 12) % 12)))
          cost += close === 1 ? 0.9 : 3.5
        }
      }
    }
    return cost + Math.max(0, Math.abs(m - c0) - 9) * 0.22
  }
  let beams: Beam[] = [{ cost: 0, midi: 0, dir: 0, prev: null }]
  const levels: Beam[][] = []
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i]
    const c = spans[s.span]
    const next = spans[Math.min(spans.length - 1, s.span + 1)]
    const cands: { midi: number; cost: number }[] = []
    for (let m = lo; m <= hi; m++) cands.push({ midi: m, cost: home(s, m, c, next) })
    cands.sort((a, b) => a.cost - b.cost)
    if (cands.length > 22) cands.length = 22
    const kept: Beam[] = []
    const keep = (cost: number, midi: number, dir: number, prev: Beam) => {
      if (kept.length === WIDTH && cost >= kept[WIDTH - 1].cost) return
      let at = kept.length
      let same = 0
      let last = -1
      for (let k = kept.length - 1; k >= 0; k--) {
        if (kept[k].cost > cost) at = k
        if (kept[k].midi === midi) {
          same++
          if (last < 0) last = k
        }
      }
      if (same >= 3) {
        if (last < at) return
        kept.splice(last, 1)
      } else if (kept.length === WIDTH) kept.pop()
      kept.splice(at, 0, { cost, midi, dir, prev })
    }
    for (const b of beams) {
      for (const x of cands) {
        const d = b.midi ? x.midi - b.midi : 0
        let cost = b.cost + x.cost + r() * 1.1
        if (kept.length === WIDTH && cost - 2 > kept[WIDTH - 1].cost) break
        if (b.midi) {
          const before = b.prev?.midi ?? x.midi
          cost += stepCost(d)
          const dir = Math.sign(d)
          if (dir && b.dir && dir !== b.dir) cost += 0.35
          if (Math.abs(d) > 4 && Math.abs(b.midi - before) > 4 && dir === b.dir) cost += 1.5
          if (before === x.midi && d !== 0) cost += 0.55
        } else if (!s.strong) cost += 1.2
        keep(cost, x.midi, b.midi && d !== 0 ? Math.sign(d) : b.dir, b)
      }
    }
    if (!kept.length) return []
    levels.push(kept)
    beams = kept
  }
  let at: Beam | null = levels[levels.length - 1][0]
  const notes: number[] = []
  while (at) {
    if (at.midi) notes.push(at.midi)
    at = at.prev
  }
  return notes.reverse()
}

export function playSolo(t: Timeline, s: PlaySettings, chordInst: string, bassInst: string, seed: number): SoloNote[] {
  if (s.solo !== 'trade') return []
  const { bars, spans } = t
  const out: SoloNote[] = []
  let i = 0
  while (i < bars.length) {
    const b = bars[i]
    if (!solosBar(b)) {
      i++
      continue
    }
    let j = i
    while (j + 1 < bars.length && bars[j + 1].chorus === b.chorus && solosBar(bars[j + 1])) j++
    const group = bars.slice(i, j + 1)
    const inst = soloInstFor(soloIndexOf(b, bars), s, chordInst, bassInst)
    if (inst && inst !== 'off' && !isDrumSolo(inst)) {
      const r = mulberry(hash(`${seed}/${b.chorus}/${inst}`))
      const slots = figures(group, spans, r)
      const line = pitches(slots, spans, inst, r)
      const guitar: Guitar | undefined = inst === 'guitar' ? 'archtop' : undefined
      const [lo] = limits(inst)
      for (let k = 0; k < line.length && k < slots.length; k++) {
        const n: SoloNote = { p: slots[k].p, len: slots[k].len, midi: line[k], vel: slots[k].vel, bar: slots[k].bar, raw: slots[k].raw }
        if (guitar) {
          n.guitar = guitar
          n.string = stringFor(n.midi)
          n.stroke = n.vel > 0.62 ? 3 : 2
        }
        out.push(n)
        const c = spans[slots[k].span]
        if (!isBassSolo(inst) && !guitar && c.root >= 0 && (slots[k].held || k === 0) && r() < 0.3) {
          const rel = (n.midi - c.root + 120) % 12
          const under = intervals(c)
            .map((iv) => n.midi - (((rel - iv) % 12 + 12) % 12))
            .filter((m) => m <= n.midi - 3 && m >= lo)
          if (under.length) out.push({ ...n, midi: under[Math.floor(r() * under.length)], vel: n.vel * 0.85 })
        }
      }
    }
    i = j + 1
  }
  return out.sort((a, b) => a.p - b.p || a.midi - b.midi)
}

function intervals(c: Span): number[] {
  const t = c.h.tones
  return [t.third ?? t.sus ?? 4, t.seventh ?? t.fifth, t.fifth].filter((x): x is number => typeof x === 'number' && x > 0)
}
