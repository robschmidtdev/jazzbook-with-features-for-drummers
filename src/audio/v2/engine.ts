// Playback engine. The rest of the app only uses what this file exports.
// The chart becomes a road map (band/plan), the band plays it (band/band), and the sound desk
// (sound/rack) turns the notes into sound.
import { buildMeasures, expandForm, parseMusic, playOrder, type Measure } from '../../lib/chart'
import type { Song } from '../../lib/ireal'
import { playBand } from './band/band'
import { barTime, beatOf, makePlan, pulseOf, type Bar } from './band/plan'
import { hash } from './band/rng'
import { clickDrum, type ClickSound, type Drum } from '../drums'
import { midiFile, type MidiBar, type MidiNote } from './sound/midi'
import { Rack } from './sound/rack'
import { loadSounds, pendingSounds, Picker, soundReady, trimSounds } from './sound/samples'
import { wavFile } from './sound/wav'
import { styleFor, STYLES, type StyleDef, type Track } from './styles'

export const INSTRUMENTS: Record<string, { name: string; lo: number; hi: number; release: number; tracks: Track[] }> = {
  piano: { name: 'Piano', lo: 36, hi: 84, release: 0.25, tracks: ['chords', 'pad'] },
  epiano: { name: 'Electric Piano', lo: 36, hi: 84, release: 0.3, tracks: ['chords', 'pad'] },
  guitar: { name: 'Nylon Guitar', lo: 40, hi: 76, release: 0.2, tracks: ['chords'] },
  vibes: { name: 'Vibraphone', lo: 48, hi: 84, release: 0.4, tracks: ['chords', 'pad'] },
  organ: { name: 'Organ', lo: 36, hi: 84, release: 0.08, tracks: ['chords', 'pad'] },
  strings: { name: 'Strings', lo: 36, hi: 84, release: 0.5, tracks: ['pad', 'chords'] },
  bass: { name: 'Acoustic Bass', lo: 24, hi: 60, release: 0.08, tracks: ['bass'] },
  ebass: { name: 'Electric Bass', lo: 24, hi: 60, release: 0.08, tracks: ['bass'] },
}

export interface PlaySettings {
  tempo: number // 0 = style default
  repeats: number // choruses; 0 = until stopped
  transpose: number // semitones applied to the written key
  style: string // style id ('' = from song)
  barLength: 0.5 | 1 | 2
  rich: boolean
  /** how often the chords instrument plays; long: each chord once, held to the next change */
  comping: 'sparse' | 'normal' | 'busy' | 'long'
  /** in swing, the bass plays half notes through the head (band arrangement) and walks from the solos */
  twoFeel: boolean
  practiceTempo: number // bpm the tempo moves each chorus (0 = off)
  /** which way the practice tempo moves: up, down, or up for `practiceTempoUp` choruses and back down */
  practiceTempoMode: 'up' | 'down' | 'updown'
  /** in 'updown', the choruses climbing before the tempo comes back down */
  practiceTempoUp: number
  /** the last step chosen, kept while the practice tempo is off (`practiceTempo` 0) */
  practiceTempoStep: number
  practiceTranspose: number // semitones added each chorus (0 = off)
  countIn: 'off' | '1' | '2'
  /** level of the count-in and metronome clicks */
  countInVolume: number
  click1: ClickSound
  click2: ClickSound
  metronome: boolean
  /** the metronome clicks only on 2 and 4 (the backbeat), like a jazz drummer's hi-hat */
  clickBackbeat: boolean
  instruments: Record<Track, string> // '' = style default, 'off' = muted
  volumes: Record<Track, number>
  master: number
  reverb: number
  /** the band plays a tune: a lighter head, solo choruses that build, the last head and a final chord */
  arrange: boolean
  /** the band plays the last four bars in before the head */
  intro: boolean
  /** trading fours with the drums in every solo chorus, between the first and the last head */
  trade4: boolean
  /** selected measures (first, last) to play over and over instead of the form */
  loop?: [number, number] | null
}

export const DEFAULT_SETTINGS: PlaySettings = {
  tempo: 0,
  repeats: 3,
  transpose: 0,
  style: '',
  barLength: 1,
  rich: false,
  comping: 'normal',
  twoFeel: false,
  practiceTempo: 0,
  practiceTempoMode: 'up',
  practiceTempoUp: 2,
  practiceTempoStep: 5,
  practiceTranspose: 0,
  countIn: '1',
  countInVolume: 0.8,
  click1: 'sticks',
  click2: 'sticks',
  metronome: false,
  clickBackbeat: false,
  instruments: { chords: '', pad: '', bass: '', drums: '' },
  volumes: { chords: 0.75, pad: 0.6, bass: 0.85, drums: 0.7 },
  master: 0.8,
  reverb: 0.2,
  arrange: true,
  intro: false,
  trade4: false,
}

