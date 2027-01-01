// The sound: a softly voiced grand whose strings ring on a little when the keys go up, guitars with
// real strings (a new note stops the old one), a Rhodes and brushes, and the mixer every track runs
// through. The room is small and dry, and the drums sit behind the band: on real backing tracks they
// average 11 dB under the piano (scripts/learn/drums.ts).
import type { StyleDef, Track } from './styles'
import { DEFAULT_SETTINGS, type Ev, type PlaySettings } from './engine'
import * as recorded from './recordings'
import { guitarFor, stringFor, strings } from './guitar'
import { ARCHTOP, archtopId, FRETS, PIANO, pianoId, RHODES, rhodesId, SCRATCHES, scratchId, stirId, STIRS, stringId, STRINGS, STROKE_STRINGS, tapId, TAPS, type Guitar } from './sounds'

export { isFetching, load } from './recordings'

type Note = Ev & { kind: 'note' }
/** what the band adds to an event: how a guitar note is fingered and struck, how long a brush sweeps; `key`: the pitch of the recording chosen for it */
export interface Touch { guitar?: Guitar; string?: number; stroke?: number; scratch?: boolean; sweep?: number; key?: number }
export interface Voices extends recorded.Voices { strings?: Map<number, { gain: GainNode; time: number }> }

const near = (keys: readonly number[], m: number) => keys.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a))
const layerOf = (vel: number, cuts: number[]) => cuts.filter((c) => vel >= c).length

interface Pick { id: string; key: number }
/** the recording for a note; `n` counts the notes on this key or string so far */
function pick(e: Note & Touch, n: number): Pick | null {
  if (e.inst === 'piano') {
    const key = Math.max(PIANO.lo, Math.min(PIANO.hi, PIANO.lo + Math.round((e.midi - PIANO.lo) / PIANO.step) * PIANO.step))
    return { id: pianoId(key, layerOf(e.vel, [0.31, 0.46, 0.61, 0.76, 0.9])), key }
  }
  if (e.inst === 'epiano') {
    const key = near(RHODES.keys, e.midi)
    return { id: rhodesId(key, layerOf(e.vel, [0.36, 0.52, 0.7])), key }
  }
  if (e.inst !== 'guitar') return null
  if (e.scratch) return { id: scratchId(n % SCRATCHES), key: e.midi }
  const guitar = e.guitar ?? 'nylon'
  if (guitar === 'archtop') {
    const key = near(ARCHTOP.keys, e.midi)
    return { id: archtopId(key, Math.min(ARCHTOP.layers - 1, layerOf(e.vel, [0.42, 0.64])), n % ARCHTOP.takes), key }
  }
  const string = e.string ?? stringFor(e.midi)
  let stroke = e.stroke ?? 2
  const [lo, hi] = STROKE_STRINGS[stroke]
  if (string < lo || string > hi) stroke = 2
  const fret = near(FRETS, e.midi - STRINGS[string])
  return { id: stringId(guitar, string, fret, stroke), key: STRINGS[string] + fret }
}

/** pick the recording for every event of a performance (takes alternate through it) */
export function choose(events: Ev[]): Set<string> {
  const ids = new Set<string>()
  const turn = new Map<string, number>()
  const next = (k: string) => {
    const n = turn.get(k) ?? 0
    turn.set(k, n + 1)
    return n
  }
  // a chord without fingering (a chord diagram): work it out
  const bare = events.filter((e): e is Note & Touch => e.kind === 'note' && e.inst === 'guitar' && (e as Touch).string === undefined)
  if (bare.length && bare.length < 7) {
    const at = strings(bare.map((e) => e.midi).sort((a, b) => a - b))
    if (at) bare.sort((a, b) => a.midi - b.midi).forEach((e, i) => (e.string = at[i]))
  }
  const rest: Ev[] = []
  for (const e of events) {
    if (e.kind === 'drum' && !e.click && (e.drum === 'brush' || e.drum === 'brushTap')) {
      const n = next(e.drum)
      e.sample = e.drum === 'brush' ? stirId(n % STIRS.takes) : tapId(Math.min(TAPS.layers - 1, layerOf(e.vel, [0.2, 0.32, 0.46])), n % TAPS.takes)
      ids.add(e.sample)
      continue
    }
    const p = e.kind === 'note' ? pick(e, next(`${e.inst}/${(e as Touch).scratch ? 'x' : e.midi}`)) : null
    if (!p) {
      rest.push(e)
      continue
    }
    e.sample = p.id
    ;(e as Touch).key = p.key
    ids.add(p.id)
  }
  for (const id of recorded.choose(rest)) ids.add(id)
  return ids
}

