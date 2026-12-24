// The bass player. Lines are found, not looked up: every beat gets a job (land on the chord, move
// through it, step into the next one) and the smoothest line that does them all wins, with a bit of
// chance so no two choruses are the same.
import { mod, type Harm } from './harmony'
import { chordAt, choosePart, frac, levelOf, line, sameChord, steps, when, type Note, type Run } from './play'
import type { Two } from './parts'
import type { Rng } from './rng'

type Job = 'root' | 'again' | 'strong' | 'pass' | 'approach' | 'fifth'
interface Onset {
  time: number
  /** seconds to the next note */
  gap: number
  harm: Harm
  job: Job
  vel: number
  /** share of the gap that sounds */
  gate: number
}

const LO = 28
const HI = 52

function candidates(o: Onset, center: number, hi: number): { m: number; c: number; inScale: boolean }[] {
  const h = o.harm
  const out: { m: number; c: number; inScale: boolean }[] = []
  for (let m = LO; m <= hi; m++) {
    const rel = mod(m - h.root)
    const onBass = mod(m) === h.bass
    const tone = h.tones.includes(rel)
    const inScale = h.scale.includes(rel)
    // the fourth of a sus chord is a colour, not a place to land
    const third = h.kind === 'sus' ? -1 : h.third
    let c: number
    if (o.job === 'root') c = onBass ? 0 : h.slash ? 99 : rel === h.fifth ? 3.4 : rel === third ? 3.2 : 99
    else if (o.job === 'again') c = onBass ? 0.35 : h.slash ? 6 : rel === h.fifth ? 0.7 : rel === third ? 0.7 : rel === h.seventh ? 1.6 : 99
    else if (o.job === 'fifth') c = rel === h.fifth ? 0 : onBass ? 0.7 : rel === third ? 1.5 : 99
    else if (o.job === 'strong') c = rel === h.fifth || rel === third ? 0 : onBass ? 0.6 : tone ? (h.kind === 'sus' ? 0.8 : 0.4) : inScale ? 0.9 : 3.5
    else if (o.job === 'pass') c = tone ? 0.3 : inScale ? 0.4 : 1.9
    else c = inScale ? 0 : 0.35
    if (c > 90) continue
    const far = (m - center) / 9
    out.push({ m, c: c + far * far * 0.55 + (m > 48 ? (m - 48) * 0.3 : 0), inScale })
  }
  // notes far from the hand never win; leaving them out keeps the search quick
  const best = Math.min(...out.map((x) => x.c))
  return out.length > 12 ? out.filter((x) => x.c < best + 1.9) : out
}

/** the cheapest way through all the onsets */
function solve(onsets: Onset[], rng: Rng, start: number | null, center: (i: number) => number, hi = HI): number[] {
  if (!onsets.length) return []
  const cands = onsets.map((o, i) => candidates(o, center(i), hi).map((x) => ({ ...x, c: x.c + rng.next() * 0.85 })))
  // state: this note and the one before it
  type Cell = { cost: number; from: number }
  let prev: Cell[][] = cands[0].map((x) => [{ cost: x.c + (start === null ? Math.abs(x.m - 35) * 0.08 : Math.abs(x.m - start) * 0.14), from: -1 }])
  const back: Cell[][][] = [prev]
  for (let i = 1; i < onsets.length; i++) {
    const a = cands[i - 1], b = cands[i], z = i > 1 ? cands[i - 2] : [{ m: start ?? a[0].m, c: 0, inScale: true }]
    const o = onsets[i - 1], next = onsets[i]
    const now: Cell[][] = b.map((nb) =>
      a.map((na, ai) => {
        const step = nb.m - na.m
        const size = Math.abs(step)
        let c = nb.c
        if (o.job === 'approach') {
          c += size === 1 ? 0 : size === 2 ? (na.inScale ? 0.15 : 2) : size === 5 || size === 7 ? 0.7 : size === 0 ? 3 : size > 7 ? 3.5 : 1.7
          if (!na.inScale && size !== 1) c += 4
        } else {
          c += size === 0 ? (next.job === 'root' || next.job === 'again' ? 1.2 : 2) : size <= 2 ? 0 : size <= 4 ? 0.3 : size === 5 ? 0.55 : size === 6 ? 1.9 : size === 7 ? 0.8 : size === 12 ? 1 : size < 12 ? 1.4 + (size - 8) * 0.5 : 6
          // a note outside the scale only passes by half step
          if (!na.inScale && size !== 1) c += 4
        }
        if (!nb.inScale && size > 2) c += 2.5
        let best = Infinity, from = 0
        const row = prev[ai]
        for (let k = 0; k < row.length; k++) {
          const before = na.m - z[k].m
          let d = row[k].cost
          if (step && before) {
            const turn = Math.sign(step) !== Math.sign(before)
            if (turn) d += Math.abs(before) <= 2 && size <= 2 ? 0.45 : 0.1
            else if (Math.abs(before) + size > 12) d += 1.8
            else if (Math.abs(before) > 4 && size > 4) d += 0.9
            else d -= 0.12
          }
          if (nb.m === z[k].m && i > 1) d += 0.9
          if (d < best) {
            best = d
            from = k
          }
        }
        return { cost: c + best, from }
      }),
    )
    back.push(now)
    prev = now
  }
  let bi = 0, ai = 0, best = Infinity
  prev.forEach((row, b) => row.forEach((x, a) => {
    if (x.cost >= best) return
    best = x.cost
    bi = b
    ai = a
  }))
  const out: number[] = []
  for (let i = onsets.length - 1; i >= 0; i--) {
    out.unshift(cands[i][bi].m)
    const from = back[i][bi][ai].from
    bi = ai
    ai = Math.max(0, from)
  }
  return out
}