type Ev = { sample?: string } & (
  | { time: number; kind: 'note'; track: Track; inst: string; midi: number; dur: number; vel: number }
  | { time: number; kind: 'drum'; drum: Drum; vel: number; click?: boolean; accent?: boolean; tune?: number; dur?: number }
)

export interface Visual {
  loop: boolean // playing a selected loop (each pass is a chorus)
  time: number
  order: number // index in play order (-1 = count-in)
  measure: number
  cell: number | null
  chorus: number
  transpose: number
  tempo: number
  beat: number
  intro?: boolean // the band's intro before the head
  trade?: boolean // trading fours: the drums play this bar alone
}

export interface Performance {
  events: Ev[]
  visuals: Visual[]
  duration: number
  end: number // where the next block of a loop starts (duration adds the release tail)
  nextPass?: number // loops are built a block at a time: the first pass of the next block
  measures: Measure[]
  style: StyleDef
  /** the bars played, for the tempo map of an export */
  bars: Bar[]
}

export function resolveStyle(song: Song, s: PlaySettings): StyleDef {
  if (s.style) return STYLES.find((x) => x.id === s.style) ?? styleFor(song.groove, song.style)
  return styleFor(song.groove, song.style)
}

export function effectiveTempo(song: Song, s: PlaySettings): number {
  return [s.tempo, song.bpm].find((v) => Number.isFinite(v) && v > 0) ?? resolveStyle(song, s).tempo
}

/**
 * The whole performance from play-order position `startAt`. A loop or an endless performance is
 * built a block at a time from pass `firstPass`; the player appends the next one (`nextPass`).
 * `tempoOrigin`: the chorus the practice tempo counts from.
 */
