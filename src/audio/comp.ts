// The chords: when they are played, and one search for voicings that move the way a pianist's hands
// do. In jazz grooves the rhythms are four-bar phrases from recordings, chosen to suit where the
// chords change; the other grooves have a vocabulary of their own, played as a theme, a variation of
// it and an answer over each eight bars. An off-beat right before a change plays the next chord, as
// pianists do four times out of five.
import { bell, bpmOf, weighted, type Rand } from './feel'
import { spanAt, type Bar, type Groove, type Span, type Timeline, type Unit } from './form'
import { TOP_STEPS } from './learned'
import { fret, shapes, type Hands } from './voicings'
import type { PlaySettings } from './engine'
import { stringFor, strings, strumForm } from './guitar'
import { ARRIVE, COMPING } from './phrases'
import type { Touch } from './sampler'
import { STRINGS, type Guitar } from './sounds'

/**
 * How a hit is played: whole chord, one voice of a broken chord (1 lowest), the top note with its
 * octave (h) or the voice under it (j), the inner voices (i), the thumb's bass note (b), a deadened
 * scratch (g)
 */
type Kind = 'chord' | '1' | '2' | '3' | '4' | 'h' | 'j' | 'i' | 'b' | 'g'
export interface Hit { p: number; len: number; vel: number; kind: Kind; bar: Bar; span: number; push: boolean; raw?: boolean; accent?: boolean; roll?: number }
export interface ChordNote extends Touch { p: number; len: number; midi: number; vel: number; bar: Bar; raw?: boolean; delay: number }

// ---------- rhythm ----------

/**
 * Written patterns. One character per step, `grid` steps a beat: x short, o a beat or so, O held to the
 * next hit, capitals accented; digits, h, j, i, b, g as in Kind.
 */
export interface Pattern { grid: 2 | 3 | 4; bars: string[]; min?: number; max?: number; w?: number }
const P = (grid: 2 | 3 | 4, ...bars: string[]): Pattern => ({ grid, bars: bars.map((b) => b.replace(/ /g, '')) })
const at = (p: Pattern, min: number, max = 1, w = 1): Pattern => ({ ...p, min, max, w })

