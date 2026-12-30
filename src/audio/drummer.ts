// The drummer. Swing is improvised around the ride: which off-beats sound is drawn from bars of real
// trio drummers, the left hand and foot answer the piano, and fills lead into new sections. Other
// grooves are written patterns that grow over a phrase, with the kick on the bass player's notes.
// Velocities are kept low: the drums carry the time from behind the band.
import type { Drum } from './drums'
import { bell, bpmOf, pick, weighted, type Rand } from './feel'
import type { Bar, Groove, Span, Timeline, Unit } from './form'
import type { BassNote } from './bass'
import type { Hit } from './comp'
import { OFFBEATS } from './learned'

export interface DrumHit { p: number; drum: Drum; vel: number; bar: Bar; raw?: boolean; delay?: number; /** how long a brush sweeps, in pulses */ sweep?: number }

interface Beat { grid: 2 | 3 | 4; rows: Partial<Record<Drum, string>>; min?: number; max?: number }
const B = (grid: 2 | 3 | 4, rows: Partial<Record<Drum, string>>, min = 0, max = 1): Beat => ({ grid, min, max, rows: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.replace(/[ |]/g, '')])) })

/** digits are velocities in tenths; rows repeat after one or two bars */
const BEATS: Partial<Record<Groove, Beat[]>> = {
  bossa: [
    B(2, { hat: '42 32 42 33', kick: '4. .3 4. .3', rim: '5. .5 .. 5. | .. 5. .5 ..', hatFoot: '.. 3. .. 3.' }, 0, 0.6),
    B(2, { shaker: '53 43 53 43', kick: '4. .3 4. .3', rim: '.. 5. .5 .. | 5. .5 .. 5.', hatFoot: '.. 3. .. 3.' }),
    B(2, { ride: '43 33 43 34', kick: '5. .3 5. .4', rim: '5. .5 .. 5. | .. 5. .. .5', hatFoot: '.. 4. .. 4.' }, 0.62),
    B(2, { hat: '42 33 42 32', kick: '4. .3 4. .3', rim: '5. .5 .5 .. | .. 5. .5 .5', hatFoot: '.. 3. .. 3.' }),
    B(2, { brushTap: '42 34 42 34', kick: '4. .3 4. .3', rim: '.. .5 .. 5. | .. 5. .5 ..', hatFoot: '.. 3. .. 3.' }, 0, 0.55),
  ],
  samba: [
    B(2, { shaker: '64 45 64 45', kick: '3. .3 6. .3', rim: '5. 4. 55 .4 | .4 .5 5. 4.', hatFoot: '.. 3. .. 3.' }),
    B(2, { hat: '53 35 53 35', kick: '3. .3 6. .3', ghost: '54 33 54 53 | 33 54 53 35', hatFoot: '.. 3. .. 3.', tom: '.. .. 4. ..' }, 0.5),
    B(2, { ride: '53 45 53 45', kick: '4. .3 6. .4', rim: '5. 4. 55 .4 | .4 .5 5. 4.', tambourine: '.. .4 .. .4' }, 0.68),
    B(2, { shaker: '64 45 64 45', kick: '3. .3 6. .3', tambourine: '4. 34 .4 3. | .4 3. 43 .4', rim: '.. 5. .5 .. | 5. .5 .. 5.', hatFoot: '.. 3. .. 3.' }),
  ],
  latin: [
    B(2, { rim: '.4 4. 4. 44 | 5. 4. 44 .4', kick: '.. .4 .. 3.', congaSlap: '.. 5. .. ..', congaHigh: '.. .. .. 55', congaLow: '.. .. .. .. | .. .. .5 ..', hatFoot: '.. 3. .. 3.' }),
    B(2, { rideBell: '.4 5. 4. 44 | 5. 4. 45 .4', kick: '.. .5 .. 4.', congaSlap: '.. 5. .. ..', congaHigh: '.. .. .. 65', congaLow: '.. .. .. .. | .. .. .6 ..', clave: '.. 4. 4. .. | 4. .4 .. 4.', hatFoot: '.. 4. .. 4.' }, 0.55),
    B(2, { hat: '42 32 42 32', rim: '.. 5. .. 5. | .. 5. .5 ..', congaSlap: '.. 5. .. .. | .. 5. .4 ..', congaHigh: '.. .. .. 55', congaLow: '.. .. .. .. | .. .. .5 ..', kick: '.. .4 .. 3.' }, 0, 0.6),
    B(2, { cowbell: '5. 43 5. 43', clave: '.. 4. 4. .. | 4. .4 .. 4.', congaSlap: '.. 5. .. ..', congaHigh: '.3 .. .3 55', congaLow: '.. .. .. .. | .. .. .6 ..', kick: '.. .5 .. 4.', hatFoot: '.. 4. .. 4.' }, 0.62),
  ],
  montuno: [
    B(2, { clave: '.. 5. 5. .. | 5. .5 .. 5.', shaker: '42 32 42 32', bongo: '43 33 43 53', congaSlap: '.. 5. .. ..', congaHigh: '.. .. .. 55', congaLow: '.. .. .. .. | .. .. .5 ..' }),
    B(2, { clave: '.. 5. 5. .. | 5. .5 .. 5.', cowbell: '5. 43 5. 43', shaker: '42 32 42 32', congaSlap: '.. 5. .. ..', congaHigh: '.. .. .. 65', congaLow: '.. .. .. .. | .. .. .6 ..', kick: '.. .4 .. 3.' }, 0.55),
    B(2, { clave: '.. 5. 5. .. | 5. .5 .. 5.', guiro: '5. 33 5. 33', bongo: '43 33 43 53 | 43 34 43 55', congaSlap: '.. 5. .. ..', congaHigh: '.. .. .. 55', kick: '.. .3 .. 3.' }),
  ],
  chacha: [
    B(2, { cowbell: '5. 4. 5. 4.', guiro: '5. 33 5. 33', congaSlap: '.. 5. .. ..', congaHigh: '.. .. .. 55', kick: '4. .. .. 3.' }), B(2, { cowbell: '5. 4. 5. 4.', guiro: '5. 33 5. 33', congaSlap: '.. 5. .. ..', congaHigh: '.. .. .. 55', congaLow: '.. .. .5 ..', rim: '.. .. .. .. | .. .. .. 44', kick: '4. .. .. 4.' }, 0.5),
    B(2, { cowbell: '5. 4. 5. 4.', shaker: '42 32 42 32', bongo: '43 33 43 45', congaSlap: '.. 5. .. ..', congaHigh: '.. .. .. 55', kick: '4. .. .. 3.' }),
  ],
  bolero: [
    B(2, { shaker: '42 32 42 32', bongo: '52 33 42 43', congaHigh: '.. .. .. 45', kick: '3. .. .. ..' }), B(2, { shaker: '43 33 43 33', bongo: '53 33 43 43', congaHigh: '.. .. .. 55', congaLow: '.. .. 4. ..', rim: '.. .. .. .. | .. .. 4. ..', kick: '4. .. 2. ..' }, 0.5),
    B(2, { bongo: '52 33 42 43 | 52 33 43 55', brushTap: '3. 32 3. 32', congaHigh: '.. .. .. 45', kick: '3. .. 2. ..' }),
  ],
  even8: [
    B(2, { ride: '42 43 34 42', hatFoot: '.. 4. .. 4.', kick: '3. .. .3 .. | .. .3 .. ..', rim: '.. .. .. 4. | .. .4 .. ..' }),
    B(2, { ride: '53 34 43 53 | 43 53 34 43', hatFoot: '.. 4. .. 4.', kick: '4. .3 .. .. | .3 .. 4. ..', ghost: '.. .4 .. 3. | .. .. .4 .3' }, 0.52),
    B(2, { ride: '63 45 53 64', hatFoot: '.. 5. .. 5.', kick: '5. .. .4 .. | .. .4 .. .4', snare: '.. .. .4 .. | .. .4 .. ..', ghost: '.. .3 .. 33' }, 0.7),
    B(2, { ride: '43 34 43 43 | 34 43 43 34', hatFoot: '.. 4. .. 4.', kick: '3. .. .. .3 | .. 3. .. ..', rim: '.. .4 .. .. | .. .. 4. .4' }, 0, 0.6),
    B(2, { rideBell: '3. .3 .3 .. | 3. .3 .. 3.', hat: '32 23 32 32', kick: '4. .3 .. 3. | .. .3 4. ..', rim: '.. .. .. 4. | .. .. .. 4.', ghost: '.. .3 .. .. | .3 .. .. .3' }, 0.45),
  ],
  smooth: [
    B(4, { shaker: '4232 4232 4232 4232', kick: '6... .... ..5. .... | 6... ...4 ..5. ....', rim: '.... 5... .... 5...' }, 0, 0.55),
    B(4, { hat: '4232 4232 4232 4233', kick: '6... ...4 ..5. ....', snare: '.... 5... .... 5...', ghost: '.... ...2 .2.. ..2.' }, 0.45),
    B(4, { hat: '4.32 4.32 4.32 4.32', shaker: '3232 3232 3232 3232', kick: '6... .... .4.. ..4. | 6... ..4. ..5. ....', rim: '.... 5... .... 5..3' }),
    B(4, { ride: '4.3. 4.32 4.3. 4.32', kick: '6... ...4 ..5. .... | 6... .... .45. ....', snare: '.... 5... .... 5...', ghost: '.... ...2 .2.. ...2' }, 0.62),
  ],
  rnb: [
    B(4, { hat: '4.32 4.3. 4.32 4.3.', kick: '7... ...4 .5.. .... | 7... .... ..5. ...4', rim: '.... 6... .... 6...' }, 0, 0.55),
    B(4, { hat: '4232 4.32 4232 4.33', kick: '7... ...4 .5.. ....', snare: '.... 5... .... 5...', ghost: '.... ...2 ..2. .2..' }, 0.45),
    B(4, { hat: '4.3. 4.32 4.3. 4.32', kick: '7... ..4. ...4 .... | 7..4 .... ..5. ....', rim: '.... 6... .... 6...', ghost: '.... .... .2.. ...2' }),
  ],
  soul: [
    B(4, { hat: '4.3. 4.3. 4.3. 4.3.', kick: '6... ..4. .5.. .... | 6... ..4. 5... ..4.', snare: '.... 5... .... 5...', ghost: '.... ...2 ..2. ....' }),
    B(4, { hat: '5.4. 5.4. 5.4. 5.43', kick: '7..4 ..5. 5... ..4.', snare: '.... 6... .... 6...', ghost: '.... ...3 .2.. ...3', tambourine: '.... 4... .... 4...' }, 0.6),
    B(4, { hat: '4.3. 4.32 4.3. 4.3.', kick: '6... ..5. ..5. .... | 6.4. .... ..5. ..4.', snare: '.... 5... .... 5...', ghost: '...2 .... .2.. ...2' }),
    B(4, { ride: '5.3. 5.3. 5.3. 5.3.', kick: '7... ..5. 5..4 .... | 7... ..5. 5... ..5.', snare: '.... 6... .... 6...', ghost: '.... ...2 .2.. ....', tambourine: '..3. ..3. ..3. ..3.' }, 0.7),
  ],
  funk: [
    B(4, { hat: '4242 4242 4242 4242', kick: '7... ..5. .4.. .... | 7..4 .... ..5. ....', snare: '.... 6... .... 6...', ghost: '.... ...2 .2.. .2..' }),
    B(4, { hat: '5.42 5.42 5.42 5.42', kick: '7.4. .... .45. ..4. | 7... ...4 .5.. ....', snare: '.... 6... .... 6...', ghost: '..2. ...3 .2.. .3.2' }, 0.5),
    B(4, { hat: '4.32 4.32 4.32 4.32', kick: '7... .... ..5. .5.. | 7..5 .... .... ..4.', snare: '.... 6... .... 6...', ghost: '..2. ..2. .2.. ..2.' }),
    B(4, { hat: '42.2 42.2 42.2 42.2', kick: '7.5. .... ...4 .... | 7... ..5. .5.. ....', snare: '.... 6... .... ..6. | .... 6... .... 6...', ghost: '.... ...2 .3.. 2...' }, 0.4),
    B(4, { rideBell: '4... 4... 4... 4...', hat: '..3. ..3. ..3. ..3.', kick: '7..4 ..5. .... .... | 7... ...5 ..5. ....', snare: '.... 6... .... 6...', ghost: '..2. ...3 .3.. .2.3' }, 0.66),
  ],
  disco: [
    B(4, { kick: '6... 6... 6... 6...', hat: '3.1. 3.1. 3.1. 3.1.', hatOpen: '..3. ..3. ..3. ..3.', snare: '.... 5... .... 5...' }), B(4, { kick: '7... 7... 7... 7...', hat: '4.22 4.22 4.22 4.22', hatOpen: '..4. ..4. ..4. ..4.', snare: '.... 6... .... 6...', tambourine: '..3. ..3. ..3. ..3.' }, 0.6),
    B(4, { kick: '6... 6... 6... 6...', hat: '3.22 3.22 3.22 3.22', snare: '.... 5... .... 5...', shaker: '3233 3233 3233 3233' }, 0, 0.6),
  ],
  rock: [
    B(2, { hat: '43 43 43 43', kick: '6. .. 6. .. | 6. .4 6. ..', snare: '.. 6. .. 6.' }, 0, 0.6),
    B(2, { hat: '54 54 54 54', kick: '7. .5 6. .. | 7. .. 65 ..', snare: '.. 6. .. 6.' }, 0.48),
    B(2, { ride: '54 54 54 54', kick: '7. .5 .5 .. | 7. .5 6. .4', snare: '.. 7. .. 7.' }, 0.72),
    B(2, { hat: '43 43 43 43', kick: '6. .. .5 .. | 6. .. .5 .4', snare: '.. 6. .. 6.' }, 0, 0.66),
    B(2, { hat: '5. 4. 5. 4.', kick: '7. .5 .5 .. | 7. .. 5. .4', snare: '.. 6. .. 6.', tambourine: '.4 .4 .4 .4' }, 0.5),
  ],
  popBallad: [
    B(2, { hat: '32 32 32 32', kick: '5. .. 4. .. | 5. .3 4. ..', rim: '.. 5. .. 5.' }, 0, 0.55),
    B(2, { hat: '43 43 43 43', kick: '6. .3 5. ..', snare: '.. 5. .. 5.' }, 0.45),
    B(2, { ride: '43 43 43 43', kick: '6. .4 5. .3', snare: '.. 6. .. 6.' }, 0.7),
    B(4, { hat: '3.2. 3.2. 3.2. 3.22', kick: '5... .... 4... ...3 | 5... ..3. 4... ....', rim: '.... 5... .... 5...' }, 0, 0.55),
    B(4, { hat: '4.3. 4.32 4.3. 4.3.', kick: '6... ...3 5... .... | 6... .... 5.3. ....', snare: '.... 5... .... 5...', ghost: '.... .... .2.. ...2' }, 0.45),
  ],
  rock128: [
    B(3, { hat: '422 322 422 322', kick: '6.. ... 5.. ... | 6.. ..3 5.. ...', rim: '... 5.. ... 5..' }, 0, 0.55),
    B(3, { hat: '433 433 433 433', kick: '6.. ..4 5.. ...', snare: '... 6.. ... 6..' }, 0.45),
    B(3, { ride: '433 433 433 433', kick: '6.. ..4 5.. ... | 6.. ..4 5.. ..4', snare: '... 6.. ... 6..' }, 0.62),
  ],
  afro: [
    B(3, { rideBell: '5.4 .45 .4. 4.4', kick: '5.. ..3 ... .3.', congaHigh: '... ..4 ... .44', congaLow: '... ... 4.. ...', congaSlap: '... 4.. ... ...', hatFoot: '3.. 3.. 3.. 3..' }),
    B(3, { ride: '534 435 534 435', rideBell: '5.4 .45 .4. 4.4', kick: '6.. ..4 ... .4.', tom: '... ... 3.4 ...', rim: '... 4.. ... 4..', congaHigh: '... ..4 ... .55', hatFoot: '3.. 4.. 3.. 4..' }, 0.58),
    B(3, { shaker: '432 432 432 432', rideBell: '4.4 .4. 4.4 .4.', kick: '5.. ... ... .3.', congaHigh: '... ..4 ... .44', congaLow: '... ... 4.. ...', congaSlap: '... 4.. ... ...' }, 0, 0.6),
  ],
  reggae: [
    B(4, { hat: '3.21 3.2. 3.21 3.2.', kick: '.... 5... .... 5...', rim: '.... 4... .... 4...' }), B(4, { hat: '3.21 3.2. 3.21 3.21', kick: '4... 5... 4... 5...', rim: '.... 4... .... 4... | .... 4..3 .3.. 4...' }, 0.55),
    B(4, { hat: '3.2. 3.21 3.2. 3.2.', kick: '.... .... 6... ....', rim: '.... .... 5... ....', shaker: '..2. ..2. ..2. ..2.' }),
    B(4, { hat: '3.21 3.2. 3.21 3.2.', kick: '5... 5... 5... 5...', snare: '.... .... 5... ....', rim: '...3 .... .... ..3.' }, 0.5),
  ],
  country: [
    B(2, { hat: '42 42 42 42', kick: '6. .. 5. ..', rim: '.. 5. .. 5.' }, 0, 0.55), B(2, { hat: '43 43 43 43', kick: '6. .. 6. .4', snare: '.. 5. .. 5.' }, 0.45),
    B(4, { brushTap: '4.22 5.22 4.22 5.22', kick: '6... .... 5... ....' }, 0, 0.6),
    B(2, { hat: '43 43 43 43', kick: '6. .. 6. .. | 6. .4 6. ..', snare: '.4 5. .4 5.' }, 0.5),
  ],
  bluegrass: [
    B(2, { brushTap: '32 63 32 63', kick: '4. .. 4. ..' }), B(4, { brushTap: '3.22 5.22 3.22 5.23', kick: '5... .... 5... ....' }, 0.55),
    B(4, { brushTap: '3.22 5.23 3.22 5.22', kick: '4... .... 4... ....', rim: '.... .... .... .... | .... .... .... ..3.' }),
  ],
  tango: [
    B(2, { brushTap: '5. 3. 5. 3.', kick: '4. .. 3. ..' }), B(4, { brushTap: '5... 3... 5... 3.22', kick: '4... .... 4... ....', rim: '.... .... .... 3...' }, 0.55),
    B(2, { brushTap: '5. 32 4. 3.', kick: '4. .3 3. ..' }),
  ],
  slowBlues: [
    B(3, { hat: '433 433 433 433', kick: '6.. ... 5.. ..3 | 6.. ..3 5.. ...', rim: '... 5.. ... 5..' }, 0, 0.5),
    B(3, { hat: '533 433 533 433', kick: '6.. ..4 5.. ... | 6.. ..4 5.. ..3', snare: '... 6.. ... 6..', ghost: '... ..2 ... ..2' }, 0.42),
    B(3, { ride: '533 433 533 433', kick: '6.. ..4 5.. ..4', snare: '... 7.. ... 7..', ghost: '..2 ..2 ..2 .23', hatFoot: '... 4.. ... 4..' }, 0.6),
  ],
  chicago: [
    B(3, { hat: '5.3 5.3 5.3 5.3', kick: '6.. ... 5.. ... | 6.. ..3 5.. ...', snare: '... 5.. ... 5..' }, 0, 0.6),
    B(3, { hat: '5.4 5.4 5.4 5.4', kick: '6.. 3.. 5.. 3..', snare: '... 6.. ... 6..', ghost: '..2 ..2 ..2 ..2' }, 0.42),
    B(3, { ride: '5.4 5.4 5.4 5.4', kick: '6.. 3.. 5.. 3.4', snare: '... 6.. ... 6..', ghost: '..2 ..3 ..2 ..3', hatFoot: '... 4.. ... 4..' }, 0.62),
  ],
  // the double shuffle: the left hand plays the whole shuffle too, and leans on two and four
  texas: [
    B(3, { hat: '5.4 5.4 5.4 5.4', kick: '6.. 5.. 6.. 5..', ghost: '3.3 ..3 3.3 ..3', snare: '... 6.. ... 6..' }, 0, 0.62),
    B(3, { ride: '6.4 6.4 6.4 6.4', kick: '7.. 5.. 6.. 5..', ghost: '3.4 ..4 3.4 ..4', snare: '... 7.. ... 7..', hatFoot: '... 4.. ... 4..' }, 0.48),
    B(3, { hat: '6.4 6.4 6.4 6.4', kick: '7.. 5.4 6.. 5..', ghost: '3.4 ..4 3.4 ..4', snare: '... 7.. ... 7..' }, 0.45),
  ],
  // a second line under church tambourine: the snare rolls along the street beat, the bass drum has its big four
  gospel: [
    B(3, { hat: '4.3 4.3 4.3 4.3', kick: '6.. ..4 ... 4.. | 6.. ..4 ... 6..', rim: '... 5.. ... 5..', tambourine: '... 4.. ... 4..' }, 0, 0.55),
    B(3, { ghost: '4.3 ..4 3.3 4.3', snare: '..4 ... ..5 ... | ... 5.. ..4 5..', kick: '6.. ..5 ... 4.. | 6.. ..5 ... 6..', tambourine: '..2 5.. ..2 5..', hatFoot: '... 4.. ... 4..' }, 0.42),
    B(3, { ride: '5.4 5.4 5.4 5.4', ghost: '3.3 ..4 3.3 ..4', snare: '... 6.. ... 6..', kick: '6.. ..5 ... 4.. | 6.. ..5 ... 6..', tambourine: '..3 5.. ..3 5..' }, 0.6),
  ],
  // the feet play the bass player's two notes, the left hand fills in around the congas
  songo: [
    B(2, { hat: '5. 4. 5. 4.', kick: '.. .5 .. 4.', rim: '.. 5. .. .. | .. 5. .. .4', ghost: '.. .. .3 .3', congaSlap: '.. 5. .. ..', congaHigh: '.. .. .. 55' }, 0, 0.6),
    B(2, { cowbell: '5. 4. 5. 4.', kick: '.. .6 .. 5.', snare: '.. 5. .. .. | .. 5. .. .4', ghost: '.3 .. .3 .3 | .3 .3 .3 ..', congaSlap: '.. 5. .. ..', congaHigh: '.. .. .. 55', congaLow: '.. .. .. .. | .. .. .5 ..' }, 0.42),
    B(2, { rideBell: '5. 4. 5. 4.', clave: '.. 4. 4. .. | 4. .4 .. .4', kick: '.. .6 .. 5.', snare: '.. 5. .. .4', ghost: '.3 .. .3 .. | .3 .3 .. .3', tom: '.. .. .. .. | .. .. .4 4.', hatFoot: '.. 4. .. 4.' }, 0.6),
  ],
  // rumba clave, two bells and a backbeat
  timba: [
    B(2, { clave: '.. 5. 5. .. | 5. .5 .. .5', cowbell: '5. 43 5. 43', kick: '.. .5 .. 4.', congaSlap: '.. 5. .. ..', congaHigh: '.. .. .. 55', congaLow: '.. .. .. .. | .. .. .5 ..', guiro: '4. 33 4. 33' }, 0, 0.6),
    B(2, { clave: '.. 5. 5. .. | 5. .5 .. .5', cowbell: '5. 44 5. 44', hat: '4. 4. 4. 4.', kick: '6. .5 .. 5. | .. .5 .. 5.', snare: '.. .. 5. .. | .. .. 5. .4', congaSlap: '.. 5. .. ..', congaHigh: '.. .. .. 65' }, 0.42),
    B(2, { clave: '.. 5. 5. .. | 5. .5 .. .5', rideBell: '5. 45 .4 5. | 5. 4. 45 .4', kick: '6. .6 .. 5. | .4 .6 .. 5.', snare: '.. .. 6. .. | .. .. 6. .5', ghost: '.3 .. .. .3', congaSlap: '.. 5. .. ..', congaHigh: '.3 .. .3 65', congaLow: '.. .. .. .. | .. .. .6 ..' }, 0.6),
  ],
  // the figure on the rim: on the beat to open, between the beats, and two on the beat to close
  partido: [
    B(2, { shaker: '53 43 53 43', kick: '3. .3 6. .3', rim: '6. .5 .5 .. | .5 .. 5. 5.', hatFoot: '.. 3. .. 3.' }, 0, 0.62),
    B(2, { hat: '53 43 53 43', kick: '4. .3 6. .3', snare: '5. .4 .4 .. | .4 .. 5. 5.', tambourine: '32 42 32 42', hatFoot: '.. 3. .. 3.' }, 0.42),
    B(2, { ride: '53 43 53 43', kick: '4. .4 6. .4', rim: '6. .5 .5 .. | .5 .. 6. 5.', tambourine: '43 34 43 34', ghost: '.2 2. .. 22 | .. 22 .. .2', hatFoot: '.. 4. .. 4.' }, 0.6),
  ],
  // zabumba on the kick with its stick on the rim; the triangle on the bell opens between the beats
  baiao: [
    B(2, { rideBell: '23 32 23 32', kick: '6. .6 .. ..', rim: '.. .. .. 5.', shaker: '32 32 32 32' }, 0, 0.62),
    B(2, { rideBell: '24 42 24 42', kick: '7. .6 .. .. | 7. .6 .. .4', rim: '.. .3 .. 5. | .3 .3 .. 5.', tambourine: '.. 3. .. 3.' }, 0.42),
    B(2, { hat: '43 34 43 34', rideBell: '.4 4. .4 4.', kick: '7. .6 .. ..', snare: '.. .. .. 5.', ghost: '33 .3 33 .. | 33 .3 .3 .3' }, 0.6),
  ],
  // alfaias on tom and kick, gongue on the cowbell, the snare drum's accents, the shaker's third sixteenth
  maracatu: [
    B(2, { tom: '6. .. .. .. | 46 .. 46 ..', kick: '6. .. .. .. | .6 .. .6 ..', cowbell: '.5 .. 4. 4.', shaker: '33 53 33 53' }, 0, 0.6),
    B(2, { tom: '6. .. .. .. | 46 .. 46 ..', kick: '6. .. .. .. | .6 .. .6 ..', cowbell: '.5 .. 4. 4.', ghost: '42 24 42 42', shaker: '33 53 33 53' }, 0.42),
    B(2, { tom: '6. .. 5. 5. | 46 .. 46 ..', kick: '6. .. 4. 5. | .6 .. .6 ..', cowbell: '5. 45 5. 4. | 54 .4 5. 4.', ghost: '.2 2. .2 .2', snare: '4. .4 4. 4.', shaker: '43 53 43 53' }, 0.6),
  ],
}

