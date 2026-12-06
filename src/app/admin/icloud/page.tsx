import Link from 'next/link'
import type { Metadata } from 'next'
import { cleanExpiredArchiveUploads, confirmCloudCopy, removeOnlineOriginal, retryArchiveFile, revokeArchiveClient, saveArchiveSettings } from '@/app/actions/archive'
import { ActionForm } from '@/components/action-form'
import { ArchivePairing, RestoreArchiveOriginal } from '@/components/archive-controls'
import { Checkbox, TextField } from '@/components/form-fields'
import { archiveDefaults, archiveErrors, archiveStateLabels, storageStateLabels, type ArchiveState } from '@/lib/archive-fields'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'iCloud & Speicher' }
export const maxDuration = 60

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })
const timestamp = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' })
const mb = (bytes: number) => `${number.format(bytes / 1048576)} MiB`
const indicators = { uploaded: 'Mac meldet Upload', waiting: 'iCloud-Upload ausstehend', unknown: 'Status unbekannt', error: 'iCloud meldet einen Fehler' }
const assetsSelect = 'id, original_name, original_mime, original_bytes, sha256, state, storage_state, copy_path, cloud_indicator, cloud_checked_at, error_code, eligible, verified_at, confirmed_at'

export default async function ArchiveDashboard({ searchParams }: { searchParams: Promise<{ filter?: string; seite?: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { filter, seite } = await searchParams
  const states: Record<string, ArchiveState> = { lokal: 'verified', fehler: 'error', archiv: 'confirmed', wartet: 'queued' }
  const state = typeof filter === 'string' && Object.hasOwn(states, filter) ? states[filter] : null
  const page = typeof seite === 'string' && /^\d{1,5}$/.test(seite) ? Math.max(1, Number(seite)) : 1
  const offset = (page - 1) * 24
  let query = client.from('archive_assets').select(assetsSelect).eq('project_id', projectId)
  if (state) query = query.eq('state', state)
  const [settings, bytes, totals, clients, assets] = await Promise.all([
    client.from('archive_settings').select('*').eq('project_id', projectId).maybeSingle(),
    client.rpc('project_storage_account', { p_project: projectId }).maybeSingle(),
    client.rpc('archive_admin_stats', { p_project: projectId }).maybeSingle(),
    client.from('archive_clients').select('id, name, created_at, revoked_at, seen_at, synced_at').eq('project_id', projectId).order('created_at', { ascending: false }),
    query.order('created_at', { ascending: false }).order('id').range(offset, offset + 24),
  ])
  const options = settings.data ?? archiveDefaults
  const budget = options.storage_budget_mb * 1048576
  const usage = bytes.data?.committed ?? null
  const summary = totals.data
  const now = new Date()
  const last = clients.data?.map(({ synced_at }) => synced_at).filter((value): value is string => value !== null).sort().at(-1)
  function pageLink(value: number) {
    return '?' + new URLSearchParams({ ...(state && typeof filter === 'string' ? { filter } : {}), seite: String(value) })
  }

  return <div className="page-stack">
    <div className="page-heading"><h1>iCloud &amp; Speicher</h1></div>
    {[settings, bytes, totals, clients, assets].some((row) => row.error) &&
      <p className="notice notice-error" role="alert">Ein Teil der Archivdaten konnte nicht geladen werden. Prüfe den Migrationsstand.</p>}
    <section className="form-panel section-stack">
      <h2>Archiv und Zwischenspeicher</h2>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {summary && <>
          <div className="panel p-3"><dt>Bestätigte Archivkopien</dt><dd>{summary.archived} Dateien · {mb(summary.archive_bytes)}</dd></div>
          <div className="panel p-3"><dt>Archivierte Medien</dt><dd>{summary.photos} Fotos · {summary.videos} Videos</dd></div>
          <div className="panel p-3"><dt>Upload oder Prüfung ausstehend</dt><dd>{summary.uploading}</dd></div>
          <div className="panel p-3"><dt>Noch zu archivieren</dt><dd>{summary.queued} · {summary.errors} Fehler</dd></div>
        </>}
        {usage !== null && <>
          <div className="panel p-3"><dt>Registrierte Dateien</dt><dd>{mb(bytes.data!.registered)}</dd></div>
          <div className="panel p-3"><dt>Inklusive Reservierungen</dt><dd>{mb(usage)}</dd></div>
          <div className="panel p-3"><dt>Bis zur Projektgrenze</dt><dd>{mb(Math.max(budget - usage, 0))}</dd></div>
        </>}
        <div className="panel p-3"><dt>Letzte verifizierte Kopie</dt><dd>{last ? timestamp.format(new Date(last)) : 'Noch keine Kopie bestätigt'}</dd></div>
      </dl>
      {usage !== null && usage >= budget * 0.8 && <p className="notice notice-error" role="status">Der registrierte Bedarf liegt bei mindestens 80 % des Projektlimits. Prüfe Storage und Archivwarteschlange.</p>}
      <p className="text-sm text-muted">Das Projektlimit gilt für registrierte und reservierte Objekte. Den Tarifverbrauch siehst du im Supabase-Dashboard und den verfügbaren iCloud-Speicher in den Apple-Einstellungen.</p>
      <ActionForm action={cleanExpiredArchiveUploads} submit="Abgelaufene Admin-Uploads bereinigen" secondary>{null}</ActionForm>
      <details>
        <summary className="cursor-pointer min-h-11 font-semibold">Speicherlimits und Vorschauqualität</summary>
        <ActionForm action={saveArchiveSettings} submit="Archivoptionen speichern">
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              ['storage_budget_mb', 'Projektlimit in MiB', 64, 50000], ['photo_quality', 'WebP-Qualität', 55, 95],
              ['photo_limit_mb', 'Maximale Fotogröße in MiB', 1, 12], ['video_limit_mb', 'Maximale Videogröße in MiB', 1, 48],
              ['retention_days', 'Sicherheitsfrist in Tagen', 7, 365],
            ] as const).map(([field, label, min, max]) =>
              <label className="field" key={field}>{label}<TextField name={field} type="number" min={min} max={max} defaultValue={options[field]} required /></label>)}
          </div>
        </ActionForm>
      </details>
    </section>
    <section className="form-panel section-stack">
      <h2>Mac-Clients</h2>
      <ArchivePairing />
      {clients.data?.length === 0 && <p>Es wurde noch kein Mac-Zugang erstellt.</p>}
      <ul className="section-stack">{clients.data?.map((row) => <li className="panel p-4 section-stack" key={row.id}>
        <h3>{row.name}</h3>
        <p>{row.revoked_at ? 'Widerrufen' : !row.seen_at ? 'Noch keine Verbindung' :
          now.getTime() - Date.parse(row.seen_at) < 10 * 60000 ? 'In den letzten zehn Minuten verbunden' : 'Seit über zehn Minuten keine Anfrage'}</p>
        {row.seen_at && <p>Letzter Kontakt {timestamp.format(new Date(row.seen_at))}</p>}
        {row.synced_at && <p>Letzte verifizierte Kopie {timestamp.format(new Date(row.synced_at))}</p>}
        {!row.revoked_at && <details>
          <summary className="cursor-pointer min-h-11">Mac-Zugang widerrufen</summary>
          <ActionForm action={revokeArchiveClient.bind(null, row.id)} submit="Zugang widerrufen" secondary>
            <label className="check-field"><Checkbox name="confirm" required /><span>Dieses Token für neue Archivzugriffe sperren.</span></label>
          </ActionForm>
        </details>}
      </li>)}</ul>
    </section>
    <section className="form-panel section-stack">
      <h2>Übertragungen und Archivverlauf</h2>
      <form method="get" className="section-stack">
        <label className="field">Dateien anzeigen<select name="filter" defaultValue={state && typeof filter === 'string' ? filter : ''}>
          <option value="">Alle Dateien</option><option value="wartet">Wartende Dateien</option><option value="lokal">Lokal verifiziert</option>
          <option value="archiv">Bestätigte Archivkopien</option><option value="fehler">Fehler</option>
        </select></label>
        <button className="button button-secondary" type="submit">Ansicht aktualisieren</button>
      </form>
      {assets.data?.length === 0 && <p>Für diese Ansicht sind keine Archivdateien vorhanden.</p>}
      {assets.data?.slice(0, 24).map((row) => <details className="panel p-4" key={row.id}>
        <summary className="cursor-pointer min-h-11 font-semibold break-words">{row.original_name} · {archiveStateLabels[row.state]}</summary>
        <div className="section-stack">
          <p>{mb(row.original_bytes)} · {storageStateLabels[row.storage_state]}</p>
          {!row.eligible && <p>Die aktuelle Freigabe erlaubt keine weitere Archivübertragung.</p>}
          {row.copy_path && <p className="break-all">{row.copy_path}</p>}
          {row.sha256 && <p className="break-all">SHA-256 {row.sha256}</p>}
          {row.cloud_indicator && <p>{indicators[row.cloud_indicator]}</p>}
          {row.cloud_checked_at && <p>Mac-Status zuletzt geprüft am {timestamp.format(new Date(row.cloud_checked_at))}</p>}
          {row.error_code && <p className="notice notice-error">{archiveErrors[row.error_code]}</p>}
          {row.eligible && row.state === 'error' && <ActionForm action={retryArchiveFile.bind(null, row.id)} submit="Erneut einreihen" secondary>{null}</ActionForm>}
          {row.eligible && row.state === 'verified' && <ActionForm action={confirmCloudCopy.bind(null, row.id)} submit="iCloud-Kopie bestätigen">
            <label className="field">SHA-256 der aus iCloud Drive geladenen Kopie<TextField name="sha256" maxLength={64} required /></label>
            <label className="check-field"><Checkbox name="confirmed" required />
              <span>Ich habe diese Datei von iCloud Drive auf einem anderen Gerät oder über iCloud.com geladen und geprüft.</span>
            </label>
          </ActionForm>}
          {row.confirmed_at && <p>Cloud-Bestätigung am {timestamp.format(new Date(row.confirmed_at))}</p>}
          {row.eligible && row.state === 'confirmed' && (row.storage_state === 'online' || row.storage_state === 'removing') &&
            <ActionForm action={removeOnlineOriginal.bind(null, row.id)} submit="Online-Original bereinigen" secondary>
              <label className="check-field"><Checkbox name="confirmed" required />
                <span>Nur das Original im Supabase-Zwischenspeicher nach Ablauf der Sicherheitsfrist entfernen.</span>
              </label>
            </ActionForm>}
          {row.eligible && (row.storage_state === 'archive_only' || row.storage_state === 'restoring') &&
            <RestoreArchiveOriginal id={row.id} mime={row.original_mime} />}
        </div>
      </details>)}
      <div className="flex flex-wrap gap-3">
        {page > 1 && <Link href={pageLink(page - 1)} className="button button-secondary">Vorherige Seite</Link>}
        {assets.data && assets.data.length > 24 && <Link href={pageLink(page + 1)} className="button button-secondary">Nächste Seite</Link>}
      </div>
    </section>
  </div>
}
