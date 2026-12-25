// Four bands behind one front: the app only talks to this file, and the listener picks who plays.
import type { Song } from '../lib/ireal'
import * as v1 from './engineV1'
import type { PlaySettings } from './engineV1'
import * as v2 from './v2/engine'
import * as v3 from './v3/engine'
import * as v4 from './v4/engine'

export {
  barPosition, countInClick, DEFAULT_SETTINGS, effectiveTempo, formOrder, INSTRUMENTS, makeLoop, MAX_PRACTICE_TEMPO, MIN_PRACTICE_TEMPO,
  practiceTempoAt, practiceTempoRamp, RANDOM_KEY, resolveStyle,
} from './engineV1'
export type { Performance, PlayerListener, PlaySettings, SampleLoop, Visual } from './engineV1'

export const COMPS = ['comp-v1', 'comp-v2', 'comp-v3', 'comp-v4'] as const
export type Comp = (typeof COMPS)[number]
const KEY = 'jazzbook-comp'
const known = (x: unknown): x is Comp => COMPS.includes(x as Comp)

function firstComp(): Comp {
  try {
    // a link can ask for one: ?comp=comp-v3
    const url = new URL(location.href)
    const asked = url.searchParams.get('comp')
    if (known(asked)) {
      localStorage.setItem(KEY, asked)
      // once: a reload keeps whatever was picked since
      url.searchParams.delete('comp')
      history.replaceState(history.state, '', url)
    }
    const saved = localStorage.getItem(KEY)
    if (known(saved)) return saved
  } catch {
    // no browser, or no storage
  }
  return 'comp-v1'
}

let comp = firstComp()
type Engine = typeof v1
const engines: Record<Comp, Engine> = { 'comp-v1': v1, 'comp-v2': v2 as unknown as Engine, 'comp-v3': v3 as unknown as Engine, 'comp-v4': v4 as unknown as Engine }
const engine = () => engines[comp]

export const currentComp = () => comp
const onChange = new Set<() => void>()
/** hear about a new band being picked */
export function onComp(fn: () => void) {
  onChange.add(fn)
  return () => void onChange.delete(fn)
}

export const buildPerformance: Engine['buildPerformance'] = (...a) => engine().buildPerformance(...a)
export const renderWav: Engine['renderWav'] = (...a) => engine().renderWav(...a)
export const renderMidi: Engine['renderMidi'] = (...a) => engine().renderMidi(...a)
export const practiceShift: Engine['practiceShift'] = (...a) => engine().practiceShift(...a)
export const fetchingSounds = () => Object.values(engines).some((e) => e.fetchingSounds())
export function newKeySeed(seed = Math.floor(Math.random() * 2 ** 31)) {
  for (const e of Object.values(engines)) e.newKeySeed(seed)
}

/** whoever is playing; listeners hear from all of them, so they never have to know */
export const player = new Proxy(v1.player, {
  get(_, key) {
    if (key === 'subscribe' || key === 'onError')
      return (fn: never) => {
        const off = COMPS.map((c) => (engines[c].player[key] as (fn: never) => () => void)(fn))
        return () => off.forEach((f) => f())
      }
    const p = engine().player
    const value = Reflect.get(p, key, p)
    return typeof value === 'function' ? value.bind(p) : value
  },
  set(_, key, value) {
    const p = engine().player
    return Reflect.set(p, key, value, p)
  },
})

/** hands the tune over to another band, from the start of the bar being played */
export function setComp(next: Comp) {
  if (next === comp) return
  const p = engine().player
  const { playing, song, settings, position: at } = p
  if (playing) p.stop(false)
  comp = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // private window
  }
  for (const f of onChange) f()
  if (playing && song) takeOver(song, settings, at)
}

function takeOver(song: Song, s: PlaySettings, at: v1.Visual | null) {
  if (!at || at.order < 0) void engine().player.play(song, s)
  else if (s.loop && at.loop) void engine().player.play(song, { ...s, countIn: 'off' }, at.measure - Math.min(...s.loop), at.chorus)
  else void engine().player.play(song, { ...s, countIn: 'off', intro: false }, at.order)
}
