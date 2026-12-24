// The written-out parts: one entry per groove, in a small text notation.
//
// Drums: a string per voice over the span, one character per step (8 = eighths, 16 = sixteenths,
// 12 = triplets for four beats). 1 to 9 is how hard, a to i the same but only now and then.
// Bass: R root, 5 fifth above, f fifth below, 8 octave, 3 third, 6 sixth, 7 seventh, 2 second,
//   A step into the next chord, N the next bar's root early, t the chord half a beat ahead
//   (its root when new, else the fifth), x a dead note.
// Chords: s short, m medium, l long (capitals accented), X a chop, u a light upstroke,
//   d a ringing strum, 1 to 6 single voices from the bottom; low: B root, F fifth, O root octave.
// A pair of strings is a two-bar pattern.
import type { StyleDef } from '../styles'

export type Two = string | [string, string]
export type DrumPart = Record<string, Two>
export interface Hands { hand: Two; low?: Two }
/** parts for a quiet, a normal and a full band; one is chosen for each section */
export type Levels<T> = [T[], T[], T[]]

export interface Groove {
  /** where the offbeat eighth falls in the beat, by tempo; default: in the middle */
  swing?: (bpm: number) => number
  /** where the offbeat sixteenth falls in its eighth */
  swing16?: number
  drums: 'ride' | 'brushes' | Levels<DrumPart>
  drums3?: 'ride' | 'brushes' | Levels<DrumPart>
  bass: 'walk' | 'two' | 'ballad' | 'broken' | Levels<Two>
  bass3?: 'waltz' | Levels<Two>
  /** how much of its space a bass note fills */
  gate?: number
  comp: 'swing' | 'ballad' | 'open' | 'montuno' | Levels<Hands>
  comp3?: 'swing' | 'ballad' | 'open' | Levels<Hands>
  color: 'plain' | 'jazz'
  /** strummed open-position chords on the guitar */
  strum?: boolean
  /** the chords wait for the bar line instead of leaning into the next chord */
  square?: boolean
  /** milliseconds behind (+) or ahead (-) of the beat */
  late?: { snare?: number; hat?: number; bass?: number; comp?: number }
  fills: 'triplet' | 'straight' | 'brush' | 'latin' | 'none'
  crash?: boolean
  /** how far each player leans in or lays back in this style (dB) */
  mix?: { chords?: number; bass?: number; drums?: number; pad?: number }
}

/** a jazz drummer's long-short: near triplets at a medium tempo, evening out as it gets fast */
export const jazzSwing = (bpm: number) => Math.max(0.53, Math.min(0.675, 0.735 - bpm * 0.00068))
const triplets = () => 2 / 3
const same = <T>(xs: T[]): Levels<T> => [xs, xs, xs]

// ---------- drums ----------

const WALTZ_POP: Levels<DrumPart> = [
  [{ hat: '5.3.4.3.4.3.', kick: '7...........', rim: '........6...' }],
  [{ hat: '6.4.5.4.5.4.', kick: '8.........c.', snare: '....6...6...' }, { hat: '6.4.5.4.5.4.', kick: '8.....5.....', snare: '........7...' }],
  [{ ride: '7.5.6.5.6.5.', kick: '9.....5...5.', snare: '....7...7...', hatFoot: '....5...5...' }],
]

const ROCK: Levels<DrumPart> = [
  [
    { hat: '6.4.5.4.6.4.5.4.', kick: '8.......7.......', rim: '....7.......7...' },
    { hat: '6.4.5.4.6.4.5.4.', kick: '8.......7.d.....', rim: '....7.......7...' },
  ],
  [
    { hat: '7.4.6.4.7.4.6.4.', kick: ['9.....5.8.......', '9.......8.6.....'], snare: '....8.......8...', ghost: '.......b.b......' },
    { hat: '7.4.6.4.7.4.6.4.', kick: ['9.......7.7.....', '9.....6...7.....'], snare: '....8.......8...' },
  ],
  [
    { ride: '8.5.7.5.8.5.7.5.', kick: ['9.....6.8.......', '9.....6.8.6...5.'], snare: '....9.......9...', ghost: '.......c.c......', hatFoot: '....5.......5...' },
    { hat: '8.5.7.5.8.5.7...', hatOpen: '..............6.', kick: ['9..5....7.7.....', '9.....7...7.....'], snare: '....9.......9..b' },
  ],
]

const SLOW_POP: Levels<DrumPart> = [
  [
    { hat: '5.3.4.3.5.3.4.3.', kick: '7.......5.......', rim: '....6.......6...' },
    { hat: '5...4...5...4...', shaker: '..3...3...3...3.', kick: '7.........4.....', rim: '....6.......6...' },
  ],
  [
    { hat: '6.4.5.4.6.4.5.4.', kick: ['8.......6.6.....', '8.....5...6.....'], snare: '....7.......7...', ghost: '.........b.....b' },
    { hat: '6.4.5.4.6.4.5.4.', kick: ['8.......7.......', '8.......7.5.....'], snare: '....7.......7...' },
  ],
  [
    { ride: '7.5.6.5.7.5.6.5.', kick: ['9.......7.7.....', '9.....6...7...5.'], snare: '....8.......8...', ghost: '.......b.b.....b', hatFoot: '....5.......5...' },
    { hat: '7.5.6.5.7.5.6...', hatOpen: '..............5.', kick: ['9.......7.7.....', '9..5....7.7.....'], snare: '....8.......8...' },
  ],
]

const TWELVE: Levels<DrumPart> = [
  [{ hat: '633533633533', kick: '7.....6.....', rim: '...6.....6..' }],
  [
    { hat: '644544644544', kick: ['8.....6.....', '8.....6...5.'], snare: '...7.....7..', ghost: '.....b.b....' },
    { hat: '644544644544', kick: ['8....56.....', '8.....7....5'], snare: '...7.....7..' },
  ],
  [{ ride: '754654754654', kick: ['9....57.....', '9....57...5.'], snare: '...9.....9..', ghost: '.......b..b.', hatFoot: '...5.....5..' }],
]

