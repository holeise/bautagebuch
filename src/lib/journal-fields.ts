import type { Annotation } from './photo-annotations'

export const journalFields = {
  title: { label: 'Titel', max: 160 },
  summary: { label: 'Kurzbeschreibung', max: 1000 },
  phase: { label: 'Bauphase', max: 100 },
  trade: { label: 'Gewerk', max: 100 },
  weather: { label: 'Wetter', max: 300 },
  work_done: { label: 'Ausgeführte Arbeiten', max: 4000 },
  moments: { label: 'Besondere Erlebnisse', max: 4000 },
  open_issues: { label: 'Offene Punkte (intern)', max: 4000 },
  next_steps: { label: 'Nächste Schritte (intern)', max: 4000 },
}

export const blockLabels = { text: 'Text', heading: 'Überschrift', quote: 'Zitat', image: 'Bild', gallery: 'Galerie', video: 'Video' }

export type JournalBlock = { kind: keyof typeof blockLabels; text: string; mediaIds?: string[] }
export type InlineMedia = { id: string; caption: string; kind: 'photo' | 'video' | 'guest-photo' | 'guest-video'; shared: boolean; annotations?: Annotation[] }

export function isMediaBlock(kind: JournalBlock['kind']) {
  return kind === 'image' || kind === 'gallery' || kind === 'video'
}

export type JournalDraft = Record<keyof typeof journalFields, string> & { day_date: string; blocks: JournalBlock[] }
export type JournalDay = JournalDraft & {
  id: string; project_id: string; version: number; created_at: string; updated_at: string
}
export type JournalCard = Pick<JournalDraft, 'title' | 'summary' | 'phase' | 'trade' | 'day_date'> & { day_id: string }
export type PublishedDay = JournalCard & Pick<JournalDraft, 'weather' | 'work_done' | 'moments' | 'blocks'>
export const journalCardFields = 'day_id, day_date, title, summary, phase, trade'
export const journalPublishedFields = 'day_id, day_date, title, summary, phase, trade, weather, work_done, moments, blocks'

export function isJournalDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '1900-01-01' && value <= '2200-12-31'
    && new Date(value).toJSON()?.slice(0, 10) === value
}
