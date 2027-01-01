// A performance as a standard MIDI file: one track, tempo changes at the choruses, General MIDI sounds.
import type { Drum } from './drums'
import { DEFAULT_SETTINGS, type Performance, type PlaySettings } from './engine'

const PROGRAM: Record<string, number> = { piano: 0, epiano: 4, vibes: 11, organ: 16, guitar: 24, bass: 32, ebass: 33, strings: 48 }
const CHANNEL = { chords: 0, pad: 1, bass: 2, solo: 3, melody: 4 } as const
const GM: Record<Drum, number> = {
  kick: 36, snare: 38, ghost: 38, rim: 37, hat: 42, hatFoot: 44, hatOpen: 46, ride: 51, rideBell: 53, crash: 49, brush: 40, brushTap: 38, tom: 45, shaker: 70, clave: 75, cowbell: 56,
  congaLow: 64, congaHigh: 63, congaSlap: 62, bongo: 60, guiro: 73, tambourine: 54, sticks: 31, click: 33, clickAccent: 34,
}
const PPQ = 480

export function midiFile(perf: Performance, s: PlaySettings): Blob {
  // the tempo map, from the bar lines
  const map: { time: number; tick: number; tempo: number }[] = []
  for (const v of perf.visuals) {
    const last = map[map.length - 1]
    if (last && last.tempo === v.tempo) continue
    map.push({ time: v.time, tick: last ? last.tick + ((v.time - last.time) * last.tempo * PPQ) / 60 : 0, tempo: v.tempo })
  }
  const tick = (time: number) => {
    let m = map[0]
    for (const x of map) if (x.time <= time + 1e-6) m = x
    return m ? Math.max(0, Math.round(m.tick + ((time - m.time) * m.tempo * PPQ) / 60)) : 0
  }
  const rows: { at: number; order: number; data: number[] }[] = []
  for (const m of map) {
    const us = Math.round(60e6 / m.tempo)
    rows.push({ at: Math.round(m.tick), order: 0, data: [0xff, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255] })
  }
  const programs = new Map<number, number>()
  const level = (vel: number, volume: number, usual: number) => Math.min(127, Math.round(127 * vel * (volume / usual)))
  for (const e of perf.events) {
    const [ch, note] = e.kind === 'note' ? [CHANNEL[e.track as keyof typeof CHANNEL], e.midi] : [9, GM[e.drum]]
    const usual = (DEFAULT_SETTINGS.volumes as Record<string, number>)
    const vols = s.volumes as Record<string, number>
    const vel = e.kind === 'drum' && e.click ? level(e.vel, s.countInVolume, 0.8)
      : e.kind === 'drum' ? level(e.vel, s.volumes.drums, usual.drums)
        : level(e.vel, vols[e.track] ?? usual[e.track], usual[e.track])
    if (vel <= 0) continue
    if (e.kind === 'note' && !programs.has(ch)) programs.set(ch, PROGRAM[e.inst] ?? 0)
    const at = tick(e.time)
    rows.push({ at, order: 3, data: [0x90 | ch, note, vel] })
    rows.push({ at: Math.max(at + 1, tick(e.time + (e.kind === 'note' ? e.dur : 0.1))), order: 2, data: [0x80 | ch, note, 0] })
  }
  for (const [ch, p] of programs) rows.push({ at: 0, order: 1, data: [0xc0 | ch, p] })
  rows.sort((a, b) => a.at - b.at || a.order - b.order)
  const bytes: number[] = []
  const vlq = (n: number) => {
    const out = [n & 0x7f]
    while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80)
    bytes.push(...out)
  }
  let now = 0
  for (const r of rows) {
    vlq(r.at - now)
    now = r.at
    for (const x of r.data) bytes.push(x)
  }
  bytes.push(0, 0xff, 0x2f, 0)
  const n = bytes.length
  const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, PPQ >> 8, PPQ & 255, 0x4d, 0x54, 0x72, 0x6b, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
  return new Blob([new Uint8Array([...head, ...bytes])], { type: 'audio/midi' })
}