const SHUFFLE: Levels<DrumPart> = [
  [
    { hat: '6.45.46.45.4', kick: '6..4..6..4..', rim: '...6.....6..', hatFoot: '...4.....4..' },
    { ride: '5.46.45.46.4', kick: '5..4..5..4..', rim: '...6.....6..', hatFoot: '...5.....5..' },
  ],
  [
    { hat: '7.56.57.56.5', kick: '7..5..7..5..', snare: '...8.....8..', ghost: '..b..b..b..b' },
    { ride: '6.57.56.57.5', kick: '7..5..7..5..', snare: '...8.....8..', ghost: '..3..3..3..3', hatFoot: '...5.....5..' },
  ],
  [
    { ride: '7.58.57.58.5', kick: ['8..6..8..6..', '8..6.58..6..'], snare: '...9.....9..', ghost: '3.43.43.43.4', hatFoot: '...6.....6..' },
    { hatOpen: '6..6..6..6..', hat: '..5..5..5..5', kick: '8..6..8..6..', snare: '...9.....9..', ghost: '..4..4..4..4' },
  ],
]

const FUNK: Levels<DrumPart> = [
  [
    { hat: '6.4.5.4.6.4.5.4.', kick: ['8.........6.....', '8..5......6.....'], rim: '....7.......7...', ghost: '.......2.2.....b' },
    { hat: '6343534363435343', kick: ['8.....5...6.....', '8.........6..5..'], rim: '....7.......7...' },
  ],
  [
    { hat: '7354635473546354', kick: ['9.....6...7.....', '9..6......7..5..'], snare: '....8.......8...', ghost: '.......3.3.....3' },
    { hat: '7.5.6.5.7.5.6.5.', kick: ['9..6....  7.....'.replace(/ /g, '.'), '9.....6..67.....'], snare: '....8.......8...', ghost: '.c.....3.3.c...3' },
  ],
  [
    { hat: '7454645474546...', hatOpen: '..............6.', kick: ['9..6...6..7.....', '9..6......7..6..'], snare: '....9.......9...', ghost: '.......4.4.4...4' },
    { rideBell: '7.5.7.5.7.5.7.5.', kick: ['9.....7..67.....', '9..6..7...7..6..'], snare: '....9.......9...', ghost: '.3.....4.4.3...4', hatFoot: '..4...4...4...4.' },
  ],
]

const SOUL: Levels<DrumPart> = [
  [
    { hat: '6.4.5.4.6.4.5.4.', kick: ['8.......6.5.....', '8.....5...6.....'], rim: '....7.......7...' },
    { hat: '6343534363435343', kick: '8.........6.....', rim: '....7.......7...' },
  ],
  [
    { hat: '7.4.6.4.7.4.6.4.', kick: ['9.....5.7.......', '9.....5...7.....'], snare: '....8.......8...', tambourine: '....5.......5...', ghost: '.......b.b.....b' },
    { hat: '7.4.6.4.7.4.6.4.', kick: ['9..5....7.5.....', '9.....6...7.....'], snare: '....8.......8...', ghost: '.......3.b.....b' },
  ],
  [
    { hat: '8.5.7.5.8.5.7.5.', kick: ['9.....6.8.5.....', '9..5..6...7...5.'], snare: '....9.......9...', tambourine: '6.4.6.4.6.4.6.4.', ghost: '.......4.4.....4' },
    { ride: '8.5.7.5.8.5.7.5.', kick: ['9..6....7.6.....', '9.....6..67.....'], snare: '....9.......9...', tambourine: '....6.......6...', ghost: '.......3.3.....3', hatFoot: '....5.......5...' },
  ],
]

const RNB: Levels<DrumPart> = [
  [{ hat: '6.434.436.434.43', kick: ['8......5..6.....', '8......5.....5..'], rim: '....7.......7...' }],
  [
    { hat: '6343534363435343', kick: ['9......6..7.....', '9......6..7..5..'], snare: '....7.......7...', rim: '....5.......5...', ghost: '.......2.b.....2' },
    { hat: '6.435.436.435.43', kick: ['9..5......7.....', '9......5..6..5..'], snare: '....7.......7...', ghost: '.........2.....b' },
  ],
  [{ hat: '7454645474546...', hatOpen: '..............5.', kick: ['9..6...6..7.....', '9......6..7..6..'], snare: '....8.......8...', ghost: '.......3.3.3...3', shaker: '4343434343434343' }],
]

const SMOOTH: Levels<DrumPart> = [
  [{ hat: '5.3.4.3.5.3.4.3.', shaker: '3232323232323232', kick: ['7.........5.....', '7......4..5.....'], rim: '....6.......6...' }],
  [{ hat: '6343534363435343', kick: ['8......5..6.....', '8..4......6.....'], rim: '....7.......7...', ghost: '.........b.....b', shaker: '..3...3...3...3.' }],
  [{ ride: '7.4.5.4.7.4.5.4.', kick: ['8......5..7.....', '8..5......7..5..'], snare: '....7.......7...', ghost: '.......3.3.....3', shaker: '4343434343434343', hatFoot: '....4.......4...' }],
]

const DISCO: Levels<DrumPart> = [
  [{ kick: '8...8...8...8...', hat: '5...5...5...5...', hatOpen: '..5...5...5...5.', rim: '....6.......6...' }],
  [
    { kick: '9...9...9...9...', hat: '6...6...6...6...', hatOpen: '..7...7...7...7.', snare: '....7.......7...', tambourine: '....4.......4...' },
    { kick: '9...9...9...9...', hat: '64.464.464.464.4', hatOpen: '..6...6...6...6.', snare: '....7.......7...' },
  ],
  [{ kick: '9...9...9...9...', hat: '75.575.575.575.5', hatOpen: '..7...7...7...7.', snare: '....8.......8...', tambourine: '4.6.4.6.4.6.4.6.', ghost: '...............c' }],
]

