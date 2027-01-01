// The styles the band plays.
export type Track = 'chords' | 'pad' | 'bass' | 'drums' | 'solo' | 'melody'

export type Family =
  | 'swing'
  | 'twofeel'
  | 'ballad'
  | 'balladSwing'
  | 'waltz'
  | 'bossa'
  | 'samba'
  | 'latin'
  | 'bolero'
  | 'afro'
  | 'even8'
  | 'rock'
  | 'funk'
  | 'soul'
  | 'shuffle'
  | 'reggae'
  | 'country'
  | 'gypsy'
  | 'disco'
  | 'tango'
  | 'popBallad'
  | 'slowBlues'
  | 'chicago'
  | 'texas'
  | 'gospel'
  | 'songo'
  | 'timba'
  | 'partido'
  | 'baiao'
  | 'maracatu'

export interface StyleDef {
  id: string
  name: string
  group: string
  family: Family
  tempo: number
  chords: string // default instrument
  bass: string
  pad: string // '' = off
  brushes?: boolean
  /** iReal's styles with two feels: this one opens, then the band moves to swing for the later sections or the middle choruses */
  switches?: 'section' | 'chorus'
}

export const STYLES: StyleDef[] = [
  { id: 'Jazz-Medium Swing', name: 'Medium Swing', group: 'Jazz', family: 'swing', tempo: 120, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Jazz-Medium Up Swing', name: 'Medium Up Swing', group: 'Jazz', family: 'swing', tempo: 160, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Jazz-Up Tempo Swing', name: 'Up Tempo Swing', group: 'Jazz', family: 'swing', tempo: 240, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Jazz-Slow Swing', name: 'Slow Swing', group: 'Jazz', family: 'swing', tempo: 80, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Jazz-Swing Two/Four', name: 'Swing Two/Four', group: 'Jazz', family: 'twofeel', tempo: 120, chords: 'piano', bass: 'bass', pad: '', switches: 'section' },
  { id: 'Jazz-Ballad Swing', name: 'Ballad Swing', group: 'Jazz', family: 'balladSwing', tempo: 60, chords: 'piano', bass: 'bass', pad: '', brushes: true },
  { id: 'Jazz-Ballad Double Time Feel', name: 'Ballad Double Time Feel', group: 'Jazz', family: 'balladSwing', tempo: 60, chords: 'piano', bass: 'bass', pad: '', brushes: true, switches: 'chorus' },
  { id: 'Jazz-Ballad Even', name: 'Ballad Even', group: 'Jazz', family: 'ballad', tempo: 60, chords: 'piano', bass: 'bass', pad: 'strings', brushes: true },
  { id: 'Jazz-Waltz', name: 'Jazz Waltz', group: 'Jazz', family: 'waltz', tempo: 150, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Jazz-Bossa Nova', name: 'Bossa Nova', group: 'Jazz', family: 'bossa', tempo: 140, chords: 'guitar', bass: 'bass', pad: '' },
  { id: 'Jazz-Bossa/Swing', name: 'Bossa/Swing', group: 'Jazz', family: 'bossa', tempo: 140, chords: 'piano', bass: 'bass', pad: '', switches: 'section' },
  { id: 'Jazz-Latin', name: 'Latin Jazz', group: 'Jazz', family: 'latin', tempo: 180, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Jazz-Latin/Swing', name: 'Latin/Swing', group: 'Jazz', family: 'latin', tempo: 180, chords: 'piano', bass: 'bass', pad: '', switches: 'section' },
  { id: 'Jazz-Afro 12/8', name: 'Afro 12/8', group: 'Jazz', family: 'afro', tempo: 110, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Jazz-Even 8ths', name: 'Even 8ths', group: 'Jazz', family: 'even8', tempo: 130, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Jazz-Funk', name: 'Jazz Funk', group: 'Jazz', family: 'funk', tempo: 100, chords: 'epiano', bass: 'ebass', pad: '' },
  { id: 'Jazz-Gypsy Jazz', name: 'Gypsy Jazz', group: 'Jazz', family: 'gypsy', tempo: 180, chords: 'guitar', bass: 'bass', pad: '' },
  { id: 'Jazz-Shuffle', name: 'Shuffle', group: 'Jazz', family: 'shuffle', tempo: 120, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Latin-Brazil: Samba', name: 'Samba', group: 'Latin', family: 'samba', tempo: 190, chords: 'guitar', bass: 'bass', pad: '' },
  { id: 'Latin-Brazil: Bossa Acoustic', name: 'Bossa Acoustic', group: 'Latin', family: 'bossa', tempo: 130, chords: 'guitar', bass: 'bass', pad: '' },
  { id: 'Latin-Brazil: Bossa Electric', name: 'Bossa Electric', group: 'Latin', family: 'bossa', tempo: 130, chords: 'epiano', bass: 'ebass', pad: '' },
  { id: 'Latin-Cuba: Son Montuno 2–3', name: 'Son Montuno', group: 'Latin', family: 'latin', tempo: 180, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Latin-Cuba: Bolero', name: 'Bolero', group: 'Latin', family: 'bolero', tempo: 90, chords: 'guitar', bass: 'bass', pad: 'strings' },
  { id: 'Latin-Cuba: Cha Cha Cha', name: 'Cha Cha', group: 'Latin', family: 'latin', tempo: 115, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Salsa-Cuba: Songo', name: 'Songo', group: 'Latin', family: 'songo', tempo: 180, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Salsa-Cuba: Timba', name: 'Timba', group: 'Latin', family: 'timba', tempo: 190, chords: 'piano', bass: 'ebass', pad: '' },
  { id: 'Brazilian-Partido Alto', name: 'Partido Alto', group: 'Latin', family: 'partido', tempo: 180, chords: 'guitar', bass: 'ebass', pad: '' },
  { id: 'Brazilian-Baião', name: 'Baião', group: 'Latin', family: 'baiao', tempo: 190, chords: 'guitar', bass: 'ebass', pad: '' },
  { id: 'Brazilian-Maracatu', name: 'Maracatu', group: 'Latin', family: 'maracatu', tempo: 180, chords: 'guitar', bass: 'ebass', pad: '' },
  { id: 'Latin-Argentina: Tango', name: 'Tango', group: 'Latin', family: 'tango', tempo: 120, chords: 'piano', bass: 'bass', pad: 'strings' },
  { id: 'Pop-Rock', name: 'Rock', group: 'Pop', family: 'rock', tempo: 120, chords: 'piano', bass: 'ebass', pad: '' },
  { id: 'Pop-Slow Rock', name: 'Slow Rock', group: 'Pop', family: 'popBallad', tempo: 75, chords: 'piano', bass: 'ebass', pad: 'strings' },
  { id: 'Pop-Rock 12/8', name: 'Rock 12/8', group: 'Pop', family: 'afro', tempo: 70, chords: 'piano', bass: 'ebass', pad: 'organ' },
  { id: 'Pop-Shuffle', name: 'Pop Shuffle', group: 'Pop', family: 'shuffle', tempo: 110, chords: 'piano', bass: 'ebass', pad: '' },
  { id: 'Pop-Soul', name: 'Soul', group: 'Pop', family: 'soul', tempo: 96, chords: 'epiano', bass: 'ebass', pad: 'organ' },
  { id: 'Pop-RnB', name: 'R&B', group: 'Pop', family: 'soul', tempo: 85, chords: 'epiano', bass: 'ebass', pad: 'strings' },
  { id: 'Pop-Funk', name: 'Funk', group: 'Pop', family: 'funk', tempo: 104, chords: 'epiano', bass: 'ebass', pad: '' },
  { id: 'Pop-Smooth', name: 'Smooth', group: 'Pop', family: 'even8', tempo: 92, chords: 'epiano', bass: 'ebass', pad: 'strings' },
  { id: 'Pop-Disco', name: 'Disco', group: 'Pop', family: 'disco', tempo: 120, chords: 'epiano', bass: 'ebass', pad: 'strings' },
  { id: 'Pop-Reggae', name: 'Reggae', group: 'Pop', family: 'reggae', tempo: 80, chords: 'organ', bass: 'ebass', pad: '' },
  { id: 'Pop-Country', name: 'Country', group: 'Pop', family: 'country', tempo: 110, chords: 'guitar', bass: 'ebass', pad: '' },
  { id: 'Pop-Bluegrass', name: 'Bluegrass', group: 'Pop', family: 'country', tempo: 160, chords: 'guitar', bass: 'bass', pad: '' },
  { id: 'Pop-Ballad', name: 'Pop Ballad', group: 'Pop', family: 'popBallad', tempo: 70, chords: 'piano', bass: 'ebass', pad: 'strings' },
  // the ids are iReal's nearest styles, so a chart sent there keeps its feel
  { id: 'Blues-Slo-Mo', name: 'Slow Blues', group: 'Blues', family: 'slowBlues', tempo: 50, chords: 'piano', bass: 'ebass', pad: 'organ' },
  { id: 'Blues-Chicago Shuffle', name: 'Chicago Shuffle', group: 'Blues', family: 'chicago', tempo: 100, chords: 'piano', bass: 'bass', pad: '' },
  { id: 'Blues-Flat Tire', name: 'Texas Shuffle', group: 'Blues', family: 'texas', tempo: 130, chords: 'guitar', bass: 'ebass', pad: '' },
  { id: 'Blues-Gospel', name: 'Gospel Blues', group: 'Blues', family: 'gospel', tempo: 85, chords: 'piano', bass: 'ebass', pad: 'organ' },
]

const BY_ID = new Map(STYLES.map((s) => [s.id, s]))

/**
 * Pick an accompaniment style from the song's groove or style text. In iReal Pro the groove (the
 * style picked in its player) alone decides the band and the text is only a label, so a groove we
 * have is always used as is. The text is a guess for charts shared without one, and for iReal
 * grooves we lack.
 */
export function styleFor(groove: string, styleText: string): StyleDef {
  if (groove && BY_ID.has(groove)) return BY_ID.get(groove)!
  const s = (groove || styleText).normalize().toLowerCase()
  const id = (() => {
    if (/latin.*swing|swing.*latin/.test(s)) return 'Jazz-Latin/Swing'
    if (/bossa.*swing|swing.*bossa/.test(s)) return 'Jazz-Bossa/Swing'
    if (/double.?time.*ballad|ballad.*double.?time/.test(s)) return 'Jazz-Ballad Double Time Feel'
    if (/waltz/.test(s)) return 'Jazz-Waltz'
    if (/bossa/.test(s)) return 'Jazz-Bossa Nova'
    if (/partido/.test(s)) return 'Brazilian-Partido Alto'
    if (/baião|baiao|forr[oó]/.test(s)) return 'Brazilian-Baião'
    if (/maracatu/.test(s)) return 'Brazilian-Maracatu'
    if (/songo/.test(s)) return 'Salsa-Cuba: Songo'
    if (/timba/.test(s)) return 'Salsa-Cuba: Timba'
    if (/samba|choro|xote|marchinha|afox[eé]|mpb/.test(s)) return 'Latin-Brazil: Samba'
    if (/bolero/.test(s)) return 'Latin-Cuba: Bolero'
    if (/cha ?cha/.test(s)) return 'Latin-Cuba: Cha Cha Cha'
    if (/tango/.test(s)) return 'Latin-Argentina: Tango'
    if (/\bson\b|salsa|mambo|merengue|calypso/.test(s)) return 'Latin-Cuba: Son Montuno 2–3'
    if (/afro|12\/8/.test(s)) return 'Jazz-Afro 12/8'
    if (/latin/.test(s)) return 'Jazz-Latin'
    if (/gypsy/.test(s)) return 'Jazz-Gypsy Jazz'
    if (/reggae/.test(s)) return 'Pop-Reggae'
    if (/disco|house/.test(s)) return 'Pop-Disco'
    if (/funk/.test(s)) return /jazz/.test(s) ? 'Jazz-Funk' : 'Pop-Funk'
    // charts iReal users labelled "Soul Ballad" and gave a groove run at 58 to 89 bpm: slower than Soul
    if (/soul ballad/.test(s)) return 'Pop-Ballad'
    if (/soul|\br ?(&|'?n'?|and) ?b\b/.test(s)) return 'Pop-Soul'
    if (/gospel/.test(s)) return 'Blues-Gospel'
    if (/chicago/.test(s)) return 'Blues-Chicago Shuffle'
    if (/texas/.test(s) && !/rock/.test(s)) return 'Blues-Flat Tire'
    // a "Jazz Blues" or a "Swing Blues" is a form to swing on, not one of these feels
    if (/blues/.test(s) && !/jazz|swing|bop/.test(s)) {
      if (/slow|slo-mo|mo-slo|lucille/.test(s)) return 'Blues-Slo-Mo'
      if (/stax/.test(s)) return 'Pop-Soul'
      if (/texas rock/.test(s)) return 'Pop-Rock'
      if (/nola|shout|new orleans/.test(s)) return 'Blues-Gospel'
      return /fast|bright/.test(s) ? 'Blues-Flat Tire' : 'Blues-Chicago Shuffle'
    }
    if (/shuffle/.test(s)) return /slow/.test(s) ? 'Jazz-Slow Swing' : 'Jazz-Shuffle'
    if (/country|bluegrass|folk/.test(s)) return /bluegrass/.test(s) ? 'Pop-Bluegrass' : 'Pop-Country'
    if (/pop ballad|rock ballad|country ballad|slow rock|slow ballad|folk ballad/.test(s)) return 'Pop-Ballad'
    if (/rock|pop|electro/.test(s)) return 'Pop-Rock'
    if (/even 16|smooth/.test(s)) return 'Pop-Smooth'
    if (/even 8/.test(s)) return 'Jazz-Even 8ths'
    if (/ballad.*even|even.*ballad/.test(s)) return 'Jazz-Ballad Even'
    if (/ballad|long notes/.test(s)) return 'Jazz-Ballad Swing'
    if (/two|2.?feel/.test(s)) return 'Jazz-Swing Two/Four'
    if (/up.?tempo|fast|bebop/.test(s)) return 'Jazz-Up Tempo Swing'
    if (/medium up|^up\b/.test(s)) return 'Jazz-Medium Up Swing'
    if (/slow|medium slow/.test(s)) return 'Jazz-Slow Swing'
    return 'Jazz-Medium Swing'
  })()
  return BY_ID.get(id)!
}