// ---------- mixer ----------
export const PLACE: Record<Track, number> = { chords: -0.12, pad: 0.1, bass: 0, drums: 0.05, solo: 0.14, melody: -0.05 }
export const SEND: Record<Track, number> = { chords: 0.9, pad: 1, bass: 0.1, drums: 0.45, solo: 0.8, melody: 0.6 }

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

/** straight up to 0.7, then bending towards 0.97; covers -2 to 2, so what goes in is halved first */
export const CEILING = Float32Array.from({ length: 4097 }, (_, i) => {
  const x = i / 1024 - 2
  const a = Math.abs(x)
  return a <= 0.7 ? x : Math.sign(x) * (0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27))
})

/** a slider that feels even: half way is about 9 dB down */
export const taper = (v: number) => Math.max(0, v) ** 1.5

const GAIN: Record<Track, number> = { chords: 1.85, pad: 0.6, bass: 0.9, drums: 1.15, solo: 1.9, melody: 1.8 }
/** level into the glue compressor */
const DRIVE = 3
/** leaves room for the drums' peaks and a loud chorus */
const LEVEL = 0.25
/** the count-in and the metronome */
const CLICKS = 10

type Filter = [BiquadFilterType, number, number, number?]
const TONE: Record<string, Filter[]> = {
  // warm below, a little out of the boxy middle, soft on top
  piano: [['highpass', 42, 0], ['lowshelf', 110, 2], ['peaking', 215, 4, 1.8], ['peaking', 320, -3.5, 1.2], ['peaking', 1400, 2, 0.8], ['peaking', 2400, -3.5, 0.9], ['highshelf', 6500, 3]],
  epiano: [['highpass', 70, 0], ['peaking', 300, -2, 0.8]],
  nylon: [['highpass', 75, 0], ['peaking', 210, -3.5, 0.8], ['peaking', 2600, 3, 0.7]],
  steel: [['highpass', 85, 0], ['peaking', 200, -3, 0.8], ['highshelf', 5000, 1]],
  archtop: [['highpass', 85, 0], ['peaking', 260, -2, 0.8], ['peaking', 1500, -2.5, 0.7]],
  other: [['highpass', 95, 0], ['peaking', 320, -1.5], ['highshelf', 4200, -1.5]],
  pad: [['highpass', 170, 0], ['lowpass', 5200, 0]],
  bass: [['highpass', 34, 0], ['peaking', 95, 1.5, 0.9], ['peaking', 260, -1.5], ['peaking', 900, 2, 0.8]],
  solo: [['highpass', 38, 0], ['lowshelf', 160, 1.5], ['peaking', 1100, 1.5, 0.9], ['highshelf', 6500, 2]],
  melody: [['highpass', 60, 0], ['lowshelf', 160, 1.2], ['peaking', 1800, 1.8, 0.9], ['highshelf', 5000, 1.5]],
  drums: [['peaking', 420, -2], ['highshelf', 7000, -3.5]],
}

