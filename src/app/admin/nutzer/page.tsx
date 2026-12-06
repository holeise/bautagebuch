import type { Metadata } from 'next'
import { inviteAdmin, removeAdmin } from '@/app/actions/admin'
import { ActionForm } from '@/components/action-form'
import { formatDate } from '@/lib/format'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Nutzerverwaltung' }

export default async function Members() {
  const { client, projectId, user } = await requireProjectAdmin()
  const { data, error } = await client.rpc('list_project_admins', { p_project_id: projectId })

  return (
    <div className="page-stack">
      <div className="page-heading">
        <h1>Nutzerverwaltung</h1>
        <p>Verwalte, wer dieses Projekt administrieren darf.</p>
      </div>
      <section className="form-panel section-stack" aria-labelledby="invite-title">
        <h2 id="invite-title">Admin hinzufügen</h2>
        <p className="text-sm text-muted">Neue Konten erhalten eine Einladung per E-Mail. Bestehende Konten bekommen direkt Projektzugriff.</p>
        <ActionForm action={inviteAdmin} submit="Projektzugriff erteilen">
          <label className="field">
            E-Mail-Adresse
            <input name="email" type="email" autoComplete="off" maxLength={254} required />
          </label>
        </ActionForm>
      </section>
      <section className="section-stack" aria-labelledby="members-title">
        <h2 id="members-title">Projektadmins</h2>
        {error ? (
          <p className="notice notice-error" role="alert">Die Projektadmins konnten nicht geladen werden.</p>
        ) : (
          <ul className="member-list">
            {data.map((member) => (
              <li key={member.user_id} className="panel">
                <p className="font-semibold">{member.email}{member.user_id === user.id && ' (du)'}</p>
                <p className="text-sm text-muted">
                  {member.invitation_pending ? 'Einladung ausstehend' : 'Aktiv'} · Zugriff seit {formatDate(member.joined_at)}
                </p>
                <details>
                  <summary>Zugriff entziehen</summary>
                  <ActionForm action={removeAdmin} submit="Zugriff entziehen" secondary>
                    <input type="hidden" name="userId" value={member.user_id} />
                    <label className="check-field">
                      <input type="checkbox" name="confirmRemoval" required />
                      <span>Ich möchte den Projektzugriff für {member.email} entziehen.</span>
                    </label>
                  </ActionForm>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