// drop on two and four (counted at half speed), the first beat left open
const REGGAE: Levels<DrumPart> = [
  [{ hat: '4.6.4.6.4.6.4.6.', kick: '....8.......8...', rim: '....7.......7...' }],
  [
    { hat: '4.6.4.654.6.4.6.', kick: '....9.......9...', rim: ['....8.......8...', '....8..4..4.8...'] },
    { hat: '4.6.4.6.4.654.6.', kick: '....9.......9...', rim: ['....8.......8..5', '....8.......8...'], ghost: '..........b....b' },
  ],
  [{ hat: '5.7.5.755.7.5...', hatOpen: '..............5.', kick: '7...9...7...9...', snare: '....7.......7...', rim: '.......4..4.....' }],
]

const COUNTRY: Levels<DrumPart> = [
  [{ hat: '5.3.4.3.5.3.4.3.', kick: '7.......6.......', rim: '....6.......6...' }],
  [
    { hat: '6.4.5.4.6.4.5.4.', kick: ['8.......7.......', '8.......7.5.....'], snare: '....7.......7...' },
    { brushTap: '5.4.8.4.5.4.8.45', kick: '8.......7.......', hatFoot: '....4.......4...' },
  ],
  [{ ride: '7.5.6.5.7.5.6.5.', kick: ['8.......7.6.....', '8.......7.......'], snare: '....8.......8...', hatFoot: '....5.......5...' }],
]

const BLUEGRASS: Levels<DrumPart> = [
  [{ brushTap: '3.6.3.6.', kick: '5...5...' }],
  [{ brushTap: '436443644'.slice(0, 8), kick: '6...6...' }],
  [{ brushTap: '54855485', kick: '7...7...', hatFoot: '..5...5.' }],
]

const BOSSA: Levels<DrumPart> = [
  [
    { hat: '53435343', kick: '6..46..4', rim: ['7..7..7.', '..7..7..'], hatFoot: '..3...3.' },
    { shaker: '53435343', kick: '6...6..3', rim: ['..7..7..', '7..7..7.'], hatFoot: '..4...4.' },
  ],
  [
    { hat: '64546454', kick: '7..57..5', rim: ['8..8..8.', '..8..8..'], hatFoot: '..4...4.' },
    { hat: '64546454', kick: '7..57..5', rim: ['8..8..8.', '..8.8..c'], hatFoot: '..4...4.' },
  ],
  [
    { ride: '75657565', kick: '8..68..6', rim: ['8..8..8.', '..8..8..'], hatFoot: '..5...5.', ghost: '.b..b..b' },
    { ride: '75657565', kick: '8..68..6', rim: ['..8..8..', '8..8..8.'], hatFoot: '..5...5.' },
  ],
]

const SAMBA: Levels<DrumPart> = [
  [{ shaker: '64456445', kick: '5..56..5', rim: ['6.6.66.6', '.6.66.6.'], hatFoot: '..5...5.' }],
  [
    { hat: '74457445', kick: '6..67..6', surdo: '3...7...', rim: ['7.7.77.7', '.7.77.7.'], hatFoot: '..5...5.' },
    { hat: '74457445', kick: '6..67..6', surdo: '3...7...', rim: ['.7.77.7.', '7.7.77.7'], shaker: '5.355.35' },
  ],
  [
    { ride: '75667566', kick: '7..78..7', surdo: '4...8..4', snare: ['4.4.55.4', '.5.45.4.'], ghost: '.4.4..4.', hatFoot: '..6...6.', shaker: '64456445' },
    { rideBell: ['7.7.77.7', '.7.77.7.'], kick: '7..78..7', surdo: '4...8...', ghost: '44544454', hatFoot: '..6...6.', tambourine: '64456445' },
  ],
]

// 2-3 clave: the bar with two strokes first
const LATIN_JAZZ: Levels<DrumPart> = [
  [{ ride: ['6.5.65.5', '6.55.65.'], rim: ['..6.6...', '6..6..6.'], hatFoot: '..5...5.', kick: '...4..5.', congaHigh: '2.....55', congaSlap: '..5.....' }],
  [
    { ride: ['7.6.76.6', '7.66.76.'], rim: ['..7...7.', '..7...7.'], tomHi: '......55', hatFoot: '..5...5.', kick: '...5..6.', congaSlap: '..7.....', congaHigh: '2..2..77', congaLow: ['........', '...66...'] },
    { rideBell: ['7.6.76.6', '7.66.76.'], rim: ['..7.7...', '7..7..7.'], hatFoot: '..5...5.', kick: '...5..6.', congaSlap: '..7.....', congaHigh: '2..2..77', congaLow: ['........', '...66...'] },
  ],
  [{ rideBell: ['8.6.86.6', '8.66.86.'], snare: '..5.....', tomHi: '......77', tomLow: ['........', '......55'], hatFoot: '..6...6.', kick: '6..6..7.', congaSlap: '..8.....', congaHigh: '3..3..88', congaLow: ['........', '...77...'], cowbell: '5.4.5.4.' }],
]

const SON: Levels<DrumPart> = [
  [{ clave: ['..7.7...', '7..7..7.'], bongo: '64546455', shaker: '6.556.55', congaHigh: '2.....66', congaSlap: '..6.....' }],
  [
    { clave: ['..7.7...', '7..7..7.'], bongo: '74547455', guiro: '8.668.66', congaSlap: '..7.....', congaHigh: '2..2..77', congaLow: ['........', '...66...'], kick: '......5.' },
    { rim: ['7.6.76.6', '7.66.76.'], clave: ['..6.6...', '6..6..6.'], shaker: '6.556.55', congaSlap: '..7.....', congaHigh: '2..2..77', congaLow: ['........', '...66...'], kick: '...4..5.' },
  ],
  [{ cowbell: ['8.5.8.55', '8.55.855'], clave: ['..7.7...', '7..7..7.'], guiro: '8.668.66', congaSlap: '..8.....', congaHigh: '3..3..88', congaLow: ['........', '...77...'], kick: '...5..6.', bongo: '.4.5.4.5' }],
]

