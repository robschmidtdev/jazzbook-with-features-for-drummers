/** a rendered buffer as a 16-bit WAV file */
export function wavFile(audio: AudioBuffer): Blob {
  const n = audio.length, ch = audio.numberOfChannels, rate = audio.sampleRate
  const bytes = new ArrayBuffer(44 + n * ch * 2)
  const v = new DataView(bytes)
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  v.setUint32(4, 36 + n * ch * 2, true)
  text(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, ch, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * ch * 2, true)
  v.setUint16(32, ch * 2, true)
  v.setUint16(34, 16, true)
  text(36, 'data')
  v.setUint32(40, n * ch * 2, true)
  const out = new Int16Array(bytes, 44)
  for (let c = 0; c < ch; c++) {
    const x = audio.getChannelData(c)
    for (let i = 0; i < n; i++) out[i * ch + c] = Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767)))
  }
  return new Blob([bytes], { type: 'audio/wav' })
}