/** everything between the notes and the bus; `out` is for fading the whole band */
export function mixer(ctx: BaseAudioContext, s: PlaySettings, level = LEVEL, style?: StyleDef): Mixer {
  const out = ctx.createGain()
  const sum = ctx.createGain()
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
  const loud = ctx.createGain()
  loud.gain.value = 10 ** ((LOUD[style?.id ?? ''] ?? 0) / 20)
  const master = ctx.createGain()
  const ceiling = ctx.createWaveShaper()
  ceiling.curve = CEILING
  sum.gain.value = DRIVE
  sum.connect(glue).connect(limit).connect(loud).connect(master).connect(ceiling).connect(out)

  const verb = ctx.createConvolver()
  verb.normalize = false
  verb.buffer = room(ctx)
  const wet = ctx.createGain()
  const sendIn = ctx.createGain()
  sendIn.connect(shelf(ctx, 'highpass', 220, 0)).connect(verb).connect(wet).connect(sum)

  const chords = s.instruments.chords || style?.chords || 'piano'
  const tone = chords === 'guitar' ? (style ? guitarFor(style) : 'nylon') : chords in TONE ? chords : 'other'
  const inputs = {} as Mixer['in']
  const faders = {} as Record<Track, GainNode>
  const stems = {} as Mixer['stems']
  for (const t of ['chords', 'pad', 'bass', 'drums', 'solo', 'melody'] as Track[]) {
    const input = ctx.createGain()
    const fader = ctx.createGain()
    const pan = ctx.createStereoPanner()
    pan.pan.value = PLACE[t]
    let node: AudioNode = input
    for (const [type, f, gain, q] of TONE[t === 'chords' ? tone : t]) node = node.connect(shelf(ctx, type, f, gain, q))
    if (t === 'bass') {
      const c = ctx.createDynamicsCompressor()
      c.threshold.value = -24
      c.ratio.value = 2.5
      c.attack.value = 0.015
      c.release.value = 0.14
      node = node.connect(c)
    }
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
    for (const t of Object.keys(faders) as Track[]) to(faders[t].gain, GAIN[t] * taper(p.volumes[t] ?? (DEFAULT_SETTINGS.volumes as Record<Track, number>)[t]))
    to(click.gain, p.countInVolume * CLICKS)
    to(wet.gain, p.reverb * 0.7)
    to(master.gain, taper(p.master) * 1.2 * 0.5 * level)
  }
  set(s)
  return { in: inputs, out, stems, set }
}

/** dB per style that bring the quiet ones up and the loud ones down to a medium swing (measured on renders of one tune in every style) */
const LOUD: Record<string, number> = {
  'Jazz-Medium Swing': 0.5,
  'Jazz-Medium Up Swing': -0.5,
  'Jazz-Up Tempo Swing': -1,
  'Jazz-Slow Swing': 1.5,
  'Jazz-Swing Two/Four': 1,
  'Jazz-Ballad Swing': 3.5,
  'Jazz-Ballad Double Time Feel': 3,
  'Jazz-Ballad Even': 3.5,
  'Jazz-Waltz': -0.5,
  'Jazz-Bossa Nova': -1,
  'Jazz-Bossa/Swing': -0.5,
  'Jazz-Latin': -1,
  'Jazz-Latin/Swing': -1.5,
  'Jazz-Afro 12/8': -0.5,
  'Jazz-Even 8ths': 0.5,
  'Jazz-Funk': -0.5,
  'Jazz-Gypsy Jazz': -1.5,
  'Latin-Brazil: Samba': -1,
  'Latin-Brazil: Bossa Acoustic': -1,
  'Latin-Brazil: Bossa Electric': -2,
  'Latin-Cuba: Son Montuno 2–3': 1,
  'Latin-Cuba: Bolero': 1.5,
  'Latin-Cuba: Cha Cha Cha': 1,
  'Latin-Argentina: Tango': -0.5,
  'Pop-Rock': -1,
  'Pop-Rock 12/8': -0.5,
  'Pop-Shuffle': -1,
  'Pop-Soul': -1.5,
  'Pop-RnB': -2,
  'Pop-Funk': -0.5,
  'Pop-Smooth': -1.5,
  'Pop-Disco': 0.5,
  'Pop-Reggae': 0.5,
  'Pop-Country': -1,
  'Pop-Ballad': -0.5,
}

// ---------- notes ----------
/** loudness of each recorded set at the same velocity, brought into line */
const TRIM: Record<string, number> = { piano: 0.67, epiano: 0.88, nylon: 0.62, steel: 0.55, archtop: 0.6 }

/**
 * How a note ends. Dampers do not stop a piano string at once: some 15 dB go in the first tenth of a
 * second, slower in the bass, and the instrument hums on for half a second more.
 */
function letGo(e: Note & Touch): { fast: number; rest: number; slow: number } {
  if (e.inst === 'piano') return { fast: Math.max(0.022, Math.min(0.06, 0.036 + (60 - e.midi) * 0.0009)), rest: 0.15, slow: 0.17 }
  if (e.inst === 'epiano') return { fast: 0.04, rest: 0.03, slow: 0.15 }
  return { fast: e.guitar === 'archtop' ? 0.04 : 0.03, rest: 0.03, slow: 0.12 }
}