interface Cue { beat: number; job: Job; vel?: number; gate?: number }

/** quarter notes through the changes */
function walkCues(run: Run, i: number, rng: Rng): Cue[] {
  const s = run.spans[i]
  const out: Cue[] = []
  for (const c of s.chords) {
    if (!c.harm) continue
    const first = Math.ceil(c.start - 0.01)
    for (let b = first; b < c.end - 0.3; b++) {
      const at = b - first
      const left = c.end - b
      const next = chordAt(run, i, c.end)
      const moves = !!next && !sameChord(next, c.harm)
      let job: Job = at === 0 ? (c.held && s.into > 0 ? 'again' : 'root') : at % 2 === 0 ? 'strong' : 'pass'
      if (at === 0 && s.opening) job = 'root'
      if (left <= 1 && at > 0 && (moves || rng.chance(0.55))) job = 'approach'
      if (at === 1 && c.end - c.start <= 2.1 && !moves) job = 'strong'
      out.push({ beat: b, job })
    }
  }
  return out
}

/** halves with pickups: the bass breathing under the head */
function twoCues(run: Run, i: number, rng: Rng, busy: number): Cue[] {
  const s = run.spans[i]
  const n = s.beats
  if (n !== 4) return n === 3 ? waltzCues(run, i, rng, busy) : walkCues(run, i, rng).filter((c, k) => c.job === 'root' || k === 0)
  if (s.chords.length > 2 || (s.four && rng.chance(0.25 + busy * 0.5))) return walkCues(run, i, rng)
  const change = s.chords.find((c) => c.start > 0.5 && !sameChord(c.harm, s.chords[0].harm))
  const first: Cue = { beat: 0, job: s.chords[0]?.held && !s.opening && s.into > 0 ? 'again' : 'root' }
  if (change && Math.abs(change.start - 2) > 0.1) return walkCues(run, i, rng)
  const middle: Cue = { beat: 2, job: change ? 'root' : 'fifth' }
  const shape = rng.weigh([['plain', 5], ['four', 2.4 + busy * 3], ['push', change ? 0 : 1.3], ['pickup', 1.6], ['skip', 0.9]] as const)
  if (shape === 'four') return [first, middle, { beat: 3, job: 'approach', vel: 0.86 }]
  if (shape === 'push') return [first, { beat: 1.5, job: 'strong', vel: 0.6, gate: 0.5 }, middle]
  if (shape === 'pickup') return [first, middle, { beat: 3.5, job: 'approach', vel: 0.62, gate: 0.6 }]
  if (shape === 'skip') return [first, middle, { beat: 3, job: 'pass', vel: 0.8 }, { beat: 3.5, job: 'approach', vel: 0.6, gate: 0.6 }]
  return [first, middle]
}

