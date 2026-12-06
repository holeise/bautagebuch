export const defectStates = { open: 'Offen', reported: 'Gemeldet', working: 'In Bearbeitung', fixed: 'Behoben', accepted: 'Abgenommen' } as const
export const priorities = { low: 'Niedrig', normal: 'Normal', high: 'Hoch', urgent: 'Dringend' } as const
export type DefectState = keyof typeof defectStates
export type Priority = keyof typeof priorities
export type Defect = {
  id: string; project_id: string; title: string; description: string; reported_date: string; due_date: string | null;
  closed_date: string | null; trade: string; priority: Priority; state: DefectState;
  contact_id: string | null; task_id: string | null; day_id: string | null; created_at: string; updated_at: string;
}
export type DefectHistory = Pick<Defect, 'project_id' | 'state' | 'priority' | 'due_date' | 'created_at'> & {
  id: string; defect_id: string; changed_by: string | null
}
export type DefectPhoto = { project_id: string; defect_id: string; photo_id: string; stage: 'before' | 'after'; created_at: string }
