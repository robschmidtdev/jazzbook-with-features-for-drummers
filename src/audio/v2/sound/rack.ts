// The sound desk: every voice, the balance between them, the room and the master.
// It runs on a live audio context and on an offline one for the WAV export.
import { playDrum, type Drum } from '../../drums'
import type { Track } from '../styles'
import { brushSweep, brushTap, room } from './brushes'
import { basePitch, soundFor } from './samples'

const db = (x: number) => Math.pow(10, x / 20)

/** what each piece of the kit needs to sit where a drummer would put it (dB) */
const KIT_TRIM: Partial<Record<Drum, number>> = {
  kick: -4.5, snare: 0, ghost: 7, rim: 4, hat: 3, hatOpen: 4, hatFoot: 10, ride: 8, rideBell: 9, crash: 3, tom: 2, congaHigh: 0, congaLow: 3.5,
  congaSlap: 12, bongo: 6, shaker: 5, clave: 9, cowbell: -7, guiro: 20, tambourine: 6, sticks: 4,
}
/** each piece's place across the stage */
const KIT_PAN: Partial<Record<Drum, number>> = { shaker: 0.35, tambourine: -0.3, congaHigh: 0.3, congaLow: 0.38, congaSlap: 0.3, bongo: -0.35, clave: -0.2, cowbell: 0.2, guiro: -0.4, tom: -0.1 }
const INST_TRIM: Record<string, number> = { piano: 1, epiano: 0, guitar: 0.5, vibes: 1, organ: -1, strings: -1, bass: 2.5, ebass: 5.5 }
/** recordings with one dynamic: a filter opens as they are played harder */
const DARK: Record<string, [number, number]> = { epiano: [1500, 9000], ebass: [500, 3600], vibes: [2500, 10000], organ: [2600, 7000], strings: [2400, 6500] }
const RELEASE: Record<string, number> = { piano: 0.07, epiano: 0.09, guitar: 0.06, vibes: 0.16, organ: 0.03, strings: 0.2, bass: 0.045, ebass: 0.035 }

/** slow attacks are played early, so they arrive with everyone else (seconds) */
const EARLY: Record<string, number> = { strings: 0.05, ebass: 0.012, bass: 0.005, shaker: 0.026, guiro: 0.012, tambourine: 0.008, hatOpen: 0.005 }

export type SoundEvent = { sample?: string } & (
  | { time: number; kind: 'note'; track: Track; inst: string; midi: number; dur: number; vel: number }
  | { time: number; kind: 'drum'; drum: Drum; vel: number; click?: boolean; tune?: number; dur?: number }
)

export interface Mix {
  volumes: Record<Track, number>
  master: number
  reverb: number
  countInVolume: number
}

const OUT = 0.2
/** the count-in and the metronome, as loud as comp-v1's */
const CLICKS = 4.9

interface Voice { stop: (at: number) => void; end: number }

const SEND: Record<Track, number> = { chords: 0.65, pad: 1, bass: 0.05, drums: 0.2 }
/** the kit sits behind the band (dB) */
const DRUMS = -4

