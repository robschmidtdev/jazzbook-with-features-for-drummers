// Shared readers for the learning scripts: MIDI, beats, and lining a recording up with its chart.
import { existsSync, readFileSync } from 'node:fs'
import { buildMeasures, expandForm, parseMusic, resolvedChords } from '../../src/lib/chart'
import { chordTones, pitchClass, type Chord } from '../../src/lib/chords'

export const ROOT = process.env.TRANSCRIPTIONS ?? `${process.env.HOME}/storage/jazzbook-transcriptions`

export interface Note { t: number; d: number; p: number; v: number; ch?: number }

export function readMidi(file: string): Note[] {
  const b = readFileSync(file)
  const u32 = (i: number) => b.readUInt32BE(i)
  const div = b.readUInt16BE(12)
  let p = 8 + u32(4)
  const raw: { tick: number; st: number; a: number; b: number }[] = []
  const tempos: [number, number][] = []
  while (p + 8 <= b.length) {
    const len = u32(p + 4)
    let q = p + 8
    const end = q + len
    p = end
    let tick = 0
    let st = 0
    while (q < end) {
      let d = 0
      do d = (d << 7) | (b[q] & 0x7f)
      while (b[q++] & 0x80)
      tick += d
      if (b[q] & 0x80) st = b[q++]
      if (st === 0xff) {
        const type = b[q++]
        let l = 0
        do l = (l << 7) | (b[q] & 0x7f)
        while (b[q++] & 0x80)
        if (type === 0x51) tempos.push([tick, (b[q] << 16) | (b[q + 1] << 8) | b[q + 2]])
        q += l
      } else if (st === 0xf0 || st === 0xf7) {
        let l = 0
        do l = (l << 7) | (b[q] & 0x7f)
        while (b[q++] & 0x80)
        q += l
      } else {
        const two = (st & 0xf0) !== 0xc0 && (st & 0xf0) !== 0xd0
        raw.push({ tick, st, a: b[q], b: two ? b[q + 1] : 0 })
        q += two ? 2 : 1
      }
    }
  }
  tempos.sort((a, c) => a[0] - c[0])
  const sec = (tick: number) => {
    let [t, last, us] = [0, 0, 500000]
    for (const [tk, u] of tempos) {
      if (tk >= tick) break
      t += ((tk - last) / div) * (us / 1e6)
      last = tk
      us = u
    }
    return t + ((tick - last) / div) * (us / 1e6)
  }
  raw.sort((a, c) => a.tick - c.tick)
  const open = new Map<number, Note>()
  const out: Note[] = []
  for (const e of raw) {
    const k = ((e.st & 0x0f) << 8) | e.a
    if ((e.st & 0xf0) === 0x90 && e.b > 0) {
      const n = { t: sec(e.tick), d: 0, p: e.a, v: e.b, ch: e.st & 0x0f }
      open.set(k, n)
      out.push(n)
    } else if ((e.st & 0xf0) === 0x80 || (e.st & 0xf0) === 0x90) {
      const n = open.get(k)
      if (n) n.d = sec(e.tick) - n.t
      open.delete(k)
    }
  }
  return out.filter((n) => n.d > 0).sort((a, c) => a.t - c.t || a.p - c.p)
}

const lib = JSON.parse(readFileSync(new URL('../../public/data/library.json', import.meta.url), 'utf8')) as { songs: [string, string, string, string, number, string, string, number, number, string][] }
export const songs = lib.songs.map((r) => ({ id: r[9], title: r[0], composer: r[1], style: r[2], key: r[3], transpose: r[4], music: r[5], groove: r[6], bpm: r[7], repeats: r[8] }))

