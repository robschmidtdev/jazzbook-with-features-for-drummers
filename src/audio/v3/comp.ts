// The chords: when they are played, and one search for voicings that move the way a pianist's hands
// do. In jazz grooves the rhythms are four-bar phrases from recordings; the other grooves have
// their own patterns. An off-beat right before a change plays the next chord, as pianists do four
// times out of five.
import { bell, bpmOf, weighted, type Rand } from './feel'
import { spanAt, type Bar, type Groove, type Span, type Timeline, type Unit } from './form'
import { COMPING, TOP_STEPS } from './learned'
import { fret, shapes, type Hands } from './voicings'
import type { PlaySettings } from './engine'

/**
 * How a hit is played: whole chord, one voice of a broken chord (1 lowest), the top note with its
 * octave (h), the inner voices (i), the thumb's bass note (b), a deadened scratch (g)
 */
type Kind = 'chord' | '1' | '2' | '3' | '4' | 'h' | 'i' | 'b' | 'g'
export interface Hit { p: number; len: number; vel: number; kind: Kind; bar: Bar; span: number; push: boolean; raw?: boolean; accent?: boolean; roll?: number }
export interface ChordNote { p: number; len: number; midi: number; vel: number; bar: Bar; raw?: boolean; delay: number }

// ---------- rhythm ----------

/**
 * Written patterns. One character per step, `grid` steps a beat: x short, o a beat or so, O held to the
 * next hit, capitals accented; digits, h, i, b, g as in Kind.
 */
interface Pattern { grid: 2 | 3 | 4; bars: string[]; min?: number; max?: number; w?: number }
const P = (grid: 2 | 3 | 4, ...bars: string[]): Pattern => ({ grid, bars: bars.map((b) => b.replace(/ /g, '')) })
const at = (p: Pattern, min: number, max = 1, w = 1): Pattern => ({ ...p, min, max, w })

