import { expect, test } from 'bun:test'
import { buildPerformance, DEFAULT_SETTINGS, renderMidi, type Ev, type PlaySettings } from './engine'
import { choose } from './sampler'
import type { Touch } from './sampler'
import { STYLES } from '../v2/styles'
import { harmony } from '../v3/theory'
import { allSounds } from './sounds'
import type { Song } from '../../lib/types'

const song = (music: string): Song => ({ id: 't', title: 'Test', composer: '', style: 'Medium Swing', key: 'C', transpose: 0, music, groove: '', bpm: 0, repeats: 3 })
const lib = (await Bun.file(new URL('../../../public/data/library.json', import.meta.url)).json()) as { songs: [string, string, string, string, number, string, string, number, number, string][] }
const byTitle = (t: string): Song => {
  const r = lib.songs.find((x) => x[0] === t)!
  return { id: r[9], title: r[0], composer: r[1], style: r[2], key: r[3], transpose: r[4], music: r[5], groove: r[6], bpm: r[7], repeats: r[8] }
}
const leaves = byTitle('Autumn Leaves')
const pitch = (n: string) => ('C D EF G A B'.indexOf(n[0]) + (n[1] === '#' ? 1 : n[1] === 'b' ? 11 : 0)) % 12
type NoteEv = Ev & { kind: 'note' }
const play = (s: Partial<PlaySettings> = {}, of = leaves) => {
  const perf = buildPerformance(of, { ...DEFAULT_SETTINGS, countIn: 'off', ...s })
  const notes = perf.events.filter((e): e is NoteEv => e.kind === 'note')
  return { perf, notes, bass: notes.filter((e) => e.track === 'bass'), chords: notes.filter((e) => e.track === 'chords'), drums: perf.events.filter((e) => e.kind === 'drum') }
}

test('every style has a band that plays from the first bar to the last', () => {
  for (const { id } of STYLES) {
    const { perf, bass, chords } = play({ style: id, repeats: 2 })
    expect(perf.style.id).toBe(id)
    const bars = perf.visuals.filter((v) => v.beat === 0)
    const from = bars[bars.length - 2].time
    for (const part of [bass, chords]) {
      expect([id, part.some((e) => e.time < bars[2].time), part.some((e) => e.time >= from)]).toEqual([id, true, true])
    }
    for (const e of perf.events) expect(e.time >= 0 && e.vel > 0 && e.vel <= 1).toBe(true)
    for (const e of bass) expect(e.midi).toBeWithin(28, 54)
  }
})

test('every sound the band asks for ships with the app', async () => {
  const ids = new Set<string>()
  for (const { id } of STYLES) for (const x of choose(play({ style: id, repeats: 1 }).perf.events)) ids.add(x)
  expect(ids.size).toBeGreaterThan(50)
  for (const id of ids) expect([id, await Bun.file(new URL(`../../../public/samples/${id}.mp3`, import.meta.url)).exists()]).toEqual([id, true])
})

test('every new recording is there, and nothing else', async () => {
  const dir = new URL('../../../public/samples/', import.meta.url).pathname
  const files = [...new Bun.Glob('v4/**/*.mp3').scanSync(dir)].map((f) => f.replace(/\.mp3$/, '')).sort()
  expect(files).toEqual(allSounds().sort())
})

test('guitar: every note has a string that can play it, one note to a string', () => {
  const open = [40, 45, 50, 55, 59, 64]
  for (const { id } of STYLES) {
    const { chords } = play({ style: id, repeats: 1, instruments: { chords: 'guitar', pad: 'off', bass: 'bass', drums: 'off' } })
    const strums = new Map<number, Set<number>>()
    for (const e of chords as (NoteEv & Touch)[]) {
      if (e.scratch) continue
      expect([id, e.midi >= open[e.string!], e.midi - open[e.string!] <= 14]).toEqual([id, true, true])
      const beat = Math.round(e.time / 0.09)
      const on = strums.get(beat) ?? new Set()
      strums.set(beat, on.add(e.string!))
    }
    expect(strums.size).toBeGreaterThan(20)
  }
})

test('medium swing leaves room on the first beat, as pianists do', () => {
  let bars = 0
  let hits = 0
  for (const t of ['Autumn Leaves', 'All The Things You Are', 'There Will Never Be Another You', 'Satin Doll', 'Solar']) {
    const { perf, chords } = play({ style: 'Jazz-Medium Swing', repeats: 4 }, byTitle(t))
    for (const b of perf.visuals.filter((v) => v.beat === 0)) {
      bars++
      if (chords.some((e) => Math.abs(e.time - b.time - 0.02) < 0.06)) hits++
    }
  }
  expect(hits / bars).toBeWithin(0.42, 0.64)
})

