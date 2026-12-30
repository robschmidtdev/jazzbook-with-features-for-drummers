const releases = [
  {
    date: '2026-12-30',
    changes: [
      ['Blues styles', 'Slow Blues, Chicago Shuffle, Texas Shuffle and Gospel Blues are in the style menu. Songs labelled Blues or Slow Blues use them unless they already have a style of their own.'],
      ['More Latin and Brazilian styles', 'Play along with Songo, Timba, Partido Alto, Baião and Maracatu.'],
    ],
  },
  {
    date: '2026-12-25',
    changes: [
      ['A new band', 'Piano, guitar, bass and drums play new parts, learned from how real players comp and walk. The piano, electric piano, guitars and brushes are new recordings.'],
      ['Piano roll', 'Open the piano roll to see every chord the band plays on a keyboard. Scroll through it to study the voicings, or let it follow along.'],
      ['Steady bossa guitar', 'The bossa nova guitar now keeps one pattern and one shape per chord. Choose Free in the player to let it vary.'],
    ],
  },
  {
    date: '2026-12-22',
    changes: [
      ['Styles that change feel', 'Latin/Swing, Bossa/Swing and Swing Two/Four play section A in one feel and swing through B, C and D, then swing all the way behind the solos. Ballad Double Time Feel doubles up between the first and last chorus.'],
    ],
  },
  {
    date: '2026-12-14',
    changes: [
      ['Share a setlist', 'Open a playlist and tap Share. Your bandmates can open the set in order without an account. Choose Perform for a full-screen chart that follows the band.'],
      ['Bring your own chart', 'Open a song and choose Practice → Sheet music. Read a PDF or image while the backing plays. Files stay on this device.'],
      ['Hear different guitar voicings', 'In Practice → Guitar voicings, try F9 or F13 over a written F7. Compare a shell with a rootless shape without changing the chart.'],
      ['Find a progression', 'Choose Find by chords and enter “ii V I” to search in every key. Open Practice → Harmony to loop a passage and see its guide tones.'],
      ['Pick up where you left off', 'Recent tunes appear on the home screen. History shows how long you played, your tempos and how many choruses you finished.'],
      ['Choose your backing', 'Tap I play… to set your instrument and mix. For example, choose Piano to play with just bass and drums.'],
      ['Reset a song', 'Restore the original key, tempo, style and repeats without stopping the current chorus. Tap Undo to get your settings back.'],
    ],
  },
  {
    date: '2026-12-12',
    changes: [
      ['New instrument recordings', 'The band now uses layered grand piano, upright bass and cymbal samples, with more space between piano phrases.'],
      ['Keyboard navigation', 'Use the arrow keys to move through songs and menus. Press Enter to open a song or ? for shortcuts.'],
    ],
  },
  {
    date: '2026-12-10',
    changes: [
      ['Print preview', 'Choose the paper and chart size before printing. Page breaks now fall between rows of chords.'],
    ],
  },
  {
    date: '2026-12-08',
    changes: [
      ['Tempo practice', 'Speed up or slow down each chorus, or climb to a target tempo and come back down.'],
      ['Import from iReal', 'Paste an iReal link into search or open the + menu to import a chart.'],
    ],
  },
]

const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' })

export function Changelog() {
  return <div className="changelog">
    {releases.map(({ date, changes }) => (
      <section key={date}>
        <h4><time dateTime={date}>{dateFormat.format(new Date(date))}</time></h4>
        <ul>
          {changes.map(([title, detail]) => (
            <li key={title}><strong>{title}</strong> {detail}</li>
          ))}
        </ul>
      </section>
    ))}
  </div>
}
