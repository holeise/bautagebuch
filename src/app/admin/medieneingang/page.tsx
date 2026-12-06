import Link from 'next/link'
import type { Metadata } from 'next'
import { cleanupGuestUploads, processContribution, removeContribution, reviewContribution } from '@/app/actions/contribution'
import { GuestMediaList } from '@/components/guest-media-list'
import { ActionForm } from '@/components/action-form'
import { TextArea, TextField, Checkbox } from '@/components/form-fields'
import { contributionLabels } from '@/lib/contribution-fields'
import { formatDate } from '@/lib/format'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Medieneingang' }

export default async function Inbox({ searchParams }: { searchParams: Promise<{ status?: string; seite?: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { status, seite } = await searchParams
  const filter = status === 'approved' || status === 'rejected' || status === 'all' ? status : 'pending'
  const page = typeof seite === 'string' && /^\d{1,5}$/.test(seite) ? Math.max(1, Number(seite)) : 1
  const offset = (page - 1) * 20
  let query = client.from('visitor_contributions').select('id, day_id, contribution_date, author_name, message, status')
    .eq('project_id', projectId)
  if (filter !== 'all') query = query.eq('status', filter)
  const [rows, journal, pending] = await Promise.all([
    query.order('created_at', { ascending: false }).order('id').range(offset, offset + 20),
    client.from('journal_days').select('id, day_date, title').eq('project_id', projectId).order('day_date', { ascending: false }).limit(300),
    client.from('visitor_contributions').select('id', { count: 'exact', head: true }).eq('project_id', projectId).eq('status', 'pending'),
  ])

  const contributionIds = rows.data?.slice(0, 20).map(({ id }) => id) ?? []
  const attachments = contributionIds.length ? await client.from('guest_media')
    .select('id, contribution_id, original_name, original_mime, preview_mime, annotations').eq('project_id', projectId)
    .in('contribution_id', contributionIds).order('created_at') : null

  const assetIds = attachments?.data?.map(({ id }) => id) ?? []
  const archive = assetIds.length ? await client.from('archive_assets').select('source_id, storage_state')
    .eq('project_id', projectId).eq('source_kind', 'guest').in('source_id', assetIds) : { data: [], error: null }
  const locations = new Map(archive.data?.map(({ source_id, storage_state }) => [source_id, storage_state]))

  return <div className="page-stack">
    <div className="page-heading">
      <h1>Besucherbeiträge</h1>
      {pending.count !== null && <p>{pending.count === 1 ? '1 ungeprüfter Beitrag' : `${pending.count} ungeprüfte Beiträge`}</p>}
    </div>
    <form method="get" className="form-panel section-stack">
      <label className="field">Status
        <select name="status" defaultValue={filter}>
          {Object.entries(contributionLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          <option value="all">Alle Beiträge</option>
        </select>
      </label>
      <button type="submit" className="button button-secondary">Filter anwenden</button>
    </form>
    {(rows.error || journal.error || pending.error || attachments?.error || archive.error) && <p className="notice notice-error" role="alert">Ein Teil des Medieneingangs konnte nicht geladen werden.</p>}
    {rows.data?.length === 0 && <p>Für diesen Filter sind keine Beiträge vorhanden.</p>}
    {rows.data?.slice(0, 20).map((row) => <article key={row.id} className="form-panel section-stack">
      <h2>{formatDate(row.contribution_date)} · {row.author_name || 'Ohne Namensangabe'}</h2>
      <p className="text-sm text-muted">{contributionLabels[row.status]}</p>
      {row.message && <p className="whitespace-pre-wrap break-words">{row.message}</p>}
      <GuestMediaList media={attachments?.data?.filter((item) => item.contribution_id === row.id).map((item) => ({
        ...item, archive: archive.error ? 'unknown' as const : locations.get(item.id),
      })) ?? []} admin />
      {row.status === 'pending' && <div className="flex flex-wrap gap-2">
        {row.day_id && <ActionForm action={reviewContribution.bind(null, row.id, 'approved')} submit="Freigeben">{null}</ActionForm>}
        <ActionForm action={reviewContribution.bind(null, row.id, 'rejected')} submit="Ablehnen" secondary>{null}</ActionForm>
      </div>}
      <details className="section-stack">
        <summary className="cursor-pointer py-2 font-semibold">Beitrag bearbeiten und prüfen</summary>
        <ActionForm action={processContribution.bind(null, row.id)} submit="Änderungen speichern">
          <label className="field">Bautag
            <select name="day" defaultValue={row.day_id ?? ''}>
              <option value="">Ohne Zuordnung</option>
              {row.day_id && !journal.data?.some(({ id }) => id === row.day_id) && <option value={row.day_id}>Aktuelle Zuordnung</option>}
              {journal.data?.map((day) => <option key={day.id} value={day.id}>{formatDate(day.day_date)} · {day.title}</option>)}
            </select>
          </label>
          <label className="field">Datum<TextField name="date" type="date" defaultValue={row.contribution_date} required /></label>
          <label className="field">Name (intern)<TextField name="name" defaultValue={row.author_name} maxLength={120} /></label>
          <label className="field">Beitrag<TextArea name="message" rows={5} defaultValue={row.message} maxLength={6000} /></label>
          <label className="field">Prüfstatus
            <select name="status" defaultValue={row.status}>
              {Object.entries(contributionLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
            </select>
          </label>
          <label className="check-field"><Checkbox name="confirm" /><span>Der geprüfte Text darf beim veröffentlichten Bautag angezeigt werden. Das gilt auch für abspielbare Medien.</span></label>
        </ActionForm>
      </details>
      <details>
        <summary className="cursor-pointer py-2 font-semibold">Beitrag löschen</summary>
        <ActionForm action={removeContribution.bind(null, row.id)} submit="Endgültig löschen" secondary>
          <label className="check-field"><Checkbox name="confirm" required /><span>Ich möchte diesen Beitrag endgültig löschen.</span></label>
        </ActionForm>
      </details>
    </article>)}
    <details className="form-panel">
      <summary className="cursor-pointer py-2 font-semibold">Abgebrochene Uploads bereinigen</summary>
      <p className="mb-3">Abgelaufene Dateien ohne Beitrag werden dauerhaft gelöscht.</p>
      <ActionForm action={cleanupGuestUploads} submit="Abgelaufene Uploads bereinigen" secondary>{null}</ActionForm>
    </details>
    <div className="flex flex-wrap gap-4">
      {page > 1 && <Link className="button button-secondary" href={`?status=${filter}&seite=${page - 1}`}>Vorherige Seite</Link>}
      {rows.data && rows.data.length > 20 && <Link className="button button-secondary" href={`?status=${filter}&seite=${page + 1}`}>Nächste Seite</Link>}
    </div>
  </div>
}
