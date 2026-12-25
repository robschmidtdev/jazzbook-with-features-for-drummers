// What the band's chord player plays, as a piano roll to scroll through: a keyboard across the top
// and time running down the page. It follows the music, or stands still to be read, and any chord
// in it can be heard on its own.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { buildPerformance, currentComp, onComp, player, type Performance, type PlaySettings } from '../audio/engine'
import { chordLabel, degreeLabel, displayChord, noteName, prettyNote, spellingUsesSharps, transposeKey, type ChordNames, type Spelling } from '../lib/chords'
import type { Song } from '../lib/ireal'
import { buildRoll, chordDegree, isBlack, pianoKeys, rollRange, type Key, type Roll, type RollHit } from '../lib/pianoRoll'

/** pixels a beat */
const BEAT = 46
/** beats drawn above and below what is on screen */
const MARGIN = 12
/** how far down the page the music is heard while following */
const LINE = 0.2

/** the settings that change which notes are played */
const notesKey = (song: Song, s: PlaySettings, comp: string) =>
  JSON.stringify([comp, song.id, song.music, song.key, song.groove, song.style, song.bpm, { ...s, volumes: 0, reverb: 0, master: 0, countIn: 0, countInVolume: 0, metronome: 0, click1: 0, click2: 0, clickBackbeat: 0 }])

interface Take { perf: Performance; start: number; key: string; size: number }

function saved(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback
  } catch {
    return fallback // storage blocked
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* private mode */
  }
}

export interface PianoRollProps {
  song: Song
  settings: PlaySettings
  playing: boolean
  spelling: Spelling
  names: ChordNames
  /** semitones from concert pitch to the reader's written part */
  shift: number
  onPlay: (order: number) => void
  onClose: () => void
}

