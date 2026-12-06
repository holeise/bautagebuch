import Link from 'next/link'
import type { Metadata } from 'next'
import { saveHelperVisibility } from '@/app/actions/helpers'
import { ActionForm } from '@/components/action-form'
import { Checkbox } from '@/components/form-fields'
import { HelperForm, WorkForm } from '@/components/helper-forms'
import { WorkCharts, WorkLog } from '@/components/helper-report'
import { workFilter, workRows } from '@/lib/helper-report'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Helfer und Arbeitszeiten' }

export default async function HelpersPage({ searchParams }: {
  searchParams: Promise<{ monat?: string; helfer?: string; bautag?: string }>
}) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const params = await searchParams
  const filter = workFilter({ month: params.monat, helper: params.helfer, day: params.bautag })
  const [profiles, journal, photos, visibility, rows] = await Promise.all([
    client.from('helpers').select('id, name').eq('project_id', projectId).order('name').order('id'),
    client.from('journal_days').select('id, day_date, title').eq('project_id', projectId).order('day_date', { ascending: false }).limit(300),
    client.from('project_media').select('id, original_name').eq('project_id', projectId).eq('status', 'ready')
      .order('created_at', { ascending: false }).limit(300),
    client.from('helper_visibility').select('share_totals').eq('project_id', projectId).maybeSingle(),
    workRows(access, filter),
  ])
  const url = new URLSearchParams()
  if (filter.month) url.set('monat', filter.month)
  if (filter.helper) url.set('helfer', filter.helper)
  if (filter.day) url.set('bautag', filter.day)

  return <div className="page-stack">
    <div className="page-heading"><h1>Helfer und Arbeitszeiten</h1></div>
    {(profiles.error || journal.error || photos.error || visibility.error || !rows) &&
      <p className="notice notice-error" role="alert">Ein Teil der Helferdaten konnte nicht geladen werden.</p>}
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="form-panel section-stack">
        <h2>Helferprofile</h2>
        {profiles.data?.length === 0 && <p>Es wurden noch keine Helferprofile angelegt.</p>}
        <ul>{profiles.data?.map((person) => <li key={person.id}>
          <Link className="text-link" href={`/admin/helfer/${person.id}`}>{person.name}</Link>
        </li>)}</ul>
        <details>
          <summary className="cursor-pointer min-h-11 font-semibold">Neues Profil</summary>
          <HelperForm portraits={photos.data ?? []} />
        </details>
      </section>
      <section className="form-panel section-stack">
        <h2>Arbeitszeit erfassen</h2>
        {profiles.data?.length && journal.data?.length
          ? <WorkForm helpers={profiles.data} days={journal.data} day={filter.day} helper={filter.helper} />
          : <p>Lege zuerst ein Helferprofil und einen Bautag an.</p>}
      </section>
    </div>
    <section className="form-panel section-stack">
      <h2>Auswertung filtern</h2>
      <form method="get" className="section-stack">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="field">Monat<input name="monat" type="month" defaultValue={filter.month} /></label>
          <label className="field">Helfer<select name="helfer" defaultValue={filter.helper ?? ''}>
            <option value="">Alle Helfer</option>
            {profiles.data?.map((person) => <option value={person.id} key={person.id}>{person.name}</option>)}
          </select></label>
          <label className="field">Bautag<select name="bautag" defaultValue={filter.day ?? ''}>
            <option value="">Alle Bautage</option>
            {journal.data?.map((day) => <option value={day.id} key={day.id}>{day.day_date} · {day.title}</option>)}
          </select></label>
        </div>
        <button className="button button-secondary" type="submit">Filter anwenden</button>
      </form>
      <div className="flex flex-wrap gap-2">
        {['xlsx', 'csv', 'pdf'].map((format) => {
          const query = new URLSearchParams(url)
          query.set('format', format)
          return <a href={`/admin/helfer/export?${query}`} className="button button-secondary" key={format}>{format.toUpperCase()} herunterladen</a>
        })}
      </div>
    </section>
    {rows && <><WorkCharts rows={rows} /><WorkLog rows={rows} /></>}
    {visibility.data !== undefined && !visibility.error && <section className="form-panel section-stack">
      <h2>Freigabe für eingeladene Besucher</h2>
      <ActionForm action={saveHelperVisibility} submit="Freigabe speichern">
        <label className="check-field"><Checkbox name="share" defaultChecked={visibility.data?.share_totals} />
          <span>Gesamtstunden und Helferanzahl der veröffentlichten Bautage anzeigen.</span>
        </label>
      </ActionForm>
    </section>}
  </div>
}
