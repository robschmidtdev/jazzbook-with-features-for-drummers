// The band: hands each musician the road map, stretch by stretch, and collects what they play.
import type { StyleDef, Track } from '../styles'
import { playBass } from './bassist'
import { playChords, playPad, type CompOptions, type Strike } from './comper'
import { playDrums, playTrade } from './drummer'
import { guitarGrips, mod, pianoGrips, type Color } from './harmony'
import { DOUBLE, grooveOf, SWING, type Groove } from './parts'
import { makeSpans, type Plan, type Span } from './plan'
import type { Comping, Hit, Note, Run } from './play'
import { hash, makeRng } from './rng'

export interface BandSettings {
  chords: string // instrument, '' = nobody plays
  pad: string
  bass: string
  drums: boolean
  comping: Comping
  rich: boolean
  twoFeel: boolean
  seed: number
  range: (inst: string) => { lo: number; hi: number }
  loop: boolean
  arrange: boolean
}

export interface BandPart {
  notes: Record<Exclude<Track, 'drums'>, Note[]>
  hits: Hit[]
}

function grooveFor(style: StyleDef, s: Span): Groove {
  if (s.feel === 'swing') return SWING
  if (s.feel === 'double') return DOUBLE
  const g = grooveOf(style)
  // six-eight and twelve-eight want a triplet groove
  if (s.compound && !g.swing) return grooveOf({ ...style, id: style.group === 'Pop' ? 'Pop-Rock 12/8' : 'Jazz-Afro 12/8', family: 'afro' })
  return g
}

export function playBand(plan: Plan, style: StyleDef, b: BandSettings): BandPart {
  const spans = makeSpans(plan, style)
  const out: BandPart = { notes: { chords: [], pad: [], bass: [] }, hits: [] }
  // a stretch: one groove, all playing or all but the drums resting, within one chorus
  const runs: (Run & { trade: boolean })[] = []
  spans.forEach((s, i) => {
    if (s.stop) return
    const groove = grooveFor(style, s)
    const last = runs[runs.length - 1]
    const prev = spans[i - 1]
    if (last && prev && !prev.stop && last.groove === groove && last.trade === s.trade && prev.bar.chorus === s.bar.chorus && prev.role === s.role) last.spans.push(s)
    else runs.push({ spans: [s], after: null, groove, trade: s.trade })
  })
  for (const r of runs) r.after = spans[spans.indexOf(r.spans[r.spans.length - 1]) + 1] ?? null

  // each style has its own balance; a quick walking line needs less weight per note
  const lean = (g: Groove, who: Track, bpm: number) => Math.pow(10, ((g.mix?.[who] ?? 0) - (who === 'bass' && g.bass === 'walk' ? Math.max(0, Math.min(3, (bpm - 140) * 0.022)) : 0)) / 29)
  const lay = <T extends { vel: number }>(xs: T[], r: Run, who: Track) => {
    const k = lean(r.groove, who, 60 / r.spans[0].spb)
    for (const x of xs) x.vel = Math.min(1, x.vel * k)
    return xs
  }
  let bassAt: number | null = null
  let grip: number[] | null = null
  let padGrip: number[] | null = null
  const opts = (inst: string): CompOptions => ({ inst, ...b.range(inst), comping: b.comping, rich: b.rich })
  for (const r of runs) {
    const at = r.spans[0].bar
    const rng = (who: string) => makeRng(hash(b.seed, who, at.chorus, at.order))
    if (r.trade) {
      if (b.drums) out.hits.push(...lay(playTrade(r, rng('trade')), r, 'drums'))
      continue
    }
    if (b.bass) {
      const notes = playBass(r, rng('bass'), bassAt, b.twoFeel)
      out.notes.bass.push(...lay(notes, r, 'bass'))
      bassAt = notes.at(-1)?.midi ?? bassAt
    }
    // the drummer listens to the chords even when they are someone else's part
    const chords = playChords(r, rng('chords'), opts(b.chords || 'piano'), grip)
    grip = chords.grip
    if (b.chords) out.notes.chords.push(...lay(chords.notes, r, 'chords'))
    if (b.pad) {
      const pad = playPad(r, rng('pad'), opts(b.pad), padGrip)
      out.notes.pad.push(...lay(pad.notes, r, 'pad'))
      padGrip = pad.grip
    }
    if (b.drums) {
      const bars = plan.bars.length
      const shortLoop = b.loop && new Set(plan.bars.map((x) => x.measure)).size < 8
      out.hits.push(...lay(playDrums(r, chords.strikes as Strike[], rng('drums'), { crash: !b.loop, fills: !shortLoop || (bars > 8 && at.chorus % 8 === 7) }), r, 'drums'))
    }
  }
  if (plan.ending) finish(plan, style, spans, b, out, bassAt, grip)
  tidy(out, plan)
  return out
}

