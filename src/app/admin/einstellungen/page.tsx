import { saveWeatherSettings } from '@/app/actions/weather'
import type { Metadata } from 'next'
import { saveProjectSettings } from '@/app/actions/admin'
import { ActionForm } from '@/components/action-form'
import { Checkbox, TextArea, TextField } from '@/components/form-fields'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Projekteinstellungen' }

export default async function Settings() {
  const { client, projectId } = await requireProjectAdmin()
  const { data, error } = await client.from('project_public_settings')
    .select('name, description, phase, progress, is_published').eq('project_id', projectId).maybeSingle()

  const { data: weather } = await client.from('project_weather_settings').select('latitude, longitude, provider_enabled').eq('project_id', projectId).maybeSingle()

  return (
    <div className="page-stack">
      <div className="page-heading">
        <h1>Einstellungen</h1>
        <p>Du kannst die Angaben zuerst privat speichern und sie später für eingeladene Besucher freigeben.</p>
      </div>
      {error || !data ? (
        <p className="notice notice-error" role="alert">Die Einstellungen konnten nicht geladen werden. Prüfe, ob das Projekt vollständig eingerichtet ist.</p>
      ) : (
        <div className="form-panel">
          <ActionForm action={saveProjectSettings} submit="Einstellungen speichern">
            <label className="field">
              Projektname
              <TextField name="name" defaultValue={data.name} required maxLength={120} />
            </label>
            <label className="field">
              Projektbeschreibung
              <TextArea name="description" rows={4} defaultValue={data.description} maxLength={1600} />
            </label>
            <label className="field">
              Bauphase
              <TextField name="phase" defaultValue={data.phase} maxLength={100} />
            </label>
            <label className="field">
              Baufortschritt in Prozent
              <TextField name="progress" type="number" inputMode="numeric" min={0} max={100} step={1} defaultValue={data.progress ?? ''} />
              <small>Lass das Feld leer, wenn noch kein Fortschritt festgelegt ist.</small>
            </label>
            <label className="check-field">
              <Checkbox name="isPublished" defaultChecked={data.is_published} />
              <span>Projektname, Beschreibung, Bauphase und Fortschritt für eingeladene Besucher anzeigen.</span>
            </label>
            <p className="text-sm text-muted">Die Auswahl gilt beim Speichern für alle vier Felder. Teile personenbezogene Inhalte nur mit der erforderlichen Freigabe. Eingeladene Personen können sichtbare Inhalte kopieren.</p>
          </ActionForm>
        </div>
      )}
      <details className="form-panel section-stack">
        <summary className="cursor-pointer min-h-11 font-semibold">Privater Wetterstandort</summary>
        <ActionForm action={saveWeatherSettings} submit="Standort speichern">
          <label className="field">Breitengrad<TextField name="latitude" inputMode="decimal" required defaultValue={weather?.latitude ?? ''} /></label>
          <label className="field">Längengrad<TextField name="longitude" inputMode="decimal" required defaultValue={weather?.longitude ?? ''} /></label>
          <label className="check-field"><Checkbox name="enabled" defaultChecked={weather?.provider_enabled} />
            <span>Open-Meteo für die private, nicht kommerzielle Nutzung aktivieren.</span>
          </label>
          <p>Beim Wetterabruf werden gerundete Koordinaten und das Bautagsdatum übermittelt.</p>
        </ActionForm>
        <a className="text-link" href="https://open-meteo.com/en/terms">Nutzungsbedingungen von Open-Meteo</a>
      </details>
    </div>
  )
}