const swingMask = (bpm: number, r: Rand): number => {
  let row = OFFBEATS[0]
  for (const x of OFFBEATS) if (Math.abs(x[0] - bpm) < Math.abs(row[0] - bpm)) row = x
  return weighted(r, Array.from({ length: 16 }, (_, i) => i), (i) => row[i + 1])
}

/** grooves with many strokes at once, brought down to the level of the others */
const LIGHTER: Partial<Record<Groove, number>> = { texas: 0.68, songo: 0.74, timba: 0.74, maracatu: 0.74, baiao: 0.8, partido: 0.88 }

/** where the kick goes with the bass, and never against the backbeat */
const LOCKED = new Set<Groove>(['funk', 'soul', 'rnb', 'smooth', 'rock', 'popBallad', 'rock128'])

export function playDrums(t: Timeline, piano: Hit[], bass: BassNote[], brushes: boolean, r: Rand, closing: Span | null): DrumHit[] {
  const low = new Map<number, number>()
  const at = (p: number) => Math.round(p * 12)
  for (const n of bass) if (!n.ghost) low.set(at(n.p), n.vel)
  const out: DrumHit[] = []
  idea = []
  const accents = piano.filter((h) => h.kind === 'chord' && (h.accent || h.push)).map((h) => h.p)
  let ai = 0
  let beat: Beat | null = null
  let beatFor = ''
  let count = 0
  const lightTwo = r() < 0.5
  const loopBars = t.loop ? new Set(t.bars.map((b) => b.measure)).size : 0
  // 1 at the middle; the busiest kits a touch lighter, so they stay behind the band too
  const quiet = (b: Bar) => (0.76 + 0.5 * b.energy) * (LIGHTER[b.groove] ?? (b.groove === 'disco' || b.groove === 'samba' ? 0.86 : b.groove === 'funk' ? 0.92 : b.groove === 'swing' || b.groove === 'two' || b.groove === 'waltz' ? 1.04 : 1))
  let turn = 0
  // the section's own answers to "does the kick go along here?", one for each step of two bars
  let along: number[] = []

  for (let ui = 0; ui < t.units.length; ui++) {
    const u = t.units[ui]
    const b = u.bar
    const g = b.groove
    const bpm = bpmOf(b)
    const hit = (x: number, drum: Drum, vel: number, raw = false, delay = 0) => {
      if (x < -0.01 || x >= u.n - 0.001) return
      out.push({ p: u.p + x, drum, vel: Math.max(0.04, Math.min(1, vel * quiet(b) + bell(r) * 0.035)), bar: b, raw, delay })
    }
    if (b.trade) {
      solo(u, b, r, out)
      continue
    }
    const lastUnit = u.at + u.n >= b.n
    const phraseEnd = b.toEnd === 1 && lastUnit
    const next = t.bars[b.i + 1]
    // a fill where the form turns over; a short loop only gets one now and then
    const roomy = !t.loop || (loopBars >= 4 && b.chorus % 2 === 1)
    const bigTurn = !!next && next.chorusStart && !next.trade
    const fillChance = !next || !roomy ? 0 : (bigTurn ? 0.75 : 0.42) * (0.45 + b.energy)
    const fill = phraseEnd && u.n >= 3 && r() < fillChance
    const fillAt = fill ? (b.energy > 0.55 && r() < 0.55 ? u.n - 2 : u.n - 1) : u.n + 1

    // a cymbal to open a chorus once the band is warm
    const top = b.pos === 0 && u.at === 0 && b.i > 0 && !t.loop
    if (closing && b.p >= closing.p) continue
    if (top && !brushes && ((b.chorusStart && b.energy > 0.5) || (b.energy > 0.7 && r() < 0.4)) && g !== 'gypsy' && g !== 'tango' && g !== 'bolero' && g !== 'bluegrass') {
      hit(0, 'crash', b.chorusStart ? 0.46 : 0.36)
      hit(0, 'kick', 0.42)
    }

    if (g === 'swing' || g === 'two' || g === 'waltz' || g === 'balladSwing' || g === 'ballad' || g === 'shuffle' || g === 'gypsy') {
      if (g === 'gypsy') {
        // these bands have no drummer: a whisper of brushes once the solos are under way
        if (b.energy > 0.5) for (let i = 1; i < u.n; i += 2) hit(i, 'brushTap', 0.3)
        continue
      }
      const sweep = (i: number, vel: number, len = 1) => out.push({ p: u.p + i, drum: 'brush', vel: Math.max(0.04, vel * quiet(b) + bell(r) * 0.03), bar: b, sweep: len })
      if (brushes && g !== 'swing') {
        for (let i = 0; i < u.n; i++) {
          // one hand goes round, well under the other, which plays the time on the snare: a tap on
          // two and four, a softer one between them, and a skip into the next beat now and then
          const back = i % 2 === 1
          sweep(i, back ? 0.32 : 0.28)
          hit(i, 'brushTap', back ? 0.36 + 0.1 * b.energy : 0.21 + 0.05 * b.energy)
          if (back && r() < 0.45 + 0.4 * b.energy) hit(i + 0.5, 'brushTap', 0.15 + 0.05 * b.energy)
        }
        if (u.n !== 3) for (let i = 1; i < u.n; i += 2) hit(i, 'hatFoot', 0.24)
        if (r() < 0.5) hit(0, 'kick', 0.16)
        if (b.energy > 0.55 && b.pos % 4 === 0 && u.at === 0) hit(0, 'ride', 0.26)
        if (fill) for (const [x, v] of [[u.n - 1, 0.3], [u.n - 2 / 3, 0.22], [u.n - 1 / 3, 0.34]]) hit(x, 'brushTap', v, true)
        continue
      }
      const waltz = u.n === 3
      const mask = swingMask(bpm, r)
      const off = (i: number) => (waltz ? r() < [0.24, 0.62, 0.4][i] : ((mask >> (3 - (i % 4))) & 1) === 1)
      const riding = !(g === 'two' && lightTwo) || b.energy > 0.55
      const cym: Drum = brushes ? 'brushTap' : riding ? 'ride' : 'hat'
      const level = brushes ? 0.42 : riding ? 0.43 : 0.39
      if (brushes) for (let i = 0; i < u.n; i += 2) sweep(i, 0.26, 2)
      for (let i = 0; i < u.n; i++) {
        if (i >= fillAt) break
        const back = waltz ? i === 1 : i % 2 === 1
        // the ride leans on two and four
        hit(i, cym, level * (back ? 1.14 : i === 0 ? 1.0 : 0.94))
        const skip = waltz ? i === 1 || i === 2 : back
        const sounding = off(i)
        if (g === 'shuffle') {
          hit(i + 0.5, cym, level * 0.72)
          hit(i, 'ghost', back ? 0 : 0.16)
          hit(i + 0.5, 'ghost', 0.2)
          if (back) hit(i, 'snare', 0.46)
        } else if (sounding && (skip || r() < 0.18)) hit(i + 0.5, cym, level * 0.7)
        else if (sounding && r() < 0.25 + b.energy * 0.75) {
          // the left hand and the foot talk under the ride
          const x = r()
          hit(i + 0.5, x < 0.62 ? 'ghost' : x < 0.8 ? 'kick' : 'snare', x < 0.62 ? 0.34 : x < 0.8 ? 0.26 : 0.24)
        }
        if (back && !brushes) hit(i, 'hatFoot', 0.34)
        // feathered four to the floor, more felt than heard
        if (!waltz && bpm < 215 && (g !== 'two' || i % 2 === 0)) hit(i, 'kick', i % 2 ? 0.1 : 0.14)
        if (waltz && i === 0) hit(0, 'kick', 0.24)
        // cross-stick on four through a quiet head
        if (!waltz && i === 3 && b.energy < 0.5 && !brushes && b.pos % 8 !== 7 && (g === 'two' || lightTwo)) hit(3, 'rim', 0.32)
      }
      // catch some of the piano's accents
      while (ai < accents.length && accents[ai] < u.p - 0.01) ai++
      for (let k = ai; k < accents.length && accents[k] < u.p + Math.min(u.n, fillAt) - 0.01; k++) {
        if (r() < 0.16 + 0.42 * b.energy && !brushes) hit(accents[k] - u.p, r() < 0.6 ? 'ghost' : r() < 0.6 ? 'snare' : 'kick', 0.32)
      }
      if (fill) swingFill(fillAt, u, hit, r, bigTurn, brushes)
      else if (b.pos % 4 === 3 && lastUnit && u.n === 4 && r() < b.energy * 0.5) hit(3.5, r() < 0.5 ? 'snare' : 'kick', 0.32)
      continue
    }

    const list = BEATS[g]!
    if (!beat || beatFor !== g || (b.pos === 0 && u.at === 0)) {
      const fits = list.filter((x) => b.energy >= x.min! && b.energy <= x.max!)
      const last: Beat | null = beat
      beat = weighted<Beat>(r, fits.length ? fits : list, (x) => (x === last ? 0.5 : 1))
      beatFor = g
      count = 0
      turn = Math.floor(r() * 3)
      along = Array.from({ length: 32 }, () => r())
    }
    const w = beat.grid
    const steps = u.n * w
    const locked = LOCKED.has(g) && low.size > 0
    // every other bar of four says something the first two do not
    const extra = count % 4 === 3 && !fill && u.n === 4 && w !== 3
    for (const [drum, row] of Object.entries(beat.rows) as [Drum, string][]) {
      const from = (count * 4 * w) % row.length
      for (let i = 0; i < steps; i++) {
        const c = row[(from + i) % row.length]
        const x = i / w
        const played = locked && drum === 'kick' ? low.get(at(u.p + x)) : undefined
        if (c === '.') {
          // the bass has a note here: go with the stronger ones
          if (played !== undefined && played > 0.56 && x % 2 !== 1 && x < fillAt && (x % 1 === 0 || along[(from + i) % 32] < 0.55)) hit(x, 'kick', 0.36, w === 3)
          continue
        }
        if (x >= fillAt && drum !== 'kick' && drum !== 'hatFoot' && drum !== 'shaker') continue
        const v = Number(c) / 10
        // small changes: a weak stroke left out, a ghost note not always there
        if (v <= 0.3 && drum !== 'shaker' && drum !== 'hat' && r() < 0.18) continue
        // on its own between the bass notes, the kick only blurs them
        if (locked && drum === 'kick' && played === undefined && x > 0 && along[(from + i) % 32] < 0.6) continue
        if (extra && turn === 0 && drum === 'hat' && x === u.n - 0.5) {
          hit(x, 'hatOpen', v * 0.8)
          continue
        }
        hit(x, drum, v * 0.82, w === 3)
      }
    }
    if (extra) {
      if ('congaHigh' in beat.rows) for (const [x, d, v] of turn ? [[2.5, 'congaHigh', 0.36], [3.5, 'congaHigh', 0.4]] as [number, Drum, number][] : [[2, 'congaLow', 0.38], [2.5, 'congaLow', 0.36]] as [number, Drum, number][]) hit(x, d, v)
      else if (w === 4 && turn === 1) hit(3.75, 'ghost', 0.3)
      else if (w === 4 && turn === 2 && 'snare' in beat.rows) (hit(2.25, 'ghost', 0.26), hit(3.5, 'kick', 0.34))
      else if (g === 'rock' && turn === 1) hit(3.5, 'snare', 0.3)
    }
    count += u.n === 2 ? 0.5 : 1
    if (fill) straightFill(fillAt, u, hit, r, g, w === 3)
  }
  if (closing) {
    const b = t.bars[t.bars.length - 1]
    const soft = brushes || b.groove === 'gypsy' || b.groove === 'bolero' || b.groove === 'tango'
    if (b.groove !== 'gypsy') {
      out.push({ p: closing.p, drum: soft ? 'ride' : 'crash', vel: soft ? 0.24 : 0.36, bar: b })
      out.push({ p: closing.p, drum: 'kick', vel: 0.34, bar: b })
    }
  }
  return out
}