const PATTERNS: Partial<Record<Groove, Pattern[]>> = {
  samba: [
    P(2, 'x. x. .x .x', '.x .x x. .x'),
    P(2, 'x. .x .x .o', '.. x. .x .o'),
    at(P(2, 'x. xx .x .x', '.x x. xx .x'), 0.55),
    at(P(2, 'O. .. .x .o', '.. .x .. .o'), 0, 0.6),
  ],
  montuno: [
    P(2, 'h. ih .i h.', '.h .i .h .i'),
    P(2, 'h. ih .h i.', '.h .h i. .h'),
    at(P(2, 'X. .x .x x.', '.x .x .x .x'), 0.5),
  ],
  latin: [
    P(2, 'x. .x .x .o', '.. x. .x .o'),
    P(2, 'x. xx .x .x', '.x .x .x .x'),
    at(P(2, 'h. ih .i h.', '.h .i .h .i'), 0.6, 1, 2),
    at(P(2, 'O. .. .x ..', '.x .. .o ..'), 0, 0.6, 1.6),
  ],
  chacha: [P(2, 'x. x. .x x.', '.x .x x. x.'), P(2, 'h. ih .i h.', '.h .i .h .i'), P(2, '.. x. .. xx', '.. x. .. xx')],
  bolero: [P(2, 'b1 23 b1 32', 'b1 23 42 31'), P(2, 'b. 12 32 12', 'b1 23 b. oo'), at(P(2, 'b. x. b. xx'), 0.5)],
  even8: [
    P(2, 'O. .. .o ..', '.. .o .. ..'),
    P(2, 'O. .o .. .o', 'O. .. .o ..'),
    P(2, '.. O. .. .x', '.. O. .. .o'),
    P(2, 'o. .x .. o.', '.x .. o. .x'),
    at(P(2, 'x. .x .x x.', '.x .x x. .o'), 0.58),
  ],
  smooth: [
    P(4, 'O... .... ..x. ...x', 'O... ..x. .... ....'),
    P(4, 'O... ...x .... ..x.', '..O. .... .... ..x.'),
    P(4, 'o... ..x. .x.. ....', 'O... .... ..x. .x..'),
  ],
  rnb: [P(4, 'O... .... .... ..x.', 'O... .... ...x ..x.'), P(4, 'O... ...x ..O. ....', '.... ..x. O... ....'), at(P(4, 'x..x ..x. .... x..x', 'x..x ..O. .... ....'), 0.5)],
  soul: [
    P(4, 'o... x... ..x. x...', 'o... x... ..x. x.x.'),
    P(4, 'O... .... ..x. ..x.', 'x... ..x. ..O. ....'),
    at(P(4, 'x... X... x... X.x.', 'x... X.x. ..x. X...'), 0.5),
  ],
  funk: [
    P(4, 'x..x ..x. .... .x..', 'x..x ..x. ..x. ....'),
    P(4, '.... X..x ..x. ....', '..x. X... .x.. x...'),
    P(4, 'X... ..x. .x.. ..x.', '.... ..X. .... .x.x'),
    at(P(4, 'O... .... .... ..xx', 'O... .... ..x. .x..'), 0, 0.6),
  ],
  disco: [P(4, '..x. ..x. ..x. ..x.', '..x. ..x. ..x. x.x.'), P(4, 'x..x ..x. .x.. x...', 'x..x ..x. .x.. x.x.')],
  rock: [
    P(2, 'O. .. .o ..', 'O. .. .. .o'),
    at(P(2, 'X. x. x. x.', 'X. x. x. .O'), 0.45),
    at(P(2, 'xx xx xx xx'), 0.72),
    P(2, 'o. .o .. o.', 'o. .o .. ..'),
  ],
  popBallad: [
    P(2, 'O1 23 .2 32', '12 34 32 .2'),
    P(2, 'o. 32 o. 32'),
    P(2, 'O. .. O. ..', 'O. .. 23 42'),
    at(P(2, 'o. x. o. x.', 'o. x. o. .O'), 0.55),
  ],
  rock128: [P(3, '1.3 .4. 3.2 ...', '1.2 .3. 4.3 ..2'), P(3, '123 432 123 432'), at(P(3, 'oxx oxx oxx oxx'), 0.55), P(3, 'O.. ..x O.. ..x', 'O.. ..x O.. .xx')],
  afro: [
    P(3, 'x.. ..x .x. ..o', '... x.x ..x .o.'),
    P(3, 'O.. ... ..x .o.', '... ..x .O. ...'),
    at(P(3, 'x.x ..x x.. .x.', 'x.x ..x .x. x..'), 0.5),
  ],
  reggae: [P(4, '..X. ..X. ..X. ..X.'), P(4, '.ixi .ixi .ixi .ixi')],
  country: [P(4, 'b... x.x. b... x.x.'), P(4, 'b... x... b.x. x.x.'), at(P(4, 'b.x. x.xx b.x. x.x.'), 0.6)],
  bluegrass: [P(2, 'b. xx b. xx'), P(2, 'b. x. b. xx'), at(P(2, 'b. xx bx xx'), 0.6)],
  gypsy: [P(2, 'o. Xg o. Xg'), P(2, 'o. X. o. Xg')],
  tango: [P(2, 'X. x. X. x.'), P(2, 'X. .x x. x.', 'X. x. X. xx'), P(2, 'xX .. x. x.', 'X. x. X. x.')],
}
const SIX: Partial<Record<Groove, Pattern[]>> = {
  waltz: [P(2, 'x. .x ..'), P(2, '.. x. x.')],
}

const FAMILY: Partial<Record<Groove, (bpm: number) => string>> = {
  swing: (b) => (b < 138 ? 'medium' : b < 196 ? 'mediumup' : 'up'),
  two: (b) => (b < 170 ? 'medium' : 'mediumup'),
  shuffle: () => 'medium',
  balladSwing: () => 'ballad',
  ballad: () => 'ballad',
  waltz: () => 'waltz',
  bossa: () => 'bossa',
}

interface Phrase { text: string; hits: number; ones: number }
const library = new Map<string, Phrase[]>()
for (const [k, l] of Object.entries(COMPING)) library.set(k, l.map((text) => {
  const S = text.length / 4
  return { text, hits: text.replace(/\./g, '').length, ones: [0, 1, 2, 3].filter((b) => text[b * S] !== '.').length }
}))

/** hits in four bars at normal density and middling energy */
const DENSITY: Record<string, number> = { medium: 9.5, mediumup: 7.5, up: 5, ballad: 9, waltz: 7, bossa: 9 }