test('swing: the bass walks, and lands on the root when the chord changes', () => {
  const { perf, bass } = play({ style: 'Jazz-Medium Swing' })
  const bars = perf.visuals.filter((v) => v.beat === 0).slice(0, -1)
  let walked = 0
  let roots = 0
  for (const b of bars) {
    const own = bass.filter((e) => e.time > b.time - 0.03 && e.time < b.time + 240 / b.tempo - 0.03)
    if (own.length >= 4) walked++
    const c = perf.measures[b.measure].chords[0]?.chord
    if (c && own[0] && own[0].midi % 12 === pitch(c.bass ?? c.root)) roots++
  }
  expect(walked / bars.length).toBeGreaterThan(0.95)
  expect(roots / bars.length).toBeGreaterThan(0.6)
})

test('comping keeps to the notes of the harmony', () => {
  // one chord for the whole tune, so nothing is anticipated
  for (const q of ['^7', '-7', '7', 'h7', 'o7', '7alt', '7sus', '6']) {
    const { chords } = play({ repeats: 1 }, song(`[T44C${q}   |C${q}   |C${q}   |C${q}   Z`))
    const h = harmony(q)
    // the band ends on the tonic, whatever the chart's last chord
    const end = Math.max(...chords.map((e) => e.time)) - 0.12
    expect(chords.length).toBeGreaterThan(4)
    for (const e of chords) if (e.time < end) expect([q, e.midi % 12, h.allowed.has(e.midi % 12)]).toEqual([q, e.midi % 12, true])
  }
})

test('trading fours leaves the drums alone, and only in the solos', () => {
  const { perf, notes, drums } = play({ trade4: true, repeats: 3 })
  const silent = perf.visuals.filter((v) => v.beat === 0 && v.chorus < 2).filter((b) => !notes.some((e) => e.time > b.time + 0.1 && e.time < b.time + 240 / b.tempo - 0.4))
  expect(silent.length).toBe(16)
  for (const b of silent) {
    expect(b.chorus).toBe(1)
    expect(drums.some((e) => e.time >= b.time - 0.03 && e.time < b.time + 240 / b.tempo)).toBe(true)
  }
})

test('parts that are switched off stay out', () => {
  const { bass, chords, drums } = play({ instruments: { chords: 'off', pad: 'off', bass: 'bass', drums: 'off' } })
  expect([chords.length, drums.length, bass.length > 100]).toEqual([0, 0, true])
})

test('the tune ends together on a final chord', () => {
  const { perf, bass, chords } = play({ repeats: 1 })
  const last = Math.max(...bass.map((e) => e.time))
  const chord = chords.filter((e) => Math.abs(e.time - last) < 0.12)
  expect(chord.length).toBeGreaterThanOrEqual(3)
  expect(Math.max(...perf.events.map((e) => e.time))).toBeLessThan(last + 0.15)
  expect(perf.duration).toBeGreaterThan(last + 1)
})

test('MIDI export has the band in it', async () => {
  const b = new Uint8Array(await renderMidi(leaves, { ...DEFAULT_SETTINGS, repeats: 1 }).arrayBuffer())
  expect(String.fromCharCode(...b.slice(0, 4))).toBe('MThd')
  expect(b.length).toBeGreaterThan(2000)
})

test('steady bossa guitar: two bars over and over, one grip a chord, thumb on one and three', () => {
  const bossa = { ...byTitle('The Girl From Ipanema'), repeats: 2 }
  const { perf, chords } = play({ style: 'Jazz-Bossa Nova', repeats: 2, arrange: false }, bossa)
  const bars = perf.visuals.filter((v) => v.beat === 0)
  const figures = bars.map((b, i) => {
    const until = bars[i + 1]?.time ?? perf.end
    const at = new Map<number, number[]>()
    for (const e of chords) if (e.time >= b.time - 0.05 && e.time < until - 0.05) {
      const k = Math.round(((e.time - b.time) * b.tempo) / 30)
      at.set(k, [...(at.get(k) ?? []), e.midi].sort((x, y) => x - y))
    }
    return at
  })
  const grips = new Map<string, Set<string>>()
  figures.forEach((f, i) => {
    const fingers = [...f].filter(([, n]) => n.length > 1).map(([k]) => k).sort((a, b) => a - b)
    expect([i, fingers]).toEqual([i, i % 2 ? [2, 5] : [0, 3, 6]])
    expect([i, f.has(0), f.has(4)]).toEqual([i, true, true])
    const name = perf.measures[bars[i].measure].chords.map((c) => c.chord && c.chord.root + c.chord.quality).join()
    if (name) for (const [k, n] of f) if (k && k !== 4 && n.length > 1) grips.set(name, (grips.get(name) ?? new Set()).add(n.join()))
  })
  for (const [name, set] of grips) if (!name.includes(',')) expect([name, set.size]).toEqual([name, 1])
  // free still wanders
  const free = play({ style: 'Jazz-Bossa Nova', repeats: 2, bossaGuitar: 'free' }, bossa).chords
  expect(new Set(free.map((e) => e.midi)).size).toBeGreaterThan(new Set(chords.map((e) => e.midi)).size)
})
