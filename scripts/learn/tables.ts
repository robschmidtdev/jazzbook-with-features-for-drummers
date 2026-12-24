import { WALK_INTO, WALK_STEP, WALK_TURN } from '../../src/audio/v3/learned'
/** steps of recorded walking lines, inside chords and into the next one, weighted as they occur */
export const learnedTables = () => ({ steps: WALK_STEP.map((x, i) => x * 0.6 + WALK_INTO[i] * 0.4), turn: WALK_TURN })
