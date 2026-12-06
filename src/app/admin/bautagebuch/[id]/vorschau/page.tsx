import { readAdminInlineMedia } from '@/lib/inline-media'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { JournalContent } from '@/components/journal-content'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export default async function JournalPreview({ params }: { params: Promise<{ id: string }> }) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const { id } = await params
  if (!isUuid(id)) notFound()
  const { data, error } = await client.from('journal_days')
    .select('id, day_date, title, summary, phase, trade, weather, work_done, moments, blocks')
    .eq('id', id).eq('project_id', projectId).maybeSingle()
  if (error) return <p className="notice notice-error" role="alert">Die Vorschau konnte nicht geladen werden.</p>
  if (!data) notFound()
  const { media, error: mediaError } = await readAdminInlineMedia(access, id)

  return <div className="page-stack">
    <Link href={`/admin/bautagebuch/${id}`} className="text-link">Zurück zum Editor</Link>
    <p className="notice">Vorschau der zuletzt gespeicherten Fassung</p>
    {mediaError && <p className="notice notice-error" role="alert">Die Medienliste konnte nicht geladen werden.</p>}
    <JournalContent day={{ ...data, day_id: data.id }} media={media} />
  </div>
}
