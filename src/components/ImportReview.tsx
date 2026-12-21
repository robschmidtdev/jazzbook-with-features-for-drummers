import { useState } from 'react'
import { prettyKey } from '../lib/chords'
import type { ReviewItem } from '../lib/importReview'

const plural = (n: number) => `${n.toLocaleString()} song${n === 1 ? '' : 's'}`
const sentence = (s: string) => s && s[0].toUpperCase() + s.slice(1)

/** What an import would add, what differs from the library's version, and what is skipped. */
export function ImportReview({ items, playlist, onImport }: {
  items: ReviewItem[]
  /** the import comes as a playlist with this name */
  playlist?: string
  onImport: (picked: Set<number>) => void
}) {
  const [picked, setPicked] = useState(() => new Set(items.flatMap((x, i) => (x.kind === 'same' ? [] : [i]))))
  const group = (kind: ReviewItem['kind']) => items.flatMap((item, i) => (item.kind === kind ? [{ item, i }] : []))
  const toggle = (i: number) =>
    setPicked((p) => {
      const next = new Set(p)
      if (!next.delete(i)) next.add(i)
      return next
    })
  const row = ({ item, i }: { item: ReviewItem; i: number }) => {
    const text = (
      <span className="review-song">
        <b>{item.song.title}</b>
        <small>
          {item.kind === 'differs' ? sentence(item.diffs.join('; ')) : item.repeatOf !== undefined ? 'In this import twice' : [item.song.composer, item.song.style, item.song.key && prettyKey(item.song.key)].filter(Boolean).join(', ')}
        </small>
      </span>
    )
    return (
      <li key={i}>
        {item.kind === 'same' ? (
          <div className="review-row">{text}</div>
        ) : (
          <label className="review-row">
            <input type="checkbox" checked={picked.has(i)} onChange={() => toggle(i)} />
            {text}
          </label>
        )}
      </li>
    )
  }
  const [fresh, differs, same] = [group('new'), group('differs'), group('same')]
  return (
    <>
      {playlist && <p className="muted">Playlist “{playlist}”, {plural(items.length)}. Songs you already have go in it without a second copy.</p>}
      {fresh.length > 0 && (
        <section className="review">
          <h4>New ({fresh.length.toLocaleString()})</h4>
          <ul>{fresh.map(row)}</ul>
        </section>
      )}
      {differs.length > 0 && (
        <section className="review">
          <h4>Different from yours ({differs.length.toLocaleString()})</h4>
          <p className="muted small">Added as separate songs. Yours stay as they are.</p>
          <ul>{differs.map(row)}</ul>
        </section>
      )}
      {same.length > 0 && (
        <section className="review">
          <h4>Skipped, already in your library ({same.length.toLocaleString()})</h4>
          <ul>{same.map(row)}</ul>
        </section>
      )}
      <div className="review-actions">
        <button className="btn primary big" disabled={!picked.size && !playlist} onClick={() => onImport(picked)}>
          {picked.size ? `Add ${plural(picked.size)}` : playlist ? 'Add Playlist' : 'Nothing to Add'}
        </button>
      </div>
    </>
  )
}