const CHACHA: Levels<DrumPart> = [
  [{ guiro: '8.668.66', cowbell: '5...5...', congaSlap: '..6.....', congaHigh: '2.....66', kick: '5...4...' }],
  [{ guiro: '9.779.77', cowbell: '7.5.7.5.', congaSlap: '..7.....', congaHigh: '2..2..77', congaLow: ['........', '...55...'], kick: '6.....5.', rim: '......5.' }],
  [{ guiro: '9.779.77', cowbell: '8.6.8.6.', congaSlap: '..8.....', congaHigh: '3..3..88', congaLow: ['........', '...77...'], kick: '7.....6.', rim: ['5.5.55.5', '5.55.55.'], shaker: '4.4.4.4.' }],
]

const BOLERO: Levels<DrumPart> = [
  [{ bongo: '6.3.4.3.5.3.4.4.', shaker: '4...3...4...3...', congaHigh: '............5.5.', kick: '5...............' }],
  [{ bongo: '7.4.5.4.6.4.5.5.', shaker: '5.3.4.3.5.3.4.3.', congaSlap: '....4...........', congaHigh: '............6.6.', congaLow: '6.......4.......', rim: '......4.....4...' }],
  [{ bongo: '7.4.5.456.4.5.5.', shaker: '5.4.5.4.5.4.5.4.', congaSlap: '....6...........', congaHigh: '............7.7.', congaLow: '6.......6.......', rim: '....5.....5.5...', kick: '6.......5...5...', hatFoot: '....4.......4...' }],
]

const AFRO: Levels<DrumPart> = [
  [{ rideBell: '6.5.65.5.5.5', kick: '5.....5.....', hatFoot: '4..4..4..4..', congaLow: '5.....5.....', congaHigh: '..4..5..4..5' }],
  [
    { cowbell: '6.5.65.5.5.5', ride: '6..5..6..5..', kick: '6....56.....', hatFoot: '...4.....4..', congaLow: '6.....6..5..', congaHigh: '.34.56.34.56', rim: '....5.....5.' },
    { rideBell: '7.6.76.6.6.6', kick: '6..5..6..5..', tomLow: '......5.5...', tomHi: '..5.........', hatFoot: '...5.....5..', congaHigh: '..5..6..5..6', congaLow: '6.....6.....' },
  ],
  [{ rideBell: '8.6.86.6.6.6', kick: '7....67....5', snare: '....5.....5.', tomLow: '......6.6...', tomHi: '..6.....  .6'.replace(/ /g, '.'), hatFoot: '...6.....6..', congaHigh: '.45.67.45.67', congaLow: '7.....7..6..', crash: '............' }],
]
const AFRO3: Levels<DrumPart> = [
  [{ rideBell: '6.5.65.5.', kick: '5........', hatFoot: '...4..4..', congaHigh: '..4..5..5' }],
  [{ rideBell: '7.6.76.6.', kick: '6....5...', hatFoot: '...5..5..', congaHigh: '.34.56.56', congaLow: '6........', tomLow: '......5.5' }],
  [{ rideBell: '8.6.86.6.', kick: '7....6..5', hatFoot: '...6..6..', congaHigh: '.45.67.67', congaLow: '7........', tomLow: '......6.6', snare: '....5....' }],
]

const EVEN: Levels<DrumPart> = [
  [
    { ride: ['6.4.5.4.', '6.4.54.4'], kick: '4.......', hatFoot: '..4...4.', rim: ['......5.', '...5....'] },
    { ride: ['6..45.4.', '6.4.5.44'], kick: ['5.......', '....4...'], hatFoot: '..4...4.', rim: '......b.' },
  ],
  [
    { ride: ['7.5.65.5', '7.556.5.'], kick: ['6..4....', '6....5..'], hatFoot: '..5...5.', rim: ['......6.', '...6....'], ghost: '.b..b..b' },
    { ride: ['7.556.55', '7.5.65.5'], kick: ['6....4..', '...5..5.'], hatFoot: '..5...5.', rim: ['...6....', '......6.'], ghost: '..b.b...' },
  ],
  [
    { ride: ['8.667.66', '8.6.76.6'], kick: ['7..5..5.', '6....6..'], hatFoot: '..6...6.', snare: ['..4...6.', '...5..5.'], ghost: '.3..3..3' },
    { ride: ['8.6.76.6', '8.667.6.'], kick: ['6....6..', '7..6....'], hatFoot: '..6...6.', snare: ['...5...4', '......6.'], ghost: '.3.3.3..' },
  ],
]
const EVEN3: Levels<DrumPart> = [
  [{ ride: ['6.4.5.', '6.45.4'], kick: '4.....', hatFoot: '..4...', rim: ['....5.', '...5..'] }],
  [{ ride: ['7.5.65', '7.556.'], kick: ['6..4..', '6....4'], hatFoot: '..5...', rim: ['...6..', '....6.'], ghost: '.b..b.' }],
  [{ ride: ['8.6.76', '8.667.'], kick: ['7..5..', '6...5.'], hatFoot: '..6...', snare: ['....5.', '...5..'], ghost: '.3..3.' }],
]

const GYPSY: Levels<DrumPart> = [
  [{ brush: '4.5.4.5.', brushTap: '..5...5.' }],
  [{ brush: '4.5.4.5.', brushTap: '3.6.3.64', kick: '4...4...' }],
  [{ brush: '5.6.5.6.', brushTap: '4.7.4.75', kick: '5.4.5.4.', hatFoot: '..5...5.' }],
]

const TANGO: Levels<DrumPart> = [
  [{ kick: '4...3...', ghost: '.......2' }],
  [{ kick: '5.3.5.3.', ghost: ['.......3', '.....2.3'], rim: '......c.' }],
  [{ kick: '6.4.6.4.', snare: ['......4.', '...4....'], ghost: ['.....334', '.2...334'] }],
]

