import { PhotoMarkEditor } from '@/components/photo-mark-editor'
import Link from 'next/link'
import type { Metadata } from 'next'
import { savePhoto } from '@/app/actions/media'
import { ActionForm } from '@/components/action-form'
import { MediaGallery } from '@/components/media-gallery'
import { PhotoUploader } from '@/components/photo-uploader'
import { formatDate } from '@/lib/format'
import { isProjectVideo } from '@/lib/media-fields'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Medien verwalten' }

export default async function AdminMedia({ searchParams }: { searchParams: Promise<{ seite?: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { seite } = await searchParams
  const page = typeof seite === 'string' && /^\d{1,5}$/.test(seite) ? Math.max(1, Number(seite)) : 1
  const offset = (page - 1) * 24
  const [images, journal, usage] = await Promise.all([
    client.from('project_media').select('*').eq('project_id', projectId).order('created_at', { ascending: false }).order('id').range(offset, offset + 24),
    client.from('journal_days').select('id, day_date, title').eq('project_id', projectId).order('day_date', { ascending: false }).limit(300),
    client.rpc('project_media_usage', { p_project_id: projectId }),
  ])
  const days = (journal.data ?? []).map(({ id, day_date, title }) => ({ id, rawDate: day_date, date: formatDate(day_date), title }))
  const bytes = usage.data

  const ids = images.data?.slice(0, 24).map(({ id }) => id) ?? []
  const archive = ids.length ? await client.from('archive_assets').select('source_id, storage_state')
    .eq('project_id', projectId).eq('source_kind', 'photo').in('source_id', ids) : { data: [], error: null }
  const location = new Map(archive.data?.map(({ source_id, storage_state }) => [source_id, storage_state]))

  return <div className="page-stack">
    <div className="page-heading"><h1>Medien verwalten</h1><Link href="/galerie" className="text-link">Zentrale Galerie öffnen</Link></div>
    {bytes !== null && <p className="notice">
      {new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(bytes / 1048576)} MiB für registrierte Medien und Dokumente in diesem Projekt.
      {bytes >= 800 * 1048576 && ' Prüfe den noch verfügbaren Speicher im Supabase-Dashboard.'}
    </p>}
    {journal.error && <p className="notice notice-error" role="alert">Die Bautage zur Zuordnung konnten nicht geladen werden.</p>}
    <PhotoUploader days={days} />
    {archive.error && <p className="notice notice-error" role="alert">Der Speicherstand der Originale konnte nicht geladen werden.</p>}
    {images.error && <p className="notice notice-error" role="alert">Die Medien konnten nicht geladen werden.</p>}
    {images.data?.length === 0 && <p>Es wurden noch keine Medien hinzugefügt.</p>}
    {images.data?.slice(0, 24).map((photo) => {
      const video = isProjectVideo(photo.original_mime)
      const storage = location.get(photo.id) ?? 'online'
      const match = days.find((day) => day.rawDate === photo.captured_on)
      return <details key={photo.id} className="form-panel">
        <summary className="cursor-pointer break-words py-2 font-semibold">{photo.original_name} · {
          photo.status === 'ready' ? photo.is_published ? 'Freigegeben' : 'Privat' : photo.status === 'pending' ? 'Ungeprüft' : 'Nur Original'
        }</summary>
        <div className="section-stack">
          {photo.status === 'ready' && <>
            <MediaGallery media={[{ ...photo, preview_mime: video ? 'video/mp4' : 'image/webp' }]} />
            {!video && <details>
              <summary className="cursor-pointer py-2 font-semibold">Bild markieren</summary>
              <PhotoMarkEditor id={photo.id} initial={photo.annotations ?? []} shared={photo.is_published} />
            </details>}
          </>}
          {photo.captured_on && <p>Aufnahmedatum {formatDate(photo.captured_on)}. {match && !photo.day_id && `Vorschlag für die Zuordnung: ${match.title}.`}</p>}
          {photo.status === 'pending' && <p>Der Upload oder die Dateiprüfung ist noch offen. Freigabe und Download stehen nach der Verarbeitung zur Verfügung.</p>}
          {photo.status === 'original_only' && <p>Dieses HEIC-Foto konnte nicht als Web-Vorschau verarbeitet werden. Erstelle auf deinem Gerät eine JPEG-Kopie und lade sie für die Galerie hoch.</p>}
          {photo.status !== 'pending' && !archive.error && (storage === 'online'
            ? <a className="text-link" href={`/admin/medien/${photo.id}/original`}>Online-Original laden</a>
            : <Link className="text-link" href="/admin/icloud">{storage === 'archive_only' ? 'Original nur im iCloud-Archiv' : 'Original wird bearbeitet'}</Link>)}
          <ActionForm action={savePhoto.bind(null, photo.id)} submit="Medieneinstellungen speichern">
            <label className="field">Bautag
              <select name="day" defaultValue={photo.day_id ?? ''}>
                <option value="">Ohne Zuordnung</option>
                {photo.day_id && !days.some((day) => day.id === photo.day_id) && <option value={photo.day_id}>Aktuelle Zuordnung</option>}
                {days.map((day) => <option value={day.id} key={day.id}>{day.date} · {day.title}</option>)}
              </select>
            </label>
            <label className="field">Bild- oder Videounterschrift<input name="caption" maxLength={500} defaultValue={photo.caption} /></label>
            <label className="field">Position<input name="position" type="number" min={0} max={10000} defaultValue={photo.position} required /></label>
            {photo.status === 'ready' && <>
              <label className="check-field"><input name="publish" type="checkbox" defaultChecked={photo.is_published} />
                <span>Medium mit dem veröffentlichten Bautag und in der Galerie anzeigen.</span>
              </label>
              {!video && <label className="check-field"><input name="cover" type="checkbox" defaultChecked={photo.is_cover} />
                <span>Als Titelbild des Bautags verwenden.</span>
              </label>}
            </>}
          </ActionForm>
        </div>
      </details>
    })}
    <div className="flex flex-wrap gap-4">
      {page > 1 && <Link className="button button-secondary" href={`?seite=${page - 1}`}>Vorherige Seite</Link>}
      {images.data && images.data.length > 24 && <Link className="button button-secondary" href={`?seite=${page + 1}`}>Nächste Seite</Link>}
    </div>
  </div>
}
