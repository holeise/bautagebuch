import Link from 'next/link'
import { notFound } from 'next/navigation'
import { deleteJournalDay } from '@/app/actions/journal'
import { ActionForm } from '@/components/action-form'
import { JournalEditor } from '@/components/journal-editor'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export default async function EditJournal({ params }: { params: Promise<{ id: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [result, published] = await Promise.all([
    client.from('journal_days').select('*').eq('id', id).eq('project_id', projectId).maybeSingle(),
    client.from('journal_publications').select('published_version').eq('day_id', id).eq('project_id', projectId).maybeSingle(),
  ])
  if (result.error || published.error) return <p className="notice notice-error" role="alert">Der Bautag konnte nicht geladen werden.</p>
  if (!result.data) notFound()
  const { title, day_date, summary, phase, trade, weather, work_done, moments, open_issues, next_steps, blocks, version } = result.data

  return <div className="page-stack">
    <Link href="/admin/bautagebuch" className="text-link">Alle Entwürfe und Bautage</Link>
    <h1>Bautag bearbeiten</h1>
    <JournalEditor id={id} initial={{ title, day_date, summary, phase, trade, weather, work_done, moments, open_issues, next_steps, blocks }}
      initialVersion={version} publishedVersion={published.data?.published_version ?? null} />
    <details className="form-panel">
      <summary className="cursor-pointer py-2 font-semibold">Bautag löschen</summary>
      <ActionForm action={deleteJournalDay.bind(null, id)} submit="Endgültig löschen">
        <label className="check-field"><input type="checkbox" name="confirm" required />
          <span>Ich möchte diesen Bautag, seine Veröffentlichung und die zugehörigen Einladungslinks löschen.</span>
        </label>
      </ActionForm>
    </details>
  </div>
}