const TANGO3: Levels<DrumPart> = [[{ kick: '4.....' }], [{ kick: '5.....', ghost: '..4.4.' }], [{ kick: '6.....', snare: '..4.4.' }]]

const LATIN3: Levels<DrumPart> = [
  [{ ride: '6.5.65', rim: '..6..6', hatFoot: '..4...', kick: '5..4..' }],
  [{ ride: '7.6.76', rim: '..7..7', hatFoot: '..5.5.', kick: '6..5..', congaSlap: '..6...', congaHigh: '2...66' }],
  [{ rideBell: '8.6.86', rim: '..7..7', hatFoot: '..5.5.', kick: '7..6..', congaSlap: '..7...', congaHigh: '3...77', tomLow: '....66' }],
]
const BOSSA3: Levels<DrumPart> = [
  [{ hat: '534343', kick: '6..4..', rim: ['7..7..', '..7...'], hatFoot: '..3.3.' }],
  [{ hat: '645454', kick: '7..5..', rim: ['7..7..', '..7.7.'], hatFoot: '..4.4.' }],
  [{ ride: '756565', kick: '8..6..', rim: ['8..8..', '..8.8.'], hatFoot: '..5.5.', ghost: '.b...b' }],
]

// ---------- chords ----------

const h = (hand: Two, low?: Two): Hands => ({ hand, low })

const POP3 : Levels<Hands> = [[h('l...........', 'B...........'), h('..2.3.4.3.2.', 'B...........')], [h('....m...m...', 'B...........'), h('l.....s.s...', 'B...........')], [h('S.s.s.s.s.s.', 'O...........')]]

const ROCK_KEYS: Levels<Hands> = [
  [h('l.......l.......'), h('l...............')],
  [h('S.s.s.s.S.s.s.s.'), h('l.....l.....m...'), h('l.....m.l.......')],
  [h('S.s.s.S.s.s.S.s.', 'O.......O.......'), h('S.s.s.s.S.s.s.s.', 'O.......O.......')],
]
const SLOW_KEYS: Levels<Hands> = [
  [h('l...............', 'B...............'), h('..2.3.4.3.2.3.2.', 'B.......F.......')],
  [h('l...m...l...m...', 'B.......B.......'), h('..2.3.4.5.4.3.2.', 'O.......F.......')],
  [h('S.s.s.s.S.s.s.s.', 'O.......O.....B.'), h('S...m...S...m...', 'O.......O.......')],
]
const TWELVE_KEYS: Levels<Hands> = [
  [h('.23432.23432', 'B.....F.....'), h('l.....l.....', 'B.....B.....')],
  [h('SssSssSssSss'), h('SssSssSssSss', 'B.....B.....')],
  [h('SssSssSssSss', 'O.....O..B..'), h('l..SssSssSss', 'O.....O.....')],
]
const SHUFFLE_KEYS: Levels<Hands> = [
  [h('..s..s..s..s'), h('l.....l.....')],
  [h('..s..S..s..S'), h('S.....l..s..'), h('m..S.....S..')],
  [h('S.sS.sS.sS.s'), h('..S..S..S..S')],
]
const FUNK_KEYS: Levels<Hands> = [
  [h(['s.....s.........', '......s...s.....']), h(['l.........s.....', '................'])],
  [h(['s..s......s..s..', '......s..s......']), h(['....s..s......s.', 's......s..s.....']), h(['s......s..s.....', '...s..s.....s...'])],
  [h(['s..s..s...s..s..', '..s..s....s.s..s']), h(['S..s..s.s..s..s.', 's.s..s.s..s..s..'])],
]
const SOUL_KEYS: Levels<Hands> = [
  [h(['l...............', 'l.........s.....']), h('l.......l.......')],
  [h(['l.....s...m.....', 'l.......s..s....']), h('m...s...m...s...'), h(['l.........s..s..', 'l.....m.........'])],
  [h(['S..s..s...S..s..', 'S.....s.s.....s.']), h('S.s.s.s.S.s.s.s.')],
]
const RNB_KEYS: Levels<Hands> = [
  [h(['l...............', 'l.........m.....'])],
  [h(['l......s..m.....', 'l.........s..s..']), h(['l...............', '..m....m..l.....'])],
  [h(['l..s...s..m..s..', 'l......s..s..s..'])],
]
const SMOOTH_KEYS: Levels<Hands> = [
  [h(['l...............', 'l...............'])],
  [h(['l.....m.........', 'l..........s..s.']), h(['l.........m.....', '...m......l.....'])],
  [h(['l..m..m...l.....', 'l.....s..s..m...'])],
]
const DISCO_KEYS: Levels<Hands> = [
  [h('l...............')],
  [h(['..s...s...s...s.', '..s...s...s..ss.']), h(['s..s..s...s..s..', 's..s..s.........'])],
  [h(['S..s..s...S..s..', 'S..s..s.s.s.s.s.'])],
]
const REGGAE_KEYS: Levels<Hands> = [
  [h('..S...S...S...S.')],
  [h('.1S1.1S1.1S1.1S1'), h('..S...S...S...S.')],
  [h('.1S1.1S1.1S1.1S1')],
]
const COUNTRY_KEYS: Levels<Hands> = [
  [h('....d.......d...', 'B.......F.......')],
  [h('....d.u.....d.u.', 'B.......F.......'), h('....d.......d.u.', 'B.......F.......')],
  [h('..u.d.u...u.d.u.', 'B.......F.......'), h('d...d.ud.ud.d.u.')],
]
const BLUEGRASS_KEYS: Levels<Hands> = [
  [h('..d...d.', 'B...F...')],
  [h('..du..du', 'B...F...'), h('..d...du', 'B...F...')],
  [h('.udu.udu', 'B...F...')],
]
const BOSSA_KEYS: Levels<Hands> = [
  [h(['m..m....', '..m..m..'], 'B...F...'), h(['..m...m.', '..m....m'], 'B...F...')],
  [h(['m.m..m.m', '..m..m..'], 'B...F...'), h(['..m..m.m', '..m.m..m'], 'B...F...'), h(['m..m..m.', '..m..m.m'], 'B...F...')],
  [h(['m.mm.m.m', '..m.mm.m'], 'B...F...'), h(['.mm..m.m', '.m.m.m.m'], 'B...F...')],
]
const SAMBA_KEYS: Levels<Hands> = [
  [h(['m..m....', '..m..m..'], 'B...F...')],
  [h(['s.s.ss.s', '.s.ss.s.'], 'B...F...'), h(['s..s.s.s', '.s.s..s.'], 'B...F...')],
  [h(['S.s.Ss.s', '.S.sS.s.'], 'B..BF..F')],
]
const BOLERO_KEYS: Levels<Hands> = [
  [h('..2.3.4.3.2.3.2.', 'B.......F.......')],
  [h('..2.3.4.....m.m.', 'B.......F.......'), h('..2.3.4.3.2.4.3.', 'B.......F.......')],
  [h('m.2.3.4.m...m.m.', 'B.......F.......')],
]
const AFRO_KEYS: Levels<Hands> = [
  [h(['l...........', '.....l......'])],
  [h(['l....m..l...', '..m..m..l...']), h(['m....m....m.', '..m....m....'])],
  [h(['S..s.s..S.s.', '..S.s..S.s..']), h(['S.s..S.s..S.', '..S..s.S..s.'])],
]
const GYPSY_KEYS: Levels<Hands> = [
  [h('m.X.m.X.')],
  [h('m.Xum.Xu'), h('m.X.m.Xu')],
  [h('M.XuM.Xu')],
]
const TANGO_KEYS: Levels<Hands> = [
  [h('s.s.s.s.', 'B...B...'), h('S...S...', 'B...B...')],
  [h('S.s.S.s.', 'O...O...'), h(['S.s.S.s.', 'sS.ss.s.'], ['O...O...', 'O...O...'])],
  [h(['S.s.S.s.', 'sS.Ss.s.'], 'O...O...')],
]

