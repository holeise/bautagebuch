import type { Metadata } from 'next'
import { changeInvitation, createInvitation } from '@/app/actions/visitor'
import { InvitationForm, SharedInvitation } from '@/components/invitation-form'
import { sharedInviteLink } from '@/lib/shared-invite'
import { isUuid } from '@/lib/journal'
import { formatDate } from '@/lib/format'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Teilen & Einladen' }

export default async function SharePage({ searchParams }: { searchParams: Promise<{ bautag?: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { data, error } = await client.from('visitor_invites')
    .select('id, label, scope, expires_at, revoked_at').eq('project_id', projectId).order('created_at', { ascending: false })

  const shared = await client.rpc('read_shared_invite', { p_project: projectId }).maybeSingle()
  const active = Boolean(shared.data && !shared.data.revoked_at)
  const link = shared.data && active ? sharedInviteLink(projectId, shared.data.seed)?.link : undefined
  const individual = data?.filter((invite) => invite.id !== shared.data?.id)

  const { bautag } = await searchParams
  const day = typeof bautag === 'string' && isUuid(bautag)
    ? await client.from('journal_publications').select('day_id, title').eq('day_id', bautag).eq('project_id', projectId).maybeSingle()
    : null
  const now = new Date().toISOString()
  return <div className="page-stack">
    <div className="page-heading">
      <h1>Teilen &amp; Einladen</h1>
      <p>Wer den Link hat, kann den zugehörigen Zugang öffnen. Teile Links und QR-Codes vertraulich.</p>
    </div>
    <section className="form-panel section-stack">
      <h2>Gemeinsamer Besucherlink</h2>
      <p>Ein Link für Familie, Freunde und Helfer. Er ist auf mehreren Geräten und ohne Ablaufdatum nutzbar.</p>
      {shared.error ? <p className="notice notice-error" role="alert">Der gemeinsame Zugang benötigt das SQL-Upgrade für Casa del Holei.</p>
        : <SharedInvitation link={link} exists={Boolean(shared.data)} active={active} />}
    </section>
    <details className="form-panel section-stack" open={bautag ? true : undefined}>
      <summary>Erweiterte Einladungen</summary>
      <h2>Einladungslink erstellen</h2>
      {bautag && !day?.data ? <p className="notice notice-error" role="alert">Dieser Bautag ist nicht veröffentlicht.</p>
        : <InvitationForm action={createInvitation} day={day?.data ? { id: day.data.day_id, title: day.data.title } : undefined} />}
      <h2>Erstellte Zugänge</h2>
      {error && <p className="notice notice-error" role="alert">Die Zugänge konnten nicht geladen werden.</p>}
      {individual?.length === 0 && <p>Du hast noch keine Zugänge erstellt.</p>}
      {individual?.map((invite) => {
        const revoked = Boolean(invite.revoked_at)
        const expired = invite.expires_at && invite.expires_at <= now
        return <details key={invite.id} className="form-panel">
          <summary className="cursor-pointer py-2 font-semibold">{invite.label} · {revoked ? 'Deaktiviert' : expired ? 'Abgelaufen' : 'Aktiv'}</summary>
          <div className="section-stack">
            <p>{invite.scope === 'project' ? 'Bautagebuch und Übersicht' : invite.scope === 'day' ? 'Einzelner Bautag' : 'Nur Beiträge einreichen'}
              {invite.expires_at ? ` · Ablauf am ${formatDate(invite.expires_at)}` : ' · Ohne Ablaufdatum'}</p>
            <InvitationForm action={changeInvitation.bind(null, invite.id)} change revoked={revoked} />
          </div>
        </details>
      })}
    </details>
  </div>
}
