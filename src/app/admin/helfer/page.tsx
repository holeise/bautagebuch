import Link from 'next/link'
import type { Metadata } from 'next'
import { AttendanceDays, HelperExportLinks } from '@/components/attendance-days'
import { HelperForm } from '@/components/helper-forms'
import { formatDate } from '@/lib/format'
import { groupAttendance, readHelperChoices, readPublishedAttendance } from '@/lib/helper-attendance'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Helferverwaltung' }

export default async function HelpersPage({ searchParams }: { searchParams: Promise<{ sort?: string }> }) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const { sort } = await searchParams
  const [profiles, rows, photos] = await Promise.all([
    readHelperChoices(access),
    readPublishedAttendance(access),
    client.from('project_media').select('id, original_name').eq('project_id', projectId).eq('status', 'ready')
      .order('created_at', { ascending: false }).limit(300),
  ])
  const attendance = groupAttendance(rows ?? [])
  const names = new Intl.Collator('de')
  const ordered = [...(profiles ?? [])].sort((a, b) =>
    (sort === 'tage' ? (attendance.get(b.id)?.size ?? 0) - (attendance.get(a.id)?.size ?? 0) : 0) ||
    names.compare(a.name, b.name) || a.id.localeCompare(b.id))

  return <div className="page-stack">
    <h1>Helferverwaltung</h1>
    <details className="form-panel">
      <summary>Neues Helferprofil</summary>
      <HelperForm portraits={photos.data ?? []} />
    </details>
    {(profiles === null || rows === null || photos.error) &&
      <p className="notice notice-error" role="alert">Ein Teil der Helferdaten konnte nicht geladen werden. Für Helfertage ist das SQL-Upgrade erforderlich.</p>}
    <form method="get" className="form-panel flex flex-wrap items-end gap-3">
      <label className="field">Sortieren nach<select name="sort" defaultValue={sort === 'tage' ? 'tage' : 'name'}>
        <option value="name">Name</option>
        <option value="tage">Anzahl der Helfertage</option>
      </select></label>
      <button className="button button-secondary" type="submit">Sortieren</button>
    </form>
    {profiles?.length === 0 && <p>Es wurden noch keine Helferprofile angelegt.</p>}
    <ul className="grid gap-3 sm:grid-cols-2">
      {ordered.map((helper) => {
        const dates = attendance.get(helper.id)
        const latest = dates?.keys().next().value
        const count = dates?.size ?? 0
        return <li className="form-panel section-stack break-words" key={helper.id}>
          <div>
            <h2><Link className="inline-flex min-h-11 items-center" href={`/admin/helfer/${helper.id}`}>{helper.name}</Link></h2>
            {!helper.is_active && <p className="text-sm text-muted">Inaktiv</p>}
          </div>
          {rows !== null && <>
            <p><strong>{count} {count === 1 ? 'Helfertag' : 'Helfertage'}</strong></p>
            <p>Letzter Einsatz {latest ? <time dateTime={latest}>{formatDate(latest)}</time> : '–'}</p>
            {count > 0 && <details><summary>Zugehörige Bautage</summary><AttendanceDays dates={dates} /></details>}
          </>}
        </li>
      })}
    </ul>
    <HelperExportLinks />
  </div>
}