function waltzCues(run: Run, i: number, rng: Rng, busy: number): Cue[] {
  const s = run.spans[i]
  if (s.beats !== 3) return walkCues(run, i, rng)
  const first: Cue = { beat: 0, job: s.chords[0]?.held && !s.opening && s.into > 0 ? 'again' : 'root' }
  const change = s.chords.find((c) => c.start > 0.5 && !sameChord(c.harm, s.chords[0].harm))
  if (change) {
    const at = Math.round(change.start)
    return at === 2 ? [first, { beat: 2, job: 'root' }] : [first, { beat: at, job: 'root' }, ...(at === 1 && rng.chance(0.6) ? [{ beat: 2, job: 'approach' as Job }] : [])]
  }
  const shape = rng.weigh([['one', 3.2 - busy * 3], ['three', 3], ['walk', 0.6 + busy * 5], ['two', 0.8], ['dance', 0.5 + busy]] as const)
  if (shape === 'one') return [first]
  if (shape === 'three') return [first, { beat: 2, job: 'approach', vel: 0.84 }]
  if (shape === 'two') return [first, { beat: 1, job: 'strong', vel: 0.8 }]
  if (shape === 'dance') return [first, { beat: 1.5, job: 'strong', vel: 0.72 }, { beat: 2, job: 'approach', vel: 0.8 }]
  return [first, { beat: 1, job: 'strong' }, { beat: 2, job: 'approach' }]
}

/** straight eighths: long tones, off-beat turns, space */
function brokenCues(run: Run, i: number, rng: Rng, busy: number): Cue[] {
  const s = run.spans[i]
  if (s.beats !== 4) return s.beats === 3 ? waltzCues(run, i, rng, busy) : walkCues(run, i, rng).slice(0, 2)
  const change = s.chords.find((c) => c.start > 0.5 && !sameChord(c.harm, s.chords[0].harm))
  const first: Cue = { beat: 0, job: s.chords[0]?.held && !s.opening && s.into > 0 ? 'again' : 'root' }
  if (s.chords.length > 2) return walkCues(run, i, rng)
  if (change) {
    const at = change.start
    return rng.chance(0.5) ? [first, { beat: at, job: 'root' }] : [first, { beat: at - 0.5, job: 'approach', vel: 0.7 }, { beat: at, job: 'root' }, ...(rng.chance(busy) ? [{ beat: 3.5, job: 'approach' as Job, vel: 0.7 }] : [])]
  }
  const shapes: [Cue[], number][] = [
    [[{ beat: 2, job: 'fifth' }], 2.2 - busy * 1.5],
    [[{ beat: 1.5, job: 'fifth' }, { beat: 3, job: 'approach' }], 2],
    [[{ beat: 1.5, job: 'strong' }, { beat: 2.5, job: 'pass' }, { beat: 3.5, job: 'approach', vel: 0.75 }], 0.5 + busy * 2.4],
    [[{ beat: 2.5, job: 'strong' }], 1.3],
    [[{ beat: 1.5, job: 'fifth' }, { beat: 2, job: 'strong', vel: 0.75 }, { beat: 3.5, job: 'approach', vel: 0.75 }], 0.3 + busy * 1.6],
    [[], 0.8 - busy],
  ]
  return [first, ...rng.weigh(shapes)]
}

function pattern(run: Run, rng: Rng): { i: number; cue: Cue; token: string }[] {
  const g = run.groove
  const out: { i: number; cue: Cue; token: string }[] = []
  let part: Two | undefined
  run.spans.forEach((s, i) => {
    const three = s.beats === 3 && Array.isArray(g.bass3)
    const levels = three ? g.bass3 : g.bass
    if (!Array.isArray(levels)) return
    if (s.into === 0 || !part || i === 0 || three !== (run.spans[i - 1]?.beats === 3)) part = choosePart(levels, levelOf(s.energy), rng, part)
    const got = steps(line(part, s.odd), three ? 3 : 4, s)
    // every new chord gets its root, on time or a touch early
    for (const c of s.chords) {
      if (!c.harm) continue
      const near = got.find((x) => x.beat >= c.start - 0.01 && x.beat < c.start + 0.3)
      const early = c.start < 0.01
        ? i > 0 && out.some((x) => x.i === i - 1 && 'Nt'.includes(x.token) && x.cue.beat >= run.spans[i - 1].beats - 1.6)
        : got.some((x) => 't'.includes(x.ch) && x.beat < c.start && x.beat >= c.start - 0.6)
      if (near) {
        if (!c.held && !'RNt'.includes(near.ch)) near.ch = 'R'
      } else if ((!c.held || s.opening) && !early) got.push({ beat: c.start, ch: 'R' })
    }
    if (s.opening && !got.some((x) => x.beat < 0.01)) got.push({ beat: 0, ch: 'R' })
    got.sort((a, b) => a.beat - b.beat)
    for (const x of got) {
      const f = frac(x.beat)
      const vel = x.ch === 'x' ? 0.42 : x.beat < 0.01 ? 1 : f < 0.01 ? 0.92 : Math.abs(f - 0.5) < 0.2 ? 0.86 : 0.8
      out.push({ i, cue: { beat: x.beat, job: 'root', vel }, token: x.ch })
    }
  })
  return out
}

