import { expect, test } from 'bun:test'
import { reviewImport } from './importReview'
import { encodeLink, parseLink, type Song } from './ireal'

const lib = (await Bun.file(new URL('../../public/data/library.json', import.meta.url)).json()) as {
  songs: [string, string, string, string, number, string, string, number, number, string][]
}
const songs: Song[] = lib.songs.map((r) => ({ id: r[9], title: r[0], composer: r[1], style: r[2], key: r[3], transpose: r[4], music: r[5], groove: r[6], bpm: r[7], repeats: r[8] }))
const shared = (s: Song[]) => parseLink(encodeLink(s)).songs
const tune: Song = { id: 'u1', title: 'Blue Test', composer: 'Miles Davis', style: 'Medium Swing', key: 'F', transpose: 0, music: '[T44F7   |Bb7   |F7   |C7   Z', groove: '', bpm: 0, repeats: 3 }
const review = (s: Partial<Song>, library = [tune]) => reviewImport(shared([{ ...tune, ...s }]), library)[0]

test('every library song comes back from its own link as the same song', () => {
  const back = reviewImport(shared(songs), songs)
  expect(back.flatMap((x, i) => (x.kind === 'same' ? [] : [[songs[i].title, ...x.diffs]]))).toEqual([])
})
test('the same chart is skipped, spacing and implied settings aside', () => {
  expect(review({})).toMatchObject({ kind: 'same', match: tune })
  expect(review({ title: 'BLUE TEST', groove: 'Jazz-Medium Swing', bpm: 120 }).kind).toBe('same')
})
test('any difference is listed', () => {
  expect(review({ music: tune.music.replace('C7', 'Db7') }).diffs).toEqual(['different chords'])
  expect(review({ music: tune.music.replace('[T44', '[*AT44') }).diffs).toEqual(['different layout or text'])
  expect(review({ key: 'B-' }).diffs).toEqual(['key Bm, yours is F'])
  expect(review({ bpm: 200 }).diffs).toEqual(['200 bpm, yours is 120'])
  expect(review({ repeats: 5 }).diffs).toEqual(['different repeats'])
  expect(review({ style: 'Bossa Nova' }).diffs).toEqual(['plays as Bossa Nova, yours as Medium Swing', '140 bpm, yours is 120'])
})
test('another tune with the same title is new', () => {
  expect(review({ composer: 'Carole King' }).kind).toBe('new')
  expect(review({ composer: 'Davis' }).kind).toBe('differs')
})
test('the closest of several versions is compared', () => {
  const other = { ...tune, id: 'u2', key: 'Bb' }
  expect(review({ key: 'Bb' }, [tune, other])).toMatchObject({ kind: 'same', match: other })
})
test('a song twice in one import is added once', () => {
  const got = reviewImport(shared([tune, tune, { ...tune, key: 'Bb' }]), [])
  expect(got.map((x) => [x.kind, x.repeatOf])).toEqual([['new', undefined], ['same', 0], ['new', undefined]])
})
