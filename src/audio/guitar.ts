// The guitar: which one a style calls for, and which string and fret each note is played on, so that
// a chord uses the recordings of the strings a player would use and a new note stops the old one.
import type { StyleDef } from './styles'
import { STRINGS, type Guitar } from './sounds'

/** nylon for Brazil and Cuba, steel strings for country, an archtop for everything with jazz or blues in it */
export function guitarFor(style: StyleDef): Guitar {
  if (style.family === 'country' || style.family === 'rock' || style.family === 'popBallad') return 'steel'
  if (['bossa', 'samba', 'latin', 'bolero', 'tango', 'songo', 'timba', 'partido', 'baiao', 'maracatu'].includes(style.family)) return style.id === 'Latin-Brazil: Bossa Electric' ? 'archtop' : 'nylon'
  return 'archtop'
}

const cache = new Map<string, number[] | null>()
/** a string for each note of a chord, low to high: neighbouring strings, within four frets, as high up the strings as it goes */
export function strings(notes: number[]): number[] | null {
  const key = notes.join()
  let out = cache.get(key)
  if (out !== undefined) return out
  out = null
  for (let s = 6 - notes.length; s >= 0 && !out; s--) {
    const at = notes.map((n, i) => n - STRINGS[s + i])
    const stopped = at.filter((x) => x > 0)
    if (at.every((x) => x >= 0 && x <= 12) && (!stopped.length || Math.max(...stopped) - Math.min(...stopped) <= 3)) out = notes.map((_, i) => s + i)
  }
  if (cache.size > 20000) cache.clear()
  cache.set(key, out)
  return out
}

/** a string for one note, below `under` if it can be */
export function stringFor(midi: number, under = 6): number {
  for (let s = under - 1; s >= 0; s--) if (midi - STRINGS[s] >= 0 && midi - STRINGS[s] <= 9) return s
  return Math.max(0, STRINGS.findLastIndex((x) => x <= midi))
}

const forms = new Map<string, { notes: number[]; strings: number[] }>()
/**
 * A strummed chord over five or six strings with its root in the bass, the shapes of songbooks and
 * barre chords: every string plays a note of the chord inside four frets, open strings where they fit.
 */
export function strumForm(root: number, tones: number[], min = 0): { notes: number[]; strings: number[] } {
  const key = `${root}/${tones.join()}/${min}`
  let best = forms.get(key)
  if (best) return best
  const pcs = tones.map((x) => (root + x) % 12)
  let cost = Infinity
  for (let low = min; low <= 8; low++) for (const bass of [0, 1, 2]) {
    const notes: number[] = []
    const on: number[] = []
    const frets: number[] = []
    for (let s = bass; s < 6; s++) {
      const options = [0, low, low + 1, low + 2, low + 3].filter((f, i, a) => a.indexOf(f) === i && (f > 0 || low <= 2) && pcs.includes((STRINGS[s] + f) % 12))
      const f = s === bass ? options.find((x) => (STRINGS[s] + x) % 12 === root) : options.sort((a, b) => Number(on.length > 2 && notes.some((n) => (n - STRINGS[s] - a) % 12 === 0)) - Number(on.length > 2 && notes.some((n) => (n - STRINGS[s] - b) % 12 === 0)) || a - b)[0]
      if (f === undefined) break
      notes.push(STRINGS[s] + f)
      on.push(s)
      frets.push(f)
    }
    if (notes.length < 6 - bass || notes.length < 4) continue
    const stopped = frets.filter((f) => f > 0)
    const bar = Math.min(...stopped)
    // the first finger can lie across the strings when nothing rings open
    const fingers = stopped.length - (frets.includes(0) ? 0 : Math.max(0, stopped.filter((f) => f === bar).length - 1))
    if (fingers > 4) continue
    const missing = pcs.filter((p) => !notes.some((n) => n % 12 === p)).length
    const c = missing * 4 + low * 0.45 + bass * 0.6 - (frets.filter((f) => f === 0).length) * 0.3
    if (c < cost) (cost = c, best = { notes, strings: on })
  }
  best ??= { notes: [], strings: [] }
  forms.set(key, best)
  return best
}
