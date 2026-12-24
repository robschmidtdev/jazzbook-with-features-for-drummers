import { describe, expect, test } from 'bun:test'
import type { Song } from '../../lib/ireal'
import { mod } from './band/harmony'
import { buildPerformance, DEFAULT_SETTINGS, INSTRUMENTS, renderMidi, type Performance, type PlaySettings } from './engine'
import { STYLES } from './styles'

const chart = (music: string, bpm = 0): Song => ({ id: 'test', title: 'Test', composer: '', style: '', key: 'C', transpose: 0, music, groove: '', bpm, repeats: 0 })
const TUNE = '[*AT44C^7   |A-7   |D-7   |G7   |E-7   |A7b9   |D-7 G7 |C6   ][*BF^7   |F-7   |E-7   |A7   |D-7   |G7   |C6 A7 |D-7 G7 Z'
const play = (music: string, s: Partial<PlaySettings> = {}) => buildPerformance(chart(music), { ...DEFAULT_SETTINGS, countIn: 'off', repeats: 2, ...s })
const notes = (p: Performance, track: string) => p.events.flatMap((e) => (e.kind === 'note' && e.track === track ? [e] : []))
const drums = (p: Performance) => p.events.flatMap((e) => (e.kind === 'drum' && !e.click ? [e] : []))
/** the chord written under a moment, and the ones a player may already be leaning into */
const chords = (p: Performance) => p.bars.flatMap((b) => {
  const beat = (b.end - b.time) / b.beats
  return b.chords.map((c) => ({ time: b.time + c.beat * beat, end: b.time + (c.beat + c.beats) * beat, beat, harm: c.harm, held: c.held }))
})

function sane(p: Performance) {
  expect(p.events.length).toBeGreaterThan(0)
  let last = -Infinity
  for (const e of p.events) {
    expect(Number.isFinite(e.time) && e.time >= last && e.time >= 0).toBe(true)
    last = e.time
    expect(e.vel > 0 && e.vel <= 1).toBe(true)
    if (e.kind !== 'note') continue
    const { lo, hi } = INSTRUMENTS[e.inst]
    expect(e.midi >= lo && e.midi <= hi && e.dur > 0).toBe(true)
  }
}

describe('every style', () => {
  for (const style of STYLES)
    test(style.id, () => {
      const p = play(style.family === 'waltz' ? TUNE.replace('T44', 'T34') : TUNE, { style: style.id })
      sane(p)
      expect(p.style.id).toBe(style.id)
      const bass = notes(p, 'bass')
      const comp = notes(p, 'chords')
      const under = chords(p)
      // the bass says where the changes are
      const changes = under.filter((c) => c.harm && !c.held)
      const told = changes.filter((c) => bass.some((n) => n.time > c.time - c.beat * 1.6 && n.time < c.time + c.beat * 0.6 && mod(n.midi) === c.harm!.bass))
      expect(told.length / changes.length).toBeGreaterThan(0.9)
      // one string at a time
      for (let i = 1; i < bass.length; i++) expect(bass[i].time).toBeGreaterThanOrEqual(bass[i - 1].time + bass[i - 1].dur - 0.001)
      // the chords belong to the chart, at most a beat ahead of it
      const at = (t: number) => under.findLast((c) => c.time <= t + 0.02)?.harm
      const fits = (t: number, m: number) => {
        const h = at(t)
        return !!h && (h.scale.includes(mod(m - h.root)) || h.allowed.has(mod(m - h.root)) || mod(m) === h.bass)
      }
      const odd = comp.filter((n) => n.time < p.end - 0.1 && !fits(n.time, n.midi) && !fits(n.time + under[0].beat, n.midi))
      expect(odd.length / comp.length).toBeLessThan(0.02)
      // nobody drops out: every bar has bass and drums, every two bars a chord
      p.bars.forEach((b, i) => {
        const heard = (xs: { time: number }[], to: number) => xs.some((x) => x.time > b.time - 0.3 && x.time < to)
        expect(heard(bass, b.end)).toBe(true)
        expect(heard(drums(p), b.end)).toBe(true)
        if (p.bars[i + 2]) expect(heard(comp, p.bars[i + 2].end)).toBe(true)
      })
      // and they finish together, on the first chord of the tune or the last
      const ending = p.events.filter((e) => e.time > p.end - 0.05)
      expect(new Set(ending.map((e) => (e.kind === 'note' ? e.track : 'drums'))).size).toBeGreaterThanOrEqual(3)
    })
})