export function buildPerformance(song: Song, s: PlaySettings, startAt = 0, firstPass = 0, tempoOrigin = 0): Performance {
  const style = resolveStyle(song, s)
  const measures = buildMeasures(parseMusic(song.music))
  const base = effectiveTempo(song, s)
  const tempoOf = (chorus: number) => practiceTempoAt(base, s, Math.max(0, chorus - tempoOrigin))
  const inst = (t: Track, own: string) => {
    const v = s.instruments[t] || own
    return v === 'off' || (t !== 'drums' && !INSTRUMENTS[v]) ? '' : v
  }
  const events: Ev[] = []
  const visuals: Visual[] = []
  const picker = new Picker()
  const click = (time: number, accent: boolean, vel: number) => {
    const drum = clickDrum(accent ? s.click1 : s.click2, accent)
    events.push({ time, kind: 'drum', drum, vel, click: true, accent, sample: picker.drum(drum, vel) })
  }

  // everything starts a moment in, so the first notes can be scheduled whole
  let start = 0.05
  const loop = s.loop ?? null
  const input = {
    song, measures, style, repeats: s.repeats, transpose: s.transpose, barLength: s.barLength, arrange: s.arrange, intro: s.intro, trade4: s.trade4,
    loop, startAt, firstPass, start, tempoOf, shiftOf: (c: number) => (s.practiceTranspose ? practiceShift(s.practiceTranspose, c) : 0),
  }
  let plan = makePlan(input)
  const first = plan.bars.find((b) => b.order >= 0)
  if (s.countIn !== 'off' && first) {
    const m = measures[first.measure]
    const unit = pulseOf(m, style)
    const pulses = Math.max(1, Math.round(m.beats / unit))
    const spb = ((60 / tempoOf(first.chorus)) * unit) / beatOf(unit)
    const count = Number(s.countIn)
    for (let b = 0; b < count * pulses; b++) {
      const time = start + b * spb
      if (countInClick(count, pulses, b)) click(time, b % pulses === 0, b % pulses === 0 ? 1 : 0.72)
      visuals.push({ loop: !!loop, time, order: -1, measure: -1, cell: null, chorus: first.chorus, transpose: first.transpose, tempo: first.tempo, beat: b })
    }
    start += count * pulses * spb
    plan = makePlan({ ...input, start })
  }

  for (const b of plan.bars) {
    // a cue on every beat and wherever a chord changes
    const at = new Set<number>()
    for (let k = 0; k < b.pulses; k++) if (k * b.unit < b.beats - 1e-6) at.add(k * b.unit)
    for (const c of b.chords) at.add(c.beat)
    for (const beat of [...at].sort((x, y) => x - y)) {
      const chord = b.chords.findLast((c) => c.beat <= beat + 1e-6)
      visuals.push({
        loop: !!loop, time: barTime(b, beat), order: b.order, measure: b.measure, cell: chord?.cell ?? measures[b.measure].cellStart, chorus: b.chorus, transpose: b.transpose,
        tempo: b.tempo, beat, ...(b.role === 'intro' && { intro: true }), ...(b.trade && { trade: true }),
      })
    }
    if (s.metronome) for (let k = 0; k < b.pulses; k++) if (!s.clickBackbeat || k % 2 === 1) click(barTime(b, k * b.unit), k === 0, k === 0 ? 0.9 : 0.62)
  }

  const chords = inst('chords', style.chords), pad = inst('pad', style.pad || 'off'), bass = inst('bass', style.bass)
  const band = playBand(plan, style, {
    chords, pad, bass, drums: s.instruments.drums !== 'off', comping: s.comping, rich: s.rich, twoFeel: s.twoFeel && s.arrange && !style.switches,
    seed: hash(song.id || song.title, style.id), range: (i) => INSTRUMENTS[i], loop: !!loop, arrange: s.arrange,
  })
  const who = { chords, pad, bass }
  for (const track of ['chords', 'pad', 'bass'] as const)
    for (const n of band.notes[track]) {
      const { lo, hi } = INSTRUMENTS[who[track]]
      let midi = n.midi
      while (midi < lo) midi += 12
      while (midi > hi) midi -= 12
      events.push({ time: n.time, kind: 'note', track, inst: who[track], midi, dur: n.dur, vel: n.vel, sample: picker.note(who[track], midi, n.vel, n.pick) })
    }
  for (const h of band.hits) events.push({ ...h, kind: 'drum', sample: picker.drum(h.drum, h.vel) })
  events.sort((a, b) => a.time - b.time)
  const rings = events.reduce((t, e) => Math.max(t, e.kind === 'note' ? e.time + e.dur : e.time), plan.end)
  return { events, visuals, duration: rings + 1.4, end: plan.end, nextPass: plan.nextPass, measures, style, bars: plan.bars }
}

/**
 * Which beats of the count-in are played. A two-bar count-in is the band count-off,
 * half time and then on every beat ("one ... two ... one two three four"): beats 1 and 3
 * of the first bar in 4/4, the downbeat alone in 3/4, every other beat in other even meters,
 * 1 and the middle of other odd ones (5/4 counts 1 and 4). A one-bar count-in clicks every beat.
 */
export function countInClick(bars: number, beatsPerBar: number, beat: number): boolean {
  if (bars < 2 || beat >= beatsPerBar) return true
  if (beatsPerBar === 3) return beat === 0
  if (beatsPerBar % 2 === 0) return beat % 2 === 0
  return beat === 0 || beat === Math.ceil(beatsPerBar / 2)
}

/** the play order the chart follows: `repeats` choruses, or for an endless performance enough of them to never run out */
export function formOrder(measures: Measure[], repeats: number): { measure: number; chorus: number }[] {
  return playOrder(measures, repeats > 0 ? repeats : 200)
}

/** Seek to the nearest occurrence of a bar, staying in the current chorus when possible. */
export function barPosition(measures: Measure[], order: { measure: number; chorus: number }[], repeats: number, measure: number, visual: Visual | null) {
  const chorus = visual?.chorus ?? 0
  const here = visual?.order ?? 0
  let best = -1
  const consider = (pos: number) => {
    if (best < 0 || Math.abs(pos - here) < Math.abs(best - here)) best = pos
  }
  if (repeats <= 0) {
    const first = expandForm(measures, { first: true, last: false })
    const form = chorus ? expandForm(measures, { first: false, last: false }) : first
    const start = chorus ? first.length + (chorus - 1) * form.length : 0
    form.forEach((mi, i) => { if (mi === measure) consider(start + i) })
    return best >= 0 ? best : first.indexOf(measure)
  }
  order.forEach((o, i) => { if (o.chorus === chorus && o.measure === measure) consider(i) })
  return best >= 0 ? best : order.findIndex((o) => o.measure === measure)
}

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

