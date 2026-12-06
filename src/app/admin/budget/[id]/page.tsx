import { DocumentList } from '@/components/document-list'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { DeleteBudgetForm, LedgerForm, PositionForm } from '@/components/budget-forms'
import { entryLabels, euro, type BudgetKind } from '@/lib/budget-fields'
import { formatDate } from '@/lib/format'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export default async function BudgetPositionDetail({ params }: { params: Promise<{ id: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [position, entries, contacts, days, invoices, files] = await Promise.all([
    client.from('budget_positions').select('*').eq('id', id).eq('project_id', projectId).maybeSingle(),
    client.from('budget_entries').select('*').eq('position_id', id).eq('project_id', projectId).order('entry_date', { ascending: false }),
    client.from('contacts').select('id, company').eq('project_id', projectId).order('company'),
    client.from('journal_days').select('id, day_date, title').eq('project_id', projectId).order('day_date', { ascending: false }).limit(300),
    client.from('budget_invoice_status').select('*').eq('position_id', id).eq('project_id', projectId),
    client.from('project_documents').select('id, original_name, state, entry_id').eq('position_id', id)
      .eq('project_id', projectId).order('created_at', { ascending: false }),
  ])
  if (position.error) return <p className="notice notice-error" role="alert">Die Position konnte nicht geladen werden.</p>
  if (!position.data) notFound()
  const row = position.data
  const orders = entries.data?.filter((item) => item.kind === 'order') ?? []
  const bills = entries.data?.filter((item) => item.kind === 'invoice') ?? []
  return <div className="page-stack">
    <Link href="/admin/budget" className="text-link">Zur Budgetübersicht</Link>
    <h1>{row.title}</h1>
    <div className="flex flex-wrap gap-3">
      {row.contact_id && <Link className="text-link" href={`/admin/kontakte/${row.contact_id}`}>Verknüpfte Firma</Link>}
      {row.day_id && <Link className="text-link" href={`/admin/bautagebuch/${row.day_id}`}>Verknüpfter Bautag</Link>}
    </div>
    {[entries, contacts, days, invoices, files].some((item) => item.error) &&
      <p className="notice notice-error" role="alert">Ein Teil der Position konnte nicht geladen werden.</p>}
    <details className="form-panel">
      <summary className="cursor-pointer min-h-11 font-semibold">Budgetposition bearbeiten</summary>
      <PositionForm position={row} contacts={contacts.data ?? []} days={days.data ?? []} />
    </details>
    <section className="form-panel section-stack">
      <h2>Dokumente zur Position</h2>
      <DocumentList owner={{ kind: 'position', id }} files={files.data?.filter((file) => file.entry_id === null) ?? []} />
    </section>
    {(Object.keys(entryLabels) as BudgetKind[]).map((kind) => {
      const current = entries.data?.filter((entry) => entry.kind === kind) ?? []
      return <section className="form-panel section-stack" key={kind}>
        <h2>{({ offer: 'Angebote', order: 'Aufträge', variation: 'Nachträge', invoice: 'Rechnungen', payment: 'Zahlungen' })[kind]}</h2>
        <details>
          <summary className="cursor-pointer min-h-11 font-semibold">{entryLabels[kind]} hinzufügen</summary>
          <LedgerForm position={id} kind={kind} parents={kind === 'payment' ? bills : orders} />
        </details>
        {current.map((entry) => {
          const invoice = invoices.data?.find((item) => item.id === entry.id)
          const parent = entries.data?.find((item) => item.id === entry.parent_id)
          return <details key={entry.id} id={entry.id} className="panel p-3">
            <summary className="cursor-pointer min-h-11 font-semibold">{entry.reference} · {euro(entry.amount_cents)}</summary>
            <div className="section-stack">
              <p>{formatDate(entry.entry_date)}{entry.due_date && ` · Fällig ${formatDate(entry.due_date)}`}</p>
              {parent && <p>Zuordnung {parent.reference}</p>}
              {invoice && <p>{invoice.open_cents === 0 ? 'Bezahlt' : invoice.paid_cents > 0 ? 'Teilbezahlt' : 'Offen'} · Noch offen {euro(invoice.open_cents)}</p>}
              <LedgerForm position={id} kind={kind} entry={entry} parents={[]} />
              <details>
                <summary className="cursor-pointer min-h-11">Belege zu diesem Eintrag</summary>
                <DocumentList owner={{ kind: 'position', id, entry: entry.id }}
                  files={files.data?.filter((file) => file.entry_id === entry.id) ?? []} />
              </details>
              <DeleteBudgetForm position={id} entry={entry.id} />
            </div>
          </details>
        })}
      </section>
    })}
    <details className="form-panel">
      <summary className="cursor-pointer min-h-11 font-semibold">Budgetposition löschen</summary>
      <DeleteBudgetForm position={id} />
    </details>
  </div>
}
