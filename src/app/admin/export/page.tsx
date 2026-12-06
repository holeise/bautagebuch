import Link from 'next/link'
import type { Metadata } from 'next'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Export und Backup' }

export default async function Exports() {
  await requireProjectAdmin()
  return <div className="page-stack">
    <h1>Export und Backup</h1>
    <p>Exporte enthalten interne Daten und können auf dem Gerät gespeichert werden.</p>
    <section className="form-panel section-stack">
      <h2>Projektarchiv</h2>
      <p>Das Archiv enthält Originalmedien, Dokumente, Audiodateien, JSON, eine HTML-Version und eine XLSX-Datei. Stelle nur in iCloud vorhandene Originale vor dem vollständigen Export unter <Link className="text-link" href="/admin/icloud">iCloud &amp; Speicher</Link> wieder her. Teil 0 enthält ihre archivierten Pfade und Prüfsummen.</p>
      <div className="flex flex-wrap gap-3">
        <a className="button" href="/admin/export/download?format=zip">ZIP herunterladen</a>
        <a className="button button-secondary" href="/admin/export/download?format=zip&teil=0">Metadaten und Zuordnungsmanifest</a>
      </div>
      <form method="get" action="/admin/export/download" className="section-stack">
        <input type="hidden" name="format" value="zip" />
        <label className="field">Medienteil aus dem Manifest
          <input type="number" name="teil" required min={1} max={99999} step={1} defaultValue={1} />
        </label>
        <button type="submit" className="button button-secondary">Medienteil herunterladen</button>
        <button type="submit" name="online" value="1" className="button button-secondary">Nur online verfügbare Dateien dieses Teils herunterladen</button>
      </form>
    </section>
    <section className="form-panel section-stack">
      <h2>Berichte und Tabellen</h2>
      <div className="flex flex-wrap gap-3">
        <a className="button button-secondary" href="/admin/export/download?format=pdf">Baubuch als PDF</a>
        <a className="button button-secondary" href="/admin/export/download?format=xlsx">Bautage und Bauverwaltung als XLSX</a>
        <a className="button button-secondary" href="/admin/export/download?format=csv">Bautage als CSV</a>
      </div>
    </section>
  </div>
}
