import { listDayMedia } from '@/app/actions/media'
import { readAdminInlineMedia } from '@/lib/inline-media'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { deleteJournalDay } from '@/app/actions/journal'
import { ActionForm } from '@/components/action-form'
import { JournalEditor } from '@/components/journal-editor'
import { formatMinutes } from '@/lib/helper-fields'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export default async function EditJournal({ params }: { params: Promise<{ id: string }> }) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [result, published] = await Promise.all([
    client.from('journal_days').select('*').eq('id', id).eq('project_id', projectId).maybeSingle(),
    client.from('journal_publications').select('published_version').eq('day_id', id).eq('project_id', projectId).maybeSingle(),
  ])
  if (result.error || published.error) return <p className="notice notice-error" role="alert">Der Bautag konnte nicht geladen werden.</p>
  if (!result.data) notFound()
  const { title, day_date, summary, phase, trade, weather, work_done, moments, open_issues, next_steps, blocks, version } = result.data

  const [{ media, error: mediaError }, work, tasks, defects, costs, attached] = await Promise.all([
    readAdminInlineMedia(access, id),
    client.from('helper_work_report').select('helper_id, helper_name, minutes').eq('project_id', projectId).eq('day_id', id).order('helper_name'),
    client.from('project_tasks').select('id, title, contact_id').eq('project_id', projectId).eq('day_id', id).order('title'),
    client.from('defects').select('id, title, contact_id').eq('project_id', projectId).eq('day_id', id).order('title'),
    client.from('budget_positions').select('id, title, contact_id').eq('project_id', projectId).eq('day_id', id).order('title'),
    listDayMedia(id),
  ])
  const contacts = Array.from(new Set([...(tasks.data ?? []), ...(defects.data ?? []), ...(costs.data ?? [])]
    .flatMap((item) => item.contact_id ? [item.contact_id] : [])))
  const contactRows = contacts.length ? await client.from('contacts').select('id, company, person')
    .eq('project_id', projectId).in('id', contacts).order('company') : { data: [], error: null }

  return <div className="page-stack">
    <Link href="/admin/bautagebuch" className="text-link">Alle Entwürfe und Bautage</Link>
    <h1>Bautag bearbeiten</h1>
    {mediaError && <p className="notice notice-error" role="alert">Die Medienliste konnte nicht geladen werden.</p>}
    <JournalEditor id={id} initial={{ title, day_date, summary, phase, trade, weather, work_done, moments, open_issues, next_steps, blocks }}
      media={media} attached={attached.media} initialVersion={version} publishedVersion={published.data?.published_version ?? null} />
    <section className="form-panel section-stack">
      <h2>Verknüpfungen zu diesem Bautag</h2>
      <div className="flex flex-wrap gap-3">
        <Link href={`/admin/bautagebuch/${id}/wetter`} className="button button-secondary">Wetter bearbeiten</Link>
        <Link href={`/admin/helfer?bautag=${id}`} className="button button-secondary">Arbeitszeiten verwalten</Link>
      </div>
      {[work, tasks, defects, costs, contactRows].some((item) => item.error) &&
        <p className="notice notice-error" role="alert">Ein Teil der Verknüpfungen konnte nicht geladen werden.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {Boolean(work.data?.length) && <div>
          <h3>Arbeitszeiten · {formatMinutes(work.data?.reduce((total, row) => total + row.minutes, 0) ?? 0)}</h3>
          <ul>{work.data?.map((row) => <li key={row.helper_id}><Link className="text-link" href={`/admin/helfer/${row.helper_id}`}>
            {row.helper_name}</Link> · {formatMinutes(row.minutes)}</li>)}</ul>
        </div>}
        {([
          { label: 'Aufgaben', href: 'bauzeitenplan', data: tasks.data },
          { label: 'Mängel', href: 'maengel', data: defects.data },
          { label: 'Budgetpositionen', href: 'budget', data: costs.data },
        ]).map(({ label, href, data }) => Boolean(data?.length) && <div key={href}>
          <h3>{label}</h3>
          <ul>{data?.map((row) => <li key={row.id}><Link className="text-link" href={`/admin/${href}/${row.id}`}>{row.title}</Link></li>)}</ul>
        </div>)}
        {Boolean(contactRows.data?.length) && <div>
          <h3>Zugehörige Kontakte</h3>
          <ul>{contactRows.data?.map((row) => <li key={row.id}><Link className="text-link" href={`/admin/kontakte/${row.id}`}>
            {row.company}{row.person ? ' · ' + row.person : ''}</Link></li>)}</ul>
        </div>}
      </div>
    </section>
    <a href={`/admin/export/download?format=pdf&id=${id}`} className="button button-secondary">Bautag als PDF</a>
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
