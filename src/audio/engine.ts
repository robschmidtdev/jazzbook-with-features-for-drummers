// Playback engine. The rest of the app only uses what this file exports.
// form.ts lays out the bars, bass.ts, comp.ts and drummer.ts play them, band.ts puts them together
// and sampler.ts makes the sound; learned.ts is what they took from recordings (scripts/learn).
import { buildMeasures, expandForm, parseMusic, playOrder, type Measure } from '../lib/chart'
import type { Song } from '../lib/ireal'
import { build } from './band'
import type { ClickSound, Drum } from './drums'
import { midiFile } from './midi'
import { choose, isFetching, load, mixer, trigger, type Mixer, type Voices } from './sampler'
import { MAX_PRACTICE_TEMPO, MIN_PRACTICE_TEMPO, newKeySeed, practiceShift, practiceTempoAt, RANDOM_KEY } from './practice'
import { newSoloSeed } from './solo'
import { styleFor, STYLES, type StyleDef, type Track } from './styles'

export { MAX_PRACTICE_TEMPO, MIN_PRACTICE_TEMPO, newKeySeed, newSoloSeed, practiceShift, practiceTempoAt, RANDOM_KEY }

export const INSTRUMENTS: Record<string, { name: string; lo: number; hi: number; release: number; tracks: Track[] }> = {
  piano: { name: 'Piano', lo: 36, hi: 84, release: 0.25, tracks: ['chords', 'pad', 'solo', 'melody'] },
  epiano: { name: 'Electric Piano', lo: 36, hi: 84, release: 0.3, tracks: ['chords', 'pad', 'solo', 'melody'] },
  guitar: { name: 'Guitar', lo: 40, hi: 76, release: 0.2, tracks: ['chords', 'solo', 'melody'] },
  vibes: { name: 'Vibraphone', lo: 48, hi: 84, release: 0.4, tracks: ['chords', 'pad', 'solo', 'melody'] },
  organ: { name: 'Organ', lo: 36, hi: 84, release: 0.08, tracks: ['chords', 'pad', 'solo', 'melody'] },
  strings: { name: 'Strings', lo: 36, hi: 84, release: 0.5, tracks: ['pad', 'chords', 'melody'] },
  bass: { name: 'Acoustic Bass', lo: 24, hi: 60, release: 0.08, tracks: ['bass', 'solo', 'melody'] },
  ebass: { name: 'Electric Bass', lo: 24, hi: 60, release: 0.08, tracks: ['bass', 'solo', 'melody'] },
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
  /** the bossa guitar: one figure and one grip per chord all the way, or free */
  bossaGuitar: 'steady' | 'free'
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
  instruments: Record<'chords' | 'pad' | 'bass' | 'drums', string> & { solo?: string; melody?: string } // '' = style default, 'off' = muted
  volumes: Record<'chords' | 'pad' | 'bass' | 'drums', number> & { solo?: number; melody?: number }
  master: number
  reverb: number
  /** a solo over the changes in solo choruses */
  solo: 'off' | 'trade'
  /** choice per solo chorus (by order): instrument id, 'trade:<id>' (trade fours with instrument), 'trade:melody' (trade fours with melody), 'drums', 'off'; cycles */
  soloists: string[]
  /** play the song melody on head choruses */
  melody: boolean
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
  bossaGuitar: 'steady',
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
  instruments: { chords: '', pad: '', bass: '', drums: '', solo: '', melody: 'piano' },
  volumes: { chords: 0.75, pad: 0.6, bass: 0.85, drums: 0.7, solo: 0.8, melody: 0.85 },
  solo: 'off',
  soloists: ['piano', 'bass'],
  melody: false,
  master: 0.8,
  reverb: 0.2,
  arrange: true,
  intro: false,
  trade4: false,
}

export type Ev = { sample?: string } & (
  | { time: number; kind: 'note'; track: Track; inst: string; midi: number; dur: number; vel: number }
  | { time: number; kind: 'drum'; drum: Drum; vel: number; click?: boolean }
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
  solo?: string // the instrument soloing over this bar
  melody?: boolean // melody is playing in this bar
}