const PATTERNS: Partial<Record<Groove, Pattern[]>> = {
  samba: [
    P(2, 'x. x. .x .x', '.x .x x. .x'),
    P(2, 'x. .x .x .o', '.. x. .x .o'),
    P(2, '.x .x .. x.', 'x. x. .x .o'),
    P(2, 'x. .x .. x.', '.x .x x. .x'),
    at(P(2, 'x. x. xx .x', '.x .x x. xx'), 0.5),
    at(P(2, 'x. xx .x .x', '.x x. xx .x'), 0.55),
    at(P(2, 'O. .. .x .o', '.. .x .. .o'), 0, 0.6),
    at(P(2, 'O. .x .. .o', 'O. .. .x .o'), 0, 0.55),
  ],
  montuno: [
    P(2, 'h. ih .i h.', '.h .i .h .i'),
    P(2, 'h. ij .i h.', '.j .i .h .j'),
    P(2, 'h. ih .j i.', '.h .j i. .h'),
    P(2, 'H. ih .h i.', '.h .j ih .i'),
    at(P(2, 'X. .x .x x.', '.x .x .x .x'), 0.5),
    at(P(2, 'X. xx .x X.', '.x .x xx .x'), 0.62),
  ],
  latin: [
    P(2, 'x. .x .x .o', '.. x. .x .o'),
    P(2, '.. .x .x .o', 'x. .x .. .o'),
    P(2, 'x. xx .x .x', '.x .x .x .x'),
    at(P(2, 'X. .x .. x.', '.x .. x. .o'), 0.35),
    at(P(2, 'h. ih .i h.', '.h .i .h .i'), 0.6, 1, 1.4),
    at(P(2, 'h. ij .i h.', '.j .i .h .j'), 0.6, 1, 1.4),
    at(P(2, 'O. .. .x ..', '.x .. .o ..'), 0, 0.6, 1.4),
    at(P(2, 'O. .. .. .x', '.. .o .. .o'), 0, 0.55),
  ],
  chacha: [
    P(2, 'x. x. .x x.', '.x .x x. x.'),
    P(2, 'h. ih .i h.', '.h .i .h .i'),
    P(2, '.. x. .. xx', '.. x. .. xx'),
    P(2, '.. x. .x x.', '.. x. .. xx'),
    at(P(2, 'h. ij .i j.', '.h .i .j .h'), 0.45),
    at(P(2, 'X. .x .x x.', '.. x. xx x.'), 0.55),
  ],
  bolero: [
    P(2, 'b1 23 b1 32', 'b1 23 42 31'),
    P(2, 'b. 12 32 12', 'b1 23 b. oo'),
    P(2, 'b1 23 4. 32', 'b. 23 b1 23'),
    P(2, 'b. x. 12 34', 'b. x. b1 32'),
    at(P(2, 'b. x. b. xx'), 0.5),
    at(P(2, 'b. xx b. x.', 'b. xx b1 23'), 0.45),
  ],
  even8: [
    P(2, 'O. .. .o ..', '.. .o .. ..'),
    P(2, 'O. .o .. .o', 'O. .. .o ..'),
    P(2, '.. O. .. .x', '.. O. .. .o'),
    P(2, 'o. .x .. o.', '.x .. o. .x'),
    P(2, 'O. .. 34 ..', '.o .. .. .o'),
    P(2, '.o .. .o ..', 'O. .. .. o.'),
    at(P(2, 'O. .3 .4 .3', '.. .o .. .o'), 0, 0.62),
    at(P(2, 'x. .x .x x.', '.x .x x. .o'), 0.58),
    at(P(2, 'X. .x X. .x', '.X .. x. .o'), 0.62),
  ],
  smooth: [
    P(4, 'O... .... ..x. ...x', 'O... ..x. .... ....'),
    P(4, 'O... ...x .... ..x.', '..O. .... .... ..x.'),
    P(4, 'o... ..x. .x.. ....', 'O... .... ..x. .x..'),
    P(4, 'O... .... .... .x.x', 'O... .... ..o. ....'),
    P(4, '...O .... ..x. ....', 'O... ...x ..x. ....'),
    at(P(4, 'o..x ..x. ...x ..x.', 'O... ..x. .x.. ..x.'), 0.55),
  ],
  rnb: [
    P(4, 'O... .... .... ..x.', 'O... .... ...x ..x.'),
    P(4, 'O... ...x ..O. ....', '.... ..x. O... ....'),
    P(4, 'O... .... .x.. ..O.', '.... .... .x.. x...'),
    P(4, 'O..x .... ..O. ....', '...x ..O. .... ..x.'),
    P(4, '..O. .... .... .x..', 'O... ...x .... ..xx'),
    at(P(4, 'x..x ..x. .... x..x', 'x..x ..O. .... ....'), 0.5),
    at(P(4, 'x... x..x ..x. .x..', 'O... ..x. .x.. x...'), 0.55),
  ],
  soul: [
    P(4, 'o... x... ..x. x...', 'o... x... ..x. x.x.'),
    P(4, 'O... .... ..x. ..x.', 'x... ..x. ..O. ....'),
    P(4, 'o... ..x. .x.. o...', 'o... ..x. .x.x ..x.'),
    P(4, 'x... x... .x.. x...', 'x... x.x. ..o. ....'),
    P(4, '..x. x... ..x. x...', '..x. x..x ..o. ....'),
    at(P(4, 'x... X... x... X.x.', 'x... X.x. ..x. X...'), 0.5),
    at(P(4, 'X..x ..x. X..x ..x.', 'X..x ..x. .x.x X...'), 0.6),
  ],
  funk: [
    P(4, 'x..x ..x. .... .x..', 'x..x ..x. ..x. ....'),
    P(4, '.... X..x ..x. ....', '..x. X... .x.. x...'),
    P(4, 'X... ..x. .x.. ..x.', '.... ..X. .... .x.x'),
    P(4, 'x... ...x ..x. ....', 'x... ...x ..x. .xx.'),
    P(4, '..x. ..X. ..x. ....', '..x. ..X. .x.. x...'),
    P(4, 'X..x .... x..x ....', 'X..x ..x. ...x ..x.'),
    at(P(4, 'O... .... ..x. .x..', '.... ..x. .x.. x.x.'), 0, 0.7),
    at(P(4, 'O... .... .... ..xx', 'O... .... ..x. .x..'), 0, 0.6),
    at(P(4, 'X.x. .x.x ..x. .x..', 'X.x. .x.x ..xx .x..'), 0.62),
  ],
  disco: [
    P(4, '..x. ..x. ..x. ..x.', '..x. ..x. ..x. x.x.'),
    P(4, 'x..x ..x. .x.. x...', 'x..x ..x. .x.. x.x.'),
    P(4, 'O... .... .... ..x.', '..x. ..x. ..x. ..x.'),
    P(4, 'X... ..x. ...x ..x.', '..x. ..x. x..x ..x.'),
    at(P(4, 'x.xx ..x. x.xx ..x.', 'x.xx ..x. .x.x x.x.'), 0.6),
  ],
  rock: [
    P(2, 'O. .. .o ..', 'O. .. .. .o'),
    P(2, 'o. .o .. o.', 'o. .o .. ..'),
    P(2, 'O. .. .x ..', 'O. .x .. xx'),
    P(2, 'O. 34 .3 4.', 'O. .3 4. 3.'),
    at(P(2, 'X. xX .x X.', 'X. xX .x .O'), 0.42),
    at(P(2, 'X. x. x. x.', 'X. x. x. .O'), 0.45),
    at(P(2, 'X. .X .. X.', 'X. .X .x x.'), 0.5),
    at(P(2, 'xx xx xx xx', 'xx xx xx Xx'), 0.72),
  ],
  popBallad: [
    P(2, 'O1 23 .2 32', '12 34 32 .2'),
    P(2, 'o. 32 o. 32', 'o. 32 o. 34'),
    P(2, 'O. .. O. ..', 'O. .. 23 42'),
    P(2, 'O. 23 4. 32', 'O. 23 .4 3.'),
    P(2, 'O. .3 .. .4', 'O. .3 .4 32'),
    at(P(2, 'O1 23 43 23', 'O1 23 43 2x'), 0.4),
    at(P(2, 'o. x. o. x.', 'o. x. o. .O'), 0.55),
    at(P(2, 'o. xx o. x.', 'o. xx .o xx'), 0.6),
  ],
  rock128: [
    P(3, '1.3 .4. 3.2 ...', '1.2 .3. 4.3 ..2'),
    P(3, '123 432 123 432', '123 432 1.3 4.3'),
    P(3, 'O.. ..x O.. ..x', 'O.. ..x O.. .xx'),
    P(3, 'O.. 234 O.. 432', 'O.. 234 3.4 ..x'),
    at(P(3, 'oxx oxx oxx oxx', 'oxx oxx oxx Xxx'), 0.55),
    at(P(3, 'X.x x.x X.x x.x', 'X.x x.x X.x .xx'), 0.6),
  ],
  afro: [
    P(3, 'x.. ..x .x. ..o', '... x.x ..x .o.'),
    P(3, 'O.. ... ..x .o.', '... ..x .O. ...'),
    P(3, '.x. ..o ... x.x', '..x .o. ... ..x'),
    P(3, 'O.. ..x ... .o.', 'x.. ..x .o. ...'),
    at(P(3, 'x.x ..x x.. .x.', 'x.x ..x .x. x..'), 0.5),
    at(P(3, 'X.x .x. x.x .x.', 'X.x .x. x.. x.x'), 0.62),
  ],
  reggae: [
    P(4, '..X. ..X. ..X. ..X.', '..X. ..X. ..X. ..Xx'),
    P(4, '.ixi .ixi .ixi .ixi', '.ixi .ixi .ixi .iXi'),
    P(4, '..X. .iXi ..X. .iXi', '..X. .iXi ..X. xiXi'),
    at(P(4, '..Xx ..X. ..Xx ..X.', '..Xx ..X. ..X. x.Xx'), 0.5),
  ],
  country: [
    P(4, 'b... x.x. b... x.x.', 'b... x.x. b... x.xx'),
    P(4, 'b... x... b.x. x.x.', 'b... x.x. b.x. x.x.'),
    P(4, 'b.3. 1.4. b.3. 1.4.', 'b.4. 1.3. b.3. 1.4.'),
    P(4, 'b... x... b... x.x.', 'b... x... b... x...'),
    at(P(4, 'b.x. x.xx b.x. x.x.', 'b.x. x.xx b.xx x.x.'), 0.55),
  ],
  bluegrass: [
    P(2, 'b. xx b. xx', 'b. xx b. xx'),
    P(2, 'b. x. b. xx', 'b. xx b. x.'),
    P(2, 'b. xx b. xx', 'b. xx bx xx'),
    at(P(2, 'bx xx b. xx', 'b. xx bx Xx'), 0.6),
  ],
  gypsy: [
    P(2, 'o. Xg o. Xg', 'o. Xg o. X.'),
    P(2, 'o. X. o. Xg', 'o. X. o. X.'),
    P(2, 'og X. og X.', 'o. Xg o. Xg'),
    at(P(2, 'og Xg og Xg', 'og Xg ox Xg'), 0.55),
  ],
  tango: [
    P(2, 'X. x. X. x.', 'X. x. X. xx'),
    P(2, 'X. .x x. x.', 'X. x. X. xx'),
    P(2, 'xX .. x. x.', 'X. x. X. x.'),
    P(2, 'X. .X .. X.', 'X. x. X. x.'),
    P(2, 'X. x. X. x.', 'xX .x X. x.'),
    at(P(2, 'O. .. X. x.', 'xX .. X. x.'), 0, 0.6),
    at(P(2, 'xX .x xX .x', 'X. x. X. xx'), 0.55),
  ],
  slowBlues: [
    P(3, '... x.. ... x..', '... x.. ... x.x'),
    P(3, 'O.. ... ... x.x', 'O.. ... x.x ...'),
    P(3, '..x o.. ... ...', '..x o.. ... x.x'),
    P(3, 'o.. ..x o.. ...', '... ..x o.. ...'),
    at(P(3, 'xxx Xxx xxx Xxx', 'xxx Xxx x.. ...'), 0.55),
    at(P(3, 'O.. ... O.. ...', 'O.. ... ... 432'), 0, 0.55),
  ],
  chicago: [
    P(3, 'x.. ..o ... ...', 'x.. ..o ... x..'),
    P(3, '... x.. ... x..', '... x.. ... x.x'),
    P(3, '..x ... ..x ...', '..x ... ..x x..'),
    P(3, '... ..x o.. ...', '... ..x o.. x..'),
    at(P(3, 'x.x ..x ..x ...', 'x.x ..x o.. ...'), 0.45),
    at(P(3, 'X.. x.x ..x x..', 'X.. x.x ..x ..x'), 0.6),
  ],
  // the off-beat chop, against the drummer's shuffle
  texas: [
    P(3, '..x ..x ..x ..x', '..x ..x ..x ..x'),
    P(3, '..x ..x ..x ..x', '..x ..x o.. ...'),
    P(3, 'X.. ..x ... ..x', 'X.. ..x ..x ..x'),
    at(P(3, '..X ..X ..X ..X', '..X ..X X.x ..X'), 0.5),
    at(P(3, 'X.x ..X ..x X..', '..x ..X ..x X.x'), 0.6),
  ],
  gospel: [
    P(3, 'o.. ..x o.. ...', 'o.. ..x o.. x.x'),
    P(3, 'x.. x.x ..x x..', 'x.. x.x o.. ...'),
    P(3, 'O.. ... ..x x..', 'O.. ..x o.. x..'),
    at(P(3, 'X.x ..x X.x ..x', 'X.x ..x o.. xxx'), 0.5),
    at(P(3, 'X.. xxx X.. x.x', 'X.. x.x .x. X..'), 0.6),
  ],
  songo: [
    P(2, 'h. ih .i h.', '.h .i .h .i'),
    P(2, 'x. .x .x .o', '.x .x .. .o'),
    P(2, 'x. xx .x .x', '.x .x .x .o'),
    at(P(2, 'H. ij .h i.', '.h .j ih .i'), 0.45),
    at(P(2, 'X. .x xx .x', '.x .X .x x.'), 0.6),
  ],
  timba: [
    P(2, 'h. ih .i hi', '.h .i jh .i'),
    P(2, 'h. ij .h i.', '.h ih .j .h'),
    P(2, 'H. ih ih .i', '.h .i .h ih'),
    at(P(2, 'X. .X .x xX', '.x .X .x .X'), 0.5),
    at(P(2, 'X. xx .X .x', '.X .x xx .X'), 0.62),
  ],
  partido: [
    P(2, 'x. .x .x ..', '.x .. x. x.'),
    P(2, 'x. .x .x ..', '.x .. x. xx'),
    P(2, 'b. .x .x ..', '.x .. b. x.'),
    at(P(2, 'X. .x .x .x', '.x .. X. x.'), 0.5),
  ],
  baiao: [
    P(2, 'b. .x .. x.', 'b. .x .. x.'),
    P(2, 'x. .x .. x.', 'x. .x .x x.'),
    P(2, 'b. x. .x x.', 'b. .x .x x.'),
    at(P(2, 'X. xX .x x.', 'X. .X .x x.'), 0.5),
  ],
  maracatu: [
    P(2, 'O. .. .x x.', '.x .. .o ..'),
    P(2, 'x. .x x. x.', '.x .. .x ..'),
    P(2, '.x .. x. x.', '.x .. x. x.'),
    at(P(2, 'X. xx x. x.', 'xX .. xX ..'), 0.5),
  ],
  // the guitar's; a piano takes its bossa from the recordings
  bossa: [
    P(2, 'x. .x .. x.', '.. x. .x ..'),
    P(2, 'x. x. .x .x', '.. x. .x .x'),
    P(2, 'x. .x .x .x', '.x .x x. .x'),
    P(2, '.x .x x. .x', '.x x. .x .x'),
    P(2, 'x. xx .x .x', 'x. .x .x x.'),
    at(P(2, 'o. .. .o ..', '.. o. .. .o'), 0, 0.55),
    at(P(2, 'xx .x x. xx', '.x .x xx .x'), 0.6),
  ],
}
/**
 * A bossa guitar that keeps still: the bossa clave, the same two bars from the first chorus to the
 * last, over a thumb on one and three. The drummer's cross-stick plays it too.
 */
