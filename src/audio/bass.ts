// The bass player. Swing walks (lines.ts); outside swing a groove is a part, not a bar picked at
// random: a two-bar riff holds for a section and turns itself into the next phrase at its end.
import { bpmOf, weighted, type Rand } from './feel'
import { figure, playBass as play, type BassNote, type Fig, type Job } from './lines'
import { spanAt, type Groove, type Span, type Timeline } from './form'

export type { BassNote }

/**
 * Two bars, `grid` steps a beat. r root, f fifth, o octave, t another chord tone, s the same note
 * again and softer, l a step into the next chord, n the next chord's root early; capitals lean in,
 * `-` stops the note before, dots let it ring.
 */
interface Riff { grid: 2 | 3 | 4; bars: [string, string]; min: number; max: number }
const R = (grid: 2 | 3 | 4, a: string, b = a, min = 0, max = 1): Riff => ({ grid, bars: [a.replace(/ /g, ''), b.replace(/ /g, '')], min, max })

const RIFFS: Partial<Record<Groove, Riff[]>> = {
  funk: [
    R(4, 'R-.o ..r- .sf- .tl-', 'R-.o ..r- ..f- ..l-'),
    R(4, 'R..- .sor ...f t-.l', 'R..- .sor .... t-.l'),
    R(4, 'R-s- ...t r-.o ..l-', 'R-s- ...t r-.- .sl-'),
    R(4, 'R... -... ..so .tfl', 'R... -... ..s- r-l-'),
    R(4, 'Rs.r -.t- ..r- fo.-', 'Rs.r -.t- ..r- ..l-'),
    R(4, 'R-.. .fo- ...s t-r-', 'R-.. .fo- .... f-l-'),
    R(4, 'R... ..-. r... ..l-', 'R... .... ..f. t.l-', 0, 0.55),
  ],
  soul: [
    R(4, 'R..s ..t. r..s t.l.', 'R..s ..t. f... t.l.'),
    R(4, 'R... ..-s r.f. -.l.', 'R... ..-s r.f. t.l.'),
    R(4, 'R.s- ..o. ..f. t.l.', 'R.s- ..o. -.r. ..l.'),
    R(4, 'R... r.f. o.f. t.l.', 'R... r.f. o... f.l.'),
    R(4, 'R..r ..f. ..t. r.l.', 'R..r ..f. .... t.l.'),
    R(4, 'R... .... r..s ..l.', 'R... .... f... t.l.', 0, 0.5),
  ],
  rnb: [
    R(4, 'R... ..-s r... ..f.', 'R... ..-s r... ..l.'),
    R(4, 'R..s .... ..f. ..l.', 'R..s .... ..f. t.l.'),
    R(4, 'R... .... ..o. t.l.', 'R... .... ..f. ..l.'),
    R(4, 'R... ...r ..f. ....', 'R... ...r ..t. ..l.'),
    R(4, 'R... .... .... ..l.', 'R... .... ..f. ..l.', 0, 0.55),
  ],
  smooth: [
    R(4, 'R... ..-s r... ..f.', 'R... ..-s r... t.l.'),
    R(4, 'R... ..f. .... o...', 'R... ..f. .... ..l.'),
    R(4, 'R..s .... f... ..l.', 'R..s .... f... t.l.'),
    R(4, 'R... .... ..f. ..l.', 'R... .... .... ..l.', 0, 0.6),
  ],
  disco: [
    R(2, 'Ro ro ro ro', 'Ro ro ro rl'),
    R(2, 'Rs ro rs ro', 'Rs ro to fl'),
    R(4, 'R-.o -.o- r-.o -.o-', 'R-.o -.o- f-.t -.l-'),
    R(4, 'R-r- o-r- .-ro -.f-', 'R-r- o-r- .-ro -.l-', 0.5),
  ],
  rock: [
    R(2, 'R. .s r. .f', 'R. .s r. .l', 0, 0.62),
    R(2, 'R. .s .s f.', 'R. .s .s fl', 0, 0.62),
    R(2, 'R. .. r. .l', 'R. .. rs .l', 0, 0.55),
    R(2, 'Rs rs rs rs', 'Rs rs rs rl', 0.5),
    R(2, 'Rs ss rs fl', 'Rs ss rs ol', 0.55),
    R(2, 'R. sr .s rs', 'R. sr .s rl', 0.5),
  ],
  popBallad: [
    R(2, 'R. .s r. ..', 'R. .s r. .l'),
    R(2, 'R. .. .f .l', 'R. .. .f ..'),
    R(2, 'R. .. r. .l', 'R. .s f. .l'),
    R(2, 'R. .f o. f.', 'R. .f t. .l', 0.5),
    R(2, 'R. .s r. ss', 'R. .s r. sl', 0.55),
  ],
  rock128: [
    R(3, 'R.. ..s r.. ..f', 'R.. ..s r.. ..l'),
    R(3, 'R.. ... f.. t.l', 'R.. ... r.. ..l'),
    R(3, 'R.. ..f o.. ..f', 'R.. ..f t.. f.l', 0.45),
    R(3, 'R.s r.. f.s f..', 'R.s r.. f.. t.l', 0.55),
  ],
  afro: [
    R(3, 'R.. .f. o.. ..n', 'R.. .f. o.. ..n'),
    R(3, 'R.f .o. r.. ..l', 'R.f .o. r.. ..n'),
    R(3, 'R.. .f. ..o .f.', 'R.. .f. ..o ..n'),
    R(3, '-.r .f. o.. ..n', 'r.. .f. ..o ..n', 0.55),
    R(3, 'R.. ... f.. ..n', 'R.. ... f.. ..n', 0, 0.6),
  ],
  reggae: [
    R(4, 'R..t ..f. ..r. t...', '-.r. r.t. ..f. ....'),
    R(4, 'R... -.r. t.f. ....', 'R... -.r. f... ....'),
    R(4, '-... r.r. ..f. t...', '-... r.r. ..t. f...'),
    R(4, 'R.r. ..-. f.f. t...', 'R.r. ..-. t... ....'),
    R(4, 'R..s .... f..t ..r.', 'R..s .... f... -...'),
  ],
  even8: [
    R(2, 'R. .f .. t.', 'R. .f .. .l'),
    R(2, 'R. .. .t .l', 'R. .. .t ..'),
    R(2, 'R. .o .f ..', 'R. .o .f .l'),
    R(2, 'R. .f .o ..', 'r. .f .. t.'),
    R(2, 'R. .. f. .n', 'R. .. .. .n', 0, 0.55),
    R(2, 'R. rf .r .n', 'R. rf .o .l', 0.6),
  ],
  bossa: [
    R(2, 'R. .f F. .n', 'R. .f F. .n'),
    R(2, 'R. .. F. .n', 'R. .f F. .n', 0, 0.6),
    R(2, 'R. .f F. tl', 'R. .f F. .n', 0.45),
  ],
  samba: [
    R(2, 'r. .f F. .n', 'r. .f F. .n'),
    R(2, 'r. tf F. .n', 'r. .f F. .n'),
    R(2, 'r. .. F. .n', 'r. .f F. tl'),
  ],
  chacha: [
    R(2, 'R. .f t. n.', 'R. .f t. n.'),
    R(2, 'R. .f .. n.', 'R. .f .. tl'),
    R(2, 'R. -f .. tn', 'R. .f t. n.'),
    R(2, 'R- -- rt f.', 'R- -- rt l.', 0.45),
  ],
  montuno: [
    R(2, '.. .f .. N.', '.. .f .. N.'),
    R(2, '.. .f .. N.', '.. .f .t N.'),
    R(2, '.. .o .. N.', '.. .f .. N.', 0.5),
  ],
  latin: [
    R(2, '.. .f .. N.', '.. .f .. N.', 0.45),
    R(2, 'R. .f .. N.', 'R. .f .. N.', 0, 0.65),
    R(2, 'R. .f .f N.', 'R. .f .. N.'),
  ],
  bolero: [
    R(2, 'R. .. f. l.', 'R. .. f. t.'),
    R(2, 'R. .s f. t.', 'R. .. f. l.'),
    R(2, 'R. .. t. f.', 'R. .f t. l.'),
  ],
  tango: [
    R(2, 'R- f- r- f-', 'R- f- r- l-'),
    R(2, 'R. .F r. l.', 'R- f- r- l-'),
    R(2, 'RF .. r- l-', 'R- f- r- l-', 0.4),
    R(2, 'R- r- r- r-', 'R- f- t- l-'),
  ],
  country: [
    R(2, 'R. .- f. .-', 'R. .- f. .-'),
    R(2, 'R. .- f. .-', 'R. .- t. l.'),
    R(2, 'R. .- f. tl', 'R. .- f. .-', 0.5),
  ],
  bluegrass: [
    R(2, 'R. .- f. .-', 'R. .- f. .-'),
    R(2, 'R. .- f. .-', 'R. .- t. l.'),
  ],
  slowBlues: [
    R(3, 'R.. ..s t.. ..s', 'f.. ..s t.. ..l'),
    R(3, 'R.. ..f o.. ..f', 'R.. ..f t.. ..l'),
    R(3, 'R.. ... f.. ..s', 'R.. ... f.. t.l', 0, 0.6),
    R(3, 'R.s t.. f.s t..', 'o.. f.. t.s l..', 0.5),
  ],
  // the boogie box: up the chord and back, a note on every beat
  chicago: [
    R(3, 'R.. t.. f.. t..', 'o.. t.. f.. l..'),
    R(3, 'R.. t.. f.s t..', 'R.. t.. f.. t.l'),
    R(3, 'R.. r.s f.. t..', 'R.. r.s f.. l..', 0, 0.6),
    R(3, 'R.s t.. f.s t..', 'o.s t.. f.s l..', 0.55),
  ],
  // both halves of the shuffle, all the way
  texas: [
    R(3, 'R-s r-s t-s f-s', 'R-s r-s t-s f-l'),
    R(3, 'R-s t-s f-s t-s', 'o-s f-s t-s r-l'),
    R(3, 'R-s r-s r-s f-t', 'R-s r-s f-s t-l'),
  ],
  // three over the first half of the bar, then a push into the next
  gospel: [
    R(3, 'R.. ..f ... o.f', 'R.. ..f ... t.l'),
    R(3, 'R.. ..r ... f..', 'R.. ..r ... t.l'),
    R(3, 'R.. ..f o.. t.l', 'R.. ..f ... t.l', 0.5),
  ],
  songo: [
    R(2, '.. .f .. N.', '.. .f .. N.'),
    R(2, '.. .f .t N.', '.. .f .. N.'),
    R(2, '.. .f .o N.', '.. .f .t N.', 0.55),
  ],
  timba: [
    R(2, '.. .f .t N.', '.r .f .. N.'),
    R(2, '.. .f .. N.', 'R- .o .f N.'),
    R(2, 'R- .r .f .n', '.. .f .. N.', 0.5),
  ],
  partido: [
    R(2, 'r. .f F. .n', '.r .. F. .n'),
    R(2, 'r. .f .F .n', '.r .. F. n.'),
    R(2, 'r. .. F. .n', 'r. .f F. .n', 0, 0.55),
  ],
  // the zabumba's low skin: one, and the last quarter of the first beat
  baiao: [
    R(2, 'R. .R .. ..', 'R. .R .. ..'),
    R(2, 'R. .F .. ..', 'R. .F .. l.'),
    R(2, 'R. .F .. f.', 'R. .F .. tl', 0.5),
  ],
  // with the big drums: a long one, then two pairs that lean on their second note
  maracatu: [
    R(2, 'R. .. .. ..', 'rR .. fF ..'),
    R(2, 'R. .. f. o.', 'rR .. fF ..'),
    R(2, 'R. .. .. .l', 'rR .. fF .l', 0.5),
  ],
}
const JOBS: Record<string, Job> = { r: 'root', f: 'fifth', o: 'octave', t: 'tone', s: 'same', l: 'lead', n: 'next' }
const WEIGHT: Record<string, number> = { r: 0.66, f: 0.6, o: 0.6, t: 0.57, s: 0.47, l: 0.55, n: 0.58 }