export function rhythm(t: Timeline, s: PlaySettings, r: Rand, guitar: boolean, closing: Span | null): Hit[] {
  const { units, spans } = t
  const hits: Hit[] = []
  const recent: string[] = []
  let phrase: Phrase | null = null
  let fam = ''
  let pattern: Pattern | null = null
  let patternFor = ''
  let left = 0
  let hint = 0
  const place = (u: Unit, x: number, kind: Kind, len: number, accent: boolean, raw: boolean, vel: number) => {
    const p = u.p + x
    hint = spanAt(spans, p, hint)
    let k = hint
    const c = spans[k]
    const next = spans[k + 1]
    const room = next ? next.p - p : c.p + c.len - p
    // just before a change: the next chord, early
    const push = kind !== 'b' && !raw && !!next && room > 0.01 && room <= 0.51 && (x % 1 > 0.01 || room <= 0.26) && next.root >= 0 && r() < 0.8
    if (push) k++
    if (spans[k].root < 0) return
    hits.push({ p, len, vel, kind, bar: u.bar, span: k, push, raw, accent })
  }
  // the skank is all the harmony reggae has, and it is short: it has to speak up
  const soft = (b: Bar) => (0.36 + 0.2 * b.energy) * (b.groove === 'reggae' ? 1.6 : 1)

  let pos = 0
  for (const u of units) {
    const b = u.bar
    if (b.trade || s.comping === 'long' || (closing && u.p >= closing.p)) continue
    const vel = soft(b)
    const family = guitar && b.groove === 'bossa' ? 'bossa' : FAMILY[b.groove]?.(bpmOf(b))
    if (family) {
      const three = u.n === 3
      const name = three ? 'waltz' : family === 'waltz' ? 'mediumup' : family
      const S = three ? 6 : 8
      if (!phrase || fam !== name || pos === 4 || (b.pos % 4 === 0 && u.at === 0)) {
        const density = s.comping === 'sparse' ? 0.6 : s.comping === 'busy' ? 1.5 : 1
        const want = DENSITY[name] * density * (0.72 + 0.56 * b.energy)
        const list = library.get(name)!
        phrase = weighted(r, list, (x) => Math.exp(-((x.hits - want) ** 2) / 5) * [1, 1, 1, 0.55, 0.3][x.ones] * (recent.includes(x.text) ? 0.03 : 1) + 1e-9)
        recent.push(phrase.text)
        if (recent.length > 10) recent.shift()
        fam = name
        pos = 0
      }
      const bar = phrase.text.slice(pos * S, pos * S + S).padEnd(S, '.')
      pos++
      for (let i = 0; i < u.n * 2; i++) {
        const c = bar[i]
        if (c === '.' || c === undefined) continue
        const k = c.toLowerCase()
        const accent = c !== k
        place(u, i / 2, 'chord', k === 'a' ? 0.34 : k === 'b' ? 0.85 : 3.6, accent, false, vel + (accent ? 0.09 : 0) + (i % 2 ? 0.015 : 0))
      }
      // ballads: a voice or two of the chord ringing on where nothing else is played
      if (name === 'ballad' && u.n >= 2 && s.comping !== 'sparse') {
        for (let i = 1; i < u.n * 2; i++) {
          if ('.'.includes(bar[i] ?? '.') && '.'.includes(bar[i - 1] ?? '.') === false && r() < (i % 2 ? 0.3 : 0.12) * (s.comping === 'busy' ? 1.5 : 1)) place(u, i / 2, r() < 0.4 ? 'i' : r() < 0.6 ? '4' : '3', 1.4, false, false, vel * 0.8)
        }
      }
      if (guitar && b.groove === 'bossa') for (let i = 0; i < u.n; i += 2) place(u, i, 'b', 1.7, false, false, vel * 0.72)
      continue
    }
    const list = (u.n === 3 && SIX[b.groove]) || PATTERNS[b.groove]!
    if (!pattern || patternFor !== b.groove || left <= 0 || (b.pos === 0 && u.at === 0)) {
      const fits = list.filter((x) => b.energy >= (x.min ?? 0) && b.energy <= (x.max ?? 1))
      const last: Pattern | null = pattern
      pattern = weighted(r, fits.length ? fits : list, (x) => (x.w ?? 1) * (x === last ? 0.5 : 1))
      patternFor = b.groove
      left = 4
      pos = 0
    }
    const row = pattern.bars[pos % pattern.bars.length]
    pos++
    left--
    const g = pattern.grid
    for (let i = 0; i < u.n * g; i++) {
      const c = row[i % row.length]
      if (!c || c === '.') continue
      const x = i / g
      const low = c.toLowerCase()
      const accent = c === 'X' || (c === 'O' && b.energy > 0.6)
      if (s.comping === 'sparse' && x % 1 > 0.01 && !accent && low !== 'o' && !'1234b'.includes(c) && r() < 0.45) continue
      if ('1234higb'.includes(low)) place(u, x, low as Kind, low === 'b' ? 0.9 : low === 'g' ? 0.1 : '1234'.includes(low) ? 1.6 : 0.42, false, g === 3, vel * (low === 'g' ? 0.5 : low === 'b' ? 0.95 : low === 'i' ? 0.82 : 0.92))
      else place(u, x, 'chord', c === 'O' ? 8 : low === 'o' ? (g === 4 ? 0.7 : 0.8) : b.groove === 'reggae' ? 0.3 : g === 4 ? 0.2 : 0.32, accent, g === 3, vel + (accent ? 0.1 : 0) + (low === 'x' && !accent ? -0.02 : 0))
    }
    // busy adds a light answer in a gap
    if (s.comping === 'busy' && r() < 0.5) place(u, u.n - 0.5, 'chord', 0.3, false, false, vel - 0.04)
  }

  // a chord nobody played yet still has to be heard
  const heard = new Set(hits.map((h) => h.span))
  const chance = s.comping === 'sparse' ? 0.55 : 0.85
  let ui = 0
  spans.forEach((c, i) => {
    if (heard.has(i) || c.root < 0 || (closing && c.p >= closing.p)) return
    while (ui + 1 < units.length && units[ui + 1].p <= c.p + 1e-6) ui++
    const b = units[ui].bar
    if (b.trade) return
    if (s.comping !== 'long' && (c.len < 0.9 || r() > chance)) return
    const early = s.comping !== 'long' && FAMILY[b.groove] && b.groove !== 'ballad' && b.groove !== 'balladSwing' && c.p >= 1 && r() < 0.55
    const before = early && units[ui - 1] && units[ui].p === c.p ? units[ui - 1].bar : b
    if (before.trade) return
    hits.push({ p: early ? c.p - 0.5 : c.p, len: s.comping === 'long' ? 64 : Math.min(2.4, c.len), vel: soft(b), kind: 'chord', bar: early ? before : b, span: i, push: !!early })
  })
  // long notes carry on over the bars the drums do not take
  hits.sort((a, b) => a.p - b.p || (a.kind === 'b' ? -1 : 1))
  // two hits almost together: keep the first
  const clean: Hit[] = []
  for (const h of hits) {
    const q = clean[clean.length - 1]
    if (q && h.p - q.p < 0.12 && (h.kind === 'chord') === (q.kind === 'chord')) continue
    clean.push(h)
  }
  if (closing) clean.push({ p: closing.p, len: 4, vel: 0.5, kind: 'chord', bar: t.bars[t.bars.length - 1], span: spans.length, push: false, roll: 0.022 })
  return clean
}

