// A standard MIDI file of a performance, in one track with a tempo map that follows the bars.
import type { Drum } from '../../drums'
import type { Track } from '../styles'

const CHANNEL: Record<Track, number> = { chords: 0, pad: 1, bass: 2, drums: 9 }
const PROGRAM: Record<string, number> = { piano: 0, epiano: 4, guitar: 24, vibes: 11, organ: 16, strings: 48, bass: 32, ebass: 33 }
const KEY: Record<Drum, number> = {
  kick: 36, snare: 38, ghost: 38, rim: 37, hat: 42, hatOpen: 46, hatFoot: 44, ride: 51, rideBell: 53, crash: 49, brush: 40, brushTap: 38, shaker: 82, clave: 75,
  cowbell: 56, congaLow: 64, congaHigh: 63, congaSlap: 62, bongo: 60, tom: 45, guiro: 73, click: 33, clickAccent: 34, tambourine: 54, sticks: 31,
}

export interface MidiBar { time: number; end: number; beats: number; /** quarter notes a minute */ bpm: number; slow: number; sig: string }
export interface MidiNote { time: number; dur: number; track: Track; inst: string; midi?: number; drum?: Drum; tune?: number; vel: number }

const PPQ = 480

export function midiFile(title: string, bars: MidiBar[], notes: MidiNote[]): Blob {
  // ticks at the start of each bar; time inside a slowing bar is bent the same way the band plays it
  const starts: number[] = []
  let tick = 0
  for (const b of bars) {
    starts.push(tick)
    tick += Math.round(b.beats * PPQ)
  }
  let at = 0
  const toTick = (time: number) => {
    if (!bars.length) return 0
    while (at > 0 && bars[at].time > time) at--
    while (at < bars.length - 1 && bars[at + 1].time <= time + 1e-6) at++
    const b = bars[at]
    const f = Math.max(0, (time - b.time) / (b.end - b.time))
    const k = b.slow / 2
    const x = k > 0 && f <= 1 ? (-1 + Math.sqrt(1 + 4 * k * f * (1 + k))) / (2 * k) : f
    return Math.round(starts[at] + x * b.beats * PPQ)
  }
  const events: { tick: number; rank: number; bytes: number[] }[] = []
  const text = [...new TextEncoder().encode(title)].slice(0, 120)
  events.push({ tick: 0, rank: 0, bytes: [0xff, 0x03, text.length, ...text] })
  let bpm = 0, sig = ''
  const tempo = (t: number, v: number) => {
    const us = Math.round(60e6 / v)
    events.push({ tick: t, rank: 0, bytes: [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255] })
    bpm = v
  }
  bars.forEach((b, i) => {
    if (b.sig !== sig) {
      sig = b.sig
      const num = sig === '12' ? 12 : Number(sig[0]) || 4
      const den = sig === '12' ? 8 : Number(sig[1]) || 4
      events.push({ tick: starts[i], rank: 0, bytes: [0xff, 0x58, 4, num, Math.round(Math.log2(den)), 24, 8] })
    }
    if (b.slow) for (let q = 0; q < b.beats; q++) tempo(starts[i] + q * PPQ, b.bpm / (1 + (b.slow * (q + 0.5)) / b.beats))
    else if (Math.abs(b.bpm - bpm) > 1e-6) tempo(starts[i], b.bpm)
  })
  const insts = new Map<number, string>()
  for (const n of notes) if (n.track !== 'drums') insts.set(CHANNEL[n.track], n.inst)
  for (const [ch, inst] of insts) events.push({ tick: 0, rank: 1, bytes: [0xc0 | ch, PROGRAM[inst] ?? 0] })
  for (const n of [...notes].sort((a, b) => a.time - b.time)) {
    const ch = CHANNEL[n.track]
    const key = n.drum ? (n.drum === 'tom' ? ((n.tune ?? 0) > 5 ? 50 : (n.tune ?? 0) > 1 ? 47 : (n.tune ?? 0) < -4 ? 41 : 45) : KEY[n.drum]) : n.midi!
    const vel = Math.round(n.vel * 127)
    if (vel < 1) continue
    const on = Math.max(0, toTick(n.time))
    const off = Math.max(on + 1, toTick(n.time + n.dur))
    events.push({ tick: on, rank: 3, bytes: [0x90 | ch, key, Math.min(127, vel)] }, { tick: off, rank: 2, bytes: [0x80 | ch, key, 0] })
  }
  events.sort((a, b) => a.tick - b.tick || a.rank - b.rank)
  const track: number[] = []
  const varint = (v: number) => {
    const out = [v & 127]
    while ((v >>= 7)) out.unshift((v & 127) | 128)
    return out
  }
  let last = 0
  for (const e of events) {
    track.push(...varint(e.tick - last), ...e.bytes)
    last = e.tick
  }
  track.push(0, 0xff, 0x2f, 0)
  const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]
  return new Blob([new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, PPQ >> 8, PPQ & 255, 0x4d, 0x54, 0x72, 0x6b, ...u32(track.length)]), new Uint8Array(track)], { type: 'audio/midi' })
}