// ---------- grooves ----------

const swinging = { swing: jazzSwing, color: 'jazz', fills: 'triplet', late: { comp: 9, bass: -3 } } as const
const rock3 = { drums3: WALTZ_POP, bass3: [['R...........', 'R.......A...'], ['R.......5...', 'R...5...A...'], ['R...R...R...', 'R.R.R.R.R.A.']] as Levels<Two>, comp3: POP3 }

const G: Record<string, Groove> = {
  swing: { mix: { drums: 2.5 }, ...swinging, drums: 'ride', bass: 'walk', bass3: 'waltz', comp: 'swing', crash: true },
  two: { mix: { drums: 2.5 }, ...swinging, drums: 'ride', bass: 'two', bass3: 'waltz', comp: 'swing' },
  ballad: { mix: { chords: 1, bass: 1, drums: 1.5 }, ...swinging, swing: triplets, drums: 'brushes', bass: 'ballad', bass3: 'waltz', comp: 'ballad', fills: 'brush', late: { comp: 14, bass: 3 } },
  balladEven: { mix: { chords: 1, bass: 1, drums: 1.5 }, drums: 'brushes', bass: 'ballad', bass3: 'waltz', comp: 'ballad', color: 'jazz', fills: 'brush', late: { comp: 10 } },
  shuffle: { mix: { drums: -0.5 }, ...swinging, swing: triplets, drums: SHUFFLE, bass: 'walk', bass3: 'waltz', comp: 'swing', late: { comp: 8, snare: 5 }, crash: true },
  popShuffle: { square: true,
    swing: triplets, drums: SHUFFLE, bass3: 'waltz', color: 'plain', fills: 'triplet', late: { snare: 6, comp: 4 }, gate: 0.8, crash: true,
    bass: [['R.....5..A..', 'R..R..5..5..'], [['R.R3.35.56.6', '8.86.65.53.A'], 'R.RR.R5.56.A'], [['R.R3.35.56.6', '8.87.76.65.A'], ['R.R5.56.65.5', 'R.R5.57.76.A']]],
    comp: SHUFFLE_KEYS, comp3: 'swing',
  },
  bossa: { mix: { drums: -2, bass: 0.5 }, drums: BOSSA, drums3: BOSSA3, bass: [['R...f...', 'R...f..N'], ['R..ff..N', 'R..f5..N'], ['R..55..N', 'R..f8..N']], bass3: [['R...f.'], ['R..ff.', 'R...f.'], ['R..f.A']], comp: BOSSA_KEYS, comp3: [[h('m..m..', 'B...F.')], [h(['m..m..', '..m.m.'], 'B...F.')], [h(['m..m.m', '..m.m.'], 'B...F.')]], color: 'jazz', gate: 0.88, fills: 'latin', late: { comp: 3 } },
  samba: { mix: { drums: -1.5 }, drums: SAMBA, drums3: BOSSA3, bass: [['R...f...'], ['R..Rf..N', 'R..Rf..f'], ['R..Rf..N', 'R..R5.fN']], bass3: [['R...f.'], ['R..Rf.'], ['R..RfA']], comp: SAMBA_KEYS, comp3: [[h('m..m..', 'B...F.')], [h(['s..s.s', '.s.s..'], 'B...F.')], [h(['S..s.s', '.s.s.s'], 'B...F.')]], color: 'jazz', gate: 0.8, fills: 'latin', late: { bass: -2 }, crash: true },
  latin: { mix: { chords: 1.5, drums: -0.5 }, drums: LATIN_JAZZ, drums3: LATIN3, bass: [['R..t..N.', 'R...f.N.'], ['...t..N.', 'R..t..N.'], ['...t..N.']], bass3: [['R...f.'], ['R..5.A'], ['R..58A']], comp: 'montuno', comp3: 'open', color: 'jazz', gate: 0.86, fills: 'latin', crash: true },
  son: { mix: { chords: 1.5, bass: 1 }, drums: SON, drums3: LATIN3, bass: same(['...t..N.']), bass3: [['R...f.'], ['R..5.A'], ['R..58A']], comp: 'montuno', comp3: 'open', color: 'plain', gate: 0.86, fills: 'latin' },
  chacha: { mix: { chords: 2, bass: 1.5, drums: 1 }, drums: CHACHA, drums3: LATIN3, bass: [['R...f.N.'], ['...t..N.', 'R..t..N.'], ['...t.5N.', '...t..N.']], bass3: [['R...f.'], ['R..5.A'], ['R..58A']], comp: 'montuno', comp3: 'open', color: 'plain', gate: 0.8, fills: 'latin' },
  bolero: { drums: BOLERO, drums3: BOSSA3, bass: [['R...f.f.', 'R...5.A.'], ['R...f.5.', 'R...5.A.'], ['R..R5.8A', 'R...5.A.']], bass3: [['R...f.'], ['R.f.5.'], ['R.5.A.']], comp: BOLERO_KEYS, comp3: POP3, color: 'jazz', gate: 0.9, fills: 'latin' },
  afro: { mix: { chords: 1.5, bass: 0.5 },
    swing: triplets, drums: AFRO, drums3: AFRO3, color: 'jazz', fills: 'triplet', crash: true, gate: 0.85, comp: AFRO_KEYS,
    comp3: [[h(['l........', '.....l...'])], [h(['l....m...', '..m..m...'])], [h(['S..s.s..s', '..S.s..s.'])]],
    bass: [['R.....5.....', 'R..5..8..5..'], [['R....58..5..', 'R..8..5..A..'], ['R.5..8..5.A.', 'R.5..8......']], [['R.5.8..5.8.5', 'R.5..85..A..'], ['R..5.8.5..A.', 'R.5..8..7.5.']]],
    bass3: [['R.....5..', 'R..5..8..'], ['R.5..8..5', 'R..5..8.A'], ['R.5.8..5A', 'R..8.55.A']],
  },
  even: { mix: { drums: 1 }, drums: EVEN, drums3: EVEN3, bass: 'broken', bass3: 'waltz', comp: 'open', comp3: 'open', color: 'jazz', fills: 'straight', late: { comp: 6 }, crash: true },
  rock: { square: true, ...rock3, drums: ROCK, comp: ROCK_KEYS, color: 'plain', fills: 'straight', crash: true, late: { snare: 4 }, gate: 0.86, bass: [['R...R...R...R...', 'R.......R.....A.'], ['R.R.R.R.R.R.R.A.', 'R.....R.R...5.A.'], ['R.R.R.R.R.R.5.A.', 'R.R.8.R.R.5.6.A.']] },
  slowRock: { mix: { chords: 1.5, drums: 0.5 }, square: true, ...rock3, drums: SLOW_POP, comp: SLOW_KEYS, color: 'plain', fills: 'straight', crash: true, late: { snare: 6, comp: 4 }, gate: 0.94, bass: [['R...............', 'R.......5.......'], ['R.....R.R.....A.', 'R.......5.....A.'], ['R.....R.5...8.A.', 'R..R..R.5.5...A.']] },
  twelve: { mix: { chords: -2.5, drums: 2 }, square: true, ...rock3, swing: triplets, drums: TWELVE, comp: TWELVE_KEYS, color: 'plain', fills: 'triplet', crash: true, late: { snare: 6 }, gate: 0.92, bass: [['R.....5.....', 'R.........A.'], ['R....R5..A..', 'R..3..5..6..'], ['R..3.R5..6.A', 'R.R5.56..A..']] },
  soul: { ...rock3, drums: SOUL, comp: SOUL_KEYS, color: 'jazz', fills: 'straight', crash: true, late: { snare: 9, comp: 4 }, gate: 0.78, swing16: 0.53, bass: [['R.......5.....A.', 'R.....R.....5.A.'], [['R.....5.8..6..5.', 'R..R....5.6...A.'], ['R..R..3.5.....A.', 'R..R..5.6.5...A.']], [['R..R..5.8..7..5.', 'R.R...3.5.6.8.A.'], ['R..5..8..R5.6.A.', 'R..5..6..5..3.A.']]] },
  rnb: { mix: { chords: 0.5 }, ...rock3, drums: RNB, comp: RNB_KEYS, color: 'jazz', fills: 'straight', late: { snare: 16, hat: 2, bass: 6, comp: 8 }, gate: 0.84, swing16: 0.59, bass: [['R...............', 'R......R......A.'], [['R......R..5.....', 'R......x.R..5.A.'], ['R..x......R..5..', 'R......R..3..A..']], [['R..R...8..5..x.A', 'R......R.x5.6.A.']]] },
  funk: { mix: { chords: 1.5, bass: 0.5, drums: 0.5 },
    ...rock3, drums: FUNK, comp: FUNK_KEYS, color: 'jazz', fills: 'straight', crash: true, late: { snare: 5, comp: 2 }, gate: 0.6, swing16: 0.54,
    bass: [[['R.........R.....', 'R.........5.6...'], ['R..R............', 'R..R......5...A.']], [['R..R..8...x.7.5.', 'R..R......5.7.x.'], ['R.....x.R.R...7.', 'R..x..8..7.5..A.'], ['R..xR.....57..8.', 'R..xR...x.5.x.A.']], [['R.x8..R.x.R.7.8.', 'R.x8..7..5.x3.A.'], ['RxR...8.x7.5R.x.', 'RxR...8..x57..A.']]],
  },
  jazzFunk: { mix: { chords: 1.5, drums: 0.5 },
    ...rock3, drums: FUNK, comp: FUNK_KEYS, color: 'jazz', fills: 'straight', crash: true, late: { snare: 6, comp: 4 }, gate: 0.7, swing16: 0.56,
    bass: [[['R.....R.....5...', 'R.........5...A.'], ['R..R......5.....', 'R..R..........A.']], [['R..R....5.7.8...', 'R..R....x.5...A.'], ['R.....5..7..8.x.', 'R.....R.x.5.6.A.']], [['R..5..7.8..7..5.', 'R..R..x.3.5.x.A.'], ['R.x5..8.x.7.5.R.', 'R..5..7..5..3.A.']]],
  },
  smooth: { mix: { drums: 1 }, ...rock3, drums: SMOOTH, comp: SMOOTH_KEYS, color: 'jazz', fills: 'straight', late: { snare: 8, comp: 6 }, gate: 0.88, swing16: 0.54, bass: [['R.........5.....', 'R......R......A.'], [['R......R..5.....', 'R......R..5.6.A.'], ['R..R......5..8..', 'R.........5...A.']], [['R..R..5...8..5..', 'R......R..5.7.A.']]] },
  disco: { mix: { chords: 1, drums: -1.5 }, square: true, ...rock3, drums: DISCO, comp: DISCO_KEYS, color: 'jazz', fills: 'straight', crash: true, gate: 0.62, bass: [['R...R...R...R...', 'R.....R.R...8...'], ['R.8.R.8.R.8.R.8.', ['R.8.R.8.R.8.R.8.', 'R.8.R.8.5.8.7.A.']], [['R.88R.88R.88R.88', 'R.8.R.8.5.6.8.A.'], ['R..8..R.8.R.8.5.', 'R..8..R.8.5.6.A.']]] },
  reggae: { mix: { chords: 4.5, bass: -0.5 }, square: true, ...rock3, drums: REGGAE, comp: REGGAE_KEYS, color: 'plain', fills: 'straight', late: { bass: 6, snare: 4 }, gate: 0.74, swing16: 0.6, bass: [['R.......5...R...', ['R...R...3...5...', 'R.......5.......']], [['R..R..3.5...5...', '....R...5...3...'], ['R...3.5.....R...', 'R...3.5.6...5...']], [['R..R..5.8...5...', 'R..R..3.5.3.R...']]] },
  country: { mix: { bass: -0.5 }, square: true, ...rock3, drums: COUNTRY, comp: COUNTRY_KEYS, comp3: [[h('....d...d...', 'B...........')], [h('....d.u.d.u.', 'B...........')], [h('....d.u.d.u.', 'B...........')]], strum: true, color: 'plain', fills: 'straight', crash: true, gate: 0.82, bass: [['R.......f.......'], ['R.......f.......', ['R.......f.......', 'R.......5.....A.']], [['R.......f.......', 'R...R...5...A...'], 'R.....R.f.....f.']] },
  bluegrass: { mix: { bass: 1.5 }, square: true, ...rock3, drums: BLUEGRASS, comp: BLUEGRASS_KEYS, comp3: [[h('..d.d.', 'B.....')], [h('..dudu', 'B.....')], [h('..dudu', 'B.....')]], bass3: [['R.....'], ['R...f.', 'R...A.'], ['R.5.A.']], strum: true, color: 'plain', fills: 'none', gate: 0.8, late: { bass: -4 }, bass: [['R...f...'], ['R...f...', ['R...f...', 'R...5.A.']], [['R...f...', 'R.3.5.A.'], 'R...f...']] },
  gypsy: { mix: { chords: -1, bass: 1.5 }, square: true, swing: (bpm) => Math.max(0.56, jazzSwing(bpm)), drums: GYPSY, drums3: 'brushes', bass: [['R...f...'], ['R...f...', ['R...f...', 'R...5.A.']], [['R...f...', 'R.3.5.A.'], ['R.5.8.5.', 'R.3.5.A.']]], bass3: 'waltz', comp: GYPSY_KEYS, comp3: [[h('m.X.X.')], [h('m.X.X.')], [h('m.X.Xu')]], color: 'jazz', fills: 'none', gate: 0.8 },
  tango: { mix: { bass: 1, drums: 1.5 }, square: true, drums: TANGO, drums3: TANGO3, bass: [['R...5...'], ['R.R.5.5.', 'R.5.R.5.'], [['R.R.5.5.', 'RR.R5.5.'], 'R.5.8.5.']], bass3: [['R...5.'], ['R.5.5.'], ['R.5.A.']], comp: TANGO_KEYS, comp3: POP3, color: 'plain', fills: 'none', gate: 0.55 },
}

