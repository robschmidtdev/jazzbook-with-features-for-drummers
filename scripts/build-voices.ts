// Builds the piano, Rhodes, guitars and brushes into public/samples/v4 (needs ffmpeg, unzip and curl; downloads about 1.5 GB).
//   piano:   Salamander Grand Piano by Alexander Holm (CC BY 3.0), a Yamaha C5
//   rhodes:  jRhodes3d by Jeff Learman (CC BY 4.0), a 1977 Rhodes Mark I
//   nylon:   Meta Nylon Guitar (CC0)
//   steel:   Meta Steel Guitar (CC0)
//   archtop: Shinyguitar by Karoryfer Samples (CC0), pickup and microphone mixed
//   brush:   Big Rusty Drums by Karoryfer Samples (CC0), brushes on a 14 inch snare drum
// Every note is trimmed to its attack, tuned, brought to the same loudness (the player sets the
// dynamics) and encoded as VBR MP3; the guitars, the Rhodes and the brushes as mono.
// Usage: bun scripts/build-voices.ts [--force] [piano|rhodes|nylon|steel|archtop|brush]...
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { ARCHTOP, archtopId, FRETS, PIANO, pianoId, RHODES, rhodesId, SCRATCHES, scratchId, STIRS, stirId, STRINGS, stringId, STROKE_STRINGS, STROKES, TAPS, tapId } from '../src/audio/sounds'

const force = process.argv.includes('--force')
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const CACHE = process.env.SAMPLE_CACHE ?? '/tmp/jazzbook-sample-cache-v4'
const RATE = 44100
mkdirSync(CACHE, { recursive: true })

const GITHUB = 'https://raw.githubusercontent.com/sfzinstruments'
const SALAMANDER = `${GITHUB}/SalamanderGrandPiano/3382bf9496bba2486f5ab0de55a264d1dfc38404/Samples`
const JRHODES = `${GITHUB}/jlearman.jRhodes3d/4508215a0ec6613a2af19d6f4dc7b329e0e7bba0/jRhodes3d-mono`
const SHINY = `${GITHUB}/karoryfer.shinyguitar/57243cca85277dbcc120ce17c6178032f93c80f3/Samples`
const RUSTY = `${GITHUB}/karoryfer.big-rusty-drums/f07ce00df34a46b6b08375be56fe116cf15782bc/Samples/snare_14`
const META = (g: string) => `https://github.com/facebookincubator/Meta-open-sound/releases/download/meta-${g}-guitar-v1.0.1/meta-open-sound-meta-${g}-guitar-wav.zip`

const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLAT = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b']
const octave = (m: number) => Math.floor(m / 12) - 1

