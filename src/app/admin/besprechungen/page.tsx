import Link from 'next/link'
import type { Metadata } from 'next'
import { createMeeting } from '@/app/actions/meetings'
import { ActionForm } from '@/components/action-form'
import { TextField } from '@/components/form-fields'
import { formatDate } from '@/lib/format'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Besprechungen' }

export default async function MeetingsPage() {
  const { client, projectId } = await requireProjectAdmin()
  const { data, error } = await client.from('meetings').select('id, title, meeting_date, meeting_time, company, trade')
    .eq('project_id', projectId).order('meeting_date', { ascending: false }).order('meeting_time', { ascending: false }).order('id')
  return <div className="page-stack">
    <h1>Besprechungen</h1>
    <section className="form-panel section-stack">
      <h2>Besprechung anlegen</h2>
      <ActionForm action={createMeeting} submit="Besprechung anlegen">
        <label className="field">Titel<TextField name="title" maxLength={160} required /></label>
        <label className="field">Datum<TextField name="date" type="date" required /></label>
      </ActionForm>
    </section>
    {error && <p className="notice notice-error" role="alert">Die Besprechungen konnten nicht geladen werden.</p>}
    {data?.length === 0 && <p>Es wurden noch keine Besprechungen erfasst.</p>}
    <ul className="grid gap-3 sm:grid-cols-2">{data?.map((row) => <li className="form-panel section-stack" key={row.id}>
      <h2><Link className="text-link break-words" href={`/admin/besprechungen/${row.id}`}>{row.title}</Link></h2>
      <p>{formatDate(row.meeting_date)}{row.meeting_time && ` · ${row.meeting_time.slice(0, 5)} Uhr`}</p>
      {(row.company || row.trade) && <p>{[row.company, row.trade].filter(Boolean).join(' · ')}</p>}
    </li>)}</ul>
  </div>
}
