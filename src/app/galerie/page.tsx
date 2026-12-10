import type { Metadata } from 'next'
import { Images } from 'lucide-react'
import { AccessRequired } from '@/components/access-required'
import { CasaGallery } from '@/components/casa-gallery'
import { EmptyState } from '@/components/empty-state'
import { LegacyGallery } from '@/components/legacy-gallery'
import { readCasaGallery } from '@/lib/casa-media'
import { formatDate } from '@/lib/format'
import { getJournalAccess, isUuid, readDays } from '@/lib/journal'

export const metadata: Metadata = { title: 'Galerie' }

export default async function Gallery({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const access = await getJournalAccess()
  if (!access || (access.kind === 'public' && !access.visibility.show_gallery)) return <AccessRequired />
  const { seite, quelle, bautag, typ } = await searchParams
  const page = typeof seite === 'string' && /^\d{1,5}$/.test(seite) ? Math.min(4000, Math.max(1, Number(seite))) : 1
  const day = typeof bautag === 'string' && isUuid(bautag) ? bautag : null
  const mime = typ === 'foto' ? 'image/webp' : typ === 'video' ? 'video/mp4' : null
  const source = access.kind === 'admin' && quelle === 'projekt' ? 'project' : quelle === 'beitraege' ? 'guest' : null
  const [results, days] = await Promise.all([
    readCasaGallery(access, { day, mime, source, offset: (page - 1) * 24, limit: 25 }),
    access.kind === 'admin' ? access.client.from('journal_days').select('id, day_date, title').eq('project_id', access.projectId)
      .order('day_date', { ascending: false }).limit(300)
      : readDays(access, { limit: 100 }),
  ])
  if (results.error?.code === 'PGRST202') return <LegacyGallery access={access} seite={seite} quelle={quelle} />

  function pageLink(value: number) {
    return '?' + new URLSearchParams({ bautag: day ?? '', typ: mime ? typ! : '', quelle: source ? quelle! : '', seite: String(value) }).toString()
  }

  return <div className="page-stack">
    <div className="page-heading"><h1>Galerie</h1></div>
    <form method="get" className="form-panel gallery-filters">
      <label className="field">Bautag
        <select name="bautag" defaultValue={day ?? ''}>
          <option value="">Alle Bautage</option>
          {day && !days.data?.some((item) => ('id' in item ? item.id : item.day_id) === day) && <option value={day}>Ausgewählter Bautag</option>}
          {days.data?.map((item) => {
            const id = 'id' in item ? item.id : item.day_id
            return <option value={id} key={id}>{formatDate(item.day_date)} · {item.title}</option>
          })}
        </select>
      </label>
      <label className="field">Medientyp
        <select name="typ" defaultValue={mime ? typ : ''}>
          <option value="">Fotos und Videos</option><option value="foto">Fotos</option><option value="video">Videos</option>
        </select>
      </label>
      {access.kind === 'admin' && <label className="field">Quelle
        <select name="quelle" defaultValue={source ? quelle : ''}>
          <option value="">Alle Medien</option><option value="projekt">Eigene Medien</option><option value="beitraege">Besucherbeiträge</option>
        </select>
      </label>}
      <button className="button button-secondary" type="submit">Filtern</button>
    </form>
    {(results.error || days.error) && <p className="notice notice-error" role="alert">Ein Teil der Galerie konnte nicht geladen werden.</p>}
    {results.data?.length === 0 && <EmptyState icon={Images} title="Noch keine Medien in dieser Ansicht" />}
    <CasaGallery media={results.data?.slice(0, 24) ?? []} admin={access.kind === 'admin'} />
    <div className="flex flex-wrap gap-4">
      {page > 1 && <a className="button button-secondary" href={pageLink(page - 1)}>Vorherige Seite</a>}
      {results.data && results.data.length > 24 && <a className="button button-secondary" href={pageLink(page + 1)}>Nächste Seite</a>}
    </div>
  </div>
}
