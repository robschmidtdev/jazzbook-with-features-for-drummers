// Moves open tabs to a new version by themselves. The new version's service worker takes over a tab
// that still runs the old one and drops the old files, so a part that tab has not loaded yet can no
// longer load. The tab reloads while nobody is looking, or when it needs such a part or its sounds.
import { player } from '../audio/engine'
import { recorder } from '../record/recorder'
import { flushPersist, getState } from '../state/store'

const REOPEN = 'jazzbook.reopen'
const RELOADED = 'jazzbook.reloaded'
/** hidden this long, a tab is not just waiting for a file picker or another app's link */
const AWAY = 30_000

const recording = () => recorder.getState().status !== 'idle'

/** something a reload would interrupt or lose */
const busy = () =>
  player.playing ||
  recording() ||
  !getState().ready ||
  getState().saveError ||
  !!document.querySelector('[aria-modal="true"]') ||
  [...document.querySelectorAll('input[type=search]')].some((e) => (e as HTMLInputElement).value)

const justReloaded = () => Date.now() - (Number(sessionStorage.getItem(RELOADED)) || 0) < 60_000

async function reload() {
  await flushPersist()
  location.reload()
}

/** whether the server has another version than the one this tab runs */
async function outdated(): Promise<boolean> {
  const own = document.querySelector<HTMLScriptElement>('script[type=module][src]')
  if (!own) return false
  // the query keeps the service worker from answering with the page it saved
  const res = await fetch(`/?fresh=${Date.now()}`, { cache: 'no-store' })
  return res.ok && !(await res.text()).includes(new URL(own.src).pathname)
}

/** a reload gets the saved page until the new version's service worker is active: wait for it */
async function newWorker() {
  const registration = await navigator.serviceWorker?.getRegistration()
  if (!registration) return
  await registration.update()
  const worker = registration.installing ?? registration.waiting
  if (!worker) return
  await new Promise<void>((resolve) => {
    const done = () => { if (worker.state === 'activated' || worker.state === 'redundant') resolve() }
    worker.addEventListener('statechange', done)
    done()
    setTimeout(resolve, 15_000)
  })
}

/** Sounds this tab plays are gone from the server: reload for the version that is out, if there is one. */
async function updateForSounds(): Promise<boolean> {
  try {
    if (justReloaded() || recording() || !(await outdated())) return false
    await newWorker()
    if (recording()) return false
    sessionStorage.setItem(RELOADED, String(Date.now()))
    await reload()
    return true
  } catch {
    return false
  }
}

export function watchForUpdates() {
  player.onGone = updateForSounds
  // no controller yet: the first worker to take over is this version's own
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return
  let stale = false
  let hiddenAt = document.hidden ? Date.now() : 0
  let timer = 0
  const check = () => {
    clearTimeout(timer)
    if (!stale || !hiddenAt) return
    const left = hiddenAt + AWAY - Date.now()
    if (left > 0) timer = window.setTimeout(check, left)
    else if (!busy()) void reload().catch(() => {})
    else if (document.hidden) timer = window.setTimeout(check, AWAY)
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    stale = true
    check()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now()
    // phones stop timers in the background: catch up on the way back
    check()
    if (!document.hidden) {
      hiddenAt = 0
      clearTimeout(timer)
    }
  })
}

/**
 * Loads a part of the app that is fetched on first use. When its file is gone because a new version
 * is out, the page reloads and opens `reopen` again. Offline, while recording, or when a reload has
 * just been tried, it fails instead.
 */
export async function loadPart<T>(load: () => Promise<T>, reopen: string): Promise<T> {
  try {
    return await load()
  } catch (e) {
    if (!navigator.onLine || recording() || justReloaded()) throw e
    sessionStorage.setItem(RELOADED, String(Date.now()))
    sessionStorage.setItem(REOPEN, reopen)
    await reload()
    return new Promise<T>(() => {}) // the page is on its way out
  }
}

/** the dialog a reload interrupted, once */
export function takeReopen(): string | null {
  const v = sessionStorage.getItem(REOPEN)
  if (v) sessionStorage.removeItem(REOPEN)
  return v
}
