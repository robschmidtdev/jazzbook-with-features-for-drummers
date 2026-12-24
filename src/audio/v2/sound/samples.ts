// Which recording plays a note or a hit, and getting the recordings.
import { GRAND, PLUCKS, sampleId, UPRIGHT, variants } from '../../acoustic'
import type { Drum } from '../../drums'
import { KIT, kitId } from '../../kit'

const RANGE: Record<string, [number, number]> = {
  piano: [36, 84], epiano: [36, 84], guitar: [40, 76], vibes: [48, 84], organ: [36, 84], strings: [36, 84], bass: [24, 60], ebass: [24, 60],
}

/** the recorded pitch nearest a note (every third semitone is recorded) */
export function basePitch(inst: string, midi: number): number {
  const [lo, hi] = RANGE[inst] ?? RANGE.piano
  return Math.max(lo, Math.min(hi, lo + 3 * Math.round((midi - lo) / 3)))
}

/** picks recordings in turn, so a repeated note is never the same recording twice */
export class Picker {
  private turn = new Map<string, number>()
  private next(key: string, n: number) {
    const t = ((this.turn.get(key) ?? -1) + 1) % n
    this.turn.set(key, t)
    return t
  }
  note(inst: string, midi: number, vel: number, pick?: boolean): string {
    const base = basePitch(inst, midi)
    // a comping hand is a light one: the hard hammer is for the odd accent
    if (inst === 'piano') return sampleId(inst, base, GRAND[vel < 0.55 ? 0 : vel < 0.76 ? 1 : vel < 0.93 ? 2 : 3])
    if (inst === 'bass') return sampleId(inst, base, UPRIGHT[vel < 0.5 ? 0 : vel < 0.8 ? 1 : 2] * 10 + 1 + this.next(`b${base}`, PLUCKS))
    if (inst === 'guitar') {
      if (pick) return sampleId(inst, base, vel < 0.66 ? 3 : 4)
      return sampleId(inst, base, 1 + this.next(`g${base}`, variants(inst, base, 1)))
    }
    return sampleId(inst, base, 0)
  }
  drum(drum: Drum, vel: number): string | undefined {
    const piece = KIT[drum]
    if (!piece) return undefined
    const layers = piece.layers.length
    const layer = Math.min(layers - 1, Math.floor(vel * layers * 0.999))
    return kitId(drum, layer, this.next(`${drum}${layer}`, piece.layers[layer].length))
  }
}

export interface Sound {
  buffer: AudioBuffer
  /** seconds of silence or finger noise before the note speaks */
  lead: number
  /** a stretch that can repeat for as long as the note is held */
  loop?: [number, number]
  /** evens out recordings of one instrument that came at different levels */
  gain: number
  used: number
}

const sounds = new Map<string, Sound>()
const waiting = new Map<string, Promise<Sound | null>>()
let clock = 0
/** decoded audio kept, in samples: about 200 MB */
const KEEP = 50_000_000

export const pendingSounds = () => waiting.size
export const soundReady = (id: string) => sounds.has(id)

/** how long a recording takes to speak */
function leadOf(b: AudioBuffer): number {
  const x = b.getChannelData(0)
  const n = Math.min(x.length, Math.floor(b.sampleRate * 0.2))
  let peak = 0
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x[i]))
  for (let i = 0; i < Math.min(n, b.sampleRate * 0.06); i++) if (Math.abs(x[i]) > peak * 0.3) return Math.max(0, i / b.sampleRate - 0.003)
  return 0
}

/** soundfont notes jump a few decibels from one to the next; the acoustic sets were levelled when built */
const LEVEL: Record<string, number> = { epiano: 0.05, vibes: 0.034, organ: 0.021, strings: 0.026, ebass: 0.041 }
function evenOut(b: AudioBuffer, target: number, from: number): number {
  const x = b.getChannelData(0)
  let sum = 0
  const s = Math.floor(from * b.sampleRate), e = Math.min(x.length, s + Math.floor(0.4 * b.sampleRate))
  for (let i = s; i < e; i++) sum += x[i] * x[i]
  const rms = Math.sqrt(sum / Math.max(1, e - s))
  return Math.max(0.55, Math.min(1.8, target / Math.max(1e-4, rms)))
}

