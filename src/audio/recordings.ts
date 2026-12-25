// The recordings: loading them, and playing the instruments and drums that need nothing special
// (sampler.ts has the piano, the guitars, the electric piano and the brushes).
import { PLUCKS, sampleId, takes } from './acoustic'
import { playDrum, type Drum } from './drums'
import { KIT, kitId } from './kit'
import { INSTRUMENTS, type Ev } from './engine'
import type { Mixer } from './sampler'

const STEP = 3 // a recording every third semitone

function baseOf(inst: string, midi: number): number {
  const { lo, hi } = INSTRUMENTS[inst]
  const top = lo + Math.floor((hi - lo) / STEP) * STEP
  const recorded = inst === 'bass' ? Math.min(48, top) : top
  return Math.max(lo, Math.min(recorded, lo + Math.round((midi - lo) / STEP) * STEP))
}

/** the take for a dynamic; `n` alternates between takes of the same dynamic */
const takeOf = (inst: string, vel: number, n: number) => (inst === 'bass' ? takes(inst)[(vel < 0.5 ? 0 : vel < 0.74 ? 1 : 2) * PLUCKS + (n % PLUCKS)] : 0)

const LEVELS: Partial<Record<Drum, number[]>> = { ride: [0.3, 0.52], hat: [0.42], kick: [0.45], snare: [0.5] }
function kitSample(drum: Drum, vel: number, n: number): string | null {
  const p = KIT[drum]
  if (!p) return null
  const cuts = LEVELS[drum] ?? []
  const layer = Math.min(p.layers.length - 1, cuts.filter((c) => vel >= c).length)
  return kitId(drum, layer, n % p.layers[layer].length)
}

/** pick the recording for every event of a performance (round robins alternate through it) */
export function choose(events: Ev[]): Set<string> {
  const ids = new Set<string>()
  const turn = new Map<string, number>()
  for (const e of events) {
    const k = e.kind === 'drum' ? e.drum : `${e.inst}/${baseOf(e.inst, e.midi)}`
    const n = turn.get(k) ?? 0
    turn.set(k, n + 1)
    if (e.kind === 'drum') e.sample = kitSample(e.drum, e.vel, n) ?? undefined
    else {
      const base = baseOf(e.inst, e.midi)
      e.sample = sampleId(e.inst, base, takeOf(e.inst, e.vel, n))
    }
    if (e.sample) ids.add(e.sample)
  }
  return ids
}

// ---------- recordings ----------
const buffers = new Map<string, AudioBuffer>()
const waiting = new Map<string, Promise<AudioBuffer | null>>()
/** recordings the server no longer has: this tab runs an older version than the one that is out */
const gone = new Set<string>()
let fetching = 0
export const isFetching = () => fetching > 0

async function get(ctx: BaseAudioContext, id: string): Promise<AudioBuffer | null> {
  const key = `${ctx.sampleRate}/${id}`
  const have = buffers.get(key)
  if (have) return have
  let p = waiting.get(key)
  if (!p) {
    p = (async () => {
      fetching++
      try {
        const res = await fetch(`/samples/${id}.mp3`)
        if (res.status === 404) gone.add(id)
        if (!res.ok) return null
        const buf = await ctx.decodeAudioData(await res.arrayBuffer())
        buffers.set(key, buf)
        return buf
      } catch {
        return null
      } finally {
        fetching--
        waiting.delete(key)
      }
    })()
    waiting.set(key, p)
  }
  return p
}

export interface LoadResult { missing: number; total: number; gone: boolean }
export async function load(ctx: BaseAudioContext, ids: Iterable<string>, onProgress?: (p: number) => void): Promise<LoadResult> {
  const list = [...ids]
  let [done, missing, i] = [0, 0, 0]
  onProgress?.(list.length ? 0 : 1)
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < list.length) {
      if (!(await get(ctx, list[i++]))) missing++
      onProgress?.(++done / list.length)
    }
  }))
  return { missing, total: list.length, gone: missing > 0 && list.some((id) => gone.has(id)) }
}
export const ready = (ctx: BaseAudioContext, id: string | undefined) => (id ? buffers.get(`${ctx.sampleRate}/${id}`) : undefined)