// ---------- voicings ----------

export interface HandRange { lo: number; hi: number; low: number; top: number; max: number }
const RANGES: Record<string, HandRange> = {
  piano: { lo: 48, hi: 79, low: 53, top: 67, max: 5 },
  epiano: { lo: 48, hi: 79, low: 54, top: 67, max: 5 },
  organ: { lo: 50, hi: 77, low: 55, top: 68, max: 4 },
  vibes: { lo: 53, hi: 81, low: 57, top: 70, max: 4 },
  strings: { lo: 50, hi: 81, low: 55, top: 70, max: 4 },
  guitar: { lo: 45, hi: 74, low: 52, top: 66, max: 4 },
}

const gripCache = new Map<string, { notes: number[]; cost: number }[]>()
/** every place on the instrument a chord's voicings can go, with what speaks against each */
function grips(c: Span, inst: string, range: HandRange, hands: Hands, rich: boolean) {
  const key = `${inst}/${c.root}/${c.q}/${rich}`
  let list = gripCache.get(key)
  if (list) return list
  list = []
  for (const sh of shapes(c.q, c.h, hands, rich)) {
    if (sh.notes.length > (rich ? range.max + 1 : range.max)) continue
    for (let base = 36 + c.root; base < 84; base += 12) {
      const notes = sh.notes.map((x) => x + base)
      const [lo, hi] = [notes[0], notes[notes.length - 1]]
      if (lo < range.lo || hi > range.hi) continue
      if (hands === 'guitar' && !fret(notes)) continue
      let cost = sh.cost + Math.abs(lo - range.low) * 0.09
      // roots and close intervals down low get in the bass player's way
      if (lo < 52 && sh.notes[0] === 0) cost += 0.9
      if (lo < 52 && notes[1] - lo < 5) cost += 0.7
      list.push({ notes, cost })
    }
  }
  if (gripCache.size > 1500) gripCache.clear()
  gripCache.set(key, list)
  return list
}

