'use server'

import { revalidatePath } from 'next/cache'
import { isUuid } from '@/lib/journal'
import type { FormState } from '@/lib/form-state'
import { requireProjectAdmin } from '@/lib/project'
import { weatherSummary, type WeatherReading } from '@/lib/weather-fields'
import { fetchWeather } from '@/lib/weather-provider'

function numeric(value: FormDataEntryValue | null, min: number, max: number) {
  if (value === '') return null
  if (typeof value !== 'string' || !/^-?\d{1,5}(?:[.,]\d{1,5})?$/.test(value.trim())) return undefined
  const number = Number(value.replace(',', '.'))
  return number >= min && number <= max ? number : undefined
}

export async function saveWeatherSettings(_: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const latitude = numeric(values.get('latitude'), -90, 90)
  const longitude = numeric(values.get('longitude'), -180, 180)
  if (latitude == null || longitude == null) return { error: 'Gib gültige Koordinaten ein.' }
  const { error } = await client.from('project_weather_settings').upsert({
    project_id: projectId, latitude, longitude, provider_enabled: values.get('enabled') === 'on',
  })
  if (error) return { error: 'Der Wetterstandort konnte nicht gespeichert werden.' }
  revalidatePath('/admin/einstellungen')
  return { success: 'Privater Wetterstandort gespeichert.' }
}

export async function saveDayWeather(id: string, auto: boolean, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || typeof auto !== 'boolean') return { error: 'Ungültiger Bautag.' }
  const day = await client.from('journal_days').select('day_date, version').eq('id', id).eq('project_id', projectId).maybeSingle()
  if (!day.data) return { error: 'Der Bautag konnte nicht geladen werden.' }
  let reading: WeatherReading | null
  if (auto) {
    const { data: settings } = await client.from('project_weather_settings').select('latitude, longitude, provider_enabled')
      .eq('project_id', projectId).maybeSingle()
    if (!settings?.provider_enabled || values.get('confirm') !== 'on') return { error: 'Aktiviere und bestätige den Wetterabruf.' }
    reading = await fetchWeather(day.data.day_date, settings.latitude, settings.longitude).catch(() => null)
    if (!reading) return { error: 'Für dieses Datum sind gerade keine Wetterdaten verfügbar. Du kannst sie manuell eintragen.' }
  } else {
    const condition = values.get('condition')
    const temperature = numeric(values.get('temperature'), -100, 100)
    const precipitation = numeric(values.get('precipitation'), 0, 9999)
    const wind = numeric(values.get('wind'), 0, 999)
    if (typeof condition !== 'string' || !condition.trim() || condition.length > 120 ||
      temperature === undefined || precipitation === undefined || wind === undefined) return { error: 'Prüfe Wetterzustand und Messwerte.' }
    reading = { source: 'manual', condition: condition.trim(), temperature, precipitation, wind_speed: wind }
  }
  const { data, error } = await client.rpc('save_day_weather', {
    p_project: projectId, p_day: id, p_version: day.data.version, p_condition: reading.condition,
    p_temperature: reading.temperature, p_precipitation: reading.precipitation, p_wind: reading.wind_speed,
    p_source: reading.source, p_summary: weatherSummary(reading),
  })
  if (error || !data) return { error: 'Der Wetterstand konnte nicht gespeichert werden. Lade den Bautag erneut.' }
  revalidatePath(`/admin/bautagebuch/${id}`)
  revalidatePath(`/admin/bautagebuch/${id}/wetter`)
  return { success: 'Wetter im Entwurf gespeichert. Die Besucherfassung ändert sich bei der nächsten Freigabe.' }
}