type Put = (x: number, drum: Drum, vel: number, raw?: boolean) => void

function swingFill(from: number, u: Unit, hit: Put, r: Rand, big: boolean, brushes: boolean) {
  const sn: Drum = brushes ? 'brushTap' : 'snare'
  const gh: Drum = brushes ? 'brushTap' : 'ghost'
  const n = u.n
  const third = 1 / 3
  if (from === n - 1) {
    const f = pick(r, [
      () => (hit(n - 1, sn, 0.36, true), hit(n - 1 + third, gh, 0.3, true), hit(n - third, 'kick', 0.36, true)),
      () => (hit(n - 1, gh, 0.34, true), hit(n - 1 + third, sn, 0.34, true), hit(n - third, 'tom', 0.4, true)),
      () => (hit(n - 1, sn, 0.4), hit(n - 0.5, 'kick', 0.4)),
    ])
    f()
    return
  }
  const seq: [number, Drum, number][] = pick(r, [
    [[0, sn, 0.36], [third, gh, 0.28], [2 * third, 'kick', 0.32], [1, 'tom', 0.4], [1 + third, 'tom', 0.32], [2 - third, 'kick', 0.36]],
    [[0, gh, 0.32], [2 * third, sn, 0.4], [1 + third, 'tom', 0.36], [2 - third, sn, 0.4]],
    [[0, sn, 0.36], [2 * third, sn, 0.3], [1, 'kick', 0.34], [1 + third, sn, 0.32], [2 - third, 'tom', 0.42]],
  ] as [number, Drum, number][][])
  for (const [x, d, v] of seq) hit(from + x, d, big ? v * 1.08 : v, true)
  hit(n - 1, 'hatFoot', 0.34)
}