/** puts the tokens of a riff on the neck, close to where the hand already is */
function placeTokens(run: Run, cues: { i: number; cue: Cue; token: string }[], start: number | null): { midi: number; harm: Harm }[] {
  let root = start ?? 35
  let rootPc = -1
  const placed: { midi: number; harm: Harm }[] = []
  // octave grooves start from the bottom of the neck
  const roof = cues.filter((c) => c.token === '8').length > cues.length * 0.25 ? 39 : 43
  const low = (pc: number, near: number, was: number) => {
    let best = 0, cost = Infinity
    for (let m = LO; m <= roof; m++) {
      if (mod(m) !== pc) continue
      const c = Math.abs(m - near) * 0.3 + Math.abs(m - was) * 0.2 + Math.abs(m - 34) * 0.5 + (m > 40 ? 2 : 0) + (Math.abs(m - was) > 12 ? 6 : 0)
      if (c < cost) {
        cost = c
        best = m
      }
    }
    return best
  }
  for (const [k, { i, cue, token }] of cues.entries()) {
    const s = run.spans[i]
    const here = chordAt(run, i, cue.beat)
    const soon = token === 'N' ? chordAt(run, i, s.beats) : token === 't' ? chordAt(run, i, cue.beat + 0.5) : here
    const h = soon ?? here
    if (!h) {
      placed.push({ midi: -1, harm: here! })
      continue
    }
    const pc = h.slash || 'RNx'.includes(token) || token === 't' ? h.bass : h.root
    const was = placed[k - 1]?.midi ?? root
    if (pc !== rootPc) {
      root = low(pc, root, was)
      rootPc = pc
    }
    const fifth = h.fifth
    const third = h.third ?? 7
    const sixth = h.scale.includes(9) ? 9 : h.third === 3 ? 10 : 8 // the flat sixth would sound like another chord
    let m = root
    // a riff note goes where the hand is: above the root or below it, whichever is the smaller move
    const near = (up: number) => {
      const reach = (x: number) => (x < LO || x > 48 ? 99 : Math.abs(x - was) * 0.6 + (x < root ? 1.2 : 0) + Math.abs(x - 37) * 0.12)
      return reach(root + up) <= reach(root + up - 12) ? root + up : root + up - 12
    }
    if (token === '8') m = root + 12 - was <= 12 && root + 12 <= 55 ? root + 12 : root
    // a written bass note stays put
    else if (h.slash && token !== 'A') m = root
    else if (token === '5' || (token === 't' && sameChord(h, chordAt(run, i, Math.max(0, cue.beat - 1.5))))) m = near(fifth)
    else if (token === 'f') m = root + fifth - 12 >= LO ? root + fifth - 12 : root + fifth
    else if (token === '3') m = near(third)
    else if (token === '2') m = near(h.scale.includes(2) ? 2 : 1)
    else if (token === '6') m = near(h.kind === 'power' ? 7 : sixth)
    else if (token === '7') m = near(h.seventh === 11 || (h.triad && h.kind === 'major') ? 12 : 10)
    else if (token === 'A') {
      // from whichever side the next root is closer, by scale or half step
      const next = chordAt(run, i, s.beats)
      const target = next ? low(next.bass, root, was) : root
      if (sameChord(next, h)) m = root + (h.fifth - 12 >= LO - root ? h.fifth - 12 : h.fifth)
      else {
        const above = was > target
        const scale = (x: number) => h.scale.includes(mod(x - h.root))
        m = above ? (scale(target + 2) && !scale(target + 1) ? target + 2 : target + 1) : scale(target - 2) && !scale(target - 1) ? target - 2 : target - 1
      }
    }
    if (m > (token === '8' ? 55 : 50)) m -= 12
    if (m < LO) m += 12
    placed.push({ midi: m, harm: h })
  }
  return placed
}

/** when the chord under a note gives way to a bar of no chord */
function silence(run: Run, i: number, beat: number): number {
  for (let k = i; k < run.spans.length && k < i + 2; k++)
    for (const c of run.spans[k].chords) if (!c.harm && (k > i || c.start > beat)) return run.spans[k].at(c.start)
  return Infinity
}