export function PianoRoll({ song, settings, playing, spelling, names, shift, onPlay, onClose }: PianoRollProps) {
  const [comp, setComp] = useState(currentComp)
  useEffect(() => onComp(() => setComp(currentComp())), [])
  const [labels, setLabels] = useState(() => saved('jazzbook.roll.labels', 'notes'))
  const [withBass, setWithBass] = useState(() => saved('jazzbook.roll.bass', '') === 'on')
  const key = notesKey(song, settings, comp)

  // the take being played, kept on the page after it stops until something changes the notes
  const [take, setTake] = useState<Take | null>(null)
  const latest = useRef(key)
  latest.current = key
  const live = useRef<Take | null>(null)
  const shown = take && (playing || take.key === key) ? take : null
  const written = useMemo(
    () => (shown ? null : buildPerformance(song, { ...settings, countIn: 'off' })),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the song and every setting that matters
    [key, !shown],
  )
  const perf = shown?.perf ?? written!
  // a loop grows in place while it plays
  const size = shown?.size ?? 0
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const roll = useMemo(() => buildRoll(perf), [perf, size])
  const [lo, hi] = useMemo(() => rollRange(roll, withBass), [roll, withBass])
  const keys = useMemo(() => pianoKeys(lo + shift, hi + shift), [lo, hi, shift])
  const byMidi = useMemo(() => new Map(keys.map((k) => [k.midi, k])), [keys])

  const scroller = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLDivElement>(null)
  const [following, setFollowing] = useState(true)
  const [picked, setPicked] = useState<RollHit | null>(null)
  const [sounding, setSounding] = useState<{ hit: RollHit | null; notes: number[]; bass: number | null }>({ hit: null, notes: [], bass: null })
  const [view, setView] = useState<[number, number]>([0, 40])

  const look = useCallback(() => {
    const el = scroller.current
    if (!el) return
    const from = Math.floor(el.scrollTop / BEAT / 8) * 8 - MARGIN
    const to = Math.ceil((el.scrollTop + el.clientHeight) / BEAT / 8) * 8 + MARGIN
    setView((v) => (v[0] === from && v[1] === to ? v : [from, to]))
  }, [])
  useLayoutEffect(() => {
    look()
    const watch = new ResizeObserver(look)
    watch.observe(scroller.current!)
    return () => watch.disconnect()
  }, [look])
  // another tune, or other notes: from the top
  useLayoutEffect(() => {
    if (playing) return
    setPicked(null)
    if (!shown) scroller.current!.scrollTop = 0
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => {
    if (playing) (setFollowing(true), setPicked(null))
    else setSounding({ hit: null, notes: [], bass: null })
  }, [playing])

  const state = useRef({ roll, following })
  state.current = { roll, following }
  useEffect(() => {
    if (!playing) return
    let frame = 0
    let signature = ''
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      frame = requestAnimationFrame(update)
      const p = player.perf
      const ctx = player.ctx
      if (!p || !ctx || player.loading) return
      const was = live.current
      if (!was || was.perf !== p || was.start !== player.startTime || was.size !== p.events.length) {
        live.current = { perf: p, start: player.startTime, key: latest.current, size: p.events.length }
        setTake(live.current)
        return
      }
      const { roll, following } = state.current
      const now = ctx.currentTime - player.startTime - (Number.isFinite(ctx.outputLatency) ? Math.min(0.3, ctx.outputLatency) : 0)
      const y = Math.max(0, Math.min(roll.beats, roll.at(now)))
      const el = scroller.current
      if (line.current) line.current.style.transform = `translateY(${y * BEAT}px)`
      if (el && following) {
        const bar = calm.matches ? roll.bars.findLast((b) => b.y <= y + 0.01) : undefined
        el.scrollTop = (bar ? bar.y : y) * BEAT - el.clientHeight * LINE
      }
      const heard = player.sounding()
      let at = roll.hits.length
      for (let [a, b] = [0, roll.hits.length]; a <= b; ) {
        const mid = (a + b) >> 1
        if (mid < roll.hits.length && roll.hits[mid].y <= y + 0.02) a = mid + 1
        else (at = mid, b = mid - 1)
      }
      const hit = roll.hits[at - 1] ?? null
      const next = `${hit?.y}/${heard?.chords.join()}/${heard?.bass}`
      if (next !== signature) {
        signature = next
        setSounding({ hit, notes: heard?.chords ?? [], bass: heard?.bass ?? null })
      }
    }
    update()
    return () => cancelAnimationFrame(frame)
  }, [playing])
  // a take that is still being swapped in keeps its own key once the new settings are heard
  useEffect(() => {
    if (!playing) live.current = null
  }, [playing])

  const nameOf = (hit: RollHit) => {
    if (!hit.chord) return ''
    const k = transposeKey(song.key || 'C', hit.transpose + shift)
    const c = displayChord(hit.chord, hit.transpose + shift, k, spelling)
    return names === 'letters' ? chordLabel(c) : degreeLabel(c, k, names)
  }
  const noteOf = (midi: number, transpose: number) => prettyNote(noteName(midi + shift, spellingUsesSharps(transposeKey(song.key || 'C', transpose + shift), spelling)))
  const label = (midi: number, hit: RollHit) => (labels === 'degrees' && hit.chord ? chordDegree(midi, hit.chord, hit.transpose) : noteOf(midi, hit.transpose))

  const stand = () => playing && setFollowing(false)
  const pick = useCallback((hit: RollHit) => {
    setPicked(hit)
    // the band goes on: reading a chord should not add notes to it
    if (playing) return setFollowing(false)
    void player.preview(hit.notes.map((n) => n.midi), hit.inst).catch(() => {})
  }, [playing])
  const focus = playing && following ? sounding.hit : (picked ?? sounding.hit)
  const lit = playing && (following || !picked) ? sounding.notes : (picked?.notes.map((n) => n.midi) ?? [])
  const litBass = withBass && playing && (following || !picked) ? sounding.bass : null

  const [from, to] = view
  const bars = roll.bars.filter((b) => b.y + b.beats >= from && b.y <= to)
  const late = !playing && !settings.loop && (roll.bars[0]?.order ?? 0) > 0 && !!shown

  return (
    <section className="roll" aria-label="Piano roll">
      <div className="roll-head">
        <div className="roll-now" aria-live={playing ? 'off' : 'polite'}>
          {focus ? (
            <>
              <b>{nameOf(focus)}</b>
              <span>{focus.notes.map((n) => noteOf(n.midi, focus.transpose)).join(' ')}</span>
              {focus.chord && <span className="roll-degrees">{focus.notes.map((n) => chordDegree(n.midi, focus.chord!, focus.transpose)).join(' ')}</span>}
            </>
          ) : (
            <span>{roll.hits.length ? 'Tap a chord to hear it' : 'No chords here: the chord instrument is off'}</span>
          )}
        </div>
        <div className="seg-group roll-labels" role="group" aria-label="Labels on the notes">
          {(['notes', 'degrees'] as const).map((l) => (
            <button key={l} className={labels === l ? 'on' : ''} aria-pressed={labels === l} onClick={() => (setLabels(l), save('jazzbook.roll.labels', l))}>
              {l === 'notes' ? 'C E G' : '1 3 5'}
            </button>
          ))}
        </div>
        <label className="roll-bass">
          <input type="checkbox" checked={withBass} onChange={(e) => (setWithBass(e.target.checked), save('jazzbook.roll.bass', e.target.checked ? 'on' : ''))} />
          Bass
        </label>
        <button className="btn-icon" aria-label="Close piano roll" title="Close piano roll" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        </button>
      </div>
      <div className="roll-scroll" ref={scroller} onScroll={look} onWheel={stand} onTouchMove={stand} onPointerDown={(e) => e.target === e.currentTarget && stand()}>
        <RollKeys keys={keys} lit={lit} bass={litBass} shift={shift} />
        <div className="roll-track" style={{ height: (roll.beats + 1) * BEAT }}>
          <div className="roll-lanes" aria-hidden>
            {keys.filter((k) => k.black || k.midi % 12 === 0).map((k) => (
              <i key={k.midi} className={k.black ? 'black' : 'c'} style={{ left: `${k.x * 100}%`, width: k.black ? `${k.w * 100}%` : undefined }} />
            ))}
          </div>
          {bars.map((b) => (
            <div key={b.y} className={`roll-bar${b.section ? ' new-part' : ''}`} style={{ top: b.y * BEAT, height: b.beats * BEAT }}>
              {Array.from({ length: b.beats - 1 }, (_, i) => <i key={i} style={{ top: (i + 1) * BEAT }} />)}
              <button className="roll-from" disabled={!!settings.loop} title={settings.loop ? undefined : 'Play from this bar'} aria-label={`Play from bar ${b.measure + 1}${b.chorus ? `, chorus ${b.chorus + 1}` : ''}`} onClick={() => onPlay(b.order)}>
                {b.intro ? 'intro' : b.measure + 1}
              </button>
              {b.chords.map((c) => {
                if (!c.chord) return null
                const text = nameOf({ chord: c.chord, transpose: b.transpose } as RollHit)
                return <b key={c.y} className={text.length > 8 ? 'tiny' : text.length > 5 ? 'small' : ''} style={{ top: (c.y - b.y) * BEAT }}>{text}</b>
              })}
            </div>
          ))}
          <div className="roll-notes">
            {withBass && <BassNotes roll={roll} from={from} to={to} keys={byMidi} shift={shift} />}
            {roll.hits.map((h, i) => (h.y > to || h.y < from - 8 ? null : (
              <Hit key={i} hit={h} keys={byMidi} shift={shift} on={h === focus} name={nameOf(h)} labels={h.notes.map((n) => label(n.midi, h)).join('|')} onPick={pick} />
            )))}
          </div>
          {playing && <div className="roll-line" ref={line} />}
        </div>
      </div>
      {playing && !following && (
        <button className="roll-follow" onClick={() => (setFollowing(true), setPicked(null))}>
          Follow the music
        </button>
      )}
      {late && (
        <button className="roll-follow" onClick={() => setTake(null)}>
          Show from bar 1
        </button>
      )}
    </section>
  )
}