function straightFill(from: number, u: Unit, hit: Put, r: Rand, g: Groove, triplets: boolean) {
  const n = u.n
  if (triplets) {
    for (const [x, d, v] of [[0, 'snare', 0.4], [1 / 3, 'ghost', 0.34], [2 / 3, 'tom', 0.42]] as [number, Drum, number][]) hit(n - 1 + x, d, v, true)
    return
  }
  if (g === 'bossa' || g === 'samba' || g === 'partido' || g === 'baiao' || g === 'maracatu') {
    for (const [x, d, v] of pick(r, [[[0, 'rim', 0.4], [0.5, 'snare', 0.3]], [[0, 'ghost', 0.4], [0.5, 'tom', 0.34]]] as [number, Drum, number][][])) hit(n - 1 + x, d, v)
    return
  }
  if (g === 'latin' || g === 'montuno' || g === 'chacha' || g === 'bolero' || g === 'songo' || g === 'timba') {
    // an abanico into the next phrase
    for (const [x, d, v] of [[0, 'rim', 0.4], [0.25, 'congaHigh', 0.4], [0.5, 'congaHigh', 0.46], [0.75, 'congaLow', 0.5]] as [number, Drum, number][]) hit(n - 1 + x, d, v)
    return
  }
  if (g === 'tango' || g === 'bluegrass') {
    for (const [x, v] of [[0, 0.3], [0.25, 0.24], [0.5, 0.32], [0.75, 0.38]]) hit(n - 1 + x, 'brushTap', v)
    return
  }
  const figures: [number, Drum, number][][] = [
    [[0, 'snare', 0.44], [0.5, 'ghost', 0.36], [0.75, 'snare', 0.44]],
    [[0, 'snare', 0.42], [0.25, 'ghost', 0.32], [0.5, 'tom', 0.46], [0.75, 'tom', 0.42]],
    [[0.5, 'snare', 0.42], [0.75, 'snare', 0.46]],
  ]
  if (from === n - 2) for (const [x, d, v] of [[0, 'snare', 0.42], [0.5, 'ghost', 0.34], [0.75, 'kick', 0.4]] as [number, Drum, number][]) hit(from + x, d, v)
  for (const [x, d, v] of pick(r, figures)) hit(n - 1 + x, d, v)
}

