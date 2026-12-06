import Link from 'next/link'
import { notFound } from 'next/navigation'
import { saveDayWeather } from '@/app/actions/weather'
import { ActionForm } from '@/components/action-form'
import { Checkbox, TextField } from '@/components/form-fields'
import { formatDate } from '@/lib/format'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'
import { weatherSources } from '@/lib/weather-fields'

export default async function DayWeather({ params }: { params: Promise<{ id: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [day, data, settings] = await Promise.all([
    client.from('journal_days').select('title, day_date, weather').eq('id', id).eq('project_id', projectId).maybeSingle(),
    client.from('day_weather').select('*').eq('day_id', id).eq('project_id', projectId).maybeSingle(),
    client.from('project_weather_settings').select('provider_enabled').eq('project_id', projectId).maybeSingle(),
  ])
  if (day.error) return <p className="notice notice-error" role="alert">Der Bautag konnte nicht geladen werden.</p>
  if (!day.data) notFound()
  return <div className="page-stack">
    <Link href={`/admin/bautagebuch/${id}`} className="text-link">Zurück zum Bautag</Link>
    <h1>Wetter · {day.data.title}</h1>
    <p>{formatDate(day.data.day_date)}</p>
    {day.data.weather && <p className="notice">{day.data.weather}</p>}
    {data.data && <p>Letzter strukturierter Eintrag {formatDate(data.data.weather_date)} · {weatherSources[data.data.source]}</p>}
    <section className="form-panel section-stack">
      <h2>Manuelle Werte</h2>
      <ActionForm action={saveDayWeather.bind(null, id, false)} submit="Wetter speichern">
        <label className="field">Wetterzustand<TextField name="condition" maxLength={120} required defaultValue={data.data?.condition} /></label>
        <label className="field">Höchsttemperatur in °C<TextField name="temperature" inputMode="decimal" defaultValue={data.data?.temperature ?? ''} /></label>
        <label className="field">Niederschlag in mm<TextField name="precipitation" inputMode="decimal" defaultValue={data.data?.precipitation ?? ''} /></label>
        <label className="field">Maximale Windgeschwindigkeit in km/h<TextField name="wind" inputMode="decimal" defaultValue={data.data?.wind_speed ?? ''} /></label>
      </ActionForm>
    </section>
    {settings.data?.provider_enabled ? <section className="form-panel section-stack">
      <h2>Wetterdaten automatisch übernehmen</h2>
      <ActionForm action={saveDayWeather.bind(null, id, true)} submit="Wetter für dieses Datum abrufen">
        <label className="check-field"><Checkbox name="confirm" required />
          <span>Gerundete Koordinaten und Datum für diesen Abruf an Open-Meteo senden.</span>
        </label>
      </ActionForm>
    </section> : <Link className="text-link" href="/admin/einstellungen">Wetteranbieter in den Einstellungen aktivieren</Link>}
  </div>
}