const CANDS = 16
/** pick a voicing for every hit so the top line sings and the hands move little */
export function voice(hits: Hit[], spans: Span[], inst: string, rich: boolean, r: Rand): number[][] {
  const range = RANGES[inst] ?? RANGES.piano
  const hands: Hands = inst === 'guitar' ? 'guitar' : 'piano'
  // one choice per run of hits that share a chord and follow each other closely in a pattern
  const steps: { span: number; p: number; from: number; to: number; energy: number; fixed: boolean }[] = []
  hits.forEach((h, i) => {
    const q = steps[steps.length - 1]
    const learned = !!FAMILY[h.bar.groove]
    const steady = q && q.span === h.span && (!learned ? h.p - q.p < 3.99 : h.p - q.p < 0.6)
    if (steady) q.to = i
    else steps.push({ span: h.span, p: h.p, from: i, to: i, energy: h.bar.energy, fixed: !learned })
  })
  interface Node { notes: number[]; cost: number; prev: number }
  // The line the top notes should follow: steps drawn from what pianists play, kept in a comfortable
  // range. Searching for the likeliest step every time would never leave the note it is on.
  const line: number[] = []
  let at0 = range.top + bell(r) * 3
  for (const [k, st] of steps.entries()) {
    const mid = range.top + (st.energy - 0.5) * 9
    if (k) {
      const same = steps[k - 1].span === st.span
      const step = weighted(r, TOP_STEPS.map((_, i) => i - 9), (d) => (TOP_STEPS[d + 9] + 4) * (d === 0 ? (same ? 0.4 : 0.25) : 1) * Math.exp(-((at0 + d - mid) ** 2) / 50))
      at0 += step
    }
    line.push(at0)
  }
  const layers: Node[][] = []
  for (let k = 0; k < steps.length; k++) {
    const st = steps[k]
    const c = spans[st.span]
    // the likeliest places first, then what it takes to get there from the chord before
    const cands: { notes: number[]; cost: number }[] = []
    const top = line[k]
    for (const x of grips(c, inst, range, hands, rich)) {
      const cost = x.cost + Math.min(4, Math.abs(x.notes[x.notes.length - 1] - top) * 0.85) + r() * 0.7
      if (cands.length === CANDS && cost >= cands[CANDS - 1].cost) continue
      if (cands.length === CANDS) cands.pop()
      let at = cands.length
      while (at > 0 && cands[at - 1].cost > cost) at--
      cands.splice(at, 0, { notes: x.notes, cost })
    }
    if (!cands.length) {
      const base = 48 + ((c.root + 12) % 12)
      const h = c.h.tones
      cands.push({ notes: [h.third ?? h.sus ?? 7, h.seventh ?? 12].map((x) => x + base).sort((a, b) => a - b), cost: 0 })
    }
    const prev = layers[k - 1]
    const gap = k ? st.p - steps[k - 1].p : 0
    const sameChord = k > 0 && steps[k - 1].span === st.span
    layers.push(cands.map((x) => {
      if (!prev) return { ...x, prev: -1 }
      let [best, from] = [Infinity, -1]
      const near = gap > 6 ? 0.35 : 1
      for (let j = 0; j < prev.length; j++) {
        const q = prev[j]
        if (q.cost >= best) continue
        const d = x.notes[x.notes.length - 1] - q.notes[q.notes.length - 1]
        let c2 = q.cost + near * Math.max(0, Math.abs(d) - 5) * 0.3
        let move = 0
        for (const n of x.notes) {
          let m = 99
          for (const o of q.notes) m = Math.min(m, Math.abs(n - o))
          move += m
        }
        c2 += (near * move * 0.42) / x.notes.length * 2
        // staying on one chord, pianists move the voicing seven times out of ten
        if (sameChord && move === 0 && x.notes.length === q.notes.length) c2 += gap > 1.2 ? 1.5 : 0.3
        if (c2 < best) (best = c2, from = j)
      }
      return { notes: x.notes, cost: best + x.cost, prev: from }
    }))
  }
  const out: number[][] = Array(hits.length)
  if (!layers.length) return out
  let at = layers[layers.length - 1].reduce((b, x, i, a) => (x.cost < a[b].cost ? i : b), 0)
  for (let k = steps.length - 1; k >= 0; k--) {
    const n = layers[k][at]
    for (let i = steps[k].from; i <= steps[k].to; i++) out[i] = n.notes
    at = n.prev
  }
  return out
}