/**
 * The tempos a practice ramp goes through, for showing it: the choruses that are played (one
 * up-and-down cycle, or the first few, when it never ends), a tempo held at the floor or the
 * ceiling once. `more` when it goes on past them.
 */
export function practiceTempoRamp(base: number, s: Pick<PlaySettings, 'practiceTempo' | 'practiceTempoMode' | 'practiceTempoUp' | 'repeats' | 'loop'>): { tempos: number[]; more: boolean } {
  const at = (c: number) => Math.round(practiceTempoAt(base, s, c))
  const choruses = s.loop || s.repeats <= 0 ? Infinity : s.repeats
  const n = Math.min(choruses, s.practiceTempoMode === 'updown' ? 2 * Math.max(1, s.practiceTempoUp) + 1 : 4)
  const tempos: number[] = []
  for (let c = 0; c < n; c++) if (at(c) !== tempos[tempos.length - 1]) tempos.push(at(c))
  const more = s.practiceTempoMode !== 'updown' && choruses > n && at(n) !== tempos[tempos.length - 1]
  return { tempos, more }
}

/** `practiceTranspose` value that moves to a random key each chorus */
export const RANDOM_KEY = 12
let keySeed = 1
/** a new random order of keys (each play from the top); the blocks of the same performance share it */
export function newKeySeed(seed = Math.floor(Math.random() * 2 ** 31)) {
  keySeed = seed
}
function mulberry(seed: number) {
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

/** instrument sounds are being downloaded */
export const fetchingSounds = (): boolean => pendingSounds() > 0

export type PlayerListener = (v: Visual | null, playing: boolean, loading: boolean) => void

const NO_SOUNDS = 'Could not load the sounds. Check your connection and try again.'
/** seconds of music loaded before the band starts; the rest arrives while it plays */
const HEAD_START = 14
/** seconds scheduled ahead: timers in a hidden tab fire about once a second */
const AHEAD = 0.3
const AHEAD_HIDDEN = 2.6

const samplesOf = (events: Ev[], until = Infinity) => {
  const ids = new Set<string>()
  for (const e of events) if (e.time < until && e.sample) ids.add(e.sample)
  return [...ids]
}

export class Player {
  ctx: AudioContext | null = null
  /** the band's output, kept across songs so a recording can listen in (src/record) */
  bus: GainNode | null = null
  perf: Performance | null = null
  /** audio clock time of the performance's zero */
  startTime = 0
  playing = false
  loading = false
  /** 0 to 1 while loading */
  loaded = 0
  last: Visual | null = null
  song: Song | null = null
  settings: PlaySettings = DEFAULT_SETTINGS
  private listeners = new Set<PlayerListener>()
  private errorListeners = new Set<(msg: string) => void>()
  private rack: Rack | null = null
  /** each play or stop makes the ones before it stale */
  private take = 0
  private timer: ReturnType<typeof setInterval> | null = null
  private nextEvent = 0
  private nextVisual = 0
  /** the first bar of a take that was restarted, until it is heard */
  private pending: Visual | null = null
  /** where the current take began, to begin it again */
  private from = { startAt: 0, firstPass: 0 }
  /** the chorus the practice tempo counts from, and the one a restart asks for */
  private origin = 0
  private nextOrigin: number | null = null
  private restarting = false
  private held: { timer: ReturnType<typeof setTimeout>; song: Song; s: PlaySettings; patch: Partial<PlaySettings> | null } | null = null
  private previews: Rack | null = null
  private watching = false

  subscribe(fn: PlayerListener) {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  onError(fn: (msg: string) => void) {
    this.errorListeners.add(fn)
    return () => {
      this.errorListeners.delete(fn)
    }
  }
  private emit() {
    for (const fn of [...this.listeners]) fn(this.position, this.playing, this.loading)
  }
  /** the bar being heard, or right after a restart the bar about to start */
  get position(): Visual | null {
    return this.last ?? this.pending
  }
  /** call within a user gesture: phones only unlock audio there */
  ensureCtx(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' })
      this.desk(this.ctx)
      // play with the phone's ringer switched off, like any music app
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
      if (session && session.type === 'auto') session.type = 'playback'
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
    return this.ctx
  }
  private desk(ctx: AudioContext): Rack {
    if (!this.rack) {
      this.rack = new Rack(ctx)
      this.rack.out.connect(ctx.destination)
      this.bus = this.rack.out
    }
    return this.rack
  }

  async play(song: Song, s: PlaySettings, startAt = 0, firstPass = 0, preloadAll = false): Promise<void> {
    // jumping around inside a take keeps the practice tempo where it is; a new take starts it over
    const same = this.playing && this.song?.id === song.id && this.settings.tempo === s.tempo && startAt > 0
    this.origin = this.nextOrigin ?? (same ? this.origin : 0)
    this.nextOrigin = null
    const restarting = this.restarting
    this.restarting = false
    this.forget()
    this.halt()
    const take = ++this.take
    if (startAt === 0 && firstPass === 0 && !restarting) newKeySeed()
    this.song = song
    this.settings = s
    this.from = { startAt, firstPass }
    const ctx = this.ensureCtx()
    const rack = this.desk(ctx)
    const perf = buildPerformance(song, s, startAt, firstPass, this.origin)
    if (!perf.visuals.length) {
      this.playing = false
      this.emit()
      return
    }
    this.perf = perf
    this.playing = true
    this.loading = true
    this.loaded = 0
    this.last = null
    this.pending = restarting ? perf.visuals[0] : null
    this.nextEvent = this.nextVisual = 0
    this.emit()

    const stale = () => take !== this.take
    const now = samplesOf(perf.events, preloadAll ? Infinity : perf.visuals[0].time + HEAD_START)
    if (!now.every(soundReady)) {
      const failed = await loadSounds(ctx, now, (done, all) => {
        if (stale()) return
        this.loaded = done / all
        this.emit()
      }, stale)
      if (stale()) return
      if (failed > now.length / 2) {
        this.stop()
        for (const fn of [...this.errorListeners]) fn(NO_SOUNDS)
        return
      }
    }
    if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1500))])
    if (stale()) return
    this.loading = false
    this.loaded = 1
    rack.setMix(this.settings)
    rack.warm(perf.events)
    this.startTime = ctx.currentTime + 0.06
    this.watch()
    this.timer = setInterval(() => this.tick(), 40)
    this.tick()
    this.emit()
    // the rest of the tune, in the order it is played
    void loadSounds(ctx, samplesOf(perf.events), undefined, stale).then(() => {
      if (!stale()) trimSounds(new Set(samplesOf(perf.events)))
    })
  }

  /** timers slow down when the tab is hidden: schedule further ahead the moment that happens */
  private watch() {
    if (this.watching || typeof document === 'undefined') return
    this.watching = true
    document.addEventListener('visibilitychange', () => {
      if (this.playing && !this.loading) this.tick()
    })
  }

  private tick() {
    const { ctx, perf, rack } = this
    if (!ctx || !perf || !rack || !this.playing || this.loading) return
    const now = ctx.currentTime - this.startTime
    const until = now + (typeof document !== 'undefined' && document.hidden ? AHEAD_HIDDEN : AHEAD)
    while (this.nextEvent < perf.events.length && perf.events[this.nextEvent].time < until) {
      let e = perf.events[this.nextEvent++]
      // a phone that slept through a few beats comes back in time, not in a burst
      if (e.time < now - 0.12) continue
      if (e.kind === 'drum' && e.click) {
        const drum = clickDrum(e.accent ? this.settings.click1 : this.settings.click2, !!e.accent)
        if (drum !== e.drum) e = { ...e, drum, sample: new Picker().drum(drum, e.vel) }
      }
      rack.play(e, Math.max(ctx.currentTime, this.startTime + e.time))
    }
    // what is seen follows what is heard, after the speakers' delay
    const heard = now - (ctx.outputLatency || ctx.baseLatency || 0)
    let v: Visual | null = null
    while (this.nextVisual < perf.visuals.length && perf.visuals[this.nextVisual].time <= heard) v = perf.visuals[this.nextVisual++]
    if (v) {
      this.last = v
      this.pending = null
      this.emit()
    }
    if (perf.nextPass !== undefined) {
      if (perf.end - now < 20) this.extend(perf)
    } else if (now > perf.duration) this.stop()
  }

  /** the next block of a loop or an endless tune, joined on where this one ends */
  private extend(perf: Performance) {
    const next = buildPerformance(this.song!, { ...this.settings, countIn: 'off', intro: false }, 0, perf.nextPass, this.origin)
    const shift = perf.end - (next.visuals[0]?.time ?? 0)
    // what has been played is done with; the tail of this block may still overlap the next
    const events = perf.events.splice(this.nextEvent).concat(next.events.map((e) => ({ ...e, time: e.time + shift })))
    perf.events.length = 0
    for (const e of events.sort((a, b) => a.time - b.time)) perf.events.push(e)
    this.nextEvent = 0
    for (const v of next.visuals) perf.visuals.push({ ...v, time: v.time + shift })
    perf.end = next.end + shift
    perf.duration = next.duration + shift
    perf.nextPass = next.nextPass
    if (this.ctx) void loadSounds(this.ctx, samplesOf(next.events))
  }

  private halt() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    if (this.ctx && this.rack) this.rack.silence(this.ctx.currentTime)
  }
  /** drops a change still waiting for the slider to rest */
  private forget() {
    if (this.held) clearTimeout(this.held.timer)
    this.held = null
  }

  stop(emit = true) {
    this.take++
    this.forget()
    this.halt()
    this.playing = false
    this.loading = false
    this.last = null
    this.pending = null
    this.perf = null
    this.nextOrigin = null
    if (emit) this.emit()
  }

  /** restart from the current position with new settings */
  restart(song: Song, s: PlaySettings, patch: Partial<PlaySettings>) {
    if (!this.playing) {
      this.settings = s
      return
    }
    const at = this.position
    const { startAt, firstPass } = this.from
    if (!at || at.order < 0) {
      // still counting in, or in the intro: begin again
      this.restarting = !!at
      this.nextOrigin = this.origin
      void this.play(song, at?.intro ? { ...s, countIn: 'off' } : s, startAt, firstPass)
      return
    }
    // a bar that has only just started is played again, one that has been heard is not
    const first = this.perf?.visuals.find((v) => v.order >= 0)
    const fresh = at === this.pending || (this.resumed && !!first && first.order === at.order && first.chorus === at.chorus && at.beat === 0)
    const measures = buildMeasures(parseMusic(song.music))
    const next: PlaySettings = { ...s, countIn: 'off', intro: false }
    // moving into the next chorus would move the practice key or tempo off what was just chosen
    const pinned = (patch.tempo !== undefined && s.practiceTempo > 0) || (patch.transpose !== undefined && s.practiceTranspose !== 0)
    let start: number
    let pass = 0
    if (s.loop) {
      const len = Math.max(1, Math.min(measures.length - 1, s.loop[1]) - s.loop[0] + 1)
      start = fresh ? at.order : at.order + 1
      pass = at.chorus
      if (start >= len) {
        if (pinned) start = len - 1
        else {
          start = 0
          pass++
        }
      }
    } else {
      const order = this.orderIn(measures, s.repeats, at)
      start = fresh ? order : order + 1
      const form = formOrder(measures, s.repeats)
      if (s.repeats > 0) start = Math.min(start, form.length - 1)
      if (pinned && !fresh && s.repeats > 0 && form[start]?.chorus !== at.chorus) start = order
      else if (pinned && !fresh && s.repeats <= 0) {
        const head = expandForm(measures, { first: true, last: false }).length
        const mid = Math.max(1, expandForm(measures, { first: false, last: false }).length)
        const chorusOf = (o: number) => (o < head ? 0 : 1 + Math.floor((o - head) / mid))
        if (chorusOf(start) !== at.chorus) start = order
      }
    }
    if (patch.tempo !== undefined) this.nextOrigin = at.chorus
    else this.nextOrigin = this.origin
    this.restarting = true
    void this.play(song, next, start, pass)
  }
  private get resumed() {
    return this.settings.countIn === 'off' && !this.settings.intro
  }
  /** where the bar being heard falls when the number of repeats has changed (the last chorus can take another road) */
  private orderIn(measures: Measure[], repeats: number, at: Visual): number {
    if (repeats <= 0) {
      const head = expandForm(measures, { first: true, last: false })
      const mid = expandForm(measures, { first: false, last: false })
      const form = at.chorus ? mid : head
      const base = at.chorus ? head.length + (at.chorus - 1) * mid.length : 0
      const i = at.order - base
      if (form[i] === at.measure) return at.order
      const near = nearest(form.map((measure, k) => ({ measure, k })), at.measure, i)
      return base + (near >= 0 ? near : Math.max(0, Math.min(form.length - 1, i)))
    }
    const form = formOrder(measures, repeats)
    if (form[at.order]?.measure === at.measure && form[at.order]?.chorus === at.chorus) return at.order
    const near = nearest(form.map((o, k) => ({ measure: o.chorus === at.chorus ? o.measure : -1, k })), at.measure, at.order)
    return near >= 0 ? near : Math.min(at.order, form.length - 1)
  }

  /** restart for a setting changed by hand: at once, then again when a held key or dragged slider rests */
  change(song: Song, s: PlaySettings, patch: Partial<PlaySettings>) {
    if (!this.playing) {
      this.settings = s
      return
    }
    const waiting = this.held
    if (waiting) clearTimeout(waiting.timer)
    // the first change is heard right away; the ones that follow quickly are heard together
    const together = waiting ? { ...waiting.patch, ...patch } : null
    if (!waiting) this.restart(song, s, patch)
    const timer = setTimeout(() => {
      const h = this.held
      this.held = null
      if (h?.patch && this.playing) this.restart(h.song, h.s, h.patch)
    }, 220)
    this.held = { timer, song, s, patch: together }
  }

  /** apply Reset/Undo to the current take without changing its form mid-chorus */
  resetSongSettings(patch: Pick<PlaySettings, 'tempo' | 'transpose' | 'style' | 'repeats'>) {
    const { song, settings } = this
    if (!song || !this.playing) return
    const s: PlaySettings = { ...settings, tempo: patch.tempo, transpose: patch.transpose, style: patch.style, repeats: patch.repeats }
    const at = this.position
    if (!at || at.order < 0 || s.loop) return this.restart(song, s, patch)
    const measures = buildMeasures(parseMusic(song.music))
    const now = formOrder(measures, settings.repeats)
    const same = (a: { measure: number; chorus: number }[]) => {
      // the bars of this chorus up to here, and the one after, are the ones being played
      for (let i = at.order; i >= 0 && now[i]?.chorus === at.chorus; i--) if (a[i]?.measure !== now[i].measure || a[i]?.chorus !== at.chorus) return false
      return true
    }
    if (patch.repeats > 0) {
      let repeats = Math.max(patch.repeats, at.chorus + 1)
      if (!same(formOrder(measures, repeats))) repeats = at.chorus + 1
      if (!same(formOrder(measures, repeats)) || (settings.repeats !== repeats && repeats === at.chorus + 1 && formOrder(measures, repeats)[at.order + 1]?.measure !== now[at.order + 1]?.measure)) repeats = at.chorus + 2
      s.repeats = repeats
    } else if (settings.repeats > 0) {
      // already on the way out: play to the end
      const middle = formOrder(measures, at.chorus + 2)
      if (!same(middle)) s.repeats = settings.repeats
    }
    this.restart(song, s, { tempo: s.tempo, transpose: s.transpose, style: s.style, repeats: s.repeats })
  }

  /** live mixer changes (no rebuild needed) */
  applyMix(s: PlaySettings) {
    // what is playing keeps the way it was started; the rest is heard now
    this.settings = this.playing ? { ...s, countIn: this.settings.countIn, intro: this.settings.intro, repeats: this.settings.repeats } : s
    if (this.ctx && this.rack) this.rack.setMix(s, this.ctx.currentTime)
  }

  /** the notes being held right now */
  sounding(): { chords: number[]; bass: number | null } | null {
    const { ctx, perf } = this
    if (!ctx || !perf || !this.playing || this.loading) return null
    const now = ctx.currentTime - this.startTime - (ctx.outputLatency || 0)
    const chords = new Set<number>()
    let bass: number | null = null
    // events are in order of time; nothing before the last few seconds can still be held
    let hi = perf.events.length
    for (let lo = 0; lo < hi; ) {
      const mid = (lo + hi) >> 1
      if (perf.events[mid].time <= now) lo = mid + 1
      else hi = mid
    }
    for (let i = hi - 1; i >= 0 && perf.events[i].time > now - 9; i--) {
      const e = perf.events[i]
      if (e.kind !== 'note' || e.time + e.dur < now) continue
      if (e.track === 'chords') chords.add(e.midi)
      else if (e.track === 'bass') bass ??= e.midi
    }
    return { chords: [...chords].sort((a, b) => a - b), bass }
  }
  /** the section starting on the next beat */
  upcomingSection(): string | null {
    const { ctx, perf } = this
    if (!ctx || !perf || !this.playing || this.loading) return null
    const next = perf.visuals[this.nextVisual]
    if (!next || next.order < 0 || next.beat !== 0) return null
    const before = perf.visuals[this.nextVisual - 1]
    const section = perf.measures[next.measure]?.section
    if (!section || (before && before.order >= 0 && before.measure === next.measure)) return null
    return section
  }
  /** play a single chord (chord diagrams / editor preview) */
  async preview(notes: number[], inst = 'piano'): Promise<void> {
    const ctx = this.ensureCtx()
    // its own desk, so the mixer, a mute or a restart does not touch it
    if (!this.previews) {
      this.previews = new Rack(ctx)
      this.previews.out.gain.value = 0.92
      this.previews.out.connect(ctx.destination)
      this.previews.setMix({ volumes: DEFAULT_SETTINGS.volumes, master: DEFAULT_SETTINGS.master, reverb: 0.15, countInVolume: 0 })
    }
    const name = INSTRUMENTS[inst] ? inst : 'piano'
    const picker = new Picker()
    const { lo, hi } = INSTRUMENTS[name]
    const evs = [...notes].sort((a, b) => a - b).map((midi, i) => {
      let m = midi
      while (m < lo) m += 12
      while (m > hi) m -= 12
      return { time: i * (name === 'guitar' ? 0.03 : 0.008), kind: 'note' as const, track: 'chords' as const, inst: name, midi: m, dur: 1.9, vel: 0.62, sample: picker.note(name, m, 0.62) }
    })
    const failed = await loadSounds(ctx, evs.map((e) => e.sample))
    if (failed === evs.length && evs.length) throw new Error(NO_SOUNDS)
    this.previews.silence(ctx.currentTime)
    const t = ctx.currentTime + 0.03
    for (const e of evs) this.previews.play(e, t + e.time)
  }
}

