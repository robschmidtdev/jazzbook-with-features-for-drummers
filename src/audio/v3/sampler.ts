// Turns notes into sound: which recording to play, how hard, and the mixer every track runs through.
// The room is small and dry, the piano is played with a soft touch, and the drums sit behind the
// band: on real backing tracks they average 11 dB under the piano (scripts/learn/drums.ts).
import { sampleId, takes, variants } from '../acoustic'
import { playDrum, type Drum } from '../drums'
import { KIT, kitId } from '../kit'
import { INSTRUMENTS, type Ev, type PlaySettings } from './engine'
import type { Track } from '../v2/styles'

const STEP = 3 // a recording every third semitone

function baseOf(inst: string, midi: number): number {
  const { lo, hi } = INSTRUMENTS[inst]
  const top = lo + Math.floor((hi - lo) / STEP) * STEP
  const recorded = inst === 'bass' ? Math.min(48, top) : top
  return Math.max(lo, Math.min(recorded, lo + Math.round((midi - lo) / STEP) * STEP))
}

/** the take for a dynamic; `n` alternates between takes of the same dynamic */
function takeOf(inst: string, base: number, vel: number, n: number): number {
  const all = takes(inst, base)
  if (inst === 'piano') return vel < 0.4 ? all[0] : vel < 0.56 ? all[1] : vel < 0.74 ? all[2] : all[3]
  if (inst === 'bass') return all[(vel < 0.5 ? 0 : vel < 0.74 ? 1 : 2) * variants(inst, base, 1) + (n % variants(inst, base, 1))]
  // fingers for the comping, the light pick only for hard accents
  if (inst === 'guitar') return vel > 0.7 ? 3 : variants(inst, base, 1) > 1 && n % 2 ? 2 : 1
  return all[0]
}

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
      e.sample = sampleId(e.inst, base, takeOf(e.inst, base, e.vel, n))
    }
    if (e.sample) ids.add(e.sample)
  }
  return ids
}

// ---------- recordings ----------
const buffers = new Map<string, AudioBuffer>()
const waiting = new Map<string, Promise<AudioBuffer | null>>()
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

export interface LoadResult { missing: number; total: number }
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
  return { missing, total: list.length }
}
export const ready = (ctx: BaseAudioContext, id: string | undefined) => (id ? buffers.get(`${ctx.sampleRate}/${id}`) : undefined)

/** the recording an event asks for, or while it is missing the nearest one that is there */
function find(ctx: BaseAudioContext, e: Ev & { kind: 'note' }): { buf: AudioBuffer; base: number } | null {
  const base = baseOf(e.inst, e.midi)
  const exact = ready(ctx, e.sample)
  if (exact) return { buf: exact, base }
  for (const d of [0, -STEP, STEP, -2 * STEP, 2 * STEP]) {
    for (const t of [...takes(e.inst, base + d), 0]) {
      const buf = ready(ctx, sampleId(e.inst, base + d, t))
      if (buf) return { buf, base: base + d }
    }
  }
  return null
}

// ---------- mixer ----------
/** loudness of each recorded set at the same velocity, brought into line */
const TRIM: Record<string, number> = { piano: 1, epiano: 0.9, guitar: 0.68, vibes: 1.2, organ: 0.42, strings: 0.95, bass: 1, ebass: 1 }
export const PLACE: Record<Track, number> = { chords: -0.12, pad: 0.1, bass: 0, drums: 0.05 }
export const SEND: Record<Track, number> = { chords: 0.9, pad: 1, bass: 0.1, drums: 0.45 }
const GAIN: Record<Track, number> = { chords: 1.85, pad: 0.6, bass: 0.9, drums: 1.15 }

/** a small damped room: a few early reflections and a short dark tail */
export function room(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate
  const len = Math.floor(sr * 0.9)
  const buf = ctx.createBuffer(2, len, sr)
  let seed = 12345
  const noise = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2147483648 - 1)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let low = 0
    for (let i = 0; i < len; i++) {
      const t = i / sr
      // the highs die first
      const a = Math.exp(-2 * Math.PI * (6500 * Math.exp(-t * 4) + 900) / sr)
      low = low * a + noise() * (1 - a)
      d[i] = t < 0.012 ? 0 : low * Math.exp(-t * 7.6) * 0.9
    }
    for (const [ms, g] of [[9, 0.32], [14, 0.24], [21, 0.2], [29, 0.14], [38, 0.1]]) d[Math.floor(((ms + ch * 1.7) / 1000) * sr)] += g
    // unit energy, so that the send levels are what is heard
    let sum = 0
    for (let i = 0; i < len; i++) sum += d[i] * d[i]
    for (let i = 0; i < len; i++) d[i] /= Math.sqrt(sum)
  }
  return buf
}

