import Link from 'next/link'
import { notFound } from 'next/navigation'
import { deleteHelper } from '@/app/actions/helpers'
import { ActionForm } from '@/components/action-form'
import { Checkbox } from '@/components/form-fields'
import { HelperForm } from '@/components/helper-forms'
import { AttendanceDays, HelperExportLinks } from '@/components/attendance-days'
import { MarkedPhoto } from '@/components/marked-photo'
import { isUuid } from '@/lib/journal'
import { groupAttendance, readPublishedAttendance } from '@/lib/helper-attendance'
import { formatHours } from '@/lib/helper-fields'
import { requireProjectAdmin } from '@/lib/project'

export default async function HelperProfile({ params }: { params: Promise<{ id: string }> }) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [profile, photos, rows] = await Promise.all([
    client.from('helpers').select('*').eq('id', id).eq('project_id', projectId).maybeSingle(),
    client.from('project_media').select('id, original_name').eq('project_id', projectId)
      .eq('status', 'ready').order('created_at', { ascending: false }).limit(300),
    readPublishedAttendance(access, id),
  ])
  if (profile.error) return <p className="notice notice-error" role="alert">Das Profil konnte nicht geladen werden.</p>
  if (!profile.data) notFound()
  const helper = profile.data
  const account = groupAttendance(rows ?? []).get(id)
  const days = account?.dates.size ?? 0
  const fields = [['Kontaktdaten', helper.contact], ['Tätigkeiten', helper.skills], ['Notizen', helper.notes]]
    .filter(([, value]) => value.trim())
  return <div className="page-stack">
    <Link className="text-link" href="/admin/helfer">Alle Helfer</Link>
    <h1>{helper.name}</h1>
    {helper.portrait_id && <div className="max-w-40"><MarkedPhoto id={helper.portrait_id} alt={helper.name} /></div>}
    {(!helper.is_active || fields.length > 0) && <section className="form-panel section-stack">
      <h2>Stammdaten</h2>
      {!helper.is_active && <p>Inaktiv</p>}
      <dl className="grid gap-3 sm:grid-cols-2">{fields.map(([label, value]) => <div key={label} className="min-w-0">
        <dt className="font-semibold">{label}</dt>
        <dd className="wrap-anywhere whitespace-pre-wrap">{value}</dd>
      </div>)}</dl>
    </section>}
    <section className="form-panel section-stack">
      <h2>Einsatztage</h2>
      {rows === null ? <p className="notice notice-error" role="alert">Die Einsatztage konnten nicht geladen werden.</p> : <>
        <p><strong>{days} {days === 1 ? 'Helfertag' : 'Helfertage'}</strong> · Gesamtstunden <strong>{formatHours(account?.hours ?? null)}</strong>
          {account?.hours != null && account.missing > 0 && ` · ${account.missing} noch nicht erfasst`}</p>
        <AttendanceDays dates={account?.dates} />
      </>}
    </section>
    <details className="form-panel">
      <summary>Profil bearbeiten</summary>
      <HelperForm helper={helper} portraits={photos.data ?? []} />
    </details>
    <HelperExportLinks helper={id} />
    <details className="form-panel">
      <summary className="cursor-pointer min-h-11 font-semibold">Profil löschen</summary>
      <ActionForm action={deleteHelper.bind(null, id)} submit="Profil endgültig löschen" secondary>
        <label className="check-field"><Checkbox name="confirm" required /><span>Dieses Helferprofil dauerhaft löschen.</span></label>
      </ActionForm>
    </details>
  </div>
}