const BY_STYLE: Record<string, string> = {
  'Jazz-Swing Two/Four': 'two', 'Jazz-Ballad Even': 'balladEven', 'Jazz-Funk': 'jazzFunk', 'Jazz-Shuffle': 'shuffle', 'Pop-Shuffle': 'popShuffle',
  'Latin-Cuba: Son Montuno 2–3': 'son', 'Latin-Cuba: Cha Cha Cha': 'chacha', 'Pop-Rock 12/8': 'twelve', 'Pop-RnB': 'rnb', 'Pop-Smooth': 'smooth', 'Pop-Bluegrass': 'bluegrass',
}
const BY_FAMILY: Record<StyleDef['family'], string> = {
  swing: 'swing', twofeel: 'two', ballad: 'balladEven', balladSwing: 'ballad', waltz: 'swing', bossa: 'bossa', samba: 'samba', latin: 'latin', bolero: 'bolero', afro: 'afro',
  even8: 'even', rock: 'rock', funk: 'funk', soul: 'soul', shuffle: 'shuffle', reggae: 'reggae', country: 'country', gypsy: 'gypsy', disco: 'disco', tango: 'tango', popBallad: 'slowRock',
}

export const grooveOf = (style: StyleDef): Groove => G[BY_STYLE[style.id] ?? BY_FAMILY[style.family]]
export const SWING = G.swing
/** a ballad's double-time chorus: swing on sticks, twice as fast */
export const DOUBLE: Groove = { ...G.swing }