/** blends the end of a held tone into its middle, so it can go round without a seam */
function makeLoop(b: AudioBuffer): [number, number] {
  const start = 1.3, end = Math.min(b.duration - 0.25, 2.75), fade = 0.6
  const s = Math.floor(start * b.sampleRate), e = Math.floor(end * b.sampleRate), f = Math.floor(fade * b.sampleRate)
  for (let c = 0; c < b.numberOfChannels; c++) {
    const x = b.getChannelData(c)
    for (let i = 0; i < f; i++) {
      const k = i / f
      x[e - f + i] = x[e - f + i] * Math.cos((k * Math.PI) / 2) + x[s - f + i] * Math.sin((k * Math.PI) / 2)
    }
  }
  return [s / b.sampleRate, e / b.sampleRate]
}

async function get(ctx: BaseAudioContext, id: string): Promise<Sound | null> {
  for (let tries = 0; ; tries++) {
    try {
      const r = await fetch(`/samples/${id}.mp3`)
      if (!r.ok) throw new Error(String(r.status))
      const buffer = await ctx.decodeAudioData(await r.arrayBuffer())
      const inst = id.slice(0, id.indexOf('/'))
      const s: Sound = { buffer, lead: leadOf(buffer), gain: LEVEL[inst] ? evenOut(buffer, LEVEL[inst], inst === 'strings' ? 0.8 : 0) : 1, used: ++clock }
      if ((inst === 'strings' || inst === 'organ') && buffer.duration > 2.9) s.loop = makeLoop(buffer)
      sounds.set(id, s)
      return s
    } catch {
      if (tries) return null
      await new Promise((r) => setTimeout(r, 400))
    }
  }
}

/** fetches what is missing, in order, a few at a time; resolves with the number that could not be had */
export async function loadSounds(ctx: BaseAudioContext, ids: string[], onEach?: (done: number, all: number) => void, stop?: () => boolean): Promise<number> {
  const want = [...new Set(ids)]
  let done = 0, failed = 0, at = 0
  const worker = async () => {
    while (at < want.length && !stop?.()) {
      const id = want[at++]
      if (!sounds.has(id)) {
        let p = waiting.get(id)
        if (!p) {
          p = get(ctx, id).finally(() => waiting.delete(id))
          waiting.set(id, p)
        }
        if (!(await p)) failed++
      }
      onEach?.(++done, want.length)
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))
  return failed
}

/** the sound, or the closest thing at hand while it is still on its way */
export function soundFor(id: string): { sound: Sound; id: string } | null {
  const hit = sounds.get(id)
  if (hit) {
    hit.used = ++clock
    return { sound: hit, id }
  }
  const [folder, name] = id.split('/')
  if (folder === 'kit') {
    const [drum, layer] = name.split('-')
    for (const [k, sound] of sounds) if (k.startsWith(`kit/${drum}-${layer}`)) return { sound, id: k }
    for (const [k, sound] of sounds) if (k.startsWith(`kit/${drum}-`)) return { sound, id: k }
    return null
  }
  const base = parseInt(name, 10)
  let best: { sound: Sound; id: string } | null = null
  let far = 13
  for (const [k, sound] of sounds) {
    if (!k.startsWith(folder + '/')) continue
    const d = Math.abs(parseInt(k.slice(folder.length + 1), 10) - base)
    if (d < far) {
      far = d
      best = { sound, id: k }
    }
  }
  return best
}

/** lets go of recordings no recent song has used */
export function trimSounds(keep: Set<string>) {
  let total = 0
  for (const s of sounds.values()) total += s.buffer.length * s.buffer.numberOfChannels
  if (total < KEEP) return
  for (const [id, s] of [...sounds].sort((a, b) => a[1].used - b[1].used)) {
    if (total < KEEP * 0.7) break
    if (keep.has(id)) continue
    total -= s.buffer.length * s.buffer.numberOfChannels
    sounds.delete(id)
  }
}