const STEADY = P(2, 'o. .o .. o.', '.. o. .o ..')
/** does the guitar keep to STEADY here? */
const steadyIn = (s: PlaySettings, guitar: boolean, g: Groove) => guitar && g === 'bossa' && s.bossaGuitar !== 'free'
/** figures that carry the style: a stroke moved to another part of the beat would break them */
const FIXED = new Set<Groove>(['chicago', 'texas', 'gospel', 'partido', 'baiao', 'maracatu'])
const SIX: Partial<Record<Groove, Pattern[]>> = {
  waltz: [P(2, 'x. .x ..'), P(2, '.. x. x.')],
}

/** the same bars with a weak stroke or two left out, moved or added: how a player keeps a part alive without changing it */
export function vary(p: Pattern, r: Rand, energy: number): Pattern {
  const g = p.grid
  const bars = (p.bars.length === 1 ? [p.bars[0], p.bars[0]] : p.bars).map((bar) => {
    const c = [...bar]
    for (let i = 0; i < c.length; i++) {
      const weak = i % g !== 0
      if (c[i] === 'x' && weak) {
        const x = r()
        if (x < 0.14) c[i] = '.'
        else if (x < 0.26 && i + 1 < c.length && c[i + 1] === '.' && (c[i + 2] ?? '.') === '.') (c[i] = '.', c[i + 1] = 'x')
        else if (x < 0.34 && c[i - 1] === '.' && (c[i - 2] ?? '.') === '.' && (i - 1) % g !== 0) (c[i] = '.', c[i - 1] = 'x')
      } else if (c[i] === '.' && weak && g !== 3 && (c[i - 1] ?? '.') === '.' && (c[i + 1] ?? '.') === '.' && r() < 0.05 + 0.08 * energy) c[i] = 'x'
      else if ('1234'.includes(c[i]) && r() < 0.16) c[i] = '1234'[Math.floor(r() * 4)]
    }
    return c.join('')
  })
  return { ...p, bars }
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

interface Phrase { text: string; hits: number; downs: number }
const library = new Map<string, Phrase[]>()
for (const [k, l] of Object.entries(COMPING)) {
  const bar = l[0].length / 4
  library.set(k, l.map((text) => ({ text, hits: text.replace(/\./g, '').length, downs: [0, 1, 2, 3].filter((i) => text[i * bar] !== '.').length })))
}

/** hits in four bars at normal density and middling energy, as in the recordings */
const DENSITY: Record<string, number> = { medium: 7.2, mediumup: 6.4, up: 3.8, ballad: 8, waltz: 5.2, bossa: 7.2 }
/** how long short, medium and held hits last, in beats */
const LENGTH: Record<string, [number, number, number]> = { ballad: [0.8, 1.5, 3.8], up: [0.5, 1, 3.6], default: [0.4, 0.9, 3.6] }

/** how many of these chord changes a phrase passes by without a hit near them */
function missed(text: string, changes: number[]): number {
  let n = 0
  for (let k = 0; k < changes.length; k++) {
    const c = changes[k]
    const until = Math.min(changes[k + 1] ?? Infinity, c + 6)
    let met = false
    for (let i = Math.max(0, c - 1); i < until - 1 && i < text.length; i++) if (text[i] !== '.') met = true
    if (!met) n++
  }
  return n
}

export function rhythm(t: Timeline, s: PlaySettings, r: Rand, guitar: boolean, closing: Span | null): Hit[] {
  const { units, spans } = t
  const hits: Hit[] = []
  const recent: string[] = []
  let text = ''
  let fam = ''
  let theme: Pattern[] = []
  let themeFor = ''
  let count = 0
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
  for (let ui = 0; ui < units.length; ui++) {
    const u = units[ui]
    const b = u.bar
    if (b.trade || s.comping === 'long' || (closing && u.p >= closing.p)) continue
    // four bars breathe: a little more towards their third, less at the end
    const vel = soft(b) + 0.025 * Math.sin(((b.pos % 4) + 0.5) * 0.9)
    const family = guitar && b.groove === 'bossa' ? undefined : FAMILY[b.groove]?.(bpmOf(b))
    if (family) {
      const three = u.n === 3
      const name = three ? 'waltz' : family === 'waltz' ? 'mediumup' : family
      const S = three ? 6 : 8
      // bars of two beats share the bars of a phrase in pairs
      const step = u.n === 2 ? 0.5 : 1
      if (!text || fam !== name || pos >= 4 || (b.pos % (b.n === 2 ? 8 : 4) === 0 && u.at === 0)) {
        const density = s.comping === 'sparse' ? 0.6 : s.comping === 'busy' ? 1.45 : 1
        const want = DENSITY[name] * density * (0.74 + 0.52 * b.energy)
        const changes: number[] = []
        const end = u.p + (S / 2) * 4
        for (let k = spanAt(spans, u.p, hint); k < spans.length && spans[k].p < end; k++) if (spans[k].p >= u.p - 1e-6 && spans[k].root >= 0) changes.push(Math.round((spans[k].p - u.p) * 2))
        const old = fam === name ? text : ''
        // more chords to get through take a few more hits
        const target = want + 0.3 * Math.max(0, changes.length - 4)
        const choice = weighted(r, library.get(name)!, (x) => Math.exp(-((x.hits - target) ** 2) / 16 - 0.35 * missed(x.text, changes) - 0.3 * x.downs) * (recent.includes(x.text) ? 0.03 : 1) + 1e-9).text
        // answer the last four bars with the same opening now and then, so the comping has a thread
        const thread = old && b.pos % 8 === 4 && b.n !== 2 && r() < 0.32
        text = thread ? old.slice(0, 2 * S) + choice.slice(2 * S) : choice
        recent.push(choice)
        if (recent.length > 14) recent.shift()
        fam = name
        pos = 0
      }
      const bar = text.slice(pos * S, pos * S + S).padEnd(S, '.')
      pos += step
      const [short, medium, held] = LENGTH[name] ?? LENGTH.default
      for (let i = 0; i < u.n * 2; i++) {
        const c = bar[i]
        if (c === '.' || c === undefined) continue
        const k = c.toLowerCase()
        const accent = c !== k
        place(u, i / 2, 'chord', k === 'a' ? short : k === 'b' ? medium : held, accent, false, vel + (accent ? 0.09 : 0) + (i % 2 ? 0.015 : 0) - (k === 'a' && !accent ? 0.015 : 0))
      }
      // ballads: a voice or two of the chord ringing on where nothing else is played
      if (name === 'ballad' && u.n >= 2 && s.comping !== 'sparse') {
        for (let i = 1; i < u.n * 2; i++) {
          if ('.'.includes(bar[i] ?? '.') && '.'.includes(bar[i - 1] ?? '.') === false && r() < (i % 2 ? 0.1 : 0.25) * (s.comping === 'busy' ? 1.6 : 1)) place(u, i / 2, r() < 0.4 ? 'i' : r() < 0.6 ? '4' : '3', 1.4, false, false, vel * 0.8)
        }
      }
      continue
    }
    const still = steadyIn(s, guitar, b.groove)
    const list = still ? [STEADY] : (u.n === 3 && SIX[b.groove]) || PATTERNS[b.groove]!
    const start = b.pos === 0 && u.at === 0
    if (!theme.length || themeFor !== b.groove || start) {
      const fits = list.filter((x) => b.energy >= (x.min ?? 0) && b.energy <= (x.max ?? 1))
      const from = fits.length ? fits : list
      const last = theme[0]
      const main = weighted(r, from, (x) => (x.w ?? 1) * (x === last ? 0.35 : 1))
      const other = weighted(r, from, (x) => (x.w ?? 1) * (x === main ? 0.15 : 1))
      // theme, variation, theme, answer: two bars each
      theme = still ? [main, main, main, main] : FIXED.has(b.groove) ? [main, main, main, other] : [main, vary(main, r, b.energy), r() < 0.5 ? main : vary(main, r, b.energy), r() < 0.6 ? vary(other, r, b.energy) : vary(main, r, b.energy + 0.4)]
      themeFor = b.groove
      count = 0
    }
    const pattern = theme[(count >> 1) % 4]
    const row = pattern.bars[(Math.floor(count) % 2) % pattern.bars.length]
    // the second half of a pattern on every other bar of two beats
    const shift = (count % 1) * 4 * pattern.grid
    count += u.n === 2 ? 0.5 : 1
    const g = pattern.grid
    for (let i = 0; i < u.n * g; i++) {
      const c = row[(i + shift) % row.length]
      if (!c || c === '.') continue
      const x = i / g
      const low = c.toLowerCase()
      const accent = c === 'X' || c === 'H' || (c === 'O' && b.energy > 0.6)
      if (!still && s.comping === 'sparse' && x % 1 > 0.01 && !accent && low !== 'o' && !'1234b'.includes(c) && r() < 0.45) continue
      if ('1234hjigb'.includes(low)) place(u, x, low as Kind, low === 'b' ? 0.9 : low === 'g' ? 0.1 : '1234'.includes(low) ? 1.8 : 0.42, accent, g === 3, vel * (low === 'g' ? 0.6 : low === 'b' ? 0.95 : low === 'i' ? 0.82 : 0.92) + (accent ? 0.06 : 0))
      else place(u, x, 'chord', c === 'O' ? 8 : low === 'o' ? (g === 4 ? 0.7 : 0.8) : b.groove === 'reggae' ? 0.3 : b.groove === 'bossa' ? 0.55 : g === 4 ? 0.22 : 0.34, accent, g === 3, vel + (accent ? 0.1 : 0) + (low === 'x' && !accent ? -0.02 : 0) + (x % 1 ? bell(r) * 0.02 : 0))
    }
    if (b.groove === 'bossa') for (let i = 0; i < u.n; i += 2) place(u, i, 'b', 1.7, false, false, vel * 0.8)
    // busy adds a light answer in a gap
    if (!still && s.comping === 'busy' && r() < 0.5) place(u, u.n - 0.5, 'chord', 0.3, false, false, vel - 0.04)
  }

  // a chord nobody played yet: most of them still have to be heard, but not always on the beat
  const heard = new Set(hits.map((h) => h.span))
  const taken = hits.filter((h) => h.kind === 'chord').map((h) => h.p).sort((a, b) => a - b)
  const free = (p: number) => !taken.some((x) => Math.abs(x - p) < 0.6)
  const chance = s.comping === 'sparse' ? 0.5 : 0.4
  let ui = 0
  spans.forEach((c, i) => {
    if (heard.has(i) || c.root < 0 || (closing && c.p >= closing.p)) return
    while (ui + 1 < units.length && units[ui + 1].p <= c.p + 1e-6) ui++
    const b = units[ui].bar
    if (b.trade) return
    if (steadyIn(s, guitar, b.groove) && s.comping !== 'long') return void hits.push({ p: c.p, len: Math.min(0.8, c.len), vel: soft(b), kind: 'chord', bar: b, span: i, push: false })
    if (s.comping === 'long') return void hits.push({ p: c.p, len: 64, vel: soft(b), kind: 'chord', bar: b, span: i, push: false })
    // a rest is part of comping, a silence is not: nobody waits much over a bar and a half, or five seconds
    let [before, behind] = [-Infinity, Infinity]
    for (const x of taken) if (x < c.p) before = Math.max(before, x)
    else behind = Math.min(behind, x)
    const long = Math.min(behind, c.p + 8) - Math.max(before, c.p - 8) > Math.min(7, bpmOf(b) / 12)
    if (c.len < 0.9 || (!long && r() > (c.len < 2.1 && s.comping !== 'sparse' ? chance + 0.2 : chance))) return
    const family = guitar && b.groove === 'bossa' ? undefined : FAMILY[b.groove]?.(bpmOf(b))
    const table = family ? ARRIVE[units[ui].n === 3 ? 'waltz' : family === 'waltz' ? 'mediumup' : family] : null
    const spots = table ? table.slice(0, 9).map((w, k) => ({ w: k === 1 ? w * 0.45 : w, p: c.p + (k - 1) / 2 })).filter((x) => x.w > 0 && x.p >= 0.5 && x.p < c.p + c.len - 0.4 && free(x.p)) : []
    const p = spots.length ? weighted(r, spots, (x) => x.w).p : c.p
    const early = p < c.p - 1e-6
    const bar = early && units[ui - 1] && units[ui].p === c.p ? units[ui - 1].bar : b
    if (bar.trade) return
    taken.push(p)
    hits.push({ p, len: Math.min(family === 'ballad' ? 2.4 : 1.2, c.len), vel: soft(b), kind: 'chord', bar, span: i, push: early })
  })
  // nor does one chord hang in the air for long, however many bars it is written for
  if (s.comping !== 'long') {
    const played = hits.map((h) => h.p).sort((a, b) => a - b)
    let at = 0
    let last = -Infinity
    for (const u of units) {
      while (at < played.length && played[at] <= u.p + 1) last = played[at++]
      const b = u.bar
      hint = spanAt(spans, u.p, hint)
      if (b.trade || spans[hint].root < 0 || (closing && u.p >= closing.p)) last = u.p
      else if (u.p - last > Math.max(4, Math.min(9, bpmOf(b) / 10)) * (s.comping === 'sparse' ? 1.5 : 1)) hits.push({ p: (last = u.p), len: 3.6, vel: soft(b), kind: 'chord', bar: b, span: hint, push: false })
    }
  }
  // long notes carry on over the bars the drums do not take
  hits.sort((a, b) => a.p - b.p || (a.kind === 'b' ? -1 : 1))
  // two hits almost together: keep the first
  const clean: Hit[] = []
  for (const h of hits) {
    const q = clean[clean.length - 1]
    if (q && h.p - q.p < 0.12 && (h.kind === 'chord') === (q.kind === 'chord')) continue
    // keys do not chatter: only a strumming hand plays chords a sixteenth apart
    if (q && !guitar && h.kind === 'chord' && q.kind === 'chord' && h.p - q.p < 0.3 && h.bar.groove !== 'reggae') continue
    clean.push(h)
  }
  if (closing) clean.push({ p: closing.p, len: 4, vel: 0.5, kind: 'chord', bar: t.bars[t.bars.length - 1], span: spans.length, push: false, roll: 0.022 })
  return clean
}

// ---------- voicings ----------

export interface HandRange { lo: number; hi: number; low: number; top: number; max: number }
const RANGES: Record<string, HandRange> = {
  piano: { lo: 48, hi: 82, low: 54, top: 69, max: 5 },
  epiano: { lo: 48, hi: 79, low: 54, top: 68, max: 5 },
  organ: { lo: 50, hi: 77, low: 55, top: 68, max: 4 },
  vibes: { lo: 53, hi: 81, low: 57, top: 70, max: 4 },
  strings: { lo: 50, hi: 81, low: 55, top: 70, max: 4 },
  guitar: { lo: 45, hi: 74, low: 52, top: 66, max: 4 },
  // full chords low on the neck: the pump of a swing guitarist
  pump: { lo: 40, hi: 67, low: 45, top: 61, max: 4 },
}

const gripCache = new Map<string, { notes: number[]; cost: number }[]>()
/** every place on the instrument a chord's voicings can go, with what speaks against each */
function grips(c: Span, inst: string, range: HandRange, hands: Hands, rich: boolean) {
  const key = `${inst}/${range.top}/${c.root}/${c.q}/${rich}`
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
      if (lo < 52 && range !== RANGES.pump) cost += (sh.notes[0] === 0 ? 0.9 : 0) + (notes[1] - lo < 5 ? 0.7 : 0)
      if (range === RANGES.pump) cost += (sh.notes[0] === 0 ? 0 : sh.notes[0] === 7 ? 0.5 : 1.1) + (notes[1] - lo < 5 ? 1 : 0)
      list.push({ notes, cost })
    }
  }
  if (gripCache.size > 1500) gripCache.clear()
  gripCache.set(key, list)
  return list
}

