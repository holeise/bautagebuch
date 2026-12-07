type PathData = {
  source_id: string; original_name: string; original_mime: string; day_date: string | null; day_title: string | null;
  context: 'day' | 'invoice' | 'meeting' | 'defect'
}
const exts: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif',
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'audio/mp4': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3', 'application/pdf': 'pdf', 'text/plain': 'txt',
}

function safePart(input: string, fallback: string) {
  const part = input.normalize('NFC').replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, '-')
    .replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 68).trim()
  return part || fallback
}

export function buildArchivePath(asset: PathData) {
  const type = asset.original_mime.split('/')[0]
  const category = type === 'image' ? 'Originalfotos' : type === 'video' ? 'Originalvideos' : type === 'audio' ? 'Audio' : 'Dokumente'
  const original = safePart(asset.original_name.replace(/\.[a-z0-9]{1,8}$/i, ''), 'Original')
  const name = `${original} – ${asset.source_id}.${exts[asset.original_mime] ?? 'bin'}`
  const parts: string[] = ['Unser Hausbau']
  if (asset.day_date && asset.day_title) {
    parts.push(asset.day_date.slice(0, 4), `${asset.day_date} – ${safePart(asset.day_title, 'Bautag')}`)
  } else {
    parts.push(asset.context === 'invoice' ? 'Rechnungen' : asset.context === 'meeting' ? 'Besprechungen'
      : asset.context === 'defect' ? 'Mängeldokumentation' : 'Noch nicht zugeordnete Medien')
  }
  if (asset.context === 'defect' && asset.day_date && asset.day_title) parts.push('Mängeldokumentation')
  return [...parts, category, name].join('/')
}
