import { expect, test } from 'bun:test'
import { STYLES, styleFor } from './styles'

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
    Blues: 'Blues-Chicago Shuffle',
    'Medium Blues': 'Blues-Chicago Shuffle',
    'Slow Blues': 'Blues-Slo-Mo',
    'Fast Blues': 'Blues-Flat Tire',
    'Jazz Blues': 'Jazz-Medium Swing',
    Shuffle: 'Jazz-Shuffle',
    'Slow Shuffle': 'Jazz-Slow Swing',
    Choro: 'Latin-Brazil: Samba',
    ...Object.fromEntries(['RnB', "R'n'B", 'R&B', 'R & B', 'R and B', 'Soul'].map((l) => [l, 'Pop-Soul'])),
  }
  for (const [label, want] of Object.entries(played)) expect([label, id('', label)]).toEqual([label, want])
})
test('a style is found by its own name', () => {
  for (const s of STYLES.filter((x) => x.group === 'Blues' || /^(Salsa|Brazilian)/.test(x.id))) {
    expect([s.name, id('', s.name)]).toEqual([s.name, s.id])
    expect(id('', s.name.normalize('NFD'))).toBe(s.id)
  }
})
test('iReal grooves we lack use the nearest one', () => {
  expect(id('Jazz-Long Notes')).toBe('Jazz-Ballad Swing')
  expect(id('Blues-Muddy')).toBe('Blues-Chicago Shuffle')
  expect(id('Blues-Lucille')).toBe('Blues-Slo-Mo')
  expect(id('Blues-Nola')).toBe('Blues-Gospel')
  expect(id('Blues-Texas Rock')).toBe('Pop-Rock')
  expect(id('Blues-Funky')).toBe('Pop-Funk')
  expect(id('Blues-Stax')).toBe('Pop-Soul')
  expect(id('Brazilian-Afoxé')).toBe('Latin-Brazil: Samba')
  expect(id('Pop-House')).toBe('Pop-Disco')
  expect(id('Latin-Cuba: Son Montuno 3–2')).toBe('Latin-Cuba: Son Montuno 2–3')
})
