import type { Metadata } from 'next'
import { saveWebMode, shareWebContent } from '@/app/actions/web-publication'
import { ActionForm } from '@/components/action-form'
import { Checkbox } from '@/components/form-fields'
import { formatDate } from '@/lib/format'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Online-Veröffentlichung' }

function ShareForm({ kind, id, shared, label }: { kind: 'day' | 'photo' | 'guest'; id: string; shared: boolean; label: string }) {
  return <ActionForm action={shareWebContent.bind(null, kind, id, !shared)} submit={shared ? 'Öffentliche Freigabe entfernen' : 'Öffentlich freigeben'} secondary>
    <p>{label} · {shared ? 'Öffentlich' : 'Nur für Eingeladene'}</p>
    {!shared && <label className="check-field"><Checkbox name="confirm" required />
      <span>Diesen Inhalt einschließlich des angezeigten Textes ohne Einladung zugänglich machen.</span>
    </label>}
  </ActionForm>
}

export default async function WebPublication({ searchParams }: { searchParams: Promise<{ seite?: string; tag?: string; medienseite?: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { seite, tag, medienseite } = await searchParams
  const positivePage = (value: string | undefined) => typeof value === 'string' && /^\d{1,5}$/.test(value) ? Math.max(1, Number(value)) : 1
  const page = positivePage(seite)
  const mediaPage = positivePage(medienseite)
  const mediaOffset = (mediaPage - 1) * 24
  const [settings, days] = await Promise.all([
    client.from('web_publication').select('mode, show_home, show_gallery').eq('project_id', projectId).maybeSingle(),
    client.from('journal_publications').select('day_id, day_date, title').eq('project_id', projectId)
      .order('day_date', { ascending: false }).order('day_id').range((page - 1) * 24, page * 24),
  ])
  const mode = settings.data?.mode ?? 'private'
  const ids = days.data?.map(({ day_id }) => day_id) ?? []
  const approved = ids.length ? await client.from('web_days').select('day_id').eq('project_id', projectId).in('day_id', ids) : { data: [], error: null }
  const selection = typeof tag === 'string' && isUuid(tag) && mode !== 'private' ? tag : null
  const media = selection ? await Promise.all([
    client.from('web_days').select('day_id').eq('project_id', projectId).eq('day_id', selection).maybeSingle(),
    client.from('published_media').select('id, caption, preview_mime').eq('project_id', projectId).eq('day_id', selection)
      .order('id').range(mediaOffset, mediaOffset + 24),
    client.from('approved_guest_media').select('id, preview_mime').eq('project_id', projectId).eq('day_id', selection)
      .order('id').range(mediaOffset, mediaOffset + 24),
    client.from('web_photos').select('id').eq('project_id', projectId).eq('day_id', selection),
    client.from('web_guest_media').select('id').eq('project_id', projectId).eq('day_id', selection),
  ]) : null
  function url(parameters: Record<string, string>) {
    return '?' + new URLSearchParams({ seite: String(page), ...parameters })
  }
  return <div className="page-stack">
    <h1>Online-Veröffentlichung</h1>
    <section className="form-panel section-stack">
      <h2>Betriebsart</h2>
      <ActionForm action={saveWebMode} submit="Betriebsart speichern">
        <label className="field">Wer darf die Website lesen?
          <select name="mode" defaultValue={mode}>
            <option value="private">Privat · nur mit Einladung</option>
            <option value="public">Öffentlich · Übersichtsseiten und explizit freigegebene Inhalte</option>
            <option value="mixed">Gemischt · individuell auswählen</option>
          </select>
        </label>
        <p>Im Modus Öffentlich werden die veröffentlichte Projektbeschreibung, der Projektstand und veröffentlichte Meilensteine aus der hier bestätigten Fassung für alle sichtbar. Speichere die Betriebsart nach Änderungen an der Übersicht erneut, wenn auch die neue Fassung öffentlich sein soll. Bautage und Medien brauchen in beiden offenen Betriebsarten eine separate Freigabe. Der Wechsel zu Privat löscht die öffentlichen Freigaben.</p>
        <label className="check-field"><Checkbox name="home" defaultChecked={mode === 'mixed' && settings.data?.show_home} />
          <span>Im gemischten Modus die Projektübersicht öffentlich anzeigen</span></label>
        <label className="check-field"><Checkbox name="gallery" defaultChecked={mode === 'mixed' && settings.data?.show_gallery} />
          <span>Im gemischten Modus die Galerie für öffentlich freigegebene Medien öffnen</span></label>
        <label className="check-field"><Checkbox name="confirm" />
          <span>Ich bestätige die oben ausgewählte Sichtbarkeit für Personen ohne Einladung.</span></label>
      </ActionForm>
    </section>
    {[settings, days, approved, ...(media ?? [])].some(({ error }) => error) &&
      <p className="notice notice-error" role="alert">Ein Teil der Freigaben konnte nicht geladen werden.</p>}
    {mode !== 'private' && <section className="form-panel section-stack">
      <h2>Bautage</h2>
      <p>Prüfe vor der Freigabe Namen, Angaben zum Standort und die Zustimmung abgebildeter Personen. Nach einer erneuten Veröffentlichung muss die öffentliche Freigabe neu gesetzt werden.</p>
      {!days.data?.length && <p>Auf dieser Seite gibt es keine freigegebenen Bautage.</p>}
      {days.data?.slice(0, 24).map((day) => <div key={day.day_id} className="panel p-4 section-stack">
        <ShareForm kind="day" id={day.day_id} shared={Boolean(approved.data?.some(({ day_id }) => day_id === day.day_id))}
          label={`${formatDate(day.day_date)} · ${day.title}`} />
        <a className="text-link" href={url({ tag: day.day_id }) + '#medien'}>Medien für diesen Bautag verwalten</a>
      </div>)}
      <div className="flex flex-wrap gap-4">
        {page > 1 && <a className="button button-secondary" href={url({ seite: String(page - 1) })}>Vorherige Bautage</a>}
        {days.data && days.data.length > 24 && <a className="button button-secondary" href={url({ seite: String(page + 1) })}>Weitere Bautage</a>}
      </div>
    </section>}
    {selection && media && <section id="medien" className="form-panel section-stack">
      <h2>Medienfreigaben</h2>
      {!media[0].data ? <p>Gib zuerst den zugehörigen Bautag öffentlich frei.</p> : <>
        {!media[1].data?.length && !media[2].data?.length && <p>Für diese Seite gibt es keine freigegebenen Vorschauen.</p>}
        {media[1].data?.slice(0, 24).map((photo) => <div key={photo.id} className="panel p-4 section-stack">
          <a className="text-link" href={`/api/medien/${photo.id}`}>{photo.preview_mime === 'video/mp4' ? 'Projektvideo ansehen' : 'Projektfoto ansehen'}</a>
          <ShareForm kind="photo" id={photo.id} shared={Boolean(media[3].data?.some(({ id }) => id === photo.id))}
            label={photo.caption || (photo.preview_mime === 'video/mp4' ? 'Projektvideo' : 'Projektfoto')} />
        </div>)}
        {media[2].data?.slice(0, 24).map((asset) => <div key={asset.id} className="panel p-4 section-stack">
          <a className="text-link" href={`/api/gastmedien/${asset.id}`}>Gastmedium ansehen</a>
          <ShareForm kind="guest" id={asset.id} shared={Boolean(media[4].data?.some(({ id }) => id === asset.id))}
            label={asset.preview_mime === 'video/mp4' ? 'Gastvideo' : 'Gastfoto'} />
        </div>)}
        <div className="flex flex-wrap gap-4">
          {mediaPage > 1 && <a className="button button-secondary" href={url({ tag: selection, medienseite: String(mediaPage - 1) }) + '#medien'}>Vorherige Medien</a>}
          {(media[1].data?.length === 25 || media[2].data?.length === 25) &&
            <a className="button button-secondary" href={url({ tag: selection, medienseite: String(mediaPage + 1) }) + '#medien'}>Weitere Medien</a>}
        </div>
      </>}
    </section>}
  </div>
}