export interface Performance {
  events: Ev[]
  visuals: Visual[]
  duration: number
  end: number // where the next block of a loop starts (duration adds the release tail)
  nextPass?: number // loops are built a block at a time: the first pass of the next block
  measures: Measure[]
  style: StyleDef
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
  return build(song, s, startAt, firstPass, tempoOrigin)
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

/** instrument sounds are being downloaded */
export const fetchingSounds = (): boolean => isFetching()

export type PlayerListener = (v: Visual | null, playing: boolean, loading: boolean) => void

/** seconds scheduled ahead: enough to survive a busy page, more in a background tab, where timers are slow */
const AHEAD = 0.6
const AHEAD_HIDDEN = 3
const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

/** one running performance: its own mixer, so it can fade out while the next one starts */
interface Take { mix: Mixer; voices: Voices; next: number; cue: number }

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
  /** recordings are gone from the server; resolves to true when the page is reloading for the new version (lib/update.ts) */
  onGone: (() => Promise<boolean>) | null = null
  private take: Take | null = null
  private token = 0
  private timer: ReturnType<typeof setInterval> | null = null
  /** where this take started: a bar nobody has heard a beat of yet is not skipped by the next change */
  private from: { order: number; startAt: number; firstPass: number } = { order: -1, startAt: 0, firstPass: 0 }
  private tempoOrigin = 0
  private keepOrigin = false
  /** the old take plays on to this moment while a restart gets ready */
  private handover: { take: Take; startTime: number; perf: Performance } | null = null
  private building = false
  private pending: { timer: ReturnType<typeof setTimeout>; song: Song; settings: PlaySettings; patch: Partial<PlaySettings>; again: boolean } | null = null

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
    for (const fn of this.listeners) fn(this.last, this.playing, this.loading)
  }
  private fail(msg: string) {
    for (const fn of this.errorListeners) fn(msg)
  }
  /** the bar being heard, or right after a restart the bar about to start */
  get position(): Visual | null {
    return this.last
  }
  /** call within a user gesture: phones only unlock audio there */
  ensureCtx(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'playback' })
      this.bus = this.ctx.createGain()
      this.bus.connect(this.ctx.destination)
    }
    if (this.ctx.state !== 'running') {
      void this.ctx.resume()
      // older iOS only wakes up for a sound started in the tap
      const s = this.ctx.createBufferSource()
      s.buffer = this.ctx.createBuffer(1, 1, 22050)
      s.connect(this.ctx.destination)
      s.start()
    }
    return this.ctx
  }

  async play(song: Song, s: PlaySettings, startAt = 0, firstPass = 0, preloadAll = false): Promise<void> {
    const carryOn = this.keepOrigin
    if (!carryOn) this.tempoOrigin = 0
    this.keepOrigin = false
    const token = ++this.token
    const ctx = this.ensureCtx()
    if (this.take && this.perf) this.handover = { take: this.take, startTime: this.startTime, perf: this.perf }
    this.take = null
    if (startAt === 0 && firstPass === 0) {
      newKeySeed()
      newSoloSeed()
    }
    let perf: Performance
    try {
      perf = build(song, s, startAt, firstPass, this.tempoOrigin)
    } catch (e) {
      console.error(e)
      this.stop()
      this.fail('This chart could not be played')
      return
    }
    if (!perf.visuals.length) {
      this.stop()
      this.fail('This chart has no bars to play')
      return
    }
    this.song = song
    this.settings = s
    this.perf = perf
    this.playing = true
    this.loading = true
    this.loaded = 0
    const first = perf.visuals[0]
    this.from = { order: first.order, startAt, firstPass }
    this.last = first.order >= 0 ? first : null
    this.building = false
    this.run()
    const ids = choose(perf.events)
    // a recording must not wait for sounds later on: fetch what the next blocks could need as well
    if (preloadAll && perf.nextPass !== undefined) for (const id of choose(this.more(perf.nextPass).events)) ids.add(id)
    this.emit()
    const { missing, total, gone } = await load(ctx, ids, (p) => {
      if (token !== this.token) return
      this.loaded = p
      this.emit()
    })
    if (token !== this.token) return
    if (gone && (await this.onGone?.())) return
    if (token !== this.token) return
    if (total && missing === total) {
      this.stop()
      this.fail('The sounds could not be loaded. Check your connection and try again.')
      return
    }
    if (missing) this.fail('Some sounds could not be loaded, using the nearest ones')
    // changing something while the band plays: carry on from there, in time
    const now = ctx.currentTime
    let start = now + 0.12
    let cue = 0
    const old = this.handover
    if (old) {
      // at the bar line when it is near, so no bar is cut short, otherwise on the next beat
      const coming = old.perf.visuals.filter((v) => old.startTime + v.time > now + 0.06 && old.startTime + v.time < now + 1.3)
      const beat = coming.find((v) => v.beat === 0) ?? coming[0]
      if (beat) start = old.startTime + beat.time
      // while sounds were loading the old take may have gone further than planned: come in where it is
      if (carryOn && beat && beat.order >= 0 && first.order >= 0) {
        const bar = beat.beat === 0 ? beat.order : beat.order + 1
        const i = bar > first.order ? perf.visuals.findIndex((v) => v.beat === 0 && v.order === bar && v.chorus >= beat.chorus && !!v.loop === !!beat.loop) : -1
        if (i > 0) cue = i
      }
      this.release(old.take, start)
      this.handover = null
    }
    const mix = mixer(ctx, this.settings, undefined, perf.style)
    mix.out.connect(this.bus!)
    const zero = perf.visuals[cue].time
    this.startTime = start - zero
    const next = cue ? perf.events.findIndex((e) => e.time >= zero - 0.05) : 0
    this.take = { mix, voices: { hat: null }, next: next < 0 ? perf.events.length : next, cue }
    this.loading = false
    this.loaded = 1
    this.tick()
    this.emit()
  }

  /** fade a take out at `at` and let go of its nodes */
  private release(take: Take, at: number) {
    if (!this.ctx) return
    const g = take.mix.out.gain
    g.cancelScheduledValues(at)
    g.setTargetAtTime(0, at, 0.025)
    setTimeout(() => take.mix.out.disconnect(), Math.max(0, at - this.ctx.currentTime) * 1000 + 400)
  }
  private run() {
    if (this.timer === null) this.timer = setInterval(() => this.tick(), 25)
  }
  private more(pass: number): Performance {
    return build(this.song!, { ...this.settings, countIn: 'off', intro: false }, 0, pass, this.tempoOrigin)
  }

  private schedule(take: Take, perf: Performance, zero: number, until: number) {
    const now = this.ctx!.currentTime
    while (take.next < perf.events.length) {
      const e = perf.events[take.next]
      const at = zero + e.time
      if (at > until) break
      take.next++
      // after a stall, skip what is long gone instead of playing it all at once
      if (at < now - 0.08) continue
      trigger(this.ctx!, take.mix, e, Math.max(at, now), take.voices)
    }
  }

  private tick() {
    const { ctx, perf } = this
    if (!ctx || !perf) return
    const until = ctx.currentTime + (hidden() ? AHEAD_HIDDEN : AHEAD)
    const old = this.handover
    if (old) this.schedule(old.take, old.perf, old.startTime, until)
    const take = this.take
    if (!take) return
    this.schedule(take, perf, this.startTime, until)
    // what the listener hears now is a little behind the clock
    const heard = ctx.currentTime - (Number.isFinite(ctx.outputLatency) ? Math.min(0.3, ctx.outputLatency) : 0) - this.startTime
    let moved = false
    while (take.cue < perf.visuals.length && perf.visuals[take.cue].time <= heard) {
      this.last = perf.visuals[take.cue++]
      moved = true
    }
    if (moved) this.emit()
    if (perf.nextPass !== undefined) {
      if (!this.building && perf.end - heard < 12) {
        // the next block, appended in place
        this.building = true
        const pass = perf.nextPass
        const token = this.token
        setTimeout(() => {
          if (token !== this.token) return
          const next = this.more(pass)
          const shift = perf.end - next.visuals[0].time
          void load(ctx, choose(next.events)).then(() => {
            if (token !== this.token) return
            for (const e of next.events) perf.events.push({ ...e, time: e.time + shift })
            for (const v of next.visuals) perf.visuals.push({ ...v, time: v.time + shift })
            perf.end = next.end + shift
            perf.duration = next.duration + shift
            perf.nextPass = next.nextPass
            this.building = false
          })
        }, 0)
      }
    } else if (heard > perf.duration) this.stop()
  }

  stop(emit = true) {
    this.token++
    if (this.pending) clearTimeout(this.pending.timer)
    this.pending = null
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
    const at = this.ctx?.currentTime ?? 0
    if (this.take) this.release(this.take, at)
    if (this.handover) this.release(this.handover.take, at)
    this.take = null
    this.handover = null
    this.playing = false
    this.loading = false
    this.last = null
    this.perf = null
    if (emit) this.emit()
  }

  /** restart from the current position with new settings */
  restart(song: Song, s: PlaySettings, patch: Partial<PlaySettings>) {
    if (!this.playing) return
    const at = this.last
    // nothing of the form heard yet: the count-in and the intro are still to come
    if (!at || at.order < 0) {
      void this.play(song, s, this.from.startAt, this.from.firstPass)
      return
    }
    const next: PlaySettings = { ...s, countIn: 'off', intro: false }
    const measures = this.perf?.measures ?? buildMeasures(parseMusic(song.music))
    // a bar that has only just started plays again, otherwise carry on from the one after it
    const fresh = at.order === this.from.order && at.beat === 0
    const practising = (patch.tempo !== undefined && s.practiceTempo > 0) || (patch.transpose !== undefined && s.practiceTranspose !== 0)
    let startAt = 0
    let firstPass = 0
    let chorus = at.chorus
    if (at.loop && s.loop) {
      const lo = Math.min(...s.loop)
      const size = Math.abs(s.loop[1] - s.loop[0]) + 1
      const i = at.measure - lo + (fresh ? 0 : 1)
      firstPass = at.chorus
      // the key or tempo just chosen belongs to this pass
      if (i >= size && !practising) (firstPass++, startAt = 0)
      else startAt = Math.max(0, i % size)
      chorus = firstPass
    } else if (!s.loop) {
      const order = formOrder(measures, s.repeats)
      const here = order[at.order]
      const pos = here && here.measure === at.measure && here.chorus === at.chorus ? at.order : Math.max(0, barPosition(measures, order, s.repeats, at.measure, at))
      startAt = fresh ? pos : pos + 1
      if (startAt >= order.length || (practising && order[startAt].chorus !== at.chorus)) startAt = pos
      chorus = order[startAt]?.chorus ?? chorus
    }
    // a tempo typed in during tempo practice is the tempo of this chorus
    if (s.practiceTempo > 0 && (patch.tempo !== undefined || !(this.settings.practiceTempo > 0))) this.tempoOrigin = chorus
    this.keepOrigin = true
    void this.play(song, next, startAt, firstPass)
  }

  /** restart for a setting changed by hand: at once, then again when a held key or dragged slider rests */
  change(song: Song, s: PlaySettings, patch: Partial<PlaySettings>) {
    this.settings = this.playing ? this.settings : s
    if (!this.playing) return
    const waiting = this.pending
    if (waiting) clearTimeout(waiting.timer)
    else this.restart(song, s, patch)
    const all = waiting?.again ? { ...waiting.patch, ...patch } : patch
    const timer = setTimeout(() => {
      const p = this.pending
      this.pending = null
      if (p?.again && this.playing) this.restart(p.song, p.settings, p.patch)
    }, 250)
    this.pending = { timer, song, settings: s, patch: all, again: !!waiting }
  }

  /** apply Reset/Undo to the current take without changing its form mid-chorus */
  resetSongSettings(patch: Pick<PlaySettings, 'tempo' | 'transpose' | 'style' | 'repeats'>) {
    const { song, last: at } = this
    if (!this.playing || !song) return
    const { tempo, transpose, style, repeats } = patch
    const next: PlaySettings = { ...this.settings, tempo, transpose, style, repeats }
    if (!at || at.order < 0 || at.loop || next.loop) {
      this.restart(song, next, { tempo, transpose, style, repeats })
      return
    }
    const measures = this.perf?.measures ?? buildMeasures(parseMusic(song.music))
    const played = formOrder(measures, this.settings.repeats)
    /** would a performance of `n` choruses have come to this bar the same way? */
    const same = (n: number) => {
      const o = formOrder(measures, n)
      for (let i = 0; i <= at.order; i++) if (o[i]?.measure !== played[i]?.measure || o[i]?.chorus !== played[i]?.chorus) return false
      return true
    }
    const wanted = repeats > 0 ? Math.max(repeats, at.chorus + 1) : 0
    const total = [wanted, at.chorus + 1, at.chorus + 2].find(same) ?? wanted
    const order = formOrder(measures, total)
    const start = at.order + 1 < order.length ? at.order + 1 : at.order
    this.keepOrigin = true
    void this.play(song, { ...next, repeats: total, countIn: 'off', intro: false }, start)
  }

  /** live mixer changes (no rebuild needed) */
  applyMix(s: PlaySettings) {
    this.settings = s
    if (this.take && this.ctx) this.take.mix.set(s, this.ctx.currentTime)
  }

  /** the notes being held right now */
  sounding(): { chords: number[]; bass: number | null } | null {
    if (!this.playing || !this.perf || !this.take || !this.ctx) return null
    const now = this.ctx.currentTime - this.startTime
    const ev = this.perf.events
    let [lo, hi] = [0, ev.length]
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (ev[mid].time <= now) lo = mid + 1
      else hi = mid
    }
    const chords = new Set<number>()
    let bass: number | null = null
    for (let i = lo - 1; i >= 0 && ev[i].time > now - 8; i--) {
      const e = ev[i]
      if (e.kind !== 'note' || e.time + e.dur < now) continue
      if (e.track === 'chords') chords.add(e.midi)
      else if (e.track === 'bass') bass ??= e.midi
    }
    return { chords: [...chords].sort((a, b) => a - b), bass }
  }

  /** the section starting on the next beat */
  upcomingSection(): string | null {
    const { perf, take, last } = this
    if (!this.playing || !perf || !take || !last) return null
    const v = perf.visuals[take.cue]
    if (!v || v.beat !== 0 || v.measure < 0 || v.time - last.time > 90 / v.tempo) return null
    return perf.measures[v.measure].section ?? null
  }

  /** play a single chord (chord diagrams / editor preview) */
  async preview(notes: number[], inst = 'piano'): Promise<void> {
    const ctx = this.ensureCtx()
    const events: Ev[] = [...notes].sort((a, b) => a - b).map((midi, i) => ({ time: i * (inst === 'guitar' ? 0.028 : 0.008), kind: 'note', track: 'chords', inst, midi, dur: 1.8, vel: 0.55 }))
    const { missing, total } = await load(ctx, choose(events))
    if (total && missing === total) throw new Error('no sounds')
    const mix = mixer(ctx, { ...this.settings, volumes: DEFAULT_SETTINGS.volumes }, 1)
    mix.out.connect(this.bus!)
    const at = ctx.currentTime + 0.03
    for (const e of events) trigger(ctx, mix, e, at + e.time, { hat: null })
    setTimeout(() => mix.out.disconnect(), 3500)
  }
}

