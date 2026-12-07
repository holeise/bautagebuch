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
export type HelperAttendance = { project_id: string; day_id: string; helper_id: string; hours: number | null }
export type HelperAttendanceRow = HelperAttendance & { day_date: string; day_title: string }
export type HelperHours = Record<string, number | null>
export type AttendanceChoices = { helpers: HelperChoice[]; selected: HelperHours; hoursAvailable: boolean }

export function validHourText(value: string) {
  return value === '' || /^(?:[0-9]|1[0-9]|2[0-4])$/.test(value)
}

export function formatHours(hours: number | null) {
  return hours === null ? 'Nicht erfasst' : `${hours} Std.`
}

export function sumHours(values: Iterable<number | null>) {
  let hours: number | null = null
  let missing = 0
  for (const value of values) {
    if (value === null) missing++
    else hours = (hours ?? 0) + value
  }
  return { hours, missing }
}