/** schedule one event at context time `at` */
export function trigger(ctx: BaseAudioContext, m: Mixer, e: Ev & Touch, at: number, voices: Voices) {
  if (e.kind === 'drum') {
    if (e.click || !(e.drum === 'brush' || e.drum === 'brushTap')) return recorded.trigger(ctx, m, e, at, voices)
    const buf = recorded.ready(ctx, e.sample)
    if (!buf) return recorded.trigger(ctx, m, e, at, voices)
    const src = ctx.createBufferSource()
    src.buffer = buf
    const g = ctx.createGain()
    src.connect(g)
    if (e.drum === 'brushTap') {
      g.connect(m.in.drums)
      g.gain.value = 1.2 * e.vel ** 1.4
      src.start(at)
      return
    }
    // a sweep: the brush never leaves the head, so each one swells out of the last and sinks into the
    // next, and the hand goes across the drum and back
    const len = e.sweep ?? 0.5
    const peak = 0.72 * e.vel ** 1.4
    const from = Math.max(at - len * 0.2, ctx.currentTime)
    g.gain.setValueAtTime(0, from)
    g.gain.linearRampToValueAtTime(peak * 0.4, Math.max(at, from + 0.01))
    g.gain.linearRampToValueAtTime(peak, at + len * 0.38)
    g.gain.linearRampToValueAtTime(peak * 0.4, at + len * 0.85)
    g.gain.linearRampToValueAtTime(0, at + len * 1.15)
    const pan = ctx.createStereoPanner()
    pan.pan.setValueAtTime(-0.22, from)
    pan.pan.linearRampToValueAtTime(0.22, at + len * 0.5)
    pan.pan.linearRampToValueAtTime(-0.22, at + len * 1.15)
    g.connect(pan).connect(m.in.drums)
    src.start(from, (at * 1.7) % Math.max(0.1, buf.duration - len * 1.4))
    src.stop(at + len * 1.2)
    return
  }
  const buf = recorded.ready(ctx, e.sample)
  const { key } = e
  // missing, or an instrument without a set of its own
  if (key === undefined || !buf) return key === undefined ? recorded.trigger(ctx, m, e, at, voices) : void fallback(ctx, m, e, at, voices)
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.playbackRate.value = 2 ** ((e.midi - key) / 12)
  const g = ctx.createGain()
  const set = e.inst === 'guitar' ? (e.guitar ?? 'nylon') : e.inst
  const peak = TRIM[set] * e.vel ** (e.inst === 'guitar' ? 1.5 : 1.7)
  g.gain.setValueAtTime(peak, at)
  src.connect(g).connect(m.in[e.track])
  if (e.inst === 'guitar') {
    // one note at a time on a string
    const on = (voices.strings ??= new Map())
    const string = e.string ?? stringFor(e.midi)
    // the hand that deadens a scratch lies across all of them
    for (const [k, old] of on) if (k === string || e.scratch) old.gain.gain.setTargetAtTime(0, Math.max(at - 0.004, old.time + 0.01), 0.006)
    on.set(string, { gain: g, time: at })
  }
  const { fast, rest, slow } = letGo(e)
  const end = at + Math.max(0.04, e.dur)
  g.gain.setTargetAtTime(peak * rest, end, fast)
  g.gain.setTargetAtTime(0, end + fast * 4, slow)
  src.start(at)
  src.stop(Math.min(end + fast * 4 + slow * 5, at + buf.duration / src.playbackRate.value))
}

/** a recording that did not arrive: the nearest one that did */
function fallback(ctx: BaseAudioContext, m: Mixer, e: Note & Touch, at: number, voices: Voices) {
  for (const d of [0, 1, -1, 2, -2, 3, -3, 5, -5]) for (const vel of [e.vel, 0.4, 0.55, 0.7, 0.25, 0.85]) {
    const p = pick({ ...e, midi: e.midi + d, vel, scratch: false, string: undefined }, 0)
    if (!p || !recorded.ready(ctx, p.id)) continue
    return trigger(ctx, m, { ...e, sample: p.id, key: p.key }, at, voices)
  }
}
