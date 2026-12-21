// Moves open tabs to a new version by themselves. The new version's service worker takes over a tab
// that still runs the old one and drops the old files, so a part that tab has not loaded yet can no
// longer load. The tab reloads while nobody is looking, or when it needs such a part.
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

async function reload() {
  await flushPersist()
  location.reload()
}

export function watchForUpdates() {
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
    const last = Number(sessionStorage.getItem(RELOADED)) || 0
    if (!navigator.onLine || recording() || Date.now() - last < 60_000) throw e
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