/** four bars alone: a short idea, the idea again somewhere else on the kit, then a build into the band's entrance */
let idea: [number, Drum][] = []
function solo(u: Unit, b: Bar, r: Rand, out: DrumHit[]) {
  const triplets = ['swing', 'two', 'waltz', 'balladSwing', 'shuffle', 'afro', 'rock128', 'slowBlues', 'chicago', 'texas', 'gospel'].includes(b.groove)
  const e = 0.85 + 0.3 * b.energy
  const hit = (x: number, drum: Drum, vel: number) => {
    if (x < u.n - 0.001) out.push({ p: u.p + x, drum, vel: Math.max(0.05, Math.min(1, vel * e + bell(r) * 0.05)), bar: b, raw: triplets })
  }
  const bar = b.tradeBar
  const step = triplets ? 1 / 3 : 0.25
  for (let i = 1; i < u.n; i += 2) hit(i, 'hatFoot', 0.42)
  if (bar === 0 || !idea.length) {
    idea = []
    const n = Math.round(4 / step)
    for (let k = 0; k < n; k++) {
      const strong = k % Math.round(1 / step) === 0
      if (r() < (strong ? 0.62 : triplets && k % 3 === 1 ? 0.3 : 0.45)) idea.push([k * step, strong && r() < 0.35 ? 'kick' : r() < 0.55 ? 'snare' : 'ghost'])
    }
  }
  if (bar < 2) for (const [x, d] of idea) hit(x, bar === 1 && d !== 'kick' && r() < 0.5 ? 'tom' : d, d === 'ghost' ? 0.42 : d === 'kick' ? 0.5 : 0.5)
  else {
    // the build: steady strokes moving around the drums, accents every three
    const n = Math.round(u.n / step)
    for (let k = 0; k < n; k++) {
      const accent = k % 3 === 0
      if (bar === 2 && !accent && r() < 0.35) continue
      hit(k * step, accent ? pick(r, ['snare', 'tom', 'snare'] as Drum[]) : k % 3 === 1 ? 'ghost' : pick(r, ['ghost', 'tom', 'kick'] as Drum[]), (accent ? 0.54 : 0.34) + (bar === 3 ? 0.06 : 0) + 0.05 * (k / n))
    }
    if (bar === 3) hit(u.n - step, 'kick', 0.56)
  }
}