function run(cmd: string, args: string[]): Buffer {
  const r = spawnSync(cmd, args, { maxBuffer: 1 << 30 })
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}\n${r.stderr}`)
  return r.stdout
}
async function download(url: string, name: string): Promise<string> {
  const file = `${CACHE}/${name.replace(/[/#]/g, '_')}`
  if (existsSync(file)) return file
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url} ${r.status}`)
  await Bun.write(file, r)
  return file
}

type Audio = [Float32Array, Float32Array]
function read(file: string, cents = 0): Audio {
  const af = cents ? ['-af', `aresample=${RATE},asetrate=${(RATE * 2 ** (cents / 1200)).toFixed(3).replace(/\.\d+$/, '')},aresample=${RATE}`] : []
  const b = run('ffmpeg', ['-v', 'error', '-i', file, ...af, '-f', 'f32le', '-ac', '2', '-ar', String(RATE), '-'])
  const all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
  const n = all.length / 2
  const [l, r] = [new Float32Array(n), new Float32Array(n)]
  for (let i = 0; i < n; i++) (l[i] = all[2 * i], r[i] = all[2 * i + 1])
  return [l, r]
}

/**
 * Start at the attack, so that notes struck together sound together: where the level (over 1 ms) comes
 * within `under` dB of its peak, with a 3 ms run-up. What a pick or a hammer does before that goes.
 */
function trim([l, r]: Audio, under: number, seconds: number, fade: number): Audio {
  const w = Math.round(0.001 * RATE)
  const level = (i: number) => {
    let e = 0
    for (let k = i; k < i + w && k < l.length; k++) e += l[k] * l[k] + r[k] * r[k]
    return e
  }
  // the peak of the attack, not of anything the room does later
  let first = 0
  let loudest = 0
  for (let i = 0; i < l.length; i += w) loudest = Math.max(loudest, level(i))
  while (first < l.length && level(first) < loudest * 0.001) first += w
  let peak = 0
  for (let i = first; i < Math.min(l.length, first + 0.2 * RATE); i += w) peak = Math.max(peak, level(i))
  let at = first
  while (at < l.length && level(at) < peak * 10 ** (-under / 10)) at += 4
  const lead = Math.round(0.003 * RATE)
  at = Math.max(0, at - lead)
  const n = Math.min(l.length - at, Math.round(seconds * RATE))
  const cut = (x: Float32Array) => {
    const y = x.slice(at, at + n)
    const f = Math.round(Math.min(fade, n / RATE / 2) * RATE)
    for (let i = 0; i < f; i++) y[n - 1 - i] *= Math.sin((Math.PI / 2) * (i / f)) ** 2
    for (let i = 0; i < lead; i++) y[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / lead)
    return y
  }
  return [cut(l), cut(r)]
}

/** loudness (K-weighted, dB) of the first `seconds` */
function loudness(a: Audio, seconds: number): number {
  let sum = 0
  const n = Math.min(a[0].length, Math.round(seconds * RATE))
  for (const x of a) {
    let y = x.subarray(0, n) as Float32Array
    // BS.1770: a shelf above 1.7 kHz, then a highpass at 38 Hz
    const K1 = Math.tan((Math.PI * 1681.97) / RATE)
    const [Vh, Q1] = [10 ** (3.99984 / 20), 0.70718]
    const Vb = Vh ** 0.49967
    const d1 = 1 + K1 / Q1 + K1 * K1
    const K2 = Math.tan((Math.PI * 38.1355) / RATE)
    const Q2 = 0.50033
    const d2 = 1 + K2 / Q2 + K2 * K2
    for (const [b0, b1, b2, a1, a2] of [
      [(Vh + (Vb * K1) / Q1 + K1 * K1) / d1, (2 * (K1 * K1 - Vh)) / d1, (Vh - (Vb * K1) / Q1 + K1 * K1) / d1, (2 * (K1 * K1 - 1)) / d1, (1 - K1 / Q1 + K1 * K1) / d1],
      [1, -2, 1, (2 * (K2 * K2 - 1)) / d2, (1 - K2 / Q2 + K2 * K2) / d2],
    ]) {
      const z = new Float32Array(n)
      let [x1, x2, y1, y2] = [0, 0, 0, 0]
      for (let i = 0; i < n; i++) {
        const v = b0 * y[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        ;[x2, x1, y2, y1] = [x1, y[i], y1, v]
        z[i] = v
      }
      y = z
    }
    for (let i = 0; i < n; i++) sum += y[i] * y[i]
  }
  return 10 * Math.log10(sum / n / 2 + 1e-14)
}

/** how far (cents) the fundamental is from where `midi` should be */
function detune([l, r]: Audio, midi: number): number {
  const f = 440 * 2 ** ((midi - 69) / 12)
  const from = Math.round(0.15 * RATE)
  const n = Math.min(l.length - from, Math.round(1.6 * RATE))
  const x = Float32Array.from({ length: n }, (_, i) => (l[from + i] + r[from + i]) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)))
  const power = (c: number) => {
    const w = (2 * Math.PI * f * 2 ** (c / 1200)) / RATE
    const k = 2 * Math.cos(w)
    let [s1, s2] = [0, 0]
    for (let i = 0; i < n; i++) [s1, s2] = [x[i] + k * s1 - s2, s1]
    return s1 * s1 + s2 * s2 - k * s1 * s2
  }
  let [best, at] = [0, 0]
  for (let c = -45; c <= 45; c += 5) if (power(c) > best) (best = power(c), at = c)
  for (let c = at - 5; c <= at + 5; c++) if (power(c) > best) (best = power(c), at = c)
  return at
}

/**
 * Write a sound as an MP3. `noise`: hiss from end to end, where a variable bitrate leaves a few lone
 * partials whistling at the top; these get bits enough, and no top octave to whistle in.
 */
function write(a: Audio, id: string, level: number, o: { mono?: boolean; quality?: number; side?: number; loud?: number; noise?: boolean } = {}) {
  const gain = 10 ** ((level - loudness(a, o.loud ?? 0.4)) / 20)
  const n = a[0].length
  const pcm = new Float32Array(n * 2)
  const side = o.mono ? 0 : (o.side ?? 1)
  let peak = 0
  for (let i = 0; i < n; i++) {
    const m = ((a[0][i] + a[1][i]) / 2) * gain
    const s = ((a[0][i] - a[1][i]) / 2) * gain * side
    pcm[2 * i] = m + s
    pcm[2 * i + 1] = m - s
    peak = Math.max(peak, Math.abs(m + s), Math.abs(m - s))
  }
  if (peak > 0.98) console.log('peak', id, peak.toFixed(2))
  const out = `public/samples/${id}.mp3`
  mkdirSync(out.replace(/\/[^/]+$/, ''), { recursive: true })
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', '-', '-ac', o.mono ? '1' : '2', '-c:a', 'libmp3lame', ...(o.noise ? ['-b:a', '160k', '-cutoff', '15500'] : ['-q:a', String(o.quality ?? 4)]), '-map_metadata', '-1', out], { input: Buffer.from(pcm.buffer) })
  if (r.status !== 0) throw new Error(`${id}\n${r.stderr}`)
}

const jobs: [string, () => Promise<void>][] = []
const add = (set: string, id: string, f: () => Promise<void>) => {
  if (only.length && !only.includes(set)) return
  if (force || !existsSync(`public/samples/${id}.mp3`)) jobs.push([id, f])
}

// ---------- piano ----------
/**
 * The sixteen strengths were not struck equally hard on every key. For each key, the recordings that
 * come closest to the same six strengths (about 10, 7, 5, 3 and 1 dB under a firm stroke, and 1 dB over).
 */
const STRUCK: Record<number, number[]> = {
  36: [2, 3, 4, 6, 9, 12], 39: [1, 2, 3, 5, 8, 12], 42: [2, 3, 4, 6, 9, 12], 45: [2, 3, 4, 6, 9, 12], 48: [2, 3, 4, 7, 9, 12], 51: [2, 3, 4, 6, 8, 12],
  54: [2, 3, 5, 6, 9, 12], 57: [3, 4, 5, 8, 10, 12], 60: [2, 3, 5, 7, 9, 11], 63: [2, 3, 4, 6, 9, 12], 66: [2, 3, 5, 6, 9, 12], 69: [3, 4, 5, 6, 9, 12],
  72: [2, 3, 4, 7, 9, 12], 75: [2, 3, 4, 7, 10, 12], 78: [2, 3, 5, 7, 9, 12], 81: [3, 4, 6, 7, 9, 12], 84: [3, 5, 7, 8, 9, 11],
}
/** two keys a few cents under their neighbours */
const SHARPEN: Record<number, number> = { 54: 3, 66: 4 }
for (let m = PIANO.lo; m <= PIANO.hi; m += PIANO.step) {
  STRUCK[m].forEach((v, layer) => add('piano', pianoId(m, layer), async () => {
    const name = `${SHARP[m % 12]}${octave(m)}v${v}.flac`
    const src = await download(`${SALAMANDER}/${encodeURIComponent(name)}`, name)
    // low strings ring longer; a comping chord never asks for more than this
    const seconds = m < 48 ? 7 : m < 66 ? 6 : m < 75 ? 4.5 : 3.5
    const a = trim(read(src, SHARPEN[m]), 20, seconds, 1.4)
    // the top octave a little lighter, as on the instrument; the microphones stood wide apart
    write(a, pianoId(m, layer), -24 - Math.max(0, m - 72) * 0.25, { quality: 3, side: 0.8 })
  }))
}

// ---------- Rhodes ----------
const NOTE = (m: number) => `A_${String(m).padStart(3, '0')}__${SHARP[m % 12]}${octave(m)}`
for (const m of RHODES.keys) {
  // 5 is the softest; the high keys were recorded at fewer strengths
  ;[5, 4, m >= 71 ? 2 : 3, 2].forEach((v, layer) => add('rhodes', rhodesId(m, layer), async () => {
    const name = `${NOTE(m)}_${v}.flac`
    const a = trim(read(await download(`${JRHODES}/${encodeURIComponent(name)}`, name)), 26, m < 60 ? 5.5 : 4.5, 1.2)
    write(a, rhodesId(m, layer), -24, { mono: true })
  }))
}

// ---------- nylon and steel ----------
const STRING_NAMES = ['LowE', 'A', 'D', 'G', 'B', 'HighE']
const zips = new Map<string, Promise<string>>()
async function meta(guitar: 'nylon' | 'steel', string: number, m: number, stroke: number): Promise<string> {
  if (!zips.has(guitar)) zips.set(guitar, download(META(guitar), `${guitar}.zip`))
  const zip = await zips.get(guitar)!
  const vel = guitar === 'steel' ? `0${stroke}` : ['01Finger', '02Pick', '03Pick'][stroke - 1]
  const name = `INSGuitar${guitar === 'steel' ? 'Steel' : 'Nylon'}_String${STRING_NAMES[string]}_Vel${vel}_${SHARP[m % 12].replace('#', 's')}${octave(m)}_01.wav`
  if (!existsSync(`${CACHE}/${name}`) && spawnSync('unzip', ['-joq', zip, `*${name}`, '-d', CACHE]).status !== 0) return ''
  return `${CACHE}/${name}`
}
for (const guitar of ['nylon', 'steel'] as const) for (const stroke of STROKES) {
  for (let s = STROKE_STRINGS[stroke][0]; s <= STROKE_STRINGS[stroke][1]; s++) for (const fret of FRETS) {
    add(guitar, stringId(guitar, s, fret, stroke), async () => {
      const m = STRINGS[s] + fret
      // a few notes were left out of the set: take the one next to it
      let [file, off] = ['', 0]
      for (const d of [0, 1, -1]) if (!file) [file, off] = [await meta(guitar, s, m + d, stroke), d]
      const cents = detune(read(file), m + off) + 100 * off
      const a = trim(read(file, -cents), 14, s < 3 ? 4.5 : 3.6, 1.2)
      write(a, stringId(guitar, s, fret, stroke), -24, { mono: true })
    })
  }
}

// ---------- archtop ----------
/** pickup and microphone of the same stroke, the microphone 5 dB down for some air and wood */
async function shiny(name: string): Promise<[string, string]> {
  return [await download(`${SHINY}/electric/${name}_2.wav`, `electric-${name}.wav`), await download(`${SHINY}/acoustic/${name}_1.wav`, `acoustic-${name}.wav`)]
}
const blend = (a: Audio, b: Audio): Audio => {
  const k = 10 ** ((loudness(a, 1) - loudness(b, 1) - 5) / 20)
  return [0, 1].map((c) => a[c].map((x, i) => x + (b[c][i] ?? 0) * k)) as Audio
}
for (const m of ARCHTOP.keys) for (let layer = 0; layer < ARCHTOP.layers; layer++) for (let take = 0; take < ARCHTOP.takes; take++) {
  add('archtop', archtopId(m, layer, take), async () => {
    const [p, w] = await shiny(`${FLAT[m % 12]}${octave(m)}_vl${layer + 1}_rr${take + 1}`)
    const cents = detune(read(p), m)
    write(trim(blend(read(p, -cents), read(w, -cents)), 24, m < 57 ? 4.5 : 3.8, 1.2), archtopId(m, layer, take), -24, { mono: true })
  })
}
for (let n = 0; n < SCRATCHES; n++) add('archtop', scratchId(n), async () => {
  const [p, w] = await shiny(`mute_strings${1 + (n % 4)}_rr${1 + (n >> 2)}`)
  write(trim(blend(read(p), read(w)), 24, 0.3, 0.12), scratchId(n), -26, { mono: true, loud: 0.08 })
})

// ---------- brushes ----------
/** the microphones of one stroke together, toned like the brushes on trio records: wires and air, little of the drum's own ring */
async function brush(mics: Record<string, number>, name: (mic: string) => string, tone: string): Promise<Audio> {
  const files = await Promise.all(Object.keys(mics).map((m) => download(`${RUSTY}/${name(m)}`, `rusty/${name(m)}`)))
  const gains = Object.values(mics).map((g, i) => `[${i}:a]aformat=channel_layouts=stereo:sample_rates=${RATE},volume=${g}[m${i}]`)
  const mix = `${gains.join(';')};${files.map((_, i) => `[m${i}]`).join('')}amix=inputs=${files.length}:normalize=0,${tone}[out]`
  const wav = `${CACHE}/${name('mix').replace(/\W/g, '_')}.wav`
  run('ffmpeg', ['-v', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', mix, '-map', '[out]', '-c:a', 'pcm_f32le', wav])
  return read(wav)
}
/**
 * Take out what squeaks: a brush now and then catches on the head and sings a note at 5 or 6 kHz.
 * Wire on a drum is noise, so any partial that stands far above its neighbours is brought down to them.
 */
function unsqueak(x: Float32Array): Float32Array {
  const N = 2048
  const hop = N / 4
  const win = Float64Array.from({ length: N }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / N))
  const out = new Float32Array(x.length)
  const from = Math.round((2000 * N) / RATE)
  const near = 16
  for (let at = -N + hop; at < x.length; at += hop) {
    const re = Float64Array.from({ length: N }, (_, i) => (x[at + i] ?? 0) * win[i])
    const im = new Float64Array(N)
    fft(re, im)
    const power = re.map((v, i) => v * v + im[i] * im[i])
    for (let k = from; k < N / 2; k++) {
      const around = power.slice(Math.max(1, k - near), Math.min(N / 2, k + near + 1)).sort()
      const most = around[around.length >> 1] * 10
      if (power[k] <= most) continue
      const g = Math.sqrt(most / power[k])
      for (const j of [k, N - k]) (re[j] *= g, im[j] *= g)
    }
    // the way back is the same transform with the parts swapped
    fft(im, re)
    for (let i = 0; i < N; i++) if (at + i >= 0 && at + i < x.length) out[at + i] += (re[i] / N) * win[i] / 2
  }
  return out
}
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) ([re[i], re[j]] = [re[j], re[i]], [im[i], im[j]] = [im[j], im[i]])
  }
  for (let len = 2; len <= n; len <<= 1) {
    for (let k = 0; k < len / 2; k++) {
      const [c, s] = [Math.cos((2 * Math.PI * k) / len), -Math.sin((2 * Math.PI * k) / len)]
      for (let i = k; i < n; i += len) {
        const j = i + len / 2
        const [a, b] = [re[j] * c - im[j] * s, re[j] * s + im[j] * c]
        ;[re[j], im[j], re[i], im[i]] = [re[i] - a, im[i] - b, re[i] + a, im[i] + b]
      }
    }
  }
}
const STIR_TONE = 'highpass=f=180,equalizer=f=1500:t=q:w=0.9:g=-3,equalizer=f=4500:t=q:w=0.6:g=4,treble=f=7000:t=q:w=0.7:g=6'
const TAP_TONE = 'highpass=f=90,equalizer=f=3500:t=q:w=0.6:g=3,treble=f=6000:t=q:w=0.6:g=12,treble=f=10000:t=q:w=0.7:g=4'
for (let t = 0; t < STIRS.takes; t++) add('brush', stirId(t), async () => {
  const a = await brush({ top: 1, oh: 0.7 }, (m) => `bstir/${m}/sn_stir_dl3_rr${t + 1}.wav`, STIR_TONE)
  write(trim(a.map((x) => unsqueak(x.slice(RATE / 4))) as Audio, 60, STIRS.seconds, 0.1), stirId(t), -30, { mono: true, loud: STIRS.seconds, noise: true })
})
for (let l = 0; l < TAPS.layers; l++) for (let t = 0; t < TAPS.takes; t++) add('brush', tapId(l, t), async () => {
  const a = await brush({ oh: 1, top: 0.6, btm: 0.5 }, (m) => `brush/${m}/sn_b_vl${[2, 4, 6, 8][l]}_rr${t + 1}.flac`, TAP_TONE)
  write(trim(a, 30, 0.7, 0.3), tapId(l, t), -26, { mono: true, loud: 0.1, noise: true })
})

const queue = [...jobs]
let failed = 0
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const [id, f] = queue.shift()!
    await f().catch((e) => (failed++, console.error(id, String(e).slice(0, 300))))
  }
}))
const dir = 'public/samples/v4'
for (const d of readdirSync(dir)) console.log(d, readdirSync(`${dir}/${d}`).length, 'files', (readdirSync(`${dir}/${d}`).reduce((a, f) => a + Bun.file(`${dir}/${d}/${f}`).size, 0) / 1e6).toFixed(1), 'MB')
if (failed) process.exit(1)