describe('any chart', () => {
  const meters: Record<string, string> = {
    '3/4': '[T34C^7   |A-7   |D-7   |G7   Z', '5/4': '[T54C^7   |A-7   |D-7   |G7   Z', '6/8': '[T68C-7   |F7   |Bb^7   |G7b9   Z', '7/4': '[T74C^7   |A-7   |D-7   |G7   Z',
    '12/8': '[T12C-7   |F7   |Bb^7   |G7b9   Z', '2/4': '[T24C   |G7   |C   |G7   Z', '9/8': '[T98C-7   |F7   |Bb^7   |G7b9   Z', '7/8': '[T78C-7   |F7   |Bb^7   |G7b9   Z',
    'mixed': '[T44C^7   |A-7   |T34D-7   |G7   |T44C^7   |C6   Z', 'one chord': '[T44C-7   |x  |x  |x  |x  |x  |x  |x  Z', 'no chord': '[T44C   |n   |n   |G7   Z',
  }
  for (const [name, music] of Object.entries(meters))
    test(name, () => {
      for (const style of STYLES) sane(play(music, { style: style.id, repeats: 3 }))
    })
})

test('the same take twice is the same music, a new chorus is not', () => {
  const s = { style: 'Jazz-Medium Swing', repeats: 3 }
  const strip = (p: Performance) => p.events.map((e) => `${e.time.toFixed(4)} ${e.kind === 'note' ? e.midi : e.drum}`).join()
  const p = play(TUNE, s)
  expect(strip(play(TUNE, s))).toBe(strip(p))
  const line = (c: number) => {
    const bars = p.bars.filter((b) => b.chorus === c)
    return notes(p, 'bass').filter((n) => n.time > bars[0].time - 0.05 && n.time < bars.at(-1)!.end - 0.05).map((n) => n.midi).join()
  }
  expect(line(1)).not.toBe(line(2))
})

test('a muted player is silent and the others play on', () => {
  for (const off of ['chords', 'bass', 'drums'] as const) {
    const p = play(TUNE, { instruments: { ...DEFAULT_SETTINGS.instruments, [off]: 'off' } })
    const heard = new Set(p.events.map((e) => (e.kind === 'note' ? e.track : 'drums')))
    expect(heard.has(off)).toBe(false)
    expect(heard.size).toBe(2)
  }
})

test('every instrument can play every style', () => {
  for (const [inst, { lo }] of Object.entries(INSTRUMENTS))
    for (const style of STYLES) sane(play('[T44C^7   |A7#5   |Ab-7/Eb   |G7sus   Z', { style: style.id, instruments: { ...DEFAULT_SETTINGS.instruments, [lo < 40 && inst.endsWith('bass') ? 'bass' : 'chords']: inst } }))
})

test('the band exports as MIDI', async () => {
  const file = renderMidi(chart(TUNE), { ...DEFAULT_SETTINGS, repeats: 1 })
  expect((await file.text()).slice(0, 4)).toBe('MThd')
})

test('a written bass note is the one that is played', () => {
  for (const id of ['Pop-Soul', 'Pop-Rock', 'Jazz-Bossa Nova', 'Latin-Brazil: Samba']) {
    const p = play('[T44B-/A   |B-/G   |B-/A   |B-/G   Z', { style: id })
    const a = notes(p, 'bass').filter((n) => n.time > p.bars[0].time - 0.02 && n.time < p.bars[0].time + (p.bars[0].end - p.bars[0].time) * 0.8)
    expect(new Set(a.map((n) => mod(n.midi)))).toEqual(new Set([9]))
  }
})

test('the backbeat survives small fills', () => {
  const p = play(TUNE, { style: 'Pop-Rock', repeats: 3 })
  const snares = drums(p).filter((e) => e.drum === 'snare' || e.drum === 'rim')
  const kept = p.bars.filter((b) => snares.some((e) => Math.abs(e.time - b.time - (b.end - b.time) / 4) < 0.03))
  expect(kept.length / p.bars.length).toBeGreaterThan(0.95)
})

test('the bass stays out of a bar with no chord', () => {
  for (const id of ['Jazz-Medium Swing', 'Pop-Rock', 'Jazz-Bossa Nova']) {
    const p = play('[T44C^7   |n   |D-7   |G7   Z', { style: id })
    const rest = p.bars[1]
    const over = notes(p, 'bass').filter((n) => n.time + n.dur > rest.time + 0.1 && n.time < rest.time + (rest.end - rest.time) * 0.6)
    expect(over).toHaveLength(0)
  }
})

test('the last chord is home, not the turnaround', () => {
  const last = (music: string) => Math.max(...notes(play(music, { style: 'Jazz-Medium Swing' }), 'bass').map((n) => n.time))
  for (const music of ['[T44C^7   |A-7   |D-7   |G7   Z', '[T44C^7   |A-7   |D-7   |D-7/G   Z', '[T44C^7   |A-7   |G7   |C6   Z']) {
    const p = play(music, { style: 'Jazz-Medium Swing' })
    const t = last(music)
    expect(mod(notes(p, 'bass').find((n) => n.time === t)!.midi)).toBe(0)
  }
})