/** the open or barre chord for a symbol */
function songbook(c: Span) {
  const t = c.h.tones
  const colour = t.tensions.find((x) => ![1, 3, 6, 8].includes(x))
  const tones = [0, t.third ?? t.sus ?? 7, t.fifth, ...(t.seventh !== null ? [t.seventh] : colour !== undefined ? [colour] : [])]
  return strumForm(c.root, [...new Set(tones)])
}

/** the thumb's lowest note for a pitch class, on the low strings */
const thumbNote = (pc: number) => 40 + ((pc - 4 + 12) % 12)
/** what speaks against a grip when the thumb has to hold the root under it */
function reach(notes: number[], root: number): number {
  const bass = thumbNote(root)
  const on = strings(notes)
  if (bass >= notes[0] || !on) return 4
  const string = stringFor(bass, on[0])
  if (string >= on[0]) return 4
  const frets = [bass - STRINGS[string], ...notes.map((n, i) => n - STRINGS[on[i]])].filter((f) => f > 0)
  return frets.length ? Math.max(0, Math.max(...frets) - Math.min(...frets) - 3) * 1.5 : 0
}

const CANDS = 16
/** how closely the top notes keep to the line drawn for them */
const FOLLOW = 1.7
/** pick a voicing for every hit so the top line sings and the hands move little */
export function voice(hits: Hit[], spans: Span[], inst: string, rich: boolean, r: Rand, guitar?: Guitar, still = false): number[][] {
  // strummed: the shapes a songbook gives
  if (guitar === 'steel') return hits.map((h) => songbook(spans[h.span]).notes)
  const range = inst === 'guitar' && hits.some((h) => h.bar.groove === 'gypsy') ? RANGES.pump : RANGES[inst] ?? RANGES.piano
  const hands: Hands = inst === 'guitar' ? 'guitar' : 'piano'
  // one choice per run of hits that share a chord and follow each other closely in a pattern
  const steps: { span: number; p: number; from: number; to: number; energy: number; still: boolean }[] = []
  hits.forEach((h, i) => {
    const q = steps[steps.length - 1]
    const same = still && h.bar.groove === 'bossa'
    const learned = !!FAMILY[h.bar.groove]
    const steady = q && q.span === h.span && (same || !learned ? h.p - q.p < 3.99 : h.p - q.p < 0.6)
    if (steady) q.to = i
    else steps.push({ span: h.span, p: h.p, from: i, to: i, energy: h.bar.energy, still: same })
  })
  interface Node { notes: number[]; cost: number; prev: number }
  // The line the top notes should follow: steps drawn from what pianists play, kept in a comfortable
  // range. Searching for the likeliest step every time would never leave the note it is on.
  const line: number[] = []
  let at0 = range.top + bell(r) * 3
  for (const [k, st] of steps.entries()) {
    // the hand stays in one place on the neck, and a chord is the same grip every time
    if (st.still) {
      line.push((at0 = range.top - 2))
      continue
    }
    const mid = range.top + (st.energy - 0.5) * 9
    if (k) {
      const same = steps[k - 1].span === st.span
      const step = weighted(r, TOP_STEPS.map((_, i) => i - 9), (d) => (TOP_STEPS[d + 9] + 4) * (d === 0 ? (same ? 0.3 : 0.2) : 1) * Math.exp(-((at0 + d - mid) ** 2) / 85))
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
      const cost = x.cost + Math.min(7, Math.abs(x.notes[x.notes.length - 1] - top) * (st.still ? 0.35 : FOLLOW)) + (st.still ? reach(x.notes, c.bass) : r() * 0.7)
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
        let c2 = q.cost + near * Math.max(0, Math.abs(d) - 7) * 0.3
        let move = 0
        for (const n of x.notes) {
          let m = 99
          for (const o of q.notes) m = Math.min(m, Math.abs(n - o))
          move += m
        }
        c2 += (near * move * 0.36) / x.notes.length * 2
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
  if (still) {
    // the grip this chord gets most often is its grip
    const name = (h: Hit) => `${spans[h.span].root}/${spans[h.span].bass}/${spans[h.span].q}`
    const count = new Map<string, Map<string, number>>()
    const mine = (i: number) => hits[i].bar.groove === 'bossa'
    out.forEach((n, i) => {
      if (!mine(i)) return
      const of = count.get(name(hits[i])) ?? new Map<string, number>()
      count.set(name(hits[i]), of.set(n.join(), (of.get(n.join()) ?? 0) + 1))
    })
    out.forEach((_, i) => {
      if (mine(i)) out[i] = [...count.get(name(hits[i]))!].reduce((a, b) => (b[1] > a[1] ? b : a))[0].split(',').map(Number)
    })
  }
  return out
}

// the pedal is down in these: chords and broken chords ring over each other until the harmony moves
const PEDAL = new Set<Groove>(['ballad', 'balladSwing', 'popBallad', 'bolero', 'even8', 'smooth', 'rnb', 'rock128'])

/** turn hits and voicings into notes */
export function playChords(hits: Hit[], spans: Span[], voicings: number[][], inst: string, r: Rand, guitar?: Guitar, still = false): ChordNote[] {
  const out: ChordNote[] = []
  const chordEnd = (h: Hit) => spans[h.span] ? spans[h.span].p + spans[h.span].len : h.p + h.len
  let thumb = 0
  hits.forEach((h, i) => {
    const notes = voicings[i]
    if (!notes?.length) return
    const c = spans[h.span]
    const g = h.bar.groove
    const after = hits.slice(i + 1, i + 9).filter((x) => (x.kind === 'chord' || 'hi'.includes(x.kind)) && x.p > h.p + 0.01)
    const next = after[0]
    const strummed = guitar === 'steel'
    let len = h.len
    const pedal = (inst === 'piano' || inst === 'epiano') && PEDAL.has(g)
    if (strummed) len = Math.min(h.kind === 'b' ? 2 : 4, (next ? next.p : Infinity) - h.p)
    else if (pedal && h.len > 0.7) len = Math.min(Math.max(h.len, 2.5), (after[1]?.p ?? Infinity) - h.p)
    else if (h.kind === 'chord' || h.kind === 'h' || h.kind === 'i') len = Math.min(len, (next ? next.p : Infinity) - h.p - 0.04)
    len = Math.max(0.1, Math.min(len, chordEnd(h) - h.p + (h.kind === 'chord' && h.len > 0.8 ? 0 : 0.05)))
    const v = h.vel + bell(r) * 0.035
    const add = (midi: number, vel: number, delay: number, l = len, touch: Touch = {}) => out.push({ p: h.p, len: l, midi, vel: Math.max(0.12, Math.min(0.9, vel)), bar: h.bar, raw: h.raw, delay, ...(guitar && { guitar }), ...touch })
    const on = guitar ? (strummed ? songbook(c).strings : strings(notes)) ?? notes.map((m, k) => stringFor(m, 6 - notes.length + k + 1)) : null
    if (h.kind === 'b') {
      // the thumb: root, then fifth
      const first = Math.abs(h.p - c.p) < 0.6 || c.slash
      const pc = first || thumb % 2 === 0 ? c.bass : (c.root + c.h.tones.fifth) % 12
      thumb = first ? 1 : thumb + 1
      let m = thumbNote(pc)
      // where the fifth is out of reach a steady thumb plays the root again
      if (still && g === 'bossa' && m >= notes[0] && m - 12 < 40) m = thumbNote(c.bass)
      if (strummed) {
        // the shape's own bass note, and the fifth beside it on the low strings
        const home = notes.find((x) => x % 12 === c.bass) ?? m
        const up = home + ((pc - home + 1200) % 12)
        m = up === home ? home : up > 52 && up - 12 >= 40 ? up - 12 : up
        return add(m, v, 0, len, { string: m === notes[0] ? on![0] : stringFor(m, 3), stroke: 1 })
      }
      if (m >= notes[0]) m -= 12
      if (m >= 40) add(m, v, 0, len, on ? { string: stringFor(m, Math.max(1, on[0])), stroke: 1 } : {})
      return
    }
    if ('1234'.includes(h.kind)) {
      const k = Math.min(notes.length - 1, Number(h.kind) - 1 + Math.max(0, notes.length - 4))
      add(notes[k], v * 0.92, 0, len, on ? { string: on[k], stroke: on[k] < 3 ? 1 : 2 } : {})
      return
    }
    const top = notes[notes.length - 1]
    if (h.kind === 'h' || h.kind === 'j') {
      const m = h.kind === 'h' ? top : notes[Math.max(0, notes.length - 2)]
      add(m, v, 0, len, on ? { string: on[h.kind === 'h' ? on.length - 1 : Math.max(0, on.length - 2)] } : {})
      if (inst !== 'guitar' && m - 12 >= 46) add(m - 12, v * 0.9, 0.004)
      return
    }
    if (h.kind === 'g') {
      if (guitar) add(notes[0], v, 0, 0.1, { scratch: true, string: on![0] })
      return
    }
    const eighth = Math.abs((h.p % 1) - 0.5) < 0.01
    const between = Math.abs((h.p % 0.5) - 0.25) < 0.01
    const up = !!guitar && (between || (eighth && !['country', 'soul', 'funk', 'rnb', 'smooth', 'disco', 'reggae'].includes(g)))
    if (strummed) {
      // down strokes catch the strings above the thumb's, hard ones all of them; up strokes the thin ones
      const from = up ? Math.max(0, notes.length - 3) : h.accent || !(g === 'country' || g === 'bluegrass') ? 0 : Math.max(0, notes.length - 4)
      const n = notes.length - from
      for (let k = 0; k < n; k++) {
        const j = up ? notes.length - 1 - k : from + k
        add(notes[j], v * (up ? 0.84 : 0.92) * (1 - 0.03 * k), k * (up ? 0.007 : h.accent ? 0.008 : 0.011), len, { string: on![j], stroke: h.accent && !up ? 3 : 2 })
      }
      return
    }
    const play = h.kind === 'i' ? notes.slice(0, -1).slice(-2) : notes
    const base = h.kind === 'i' ? notes.length - 1 - play.length : 0
    const held = len > 1.4
    // fingers pluck together, a pick crosses the strings
    const strum = guitar === 'nylon' ? 0.003 : guitar ? (h.accent ? 0.007 : 0.01) : h.roll ?? (held && (g === 'ballad' || g === 'balladSwing' || g === 'popBallad') ? 0.014 : 0)
    play.forEach((m, j) => {
      const order = up && guitar !== 'nylon' ? play.length - 1 - j : j
      // the melody finger is a little heavier than the inner ones
      const w = j === play.length - 1 ? 1.07 : j === 0 ? 0.95 : 0.85
      add(m, v * w, order * strum + (strum ? 0 : r() * 0.007), len, on ? { string: on[base + j], stroke: h.accent ? 3 : 2 } : {})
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