const RollKeys = memo(function RollKeys({ keys, lit, bass, shift }: { keys: Key[]; lit: number[]; bass: number | null; shift: number }) {
  const on = (m: number) => (lit.includes(m - shift) ? ' on' : bass === m - shift ? ' bass-on' : '')
  return (
    <div className="roll-keys" aria-hidden>
      <div>
        {[...keys].sort((a, b) => Number(a.black) - Number(b.black)).map((k) => (
          <i key={k.midi} className={`${k.black ? 'black' : 'white'}${on(k.midi)}`} style={{ left: `${k.x * 100}%`, width: `${k.w * 100}%` }}>
            {k.midi % 12 === 0 && `C${k.midi / 12 - 1}`}
          </i>
        ))}
      </div>
    </div>
  )
})

const Hit = memo(function Hit({ hit, keys, shift, on, name, labels, onPick }: { hit: RollHit; keys: Map<number, Key>; shift: number; on: boolean; name: string; labels: string; onPick: (h: RollHit) => void }) {
  const at = hit.notes.map((n) => keys.get(n.midi + shift)!)
  const left = Math.min(...at.map((k) => k.x))
  const width = Math.max(...at.map((k) => k.x + k.w)) - left
  const text = labels.split('|')
  const tall = (len: number) => Math.max(13, len * BEAT - 2)
  return (
    <button className={`roll-hit${on ? ' on' : ''}`} aria-label={`${name}: ${text.join(' ')}`} onClick={() => onPick(hit)}
      style={{ top: hit.y * BEAT, left: `${left * 100}%`, width: `${width * 100}%`, height: Math.max(...hit.notes.map((n) => tall(n.len))) }}>
      {hit.notes.map((n, i) => (
        <span key={i} className={isBlack(n.midi + shift) ? 'black' : ''} style={{ left: `${((at[i].x - left) / width) * 100}%`, width: `${(at[i].w / width) * 100}%`, top: (n.y - hit.y) * BEAT, height: tall(n.len) }}>
          {text[i]}
        </span>
      ))}
    </button>
  )
})

function BassNotes({ roll, from, to, keys, shift }: { roll: Roll; from: number; to: number; keys: Map<number, Key>; shift: number }) {
  return roll.bass.map((n, i) => {
    const k = keys.get(n.midi + shift)
    return !k || n.y > to || n.y < from - 8 ? null : (
      <span key={i} className="roll-low" style={{ left: `${k.x * 100}%`, width: `${k.w * 100}%`, top: n.y * BEAT, height: Math.max(6, n.len * BEAT - 2) }} />
    )
  })
}
