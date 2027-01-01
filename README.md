<img src="public/icon-192.png" width="72" alt="" align="left" />

# Jazzbook — Solo & Melody Fork

This repository is a fork of [ytkimirti/jazzbook](https://github.com/ytkimirti/jazzbook) that adds **per-chorus solo instruments, flexible trade fours and editable melodies played on the head**.

For everything from the original project — chord chart library, playlists, search by chords, practice tools (loops, harmony map, tempo ramps, key cycling), recordings, history, importing/exporting, sharing setlists, offline use, keyboard shortcuts, running locally, credits and license — please see the **[original README](https://github.com/ytkimirti/jazzbook#readme)** and **[ytkimirti/jazzbook](https://github.com/ytkimirti/jazzbook)**.

## Features added in this fork

### 1. Solo choruses with per-chorus instruments

Turn **Solo** to **On** in the player panel to give a tune an improvised solo section between the first head and the last head.

- **One dropdown per solo chorus** (`Chorus 1`, `Chorus 2`, …) chooses who plays that chorus:
  - **Any solo instrument**: Piano, Electric Piano, Guitar, Vibraphone, Organ, Acoustic Bass or Electric Bass. Lines are generated over the chord changes on swung eighths.
  - **Trade Fours (Melody)** and **Trade fours with \<Instrument\>** (see below).
  - **Drums (chorus solo)**: the whole band drops out for that chorus so you can solo on drums yourself. Only a single click on beat 1 of each bar remains (using the **Beat 1** click sound from *Count-in and click*, Sticks by default). Walking bass, comping, pad and melodic solos sit out.
  - **Off**: no solo instrument plays in this chorus (the band keeps playing normally).
  - **Pick instrument** (empty entry): no solo is played — there is no automatic keys/bass fallback.
- **Number of solo choruses follows `repeats`:** the first and last chorus play the head/melody, so a tune with `repeats = 4` has **2 solo choruses** (`repeats - 2`). In **Loop** mode or with **until stopped** (`repeats = 0`) there is no chorus limit from `repeats`. If `repeats` leaves no solo choruses, a short hint explains why.
- **`+ chorus` / `remove last`** adjust how many chorus entries are configured (defaults alternate Piano, Bass). Entries cycle if fewer are listed than there are solo choruses.
- **Bass solos** (Acoustic or Electric Bass) replace the walking bass during their solo chorus; other solo instruments keep the walking bass on non-trade bars.

### 2. Trade fours — three variants, all with a beat-1 stick sound

You can trade four-bar phrases with the drums in three ways:

1. **Global checkbox `Trade fours with drums`** (Arrangement, requires **Arrange** on and no loop): four bars soloist, four bars drums, in every solo chorus between the first and last head. Fours run continuously across the chorus.
2. **Per chorus: `Trade Fours (Melody)`** (`trade:melody`): only the solo choruses with this option trade fours. On the **open four-bar blocks** you hear **the song's melody** (on the melody instrument, piano by default) together with the band — no improvised solo line is generated in that chorus.
   - The melody plays the **form bars belonging to those positions** (e.g. melody bars 1–4, then 9–12, …), so each melody phrase lands on its matching chords; the drum trade bars stay free of melody notes.
   - Plays on the **`melody` track** with `instruments.melody` (default piano), **independently of the `Head with melody` checkbox** — it works even when the head melody is off. Its volume follows the **Melody / Solo** slider.
   - The option is **disabled until the song has a melody** (enter one in the editor under **Melody (optional)**). If melody is switched off on the track (`instruments.melody: 'off'`), the open bars play just the band.
   - Older saved settings or share links with the retired `'trade'` value are migrated to `'trade:melody'`.
3. **Per chorus: `Trade fours with <Instrument>`** (`Trade fours with Piano`, `…with Acoustic Bass`, `…with Guitar`, etc.): only that solo chorus trades fours, and the chosen instrument improvises the solo bars (alongside the band).

Details of all variants:

- **On the drums' four-bar trade bars**, chords, pad, walking bass and melodic solo notes drop out and the drummer plays a solo.
- **On the open bars**, the full band and the solo instrument play together.
- **Per-chorus trade fours work without Arrange** (as long as **Solo** is on and you are not looping); the global checkbox requires Arrange.
- **Stick sound on beat 1 in every trade fours variant:** every drum trade bar gets one accented click on beat 1 — the exact same click as in `Drums (chorus solo)` — so beat 1 stays clear during the drummer's solo. It uses the **Beat 1** click sound (Sticks by default). Non-trade bars are unaffected (the metronome setting still applies there).

### 3. Head with melody (editable melody per song)

Songs can now carry an optional melody alongside their chord chart, and the band can play it on the head.

- **Enter a melody in the editor:** open the chart editor and expand **Melody (optional)**. An inline help text explains the syntax and shows an example.
- **Melody notation:**
  - `|` separates bars.
  - Notes are `C`–`G` (upper or lower case) with optional `#` or `b` and optional octave (default 4), e.g. `C4`, `F#5`, `Bb3`.
  - `.` or `r` is a rest; `-` or `_` holds (ties) the previous note.
  - Top-level tokens in a bar share the bar's length evenly (`C4 E4 G4 F4` in 4/4 = four quarter notes).
  - Parentheses `(...)` subdivide a single slot recursively, so eighths, triplets, sixteenths and mixed groupings can be combined: `C4 (D4 E4) F4 (G4 A4 B4 C5)` or `C4 (D4 (E4 F4) G4)`.
- **`Head with melody` checkbox** in the player's Arrangement section (enabled once the song has a melody):
  - Plays the melody on **first head, final head and loop bars** (`head`, `out`, `loop`), not in solo choruses.
  - Each chorus starts from the first bar of the melody; if the melody is shorter than the form it cycles through to fill the form.
  - Follows key/transpose settings and folds notes into the instrument's range. Defaults to piano (`instruments.melody` in settings/share links can pick another melody-capable instrument).
  - Rendered on its own `melody` track with its own stereo placement, EQ, reverb send and MIDI channel (also included in WAV/MIDI export).
- **Simplified mixer:** the mixer lists only **Chords, Pad, Bass, Drums** plus a single **Melody / Solo** volume slider that controls both melody and solo volume together. **Reset** restores these defaults.

#### Saving and loading melodies

- **Local song storage (IndexedDB):** saving in the editor stores `song.melody` on the local song, so your edits are always kept on the device/browser you edited in.
- **`public/data/melodies.json`:** built-in library songs read their melodies from this file at startup (a map of `songId` to melody text; a sample melody (wrong on purpose) for Blue Bossa, `b1f62c0f`, is included). Clearing a melody removes its entry.
- **Dev API endpoint:** `api/melody.ts` handles `POST /api/melody` (wired into the Vite dev server via `scripts/vite-api.ts`). Saving a song in the editor automatically posts `{ id, melody }` so built-in chart melodies are written straight into `public/data/melodies.json`.
  - Works persistently when running locally with `bun run dev`.
  - On serverless deployments (e.g. Vercel) the filesystem is ephemeral, so `melodies.json` is not permanently changed there; the IndexedDB copy on your device still keeps your melody.
- **Share links:** band session links (`#band=...`) carry the `Head with melody` on/off flag, melody/solo volumes, melody/solo instrument overrides and `soloists` choices (including `trade:melody` and `trade:<id>`; legacy `trade` is read as `trade:melody`). The melody **note text itself is not embedded** in share links — distribute `public/data/melodies.json` (or the exported song data) to share the notes with others.

## Run locally

Same setup as the original project (see [original README](https://github.com/ytkimirti/jazzbook#run-locally)):

```sh
bun install
bun run dev
```

Useful checks after touching audio or sharing code:

```sh
bun test src/audio/solo.test.ts src/lib/bandLink.test.ts src/audio/arrangement.test.ts
bun run build
bun run lint
```

## Credits & License

Unchanged from the original project — see [Credits](https://github.com/ytkimirti/jazzbook#credits) and [License](https://github.com/ytkimirti/jazzbook#license) (MIT for code; sounds and font keep their own licenses).