function nearest(form: { measure: number; k: number }[], measure: number, to: number): number {
  let best = -1
  for (const o of form) if (o.measure === measure && (best < 0 || Math.abs(o.k - to) < Math.abs(best - to))) best = o.k
  return best
}

export const player = new Player()

/** the performance as a WAV file, without the count-in */
export async function renderWav(song: Song, s: PlaySettings, onProgress?: (p: number) => void): Promise<Blob> {
  const perf = buildPerformance(song, { ...s, countIn: 'off' })
  const rate = 44100
  const ctx = new OfflineAudioContext(2, Math.ceil(perf.duration * rate), rate)
  const failed = await loadSounds(ctx, samplesOf(perf.events), (done, all) => onProgress?.((done / all) * 0.6))
  if (failed) throw new Error(NO_SOUNDS)
  const rack = new Rack(ctx)
  rack.out.connect(ctx.destination)
  rack.setMix(s)
  // hand the notes over a few seconds at a time: thousands of waiting voices would slow every moment down
  const chunk = 4
  let at = 0
  const feed = (until: number) => {
    while (at < perf.events.length && perf.events[at].time < until) {
      rack.play(perf.events[at], perf.events[at].time)
      at++
    }
  }
  if (typeof ctx.suspend === 'function') {
    feed(chunk + 0.5)
    for (let t = chunk; t < perf.duration - 0.1; t += chunk)
      void ctx.suspend(t).then(() => {
        feed(t + chunk + 0.5)
        onProgress?.(0.6 + (0.4 * t) / perf.duration)
        void ctx.resume()
      })
  } else feed(Infinity)
  const audio = await ctx.startRendering()
  onProgress?.(1)
  return wavFile(audio)
}

/** the performance as a MIDI file, without the count-in */
export function renderMidi(song: Song, s: PlaySettings): Blob {
  const perf = buildPerformance(song, { ...s, countIn: 'off' })
  const bars: MidiBar[] = perf.bars.map((b) => ({ time: b.time, end: b.end, beats: b.beats, bpm: b.tempo * beatOf(b.unit), slow: b.slow, sig: s.barLength === 1 ? perf.measures[b.measure].time : '44' }))
  const notes: MidiNote[] = []
  for (const e of perf.events) {
    if (e.kind === 'note') {
      const vel = e.vel * Math.min(1.25, s.volumes[e.track] / DEFAULT_SETTINGS.volumes[e.track])
      if (vel > 0) notes.push({ time: e.time, dur: e.dur, track: e.track, inst: e.inst, midi: e.midi, vel })
    } else {
      const vel = e.click ? e.vel * Math.min(1, s.countInVolume) : e.vel * Math.min(1.25, s.volumes.drums / DEFAULT_SETTINGS.volumes.drums)
      if (vel > 0) notes.push({ time: e.time, dur: 0.06, track: 'drums', inst: 'kit', drum: e.drum, tune: e.tune, vel })
    }
  }
  return midiFile(song.title, bars, notes)
}
