import { expect, test } from 'bun:test'
import { styleFor } from './styles'

const id = (groove: string, label = '') => styleFor(groove, label).id

test('the groove decides, whatever the label says (as in iReal Pro)', () => {
  expect(id('Jazz-Medium Swing', 'Bossa Nova')).toBe('Jazz-Medium Swing')
  expect(id('Pop-Rock 12/8', 'Soul Ballad')).toBe('Pop-Rock 12/8')
})
test('labels without a groove', () => {
  const played = {
    'Modern Ballad': 'Jazz-Ballad Swing',
    'Soul Ballad': 'Pop-Ballad',
    'Up Swing': 'Jazz-Medium Up Swing',
    Uptempo: 'Jazz-Up Tempo Swing',
    Song: 'Jazz-Medium Swing',
    Son: 'Latin-Cuba: Son Montuno 2–3',
    'Cuban Son': 'Latin-Cuba: Son Montuno 2–3',
    ...Object.fromEntries(['RnB', "R'n'B", 'R&B', 'R & B', 'R and B', 'Soul'].map((l) => [l, 'Pop-Soul'])),
  }
  for (const [label, want] of Object.entries(played)) expect([label, id('', label)]).toEqual([label, want])
})
test('iReal grooves we lack use the nearest one', () => {
  expect(id('Jazz-Long Notes')).toBe('Jazz-Ballad Swing')
  expect(id('Pop-House')).toBe('Pop-Disco')
  expect(id('Latin-Cuba: Son Montuno 3–2')).toBe('Latin-Cuba: Son Montuno 2–3')
})