export function shelf(ctx: BaseAudioContext, type: BiquadFilterType, f: number, gain: number, q = 0.7): BiquadFilterNode {
  const b = ctx.createBiquadFilter()
  b.type = type
  b.frequency.value = f
  b.gain.value = gain
  b.Q.value = q
  return b
}

export interface Mixer {
  in: Record<Track | 'click', GainNode>
  out: GainNode
  /** each track after its fader, before the room and the glue */
  stems: Record<Track, AudioNode>
  set(s: PlaySettings, at?: number): void
}

/** level into the glue compressor */
const DRIVE = 3
/** straight up to 0.7, then bending towards 0.97; covers -2 to 2, so what goes in is halved first */
export const CEILING = Float32Array.from({ length: 4097 }, (_, i) => {
  const x = i / 1024 - 2
  const a = Math.abs(x)
  return a <= 0.7 ? x : Math.sign(x) * (0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27))
})

/** 12 dB down: as loud as the other bands, so switching compares the playing */
const LEVEL = 0.25
/** the count-in and the metronome, as loud as comp-v1's */
const CLICKS = 10

/** everything between the notes and the bus; `out` is for fading the whole band */
export function mixer(ctx: BaseAudioContext, s: PlaySettings, level = LEVEL): Mixer {
  const out = ctx.createGain()
  const sum = ctx.createGain()
  // glue, and a ceiling for loud settings
  const glue = ctx.createDynamicsCompressor()
  glue.threshold.value = -14
  glue.knee.value = 12
  glue.ratio.value = 2
  glue.attack.value = 0.02
  glue.release.value = 0.2
  const limit = ctx.createDynamicsCompressor()
  limit.threshold.value = -3
  limit.knee.value = 2
  limit.ratio.value = 16
  limit.attack.value = 0.002
  limit.release.value = 0.12
  // the fader, then a soft ceiling just under full scale: nothing clips, whatever the faders say
  const master = ctx.createGain()
  const ceiling = ctx.createWaveShaper()
  ceiling.curve = CEILING
  sum.gain.value = DRIVE
  sum.connect(glue).connect(limit).connect(master).connect(ceiling).connect(out)

  const verb = ctx.createConvolver()
  verb.normalize = false
  verb.buffer = room(ctx)
  const wet = ctx.createGain()
  const sendIn = ctx.createGain()
  sendIn.connect(shelf(ctx, 'highpass', 220, 0)).connect(verb).connect(wet).connect(sum)

  const inputs = {} as Mixer['in']
  const faders = {} as Record<Track, GainNode>
  const stems = {} as Mixer['stems']
  for (const t of ['chords', 'pad', 'bass', 'drums'] as Track[]) {
    const input = ctx.createGain()
    const fader = ctx.createGain()
    const pan = ctx.createStereoPanner()
    pan.pan.value = PLACE[t]
    let node: AudioNode = input
    const chain: AudioNode[] = t === 'chords' ? [shelf(ctx, 'highpass', 95, 0), shelf(ctx, 'peaking', 320, -1.5), shelf(ctx, 'highshelf', 4200, -1.5)]
      : t === 'pad' ? [shelf(ctx, 'highpass', 170, 0), shelf(ctx, 'lowpass', 5200, 0)]
        : t === 'bass' ? [shelf(ctx, 'highpass', 34, 0), shelf(ctx, 'peaking', 95, 1.5, 0.9), shelf(ctx, 'peaking', 260, -1.5), shelf(ctx, 'peaking', 900, 2, 0.8)]
          : [shelf(ctx, 'peaking', 420, -2), shelf(ctx, 'highshelf', 7000, -3.5)]
    if (t === 'bass') {
      const c = ctx.createDynamicsCompressor()
      c.threshold.value = -24
      c.ratio.value = 2.5
      c.attack.value = 0.015
      c.release.value = 0.14
      chain.push(c)
    }
    for (const n of chain) node = node.connect(n)
    node.connect(fader).connect(pan).connect(sum)
    const send = ctx.createGain()
    send.gain.value = SEND[t]
    pan.connect(send).connect(sendIn)
    inputs[t] = input
    stems[t] = pan
    faders[t] = fader
  }
  const click = ctx.createGain()
  // past the glue, which would flatten them
  click.connect(master)
  inputs.click = click

  const set = (p: PlaySettings, at?: number) => {
    const to = (g: AudioParam, v: number) => (at === undefined ? (g.value = v) : g.setTargetAtTime(v, at, 0.03))
    for (const t of Object.keys(faders) as Track[]) to(faders[t].gain, GAIN[t] * taper(p.volumes[t]))
    to(click.gain, p.countInVolume * CLICKS)
    to(wet.gain, p.reverb * 0.7)
    to(master.gain, taper(p.master) * 1.2 * 0.5 * level)
  }
  set(s)
  return { in: inputs, out, stems, set }
}
/** a slider that feels even: half way is about 9 dB down */
export const taper = (v: number) => Math.max(0, v) ** 1.5

// ---------- notes ----------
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
