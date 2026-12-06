export const taskStates = { open: 'Offen', doing: 'In Arbeit', blocked: 'Blockiert', done: 'Abgeschlossen' } as const
export type TaskState = keyof typeof taskStates
export type ProjectTask = {
  id: string; project_id: string; title: string; description: string; section: string; trade: string;
  start_date: string; end_date: string; actual_start: string | null; actual_end: string | null;
  progress: number; state: TaskState; contact_id: string | null; meeting_id: string | null; day_id: string | null;
  predecessor_id: string | null; milestone: boolean; share_milestone: boolean; created_at: string;
}