function read(riff: Riff, bar: number, changes: boolean): Fig {
  const { grid } = riff
  const row = riff.bars[bar]
  const out: Fig = []
  for (let i = 0; i < row.length; i++) {
    const low = row[i].toLowerCase()
    if (!(low in JOBS)) continue
    let j = i + 1
    while (j < row.length && row[j] === '.') j++
    const len = (j - i) / grid
    const x = i / grid
    const job = low === 'n' && !changes ? 'root' : low === 'l' && !changes ? 'fifth' : JOBS[low]
const note: Fig[number] = [x, Math.max(0.16, len * 0.93 - 0.02), job, WEIGHT[low] + (row[i] !== low ? 0.12 : 0)]
    if (grid === 3) note.push(1, 1)
    out.push(note)
  }
  return out
}

/** the riffs of one performance */
function parts() {
  let theme: Riff[] = []
  let of = ''
  let count = 0
  return (...[u, r, spans, hint]: Parameters<typeof figure>): Fig => {
    const b = u.bar
    const list = RIFFS[b.groove]
    if (!list || (u.n !== 4 && u.n !== 2) || bpmOf(b) > 260) return figure(u, r, spans, hint)
    if (!theme.length || of !== b.groove || (b.pos === 0 && u.at === 0)) {
      const fits = list.filter((x) => b.energy >= x.min && b.energy <= x.max)
      const from = fits.length ? fits : list
      const main = weighted(r, from, (x) => (x === theme[0] ? 0.4 : 1))
      const other = weighted(r, from, (x) => (x === main ? 0.2 : 1))
      theme = [main, main, main, r() < 0.55 ? other : main]
      of = b.groove
      count = 0
    }
    const riff = theme[(count >> 1) % 4]
    const half = count % 1
    const bar = Math.floor(count) % 2
    count += u.n === 2 ? 0.5 : 1
    const change = spans[spanAt(spans, u.p + u.n - 0.01, hint) + 1]
    let f = read(riff, bar, !!change && change.p <= u.p + u.n + 0.01)
    // bars of two beats: one half of the riff's bar each
    if (u.n === 2) f = f.map((x) => [x[0] - half * 4, ...x.slice(1)] as Fig[number]).filter((x) => x[0] >= 0 && x[0] < 2)
    // the tumbao starts somewhere: the first bar of a chorus gets its downbeat
    if (f[0]?.[0] > 0 && b.chorusStart && u.at === 0) f.unshift([0, f[0][0] * 0.93, 'root', 0.7])
    // half of the turns into a new phrase walk up to it
    if (u.n === 4 && b.toEnd === 1 && u.at + u.n >= b.n && b.pos > 2 && r() < 0.4 && !['samba', 'montuno', 'latin', 'afro', 'tango', 'disco', 'songo', 'timba', 'partido', 'baiao', 'maracatu'].includes(b.groove)) {
      const keep = f.filter((x) => x[0] < 2)
      const step = riff.grid === 4 || b.groove === 'rock' ? 0.5 : 1
      const tail: Fig = step === 0.5 && r() < 0.6 ? [[2, 0.44, 'root', 0.66], [2.5, 0.44, 'tone', 0.58], [3, 0.44, 'fifth', 0.62], [3.5, 0.42, 'lead', 0.62]] : [[2, 0.92, 'fifth', 0.62], [3, 0.92, 'lead', 0.62]]
      const last = keep[keep.length - 1]
      if (last && last[0] + last[1] > 2) last[1] = Math.max(0.2, 1.96 - last[0])
      return [...keep, ...tail]
    }
    return f
  }
}

export const playBass = (t: Timeline, r: Rand, closing: Span | null): BassNote[] => play(t, r, closing, parts())