/** turn hits and voicings into notes */
export function playChords(hits: Hit[], spans: Span[], voicings: number[][], inst: string, r: Rand): ChordNote[] {
  const out: ChordNote[] = []
  const chordEnd = (h: Hit) => spans[h.span] ? spans[h.span].p + spans[h.span].len : h.p + h.len
  let thumb = 0
  hits.forEach((h, i) => {
    const notes = voicings[i]
    if (!notes?.length) return
    const c = spans[h.span]
    const next = hits.slice(i + 1, i + 6).find((x) => (x.kind === 'chord' || 'hi'.includes(x.kind)) && x.p > h.p + 0.01)
    let len = h.len
    if (h.kind === 'chord' || h.kind === 'h' || h.kind === 'i') len = Math.min(len, (next ? next.p : Infinity) - h.p - 0.04)
    len = Math.max(0.1, Math.min(len, chordEnd(h) - h.p + (h.kind === 'chord' && h.len > 0.8 ? 0 : 0.05)))
    const v = h.vel + bell(r) * 0.035
    const add = (midi: number, vel: number, delay: number, l = len) => out.push({ p: h.p, len: l, midi, vel: Math.max(0.12, Math.min(0.9, vel)), bar: h.bar, raw: h.raw, delay })
    if (h.kind === 'b') {
      // the thumb: root, then fifth
      const first = Math.abs(h.p - c.p) < 0.6 || c.slash
      const pc = first || thumb % 2 === 0 ? c.bass : (c.root + c.h.tones.fifth) % 12
      thumb = first ? 1 : thumb + 1
      let m = 40 + ((pc - 4 + 12) % 12)
      if (m >= notes[0]) m -= 12
      if (m >= 40) add(m, v, 0)
      return
    }
    if ('1234'.includes(h.kind)) {
      add(notes[Math.min(notes.length - 1, Number(h.kind) - 1)], v * 0.92, 0)
      return
    }
    const top = notes[notes.length - 1]
    if (h.kind === 'h') {
      add(top, v, 0)
      if (inst !== 'guitar' && top - 12 >= 48) add(top - 12, v * 0.9, 0.004)
      return
    }
    const play = h.kind === 'i' ? notes.slice(0, -1).slice(-2) : h.kind === 'g' ? notes.slice(-3) : notes
    const held = len > 1.4
    const strum = inst === 'guitar' ? (h.bar.groove === 'bossa' || h.bar.groove === 'samba' ? 0.003 : h.accent ? 0.007 : 0.01) : h.roll ?? (held && (h.bar.groove === 'ballad' || h.bar.groove === 'balladSwing' || h.bar.groove === 'popBallad') ? 0.014 : 0)
    const up = inst === 'guitar' && Math.abs((h.p % 1) - 0.5) < 0.01
    play.forEach((m, j) => {
      const order = up ? play.length - 1 - j : j
      // the melody finger is a little heavier than the inner ones
      const w = j === play.length - 1 ? 1.05 : j === 0 ? 0.95 : 0.86
      add(m, v * w, order * strum + (strum ? 0 : r() * 0.007), h.kind === 'g' ? 0.08 : len)
    })
  })
  return out
}

/** soft sustained chords behind the band: three voices, new only when the harmony changes */
export function playPad(t: Timeline, inst: string, r: Rand, closing: Span | null): ChordNote[] {
  const { spans, units } = t
  const all = closing ? [...spans, closing] : spans
  const hits: Hit[] = []
  let ui = 0
  all.forEach((c, i) => {
    if (c.root < 0) return
    while (ui + 1 < units.length && units[ui + 1].p <= c.p + 1e-6) ui++
    if (units[ui].bar.trade || (closing && c !== closing && c.p >= closing.p)) return
    hits.push({ p: c.p, len: closing && c !== closing ? Math.min(c.len, closing.p - c.p) : c.len, vel: 0.36 + 0.16 * units[ui].bar.energy, kind: 'chord', bar: units[ui].bar, span: i, push: false })
  })
  const v = voice(hits, all, inst, false, r)
  const out: ChordNote[] = []
  hits.forEach((h, i) => {
    const notes = v[i].length > 3 ? v[i].slice(-3) : v[i]
    for (const m of notes) out.push({ p: h.p, len: h.len * 0.985, midi: m, vel: h.vel, bar: h.bar, delay: r() * 0.02 })
  })
  return out
}
