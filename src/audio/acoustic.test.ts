import { expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { sampleId, takes } from './acoustic'
import { KIT, kitFile } from './kit'

test('every recording of the bass, the other instruments and the kit ships with the app', () => {
  const there = (path: string) => expect([path, existsSync(new URL(`../../public${path}`, import.meta.url))]).toEqual([path, true])
  for (const [inst, lo, hi] of [['bass', 24, 60], ['ebass', 24, 60], ['vibes', 48, 84], ['organ', 36, 84], ['strings', 36, 84]] as const)
    for (let base = lo; base <= hi; base += 3) for (const take of takes(inst)) there(`/samples/${sampleId(inst, base, take)}.mp3`)
  for (const [drum, piece] of Object.entries(KIT)) piece.layers.forEach((names, layer) => names.forEach((_, rr) => there(kitFile(drum, layer, rr))))
})
