import { entryLabels } from '@/lib/budget-fields'
import { collectRows, download, tableXlsx, type ExportTable } from '@/lib/export-files'
import { requireProjectAdmin } from '@/lib/project'

export async function GET() {
  const { client, projectId } = await requireProjectAdmin()
  const [positions, ledger, totals, contacts, statuses, documents] = await Promise.all([
    collectRows((from, to) => client.from('budget_summary').select('*').eq('project_id', projectId).order('title').order('id').range(from, to)),
    collectRows((from, to) => client.from('budget_entries').select('*').eq('project_id', projectId).order('entry_date').order('id').range(from, to)),
    client.rpc('admin_budget_totals', { p_project: projectId }).maybeSingle(),
    collectRows((from, to) => client.from('contacts').select('id, company').eq('project_id', projectId).order('id').range(from, to)),
    collectRows((from, to) => client.from('budget_invoice_status').select('*').eq('project_id', projectId).order('id').range(from, to)),
    collectRows((from, to) => client.from('project_documents').select('id, position_id, entry_id, original_name')
      .eq('project_id', projectId).not('position_id', 'is', null).eq('state', 'ready').order('id').range(from, to)),
  ])
  if (!positions || !ledger || !contacts || !statuses || !documents || totals.error) {
    return new Response('Das Budget konnte nicht exportiert werden.', { status: 503 })
  }
  const company = new Map(contacts?.map((row) => [row.id, row.company]))
  const total = totals.data
  const positionById = new Map(positions?.map((row) => [row.id, row.title]))
  const records = new Map(ledger?.map((item) => [item.id, item.reference]))
  const invoiceStatus = new Map(statuses?.map((item) => [item.id, item]))
  const sheets: ExportTable[] = [{
    name: 'Gesamtbudget', headers: ['Budget EUR', 'Geplant EUR', 'Beauftragt EUR', 'Bezahlt EUR', 'Offen EUR', 'Prognose EUR', 'Rest EUR'],
    rows: total ? [[total.limit_cents == null ? '' : total.limit_cents / 100, total.planned / 100, total.committed / 100,
      total.paid / 100, total.outstanding / 100, total.forecast / 100, total.limit_cents == null ? '' : (total.limit_cents - total.forecast) / 100]] : [],
  }, {
    name: 'Positionen', headers: ['Position', 'Gewerk', 'Kategorie', 'DIN 276', 'Firma', 'Plan EUR', 'Beauftragt EUR', 'Rechnung EUR', 'Bezahlt EUR', 'Offen EUR', 'Prognose EUR'],
    rows: (positions ?? []).map((row) => [row.title, row.trade, row.category, row.din_group, company.get(row.contact_id ?? '') ?? '',
      row.planned_cents / 100, row.committed_cents / 100, row.billed_cents / 100, row.paid_cents / 100, row.open_cents / 100, row.forecast_cents / 100]),
  }]
  for (const [kind, label] of Object.entries(entryLabels)) {
    sheets.push({
      name: label, headers: ['Position', 'Bezeichnung', 'Bezug', 'Datum', 'Fällig am', 'Betrag EUR', 'Offen EUR'],
      rows: (ledger ?? []).filter((row) => row.kind === kind).map((row) => [positionById.get(row.position_id) ?? '',
        row.reference, records.get(row.parent_id ?? '') ?? '', row.entry_date, row.due_date ?? '', row.amount_cents / 100,
        invoiceStatus.has(row.id) ? invoiceStatus.get(row.id)!.open_cents / 100 : '']),
    })
  }
  sheets.push({
    name: 'Belege', headers: ['Datei', 'Position', 'Buchung', 'Dokument-ID'],
    rows: documents.filter((file) => file.position_id).map((file) => [
      file.original_name, positionById.get(file.position_id ?? '') ?? '', records.get(file.entry_id ?? '') ?? '', file.id,
    ]),
  })
  return download(await tableXlsx(sheets), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'hausbau-budget.xlsx')
}
