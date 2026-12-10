import Link from 'next/link'
import type { Metadata } from 'next'
import { ActionForm } from '@/components/action-form'
import { createJournalDay } from '@/app/actions/journal'
import { formatDate } from '@/lib/format'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Bautage verwalten' }

export default async function AdminJournal({ searchParams }: { searchParams: Promise<{ seite?: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const params = await searchParams
  const page = typeof params.seite === 'string' && /^\d{1,5}$/.test(params.seite) ? Math.max(1, Number(params.seite)) : 1
  const offset = (page - 1) * 30
  const { data, error } = await client.from('journal_days').select('id, day_date, title')
    .eq('project_id', projectId).order('day_date', { ascending: false }).order('id').range(offset, offset + 30)

  return <div className="page-stack">
    <div className="page-heading"><h1>Bautage verwalten</h1></div>
    <Link href="/admin/bautagebuch/neu" className="button">Neuer Bautag</Link>
    <details className="form-panel section-stack">
      <summary>Entwurf mit Datum und Titel anlegen</summary>
      <ActionForm action={createJournalDay} submit="Entwurf anlegen">
        <label className="field">Datum<input name="day_date" type="date" min="1900-01-01" max="2200-12-31" required /></label>
        <label className="field">Titel<input name="title" maxLength={160} required /></label>
      </ActionForm>
    </details>
    {error && <p className="notice notice-error" role="alert">Die Bautage konnten nicht geladen werden.</p>}
    {data?.length === 0 && <p>Auf dieser Seite sind keine Bautage vorhanden.</p>}
    <ol className="section-stack">
      {data?.slice(0, 30).map((day) => <li className="panel p-4" key={day.id}>
        <Link className="text-link break-words" href={`/admin/bautagebuch/${day.id}`}>{formatDate(day.day_date)} · {day.title}</Link>
      </li>)}
    </ol>
    <div className="flex flex-wrap gap-4">
      {page > 1 && <Link className="button button-secondary" href={`?seite=${page - 1}`}>Vorherige Seite</Link>}
      {data && data.length > 30 && <Link className="button button-secondary" href={`?seite=${page + 1}`}>Nächste Seite</Link>}
    </div>
  </div>
}