export const player = new Player()

/** an export plays the whole form: no count-in, no loop, and it has to end */
const forExport = (s: PlaySettings): PlaySettings => ({ ...s, countIn: 'off', loop: null, repeats: s.repeats > 0 ? s.repeats : DEFAULT_SETTINGS.repeats })

/** the performance as a WAV file, without the count-in */
export async function renderWav(song: Song, s: PlaySettings, onProgress?: (p: number) => void): Promise<Blob> {
  const settings = forExport(s)
  const perf = build(song, settings, 0, 0, 0)
  const rate = 44100
  const ctx = new OfflineAudioContext(2, Math.ceil((perf.duration + 0.5) * rate), rate)
  await load(ctx, choose(perf.events), (p) => onProgress?.(p * 0.3))
  const mix = mixer(ctx, settings, undefined, perf.style)
  mix.out.connect(ctx.destination)
  const voices: Voices = { hat: null }
  // hand the notes over a few seconds at a time: thousands of waiting nodes make rendering crawl
  let at = 0
  const feed = (until: number) => {
    while (at < perf.events.length && perf.events[at].time < until) trigger(ctx, mix, perf.events[at], perf.events[at++].time, voices)
  }
  const CHUNK = 4
  let chunked = typeof ctx.suspend === 'function'
  for (let t = CHUNK; chunked && t < perf.duration; t += CHUNK) {
    try {
      ctx.suspend(t).then(() => {
        feed(t + CHUNK + 1)
        void ctx.resume()
      }, () => feed(Infinity))
    } catch {
      chunked = false
    }
  }
  feed(chunked ? CHUNK + 1 : Infinity)
  const watch = onProgress && setInterval(() => onProgress(0.3 + (0.65 * ctx.currentTime) / perf.duration), 200)
  const audio = await ctx.startRendering()
  if (watch) clearInterval(watch)
  const [l, r] = [audio.getChannelData(0), audio.getChannelData(1)]
  const out = new DataView(new ArrayBuffer(44 + l.length * 4))
  const text = (at: number, t: string) => { for (let i = 0; i < t.length; i++) out.setUint8(at + i, t.charCodeAt(i)) }
  text(0, 'RIFF')
  out.setUint32(4, 36 + l.length * 4, true)
  text(8, 'WAVEfmt ')
  out.setUint32(16, 16, true)
  out.setUint16(20, 1, true)
  out.setUint16(22, 2, true)
  out.setUint32(24, rate, true)
  out.setUint32(28, rate * 4, true)
  out.setUint16(32, 4, true)
  out.setUint16(34, 16, true)
  text(36, 'data')
  out.setUint32(40, l.length * 4, true)
  const pcm = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 32767)
  for (let i = 0; i < l.length; i++) {
    out.setInt16(44 + i * 4, pcm(l[i]), true)
    out.setInt16(46 + i * 4, pcm(r[i]), true)
  }
  onProgress?.(1)
  return new Blob([out.buffer], { type: 'audio/wav' })
}

/** the performance as a MIDI file, without the count-in */
export function renderMidi(song: Song, s: PlaySettings): Blob {
  const settings = forExport(s)
  return midiFile(build(song, settings, 0, 0, 0), settings)
}