export class Rack {
  private readonly ctx: BaseAudioContext
  private strips = {} as Record<Track, GainNode>
  private clicks: GainNode
  private wet: GainNode
  private main: GainNode
  /** what the listener hears; a recording taps in here */
  readonly out: GainNode
  private brushes: { sweeps: AudioBuffer[]; taps: AudioBuffer[] } | null = null
  private turn = 0
  private voices = new Set<Voice>()

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx
    const gain = (v = 1) => {
      const g = ctx.createGain()
      g.gain.value = v
      return g
    }
    const filter = (type: BiquadFilterType, f: number, g = 0, q = 0.7) => {
      const b = ctx.createBiquadFilter()
      b.type = type
      b.frequency.value = f
      b.gain.value = g
      b.Q.value = q
      return b
    }
    // as loud as comp-v1, so switching bands compares the playing and not the volume
    this.out = gain(OUT)
    this.main = gain()
    this.wet = gain(0)
    this.clicks = gain()
    // glue, then a ceiling
    const glue = ctx.createDynamicsCompressor()
    glue.threshold.value = -20
    glue.knee.value = 14
    glue.ratio.value = 2
    glue.attack.value = 0.02
    glue.release.value = 0.2
    const ceiling = ctx.createDynamicsCompressor()
    ceiling.threshold.value = -3
    ceiling.knee.value = 2
    ceiling.ratio.value = 20
    ceiling.attack.value = 0.001
    ceiling.release.value = 0.09
    const band = gain()
    band.connect(glue)
    glue.connect(this.main)
    this.main.connect(ceiling)
    ceiling.connect(this.out)
    // past the ceiling, which would flatten them
    this.clicks.connect(this.out)
    // the room
    const send = gain()
    const cut = filter('highpass', 220)
    const delay = ctx.createDelay(0.1)
    delay.delayTime.value = 0.012
    const verb = ctx.createConvolver()
    const [l, r] = room(ctx.sampleRate)
    if (l.length) {
      const ir = ctx.createBuffer(2, l.length, ctx.sampleRate)
      ir.getChannelData(0).set(l)
      ir.getChannelData(1).set(r)
      verb.normalize = false
      verb.buffer = ir
    }
    send.connect(cut)
    cut.connect(delay)
    delay.connect(verb)
    verb.connect(this.wet)
    this.wet.connect(band)
    const eq: Record<Track, BiquadFilterNode[]> = {
      // room for the bass under the chords, and some string noise so it reads on small speakers
      chords: [filter('highpass', 85), filter('peaking', 320, -2, 0.8), filter('highshelf', 5000, -1)],
      pad: [filter('highpass', 180), filter('peaking', 400, -2.5, 0.8), filter('highshelf', 4500, -3)],
      bass: [filter('highpass', 32), filter('peaking', 240, -1.5, 0.9), filter('peaking', 900, 3.5, 0.8)],
      drums: [filter('highpass', 38), filter('highshelf', 9000, -1.5)],
    }
    for (const t of ['chords', 'pad', 'bass', 'drums'] as Track[]) {
      const strip = gain()
      this.strips[t] = strip
      let node: AudioNode = strip
      for (const f of eq[t]) {
        node.connect(f)
        node = f
      }
      node.connect(band)
      const toRoom = gain(SEND[t])
      node.connect(toRoom)
      toRoom.connect(send)
    }
  }

  setMix(m: Mix, at = 0) {
    const set = (p: AudioParam, v: number) => (at ? p.setTargetAtTime(v, at, 0.02) : void (p.value = v))
    // sliders in equal steps of loudness, more or less
    for (const t of ['chords', 'pad', 'bass', 'drums'] as Track[]) set(this.strips[t].gain, Math.pow(Math.max(0, m.volumes[t]), 1.4) * 1.5 * (t === 'drums' ? db(DRUMS) : 1))
    set(this.wet.gain, m.reverb * 0.7)
    const main = Math.pow(Math.max(0, m.master), 1.4) * 1.55
    set(this.main.gain, main)
    set(this.clicks.gain, main * Math.pow(Math.max(0, m.countInVolume), 1.4) * CLICKS)
  }

  /** makes the brush sounds ahead of time: it takes a moment, and the first beat is no place for it */
  warm(events: { kind: string; drum?: Drum }[]) {
    if (!this.brushes && events.some((e) => e.drum === 'brush' || e.drum === 'brushTap')) this.brush('taps')
  }

  private brush(kind: 'sweeps' | 'taps'): AudioBuffer {
    if (!this.brushes) {
      const rate = this.ctx.sampleRate
      const make = ([l, r]: [Float32Array, Float32Array]) => {
        const b = this.ctx.createBuffer(2, l.length, rate)
        b.getChannelData(0).set(l)
        b.getChannelData(1).set(r)
        return b
      }
      this.brushes = { sweeps: [1, 2, 3].map((k) => make(brushSweep(rate, k))), taps: [1, 2, 3, 4, 5].map((k) => make(brushTap(rate, k))) }
    }
    const xs = this.brushes[kind]
    return xs[this.turn++ % xs.length]
  }

  private track(v: Voice, src: AudioBufferSourceNode) {
    this.voices.add(v)
    src.onended = () => this.voices.delete(v)
  }

  /** plays an event at `t` on the audio clock (now, if that has passed) */
  play(e: SoundEvent, t: number) {
    if (e.kind === 'drum') this.drum(e, t)
    else this.note(e, t)
  }

  private note(e: Extract<SoundEvent, { kind: 'note' }>, t: number) {
    const found = e.sample ? soundFor(e.sample) : null
    if (!found) return
    const { sound, id } = found
    const ctx = this.ctx
    const base = parseInt(id.slice(id.indexOf('/') + 1), 10) || basePitch(e.inst, e.midi)
    const src = ctx.createBufferSource()
    src.buffer = sound.buffer
    const rate = Math.pow(2, (e.midi - base) / 12)
    src.playbackRate.value = rate
    const g = ctx.createGain()
    const peak = db(INST_TRIM[e.inst] ?? 0) * sound.gain * Math.pow(e.vel, 1.45)
    const at = Math.max(0, t - (EARLY[e.inst] ?? 0))
    const dark = DARK[e.inst]
    let out: AudioNode = g
    if (dark) {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.Q.value = 0.4
      f.frequency.value = dark[0] + (dark[1] - dark[0]) * e.vel * e.vel
      g.connect(f)
      out = f
    }
    out.connect(this.strips[e.track])
    src.connect(g)
    const swell = e.inst === 'strings' ? 0.09 : 0.002
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(peak, at + swell)
    const off = t + e.dur
    const tau = RELEASE[e.inst] ?? 0.08
    g.gain.setValueAtTime(peak, Math.max(at + swell + 0.001, off))
    g.gain.setTargetAtTime(0, Math.max(at + swell + 0.002, off), tau)
    let end = off + tau * 7
    if (sound.loop) {
      src.loop = true
      src.loopStart = sound.loop[0]
      src.loopEnd = sound.loop[1]
    } else end = Math.min(end, at + (sound.buffer.duration - sound.lead) / rate)
    src.start(at, sound.lead)
    src.stop(end)
    this.track({ end, stop: (now) => this.fade(g, src, now) }, src)
  }

  private fade(g: GainNode, src: AudioBufferSourceNode, now: number) {
    try {
      g.gain.cancelScheduledValues(now)
      g.gain.setTargetAtTime(0, now, 0.018)
      src.stop(now + 0.12)
    } catch {
      // already over
    }
  }

  private drum(e: Extract<SoundEvent, { kind: 'drum' }>, beat: number) {
    const ctx = this.ctx
    const t = Math.max(0, beat - (e.click ? 0 : e.drum === 'brush' ? Math.min(0.14, (e.dur ?? 0.5) * 0.25) : EARLY[e.drum] ?? 0))
    const out = e.click ? this.clicks : this.strips.drums
    const found = e.sample ? soundFor(e.sample) : null
    const wire = e.drum === 'brush' || e.drum === 'brushTap'
    if (!found && !wire) {
      if (!e.sample || e.drum in KIT_TRIM) playDrum(ctx, out, e.drum, t, e.vel * (e.click ? 1 : 0.7))
      return
    }
    const src = ctx.createBufferSource()
    src.buffer = wire ? this.brush(e.drum === 'brush' ? 'sweeps' : 'taps') : found!.sound.buffer
    if (e.tune) src.playbackRate.value = Math.pow(2, e.tune / 12)
    const g = ctx.createGain()
    const vel = Math.pow(Math.max(0.01, e.vel), 1.4)
    let end = t + (src.buffer.duration - (found?.sound.lead ?? 0)) / src.playbackRate.value
    src.connect(g)
    if (e.drum === 'brush') {
      // the stir: swells into the beat, and thins out until the next one takes over
      const dur = e.dur ?? 0.5
      const peak = vel * 0.42
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(peak, beat)
      g.gain.linearRampToValueAtTime(peak * 0.38, beat + dur * 0.55)
      g.gain.linearRampToValueAtTime(0, beat + dur * 0.98)
      end = Math.min(end, beat + dur)
    } else {
      const peak = wire ? vel * 0.95 : vel * db(KIT_TRIM[e.drum] ?? 0)
      g.gain.setValueAtTime(peak, t)
      if (e.drum === 'hatOpen' && e.dur && e.dur < 1.1) {
        g.gain.setTargetAtTime(0, t + e.dur, 0.012)
        end = t + e.dur + 0.1
      }
    }
    const pan = e.click ? 0 : KIT_PAN[e.drum] ?? 0
    if (pan) {
      const p = ctx.createStereoPanner()
      p.pan.value = pan + (e.tune ? e.tune * -0.03 : 0)
      g.connect(p)
      p.connect(out)
    } else g.connect(out)
    src.start(t, e.drum === 'brush' ? (this.turn % 5) * 0.11 : (found?.sound.lead ?? 0))
    src.stop(end)
    this.track({ end, stop: (now) => this.fade(g, src, now) }, src)
  }

  /** everything sounding, and everything still to come, fades at once */
  silence(now: number) {
    for (const v of this.voices) v.stop(now)
    this.voices.clear()
  }
}