/** one chord per beat of the form, for `choruses` choruses */
export interface BeatChord { chord: Chord | null; root: number; bass: number; q: string; bar: number; beat: number; beats: number; chorus: number; from: number; len: number }
export function chartBeats(music: string, choruses: number, shift = 0): BeatChord[] {
  const ms = buildMeasures(parseMusic(music))
  const out: BeatChord[] = []
  let bar = 0
  for (let c = 0; c < choruses; c++) {
    for (const i of expandForm(ms, { first: c === 0, last: false })) {
      const m = ms[i]
      const chords = resolvedChords(ms, i)
      const n = Math.round(m.beats)
      for (let b = 0; b < n; b++) {
        const mc = [...chords].reverse().find((x) => x.beat <= b + 1e-6) ?? chords[0]
        const prev = out[out.length - 1]
        const ch = mc ? mc.chord : (prev?.chord ?? null)
        const real = ch && ch.root !== 'W' ? ch : ch && prev?.chord ? { ...prev.chord, bass: ch.bass } : null
        const root = real ? (pitchClass(real.root) + shift + 120) % 12 : -1
        out.push({ chord: real, root, bass: real?.bass ? (pitchClass(real.bass) + shift + 120) % 12 : root, q: real?.quality ?? '', bar, beat: b, beats: n, chorus: c, from: 0, len: 0 })
      }
      bar++
    }
  }
  // spans of the same chord
  let s = 0
  const same = (a: BeatChord, b: BeatChord) => a.root === b.root && a.q === b.q && a.bass === b.bass
  for (let i = 1; i <= out.length; i++) {
    if (i === out.length || !same(out[i], out[s])) {
      for (let k = s; k < i; k++) {
        out[k].from = k - s
        out[k].len = i - s
      }
      s = i
    }
  }
  return out
}

const pcsOf = new Map<string, number[]>()
/** how well each pitch class (above the root) fits a chord symbol: chord tones 1, natural colours 0.4, others negative */
export function fit(q: string): number[] {
  let f = pcsOf.get(q)
  if (!f) {
    const t = chordTones(q)
    f = Array(12).fill(-0.7)
    if (t.third !== null) f[t.third] = 1
    if (t.sus) f[t.sus] = 1
    f[t.fifth] = 0.6
    f[0] = 0.6
    if (t.seventh !== null) f[t.seventh] = 1
    for (const x of t.tensions) f[x % 12] = 0.7
    for (const x of [2, 9]) if (f[x] < 0) f[x] = 0.2
    if (t.third === 3 && f[5] < 0) f[5] = 0.2
    pcsOf.set(q, f)
  }
  return f
}

/** chart beat index at recording beat 0 (may be negative: the chart starts later), scored by harmony */
export function align(notes: Note[], beats: number[], chart: BeatChord[], maxLead = 40): { offset: number; score: number; next: number; per: number[] } {
  const n = beats.length
  // energy of each pitch class at each beat
  const pc: number[][] = Array.from({ length: n }, () => Array(12).fill(0))
  let i = 0
  for (const x of notes) {
    while (i > 0 && beats[i] > x.t + 0.1) i--
    while (i + 1 < n && beats[i + 1] <= x.t + 0.1) i++
    if (x.t + 0.1 < beats[0]) continue
    const w = Math.min(1, x.d * 2 + 0.2)
    pc[i][x.p % 12] += w
  }
  const scores: { offset: number; score: number }[] = []
  for (let off = -maxLead; off <= 8; off++) {
    let [s, w] = [0, 0]
    for (let b = 0; b < n; b++) {
      const c = chart[b + off]
      if (!c || c.root < 0) continue
      const f = fit(c.q)
      for (let k = 0; k < 12; k++) if (pc[b][k]) {
        s += pc[b][k] * f[(k - c.root + 12) % 12]
        w += pc[b][k]
      }
    }
    scores.push({ offset: off, score: w ? s / w : -1 })
  }
  scores.sort((a, b) => b.score - a.score)
  const best = scores[0]
  const per: number[] = []
  for (let b = 0; b < n; b += 32) {
    let [s, w] = [0, 0]
    for (let j = b; j < Math.min(n, b + 32); j++) {
      const c = chart[j + best.offset]
      if (!c || c.root < 0) continue
      const f = fit(c.q)
      for (let k = 0; k < 12; k++) {
        s += pc[j][k] * f[(k - c.root + 12) % 12]
        w += pc[j][k]
      }
    }
    per.push(w ? +(s / w).toFixed(2) : 0)
  }
  return { ...best, next: scores[1].score, per }
}

export function csv(file: string): string[][] {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').trim().split(/\r?\n/).map((l) => {
    const out: string[] = []
    let [cur, q] = ['', false]
    for (const c of l) {
      if (c === '"') q = !q
      else if (c === ',' && !q) {
        out.push(cur)
        cur = ''
      } else cur += c
    }
    out.push(cur)
    return out
  })
}

export function playalongs() {
  return csv(`${ROOT}/playalongs/index.csv`).slice(1).map(([folder, title, songId, style, bpm, transpose]) => ({ folder, title, songId, style, bpm: Number(bpm), transpose: Number(transpose) || 0 }))
}