/** the recording an event asks for, or while it is missing the nearest one that is there */
function find(ctx: BaseAudioContext, e: Ev & { kind: 'note' }): { buf: AudioBuffer; base: number } | null {
  const base = baseOf(e.inst, e.midi)
  const exact = ready(ctx, e.sample)
  if (exact) return { buf: exact, base }
  for (const d of [0, -STEP, STEP, -2 * STEP, 2 * STEP]) {
    for (const t of [...takes(e.inst), 0]) {
      const buf = ready(ctx, sampleId(e.inst, base + d, t))
      if (buf) return { buf, base: base + d }
    }
  }
  return null
}

// ---------- notes ----------
/** loudness of each recorded set at the same velocity, brought into line */
const TRIM: Record<string, number> = { vibes: 1.2, organ: 0.42, strings: 0.95, bass: 1, ebass: 1 }
export interface Voices {
  /** the open hi-hat, damped by the next stroke or the foot */
  hat: { gain: GainNode; time: number } | null
}

/** schedule one event at context time `at` */
export function trigger(ctx: BaseAudioContext, m: Mixer, e: Ev, at: number, voices: Voices) {
  if (e.kind === 'drum') {
    const out = e.click ? m.in.click : m.in.drums
    if (!e.click && (e.drum === 'hat' || e.drum === 'hatFoot' || e.drum === 'hatOpen') && voices.hat) {
      voices.hat.gain.gain.setTargetAtTime(0, Math.max(at, voices.hat.time + 0.02), 0.018)
      voices.hat = null
    }
    const buf = ready(ctx, e.sample)
    if (!buf) {
      if (e.drum === 'brush' || e.drum === 'brushTap') {
        const g = ctx.createGain()
        g.gain.value = e.click ? 1.6 : 1.1
        g.connect(out)
        playDrum(ctx, g, e.drum, at, e.vel)
      } else playDrum(ctx, out, e.drum, at, e.vel * 0.7)
      return
    }
    const src = ctx.createBufferSource()
    src.buffer = buf
    const g = ctx.createGain()
    g.gain.value = (e.click ? 0.9 : 1) * e.vel ** 1.6 * (DRUM[e.drum] ?? 1)
    src.connect(g).connect(out)
    src.start(at)
    if (e.drum === 'hatOpen' && !e.click) voices.hat = { gain: g, time: at }
    return
  }
  const f = find(ctx, e)
  if (!f) return
  const { release } = INSTRUMENTS[e.inst]
  const src = ctx.createBufferSource()
  src.buffer = f.buf
  src.playbackRate.value = 2 ** ((e.midi - f.base) / 12)
  const g = ctx.createGain()
  const peak = TRIM[e.inst] * e.vel ** (e.inst === 'organ' || e.inst === 'strings' ? 1.1 : 1.6)
  const held = e.inst === 'strings' || e.inst === 'organ'
  const attack = e.inst === 'strings' ? 0.16 : e.inst === 'organ' ? 0.015 : 0
  const room = f.buf.duration / src.playbackRate.value
  const end = at + e.dur
  if (attack) {
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(peak, at + attack)
  } else g.gain.setValueAtTime(peak, at)
  // keys and strings let go; a held bass note rings on until the next one
  const off = release / 4
  if (e.dur < room - 0.35 || !held) {
    g.gain.setTargetAtTime(0, end, off)
    src.start(at)
    src.stop(Math.min(end + off * 7, at + room))
  } else {
    // longer than the recording: cross into it again
    const lap = 0.7
    src.start(at)
    g.gain.setValueAtTime(peak, at + room - lap)
    g.gain.linearRampToValueAtTime(0, at + room - 0.04)
    const rest = e.dur - (room - lap)
    if (rest > 0.12) trigger(ctx, m, { ...e, dur: rest }, at + room - lap, voices)
  }
  src.connect(g).connect(m.in[e.track])
}

/**
 * Balance inside the kit. The recordings keep the level they were made at (the kick is 18 dB louder
 * than the ride), so each is brought to the loudness it should have when struck hard: measured over
 * its first 300 ms, about -28 LUFS for the ride and hats, -22 for the snare and -20 for the kick.
 */
const DRUM: Partial<Record<Drum, number>> = {
  ride: 1.95, rideBell: 2.4, hat: 1, hatOpen: 1.3, hatFoot: 3.4, crash: 1.15, kick: 0.56, snare: 0.95, ghost: 4, rim: 1.7, tom: 1.6,
  shaker: 2.8, tambourine: 3.6, clave: 4, cowbell: 0.7, guiro: 9, congaHigh: 1.5, congaLow: 2.5, congaSlap: 5.5, bongo: 3.6,
}
