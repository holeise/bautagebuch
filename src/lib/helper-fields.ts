export type Helper = {
  id: string; project_id: string; name: string; contact: string; notes: string; skills: string;
  portrait_id: string | null; is_active: boolean; created_at: string
}

export type HelperWork = {
  id: string; project_id: string; helper_id: string; day_id: string; minutes: number; activity: string; created_at: string
}

export type HelperWorkRow = Omit<HelperWork, 'created_at'> & {
  helper_name: string; day_date: string; day_title: string; phase: string; trade: string
}

export function formatMinutes(minutes: number) {
  return `${Math.floor(minutes / 60)} Std. ${String(minutes % 60).padStart(2, '0')} Min.`
}

export type HelperChoice = Pick<Helper, 'id' | 'name' | 'is_active'>
export type HelperAttendance = { project_id: string; day_id: string; helper_id: string }
export type HelperAttendanceRow = HelperAttendance & { day_date: string; day_title: string }
export type AttendanceChoices = { helpers: HelperChoice[]; selected: string[] }
