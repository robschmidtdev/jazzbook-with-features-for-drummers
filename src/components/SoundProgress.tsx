import { useEffect, useState } from 'react'
import { currentComp, fetchingSounds, onComp, player, type Comp } from '../audio/engine'

declare const __SAMPLES__: string[]
declare const __SAMPLE_CACHE__: string
declare const __SAMPLE_CACHE_V4__: string

/** comp-v4 brought recordings of its own, in a cache of their own; only its listeners need them */
const V4 = '/samples/v4/'
const REPLACED = /^\/samples\/(piano|epiano|guitar)\//
const soundsFor = (comp: Comp) => __SAMPLES__.filter((url) => (comp === 'comp-v4' ? !REPLACED.test(url) : !url.startsWith(V4)))

// One low-priority request at a time, via the same CacheFirst route the player
// uses. No install-time audio requests, and no competing queue during playback.
async function warmSounds(signal: AbortSignal) {
  await navigator.serviceWorker.register('/sw.js')
  await navigator.serviceWorker.ready
  while (!signal.aborted && !navigator.serviceWorker.controller) await pause(500)
  if (signal.aborted || !('caches' in window)) return
  // recordings kept by earlier versions, under the names they used: nothing reads them any more
  for (const name of await caches.keys())
    if (name === 'samples' || (name.startsWith('jazz-sounds-') && name !== __SAMPLE_CACHE__ && name !== __SAMPLE_CACHE_V4__)) await caches.delete(name)
  const saved = new Set<string>()
  for (const name of [__SAMPLE_CACHE__, __SAMPLE_CACHE_V4__]) for (const req of await (await caches.open(name)).keys()) saved.add(new URL(req.url).pathname)
  for (const url of soundsFor(currentComp())) {
    if (saved.has(url)) continue
    while (!signal.aborted && (fetchingSounds() || player.loading)) await pause(500)
    if (signal.aborted) return
    const response = await fetch(url, { priority: 'low', signal })
    await response.arrayBuffer()
  }
}

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export function SoundProgress() {
  const [loaded, setLoaded] = useState<number | null>(null)
  useEffect(() => player.subscribe((_, __, loading) => setLoaded(loading ? player.loaded : null)), [])
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    let controller = new AbortController()
    let timer = 0
    const start = () => {
      window.clearTimeout(timer)
      controller.abort()
      controller = new AbortController()
      const { signal } = controller
      timer = window.setTimeout(() => {
        void warmSounds(signal).catch(() => { /* Online playback still works without storage. */ })
      }, 2500)
    }
    start()
    // another band, other recordings
    const off = onComp(start)
    return () => {
      off()
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [])

  if (loaded === null) return null
  const label = 'Loading song sounds'
  const value = loaded
  return (
    <div className="sound-progress">
      <span>{label}</span>
      <span>{Math.floor(value * 100)}%</span>
      <progress aria-label={label} value={value} max={1} />
    </div>
  )
}
