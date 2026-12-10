import 'server-only'

export function matchesPdf(source: Buffer) {
  return /^%PDF-[12]\.\d$/.test(source.subarray(0, 8).toString('ascii'))
    && source.subarray(-4096).includes(Buffer.from('%%EOF'))
}

export function matchesAudioHeader(source: Buffer, mime: string) {
  const header = source.subarray(0, 12)
  if (mime === 'audio/mp4') return header.toString('ascii', 4, 8) === 'ftyp'
  if (mime === 'audio/webm') return header.length >= 4 && header.readUInt32BE(0) === 0x1a45dfa3
  if (mime === 'audio/ogg') return header.toString('ascii', 0, 4) === 'OggS'
  return mime === 'audio/mpeg' && header.length >= 3 &&
    (header.toString('ascii', 0, 3) === 'ID3' || (header[0] === 255 && (header[1] & 224) === 224))
}
