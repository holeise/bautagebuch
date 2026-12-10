import { randomUUID } from 'node:crypto'
import type { Metadata } from 'next'
import { readDayHelperChoices } from '@/lib/helper-attendance'
import { JournalEditor } from '@/components/journal-editor'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Neuer Bautag' }

export default async function NewDay() {
  const access = await requireProjectAdmin()
  const id = randomUUID()
  const attendance = await readDayHelperChoices(access, id)
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
  return <div className="page-stack">
    <h1>Neuer Bautag</h1>
    <JournalEditor id={id} initial={{
      day_date: date, title: '', summary: '', phase: '', trade: '', weather: '', work_done: '',
      moments: '', open_issues: '', next_steps: '', blocks: [],
    }} initialVersion={0} publishedVersion={null} media={[]} attendance={attendance} />
  </div>
}
