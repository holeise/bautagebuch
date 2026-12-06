import 'server-only'
import type { getProjectAdmin } from './project'

export async function taskChoices({ client, projectId }: Extract<Awaited<ReturnType<typeof getProjectAdmin>>, { status: 'admin' }>) {
  const [contacts, meetings, days, tasks] = await Promise.all([
    client.from('contacts').select('id, company').eq('project_id', projectId).order('company'),
    client.from('meetings').select('id, title').eq('project_id', projectId).order('meeting_date', { ascending: false }).limit(300),
    client.from('journal_days').select('id, title').eq('project_id', projectId).order('day_date', { ascending: false }).limit(300),
    client.from('project_tasks').select('id, title').eq('project_id', projectId).order('title').limit(300),
  ])
  return {
    contacts: (contacts.data ?? []).map(({ id, company }) => ({ id, title: company })),
    meetings: meetings.data ?? [], days: days.data ?? [], tasks: tasks.data ?? [],
    error: [contacts, meetings, days, tasks].some((item) => item.error),
  }
}