export function playBass(run: Run, rng: Rng, start: number | null, two: boolean): Note[] {
  const g = run.groove
  const late = (g.late?.bass ?? 0) / 1000
  const notes: Note[] = []
  const feel = (i: number) => 0.62 + 0.3 * run.spans[i].energy
  const push = (time: number, dur: number, midi: number, vel: number) =>
    void notes.push({ time: time + late + rng.bell(0.0028), dur, midi, vel: Math.max(0.12, Math.min(1, vel * (1 + rng.bell(0.045)))) })

  if (Array.isArray(g.bass)) {
    const cues = pattern(run, rng)
    const spots = placeTokens(run, cues, start)
    cues.forEach((c, k) => {
      const spot = spots[k]
      if (!spot || spot.midi < 0) return
      const s = run.spans[c.i]
      const t = when(g, s, c.cue.beat)
      const n = cues[k + 1]
      const end = n ? when(g, run.spans[n.i], n.cue.beat) : s.at(s.beats)
      const gap = Math.max(0.05, Math.min(end, silence(run, c.i, c.cue.beat)) - t)
      const gate = g.gate ?? 0.85
      // short grooves stay short, but a note before a rest may ring
      const dur = c.token === 'x' ? 0.055 : Math.min(gap * 0.98, gap <= s.spb * 0.6 ? gap * gate : Math.max(gap * gate * 0.9, s.spb * 0.45))
      push(t, dur, spot.midi, (c.cue.vel ?? 1) * feel(c.i))
    })
    return notes
  }

  const onsets: Onset[] = []
  const owner: number[] = []
  const beats: number[] = []
  run.spans.forEach((s, i) => {
    if (!s.chords.some((c) => c.harm)) return
    const busy = Math.max(0, Math.min(1, (s.energy - 0.4) * 1.9))
    const kind = s.beats === 3 && g.bass3 === 'waltz' ? 'waltz' : g.bass === 'walk' && two && s.role === 'head' ? 'two' : g.bass
    const cues = kind === 'walk' ? walkCues(run, i, rng) : kind === 'waltz' ? waltzCues(run, i, rng, busy) : kind === 'broken' ? brokenCues(run, i, rng, busy) : twoCues(run, i, rng, kind === 'ballad' ? busy * 0.6 : busy)
    // whatever the shape, a chord that starts on the bar is heard on the bar
    if (!cues.some((c) => c.beat < 0.01) && s.chords[0]?.harm) cues.unshift({ beat: 0, job: 'root' })
    for (const c of cues) {
      const harm = chordAt(run, i, c.beat)
      if (!harm) continue
      const strong = s.beats === 4 && Math.round(c.beat) % 2 === 1 ? 1.05 : 0.97
      onsets.push({ time: when(g, s, c.beat), gap: 0, harm, job: c.job, vel: (c.vel ?? 1) * strong * feel(i), gate: c.gate ?? 0.94 })
      owner.push(i)
      beats.push(c.beat)
    }
  })
  onsets.forEach((o, k) => {
    const s = run.spans[owner[k]]
    o.gap = Math.max(0.05, (onsets[k + 1]?.time ?? s.at(s.beats)) - o.time)
    o.gap = Math.max(0.05, Math.min(o.gap, silence(run, owner[k], beats[k]) - o.time))
    if (onsets[k + 1] && owner[k + 1] > owner[k] + 1) o.gap = Math.min(o.gap, s.at(s.beats) - o.time)
  })
  // the line rises and falls over a few bars, higher when the band is up
  const phase = rng.range(0, 6)
  const center = (i: number) => {
    const s = run.spans[owner[i]]
    return 35.5 + 4.5 * Math.sin(phase + owner[i] * 0.72) + (s.energy - 0.5) * 6
  }
  const line_ = solve(onsets, rng, start, center)
  onsets.forEach((o, k) => {
    const s = run.spans[owner[k]]
    push(o.time, o.gap * o.gate, line_[k], o.vel)
    // now and then a skip into the next beat
    const walking = g.bass === 'walk' || g.bass === 'two'
    if (walking && k + 1 < onsets.length && Math.abs(o.gap - s.spb) < s.spb * 0.1 && s.spb > 0.27 && rng.chance((s.compound ? 0.12 : 0.05) + s.energy * 0.07)) {
      const t = o.time + (g.swing ? (s.compound ? 2 / 3 : g.swing(60 / s.spb)) : 0.5) * s.spb
      const last = notes[notes.length - 1]
      last.dur = Math.min(last.dur, (t - o.time) * 0.85)
      const dead = rng.chance(0.45)
      push(t, dead ? 0.05 : (o.time + o.gap - t) * 0.8, dead ? line_[k] : rng.chance(0.5) ? line_[k] : line_[k + 1], o.vel * (dead ? 0.45 : 0.6))
    }
  })
  return notes
}