/** the last chord: everyone lands together and lets it ring */
function finish(plan: Plan, style: StyleDef, spans: Span[], b: BandSettings, out: BandPart, bassAt: number | null, grip: number[] | null) {
  const { time, harm } = plan.ending!
  const g = grooveOf(style)
  const last = spans[spans.length - 1]
  const spb = last.spb
  const rng = makeRng(hash(b.seed, 'ending'))
  const soft = g.fills === 'brush' || style.family === 'bolero'
  const ring = Math.max(2.6, Math.min(5, spb * 5))
  const dry = style.family === 'tango' || style.family === 'gypsy' || style.family === 'samba' || style.family === 'funk' || style.family === 'disco'
  const hold = dry ? Math.min(ring, 1.4) : ring
  if (b.bass) {
    let m = 28 + mod(harm.bass - 28)
    if (bassAt !== null && bassAt - m > 9 && m + 12 <= 43) m += 12
    out.notes.bass.push({ time, dur: hold, midi: m, vel: soft ? 0.6 : 0.8 })
  }
  const voices = (inst: string) => {
    const o = b.range(inst)
    const color: Color = g.color === 'jazz' ? 'jazz' : 'plain'
    const grips = inst === 'guitar' ? guitarGrips(harm, color, !!g.strum) : pianoGrips(harm, color, Math.max(o.lo, 50), Math.min(o.hi, 80), true)
    const was = grip?.at(-1) ?? 68
    return [...grips].sort((x, y) => x.cost + Math.abs(x.notes.at(-1)! - was) * 0.3 - y.cost - Math.abs(y.notes.at(-1)! - was) * 0.3)[0]?.notes ?? []
  }
  const roll = soft ? 0.045 : b.chords === 'guitar' ? 0.02 : 0.006
  if (b.chords) voices(b.chords).forEach((m, k) => out.notes.chords.push({ time: time + 0.004 + k * roll, dur: hold, midi: m, vel: (soft ? 0.5 : 0.72) + (rng.next() - 0.5) * 0.06, pick: b.chords === 'guitar' && !!g.strum }))
  if (b.pad) voices(b.pad).forEach((m) => out.notes.pad.push({ time, dur: ring, midi: m, vel: 0.5 }))
  if (b.drums) {
    if (g.fills === 'brush') out.hits.push({ time, drum: 'brush', vel: 0.6, dur: 1.6 }, { time, drum: 'kick', vel: 0.35 }, { time: time + 0.01, drum: 'ride', vel: 0.3 })
    else if (g.fills === 'none') out.hits.push({ time, drum: 'kick', vel: 0.5 }, { time, drum: 'brushTap', vel: 0.6 })
    else if (soft || style.family === 'bossa') out.hits.push({ time, drum: 'kick', vel: 0.35 }, { time, drum: 'ride', vel: 0.32 })
    else out.hits.push({ time, drum: 'kick', vel: 0.75 }, { time, drum: 'crash', vel: 0.6 })
  }
}

/** one string or key at a time, hats that close, nothing out of range */
function tidy(out: BandPart, plan: Plan) {
  for (const track of ['chords', 'pad', 'bass'] as const) {
    const notes = out.notes[track].sort((a, b) => a.time - b.time)
    const held = new Map<number, Note>()
    let before: Note | null = null
    for (const n of notes) {
      n.time = Math.max(plan.start - 0.004, n.time)
      const same = track === 'bass' ? before : held.get(n.midi)
      if (same && same.time + same.dur > n.time - 0.012) same.dur = Math.max(0.03, n.time - same.time - 0.012)
      held.set(n.midi, n)
      before = n
    }
  }
  out.hits.sort((a, b) => a.time - b.time)
  for (const h of out.hits) h.time = Math.max(plan.start - 0.004, h.time)
  // two ideas for the same drum at once are one stroke, the harder
  const recent = new Map<string, Hit>()
  out.hits = out.hits.filter((h) => {
    const id = `${h.drum}${h.tune ?? ''}`
    const was = recent.get(id)
    if (was && h.time - was.time < 0.03) {
      was.vel = Math.max(was.vel, h.vel)
      return false
    }
    recent.set(id, h)
    return true
  })
  const hats = out.hits.filter((h) => h.drum === 'hatOpen' || h.drum === 'hat' || h.drum === 'hatFoot')
  hats.forEach((h, i) => {
    const close = h.drum === 'hatOpen' && hats.slice(i + 1, i + 4).find((x) => x.time > h.time + 0.02)
    if (close) h.dur = close.time - h.time
  })
}
