import Link from 'next/link'
import type { Metadata } from 'next'
import { saveBudgetLimit } from '@/app/actions/budget'
import { ActionForm } from '@/components/action-form'
import { PositionForm } from '@/components/budget-forms'
import { TextField } from '@/components/form-fields'
import { euro } from '@/lib/budget-fields'
import { formatDate } from '@/lib/format'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Budget' }

export default async function BudgetPage() {
  const { client, projectId } = await requireProjectAdmin()
  const berlinToday = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
  const [totals, positions, contacts, days, due] = await Promise.all([
    client.rpc('admin_budget_totals', { p_project: projectId }).maybeSingle(),
    client.from('budget_summary').select('*').eq('project_id', projectId).order('trade').order('title'),
    client.from('contacts').select('id, company').eq('project_id', projectId).order('company'),
    client.from('journal_days').select('id, day_date, title').eq('project_id', projectId).order('day_date', { ascending: false }).limit(300),
    client.from('budget_invoice_status').select('id, position_id, reference, due_date, open_cents, amount_cents, paid_cents')
      .eq('project_id', projectId).gt('open_cents', 0).not('due_date', 'is', null).order('due_date').limit(20),
  ])
  const total = totals.data
  const rest = total?.limit_cents == null ? null : total.limit_cents - total.forecast
  const chartMax = total ? Math.max(total.planned, total.forecast, total.paid, total.limit_cents ?? 0, 1) : 1

  return <div className="page-stack">
    <div className="page-heading"><h1>Baukosten und Budget</h1></div>
    {[totals, positions, contacts, days, due].some((item) => item.error) &&
      <p className="notice notice-error" role="alert">Ein Teil der Budgetdaten konnte nicht geladen werden.</p>}
    <section className="form-panel section-stack">
      <h2>Gesamtbudget</h2>
      <ActionForm action={saveBudgetLimit} submit="Gesamtbudget speichern">
        <label className="field">Budget in EUR<TextField name="limit" inputMode="decimal" required
          defaultValue={total?.limit_cents == null ? '' : (total.limit_cents / 100).toFixed(2).replace('.', ',')} />
          <small>Beträge mit bis zu zwei Nachkommastellen, ohne Tausendertrennzeichen.</small>
        </label>
      </ActionForm>
      {total && <dl className="grid gap-3 sm:grid-cols-2">
        {([['Geplant', total.planned], ['Beauftragt einschließlich Nachträgen', total.committed],
          ['Bezahlt', total.paid], ['Offene Rechnungen', total.outstanding], ['Kostenprognose', total.forecast],
          ['Voraussichtliches Restbudget', rest]] as const).map(([label, amount]) => amount !== null &&
          <div className="panel p-3" key={label}><dt>{label}</dt><dd className="font-bold">{euro(amount)}</dd></div>)}
      </dl>}
      {rest !== null && rest < 0 && <p className="notice notice-error" role="status">Die Prognose überschreitet das Gesamtbudget um {euro(-rest)}.</p>}
      {total && <div className="section-stack">
        {([['Geplant', total.planned], ['Bezahlt', total.paid], ['Prognose', total.forecast]] as const).map(([label, amount]) =>
          <label key={label} className="field">{label}<progress max={chartMax} value={amount} /></label>)}
      </div>}
      <p className="text-sm text-muted">Bei beauftragten Positionen zählt der Auftragswert inklusive Nachträgen oder die höhere Rechnungssumme. Sonst zählt der Planwert oder die höhere Rechnungssumme. Zahlungen senken den offenen Betrag.</p>
    </section>
    <section className="form-panel section-stack">
      <h2>Budgetpositionen</h2>
      <details>
        <summary className="cursor-pointer min-h-11 font-semibold">Neue Budgetposition</summary>
        <PositionForm contacts={contacts.data ?? []} days={days.data ?? []} />
      </details>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Direct download response. */}
      <a className="button button-secondary" href="/admin/budget/export">Budget als XLSX herunterladen</a>
      {positions.data?.length === 0 && <p>Es wurden noch keine Positionen erfasst.</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {positions.data?.map((row) => <li className="panel section-stack p-3 break-words" key={row.id}>
          <h3><Link className="text-link" href={`/admin/budget/${row.id}`}>{row.title}</Link></h3>
          {(row.trade || row.category) && <p>{[row.trade, row.category].filter(Boolean).join(' · ')}</p>}
          <p>Geplant {euro(row.planned_cents)} · Prognose {euro(row.forecast_cents)}</p>
          {row.forecast_cents > row.planned_cents && <p>Über Plan um {euro(row.forecast_cents - row.planned_cents)}</p>}
        </li>)}
      </ul>
    </section>
    <section className="form-panel section-stack">
      <h2>Offene Fälligkeiten</h2>
      {due.data?.length === 0 && <p>Keine offenen Rechnungen mit Fälligkeit.</p>}
      <ul className="section-stack">{due.data?.map((row) => <li key={row.id}>
        <Link className="text-link" href={`/admin/budget/${row.position_id}#${row.id}`}>{row.reference}</Link>
        {row.due_date && <span> · {formatDate(row.due_date)}{row.due_date < berlinToday && ' · Überfällig'}</span>}
        <span> · Offen {euro(row.open_cents)}</span>
      </li>)}</ul>
    </section>
  </div>
}
