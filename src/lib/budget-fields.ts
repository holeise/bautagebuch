export const entryLabels = { offer: 'Angebot', order: 'Auftrag', variation: 'Nachtrag', invoice: 'Rechnung', payment: 'Zahlung' }
export type BudgetKind = keyof typeof entryLabels
export type BudgetPosition = {
  id: string; project_id: string; title: string; trade: string; category: string; din_group: string;
  planned_cents: number; contact_id: string | null; day_id: string | null; created_at: string;
}
export type BudgetSummary = Omit<BudgetPosition, 'created_at'> & {
  offered_cents: number; committed_cents: number; billed_cents: number; paid_cents: number; open_cents: number; forecast_cents: number;
}
export type BudgetEntry = {
  id: string; project_id: string; position_id: string; parent_id: string | null; kind: BudgetKind;
  reference: string; entry_date: string; due_date: string | null; amount_cents: number; created_at: string;
}
export type InvoiceStatus = Pick<BudgetEntry, 'id' | 'project_id' | 'position_id' | 'reference' | 'due_date' | 'amount_cents'> & {
  paid_cents: number; open_cents: number
}
export type BudgetTotals = { planned: number; committed: number; paid: number; outstanding: number; forecast: number; limit_cents: number | null }

const euros = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
export function euro(cents: number) {
  return euros.format(cents / 100)
}

export function parseEuro(value: string) {
  const match = /^(-?)(\d{1,10})(?:[,.](\d{1,2}))?$/.exec(value.trim())
  if (!match) return null
  const cents = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'))
  return cents <= 900000000000 ? (match[1] ? -cents : cents) : null
}
