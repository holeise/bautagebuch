'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { editDayMedia, listDayMedia } from '@/app/actions/media'
import { validHourText, type AttendanceChoices } from '@/lib/helper-fields'
import { DayHelperSelection } from './day-helper-selection'
import { PhotoUploader } from './photo-uploader'
import { changePublication, ensureMobileDraft, saveJournalDraft } from '@/app/actions/journal'
import type { FormState } from '@/lib/form-state'
import { blockLabels, isMediaBlock, journalFields, type InlineMedia, type JournalBlock, type JournalDraft } from '@/lib/journal-fields'

type EditableBlock = JournalBlock & { key: string }
type DraftState = Omit<JournalDraft, 'blocks'> & { blocks: EditableBlock[] }

function normalizeBlock({ kind, text, mediaIds }: JournalBlock): JournalBlock {
  return isMediaBlock(kind) ? { kind, text, mediaIds: mediaIds ?? [] } : { kind, text }
}

type DayMedia = Awaited<ReturnType<typeof listDayMedia>>['media']

export function JournalEditor({ id: initialId, initial, initialVersion, publishedVersion: startingPublication, media, attendance, attached = [] }: {
  id: string; initial: JournalDraft; initialVersion: number; publishedVersion: number | null; media: InlineMedia[]; attached?: DayMedia; attendance: AttendanceChoices | null
}) {
  const router = useRouter()
  const [id] = useState(initialId)
  const draftVersion = useRef(initialVersion)
  const locked = useRef(false)
  const [uploading, setUploading] = useState(false)
  const [mediaUpdate, setMediaUpdate] = useState<DayMedia | null>(null)
  const [mediaMessage, setMediaMessage] = useState<FormState>({})
  const [changingMedia, setChangingMedia] = useState(false)
  const files = mediaUpdate ?? attached
  const [draft, setDraft] = useState<DraftState>(() => ({
    ...initial,
    blocks: initial.blocks.map((block, index) => ({ ...block, key: String(index) })),
  }))
  const [attendanceLoaded] = useState(attendance !== null)
  const [helpers, setHelpers] = useState<Record<string, string>>(() => Object.fromEntries(
    Object.entries(attendance?.selected ?? {}).map(([helper, hours]) => [helper, hours === null ? '' : String(hours)]),
  ))
  const [saved, setSaved] = useState({
    snapshot: { ...initial, blocks: initial.blocks.map(normalizeBlock) }, version: initialVersion, helpers,
  })
  const [publishedVersion, setPublishedVersion] = useState(startingPublication)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<FormState>({})
  const [confirm, setConfirm] = useState(false)

  const snapshot = { ...draft, blocks: draft.blocks.map(normalizeBlock) }
  const helperEntries = Object.entries(helpers)
  const invalidHours = helperEntries.some(([, hours]) => !validHourText(hours))
  const dirty = JSON.stringify(snapshot) !== JSON.stringify(saved.snapshot) ||
    helperEntries.length !== Object.keys(saved.helpers).length || helperEntries.some(([id, hours]) => saved.helpers[id] !== hours)
  const report = draft.blocks.find(({ kind }) => kind === 'text')
  const inlineMedia = [...media, ...files.filter((item) => item.status === 'ready' && !media.some(({ id }) => id === item.id))
    .map((item): InlineMedia => ({
      id: item.id, caption: item.caption || item.original_name, kind: item.original_mime.startsWith('video/') ? 'video' : 'photo',
      shared: item.is_published || item.share_with_day,
    }))]
  const mediaPending = files.some((item) => (item.share_with_day && item.status === 'ready') || item.day_cover_requested)

  async function prepareDay() {
    if (draftVersion.current > 0) return { id }
    const result = await ensureMobileDraft(id, snapshot.day_date, snapshot.title)
    if (!result.version) return { error: result.error }
    draftVersion.current = result.version
    return { id }
  }

  async function reloadMedia() {
    const result = await listDayMedia(id)
    if (result.error) { setMediaMessage({ error: result.error }); return }
    setMediaUpdate(result.media)
  }

  async function saveMedia(asset: string, operation: string, caption: string | null = null) {
    if (locked.current) return
    if (operation === 'detach' && !window.confirm('Dieses Medium aus dem Bautag entfernen? Das Original bleibt in der Medienverwaltung.')) return
    locked.current = true
    setChangingMedia(true)
    try {
      const result = await editDayMedia(id, asset, operation, caption)
      setMediaMessage(result)
      if (!result.error) await reloadMedia()
    } catch { setMediaMessage({ error: 'Die Medienänderung wurde unterbrochen. Versuche es erneut.' }) }
    finally { locked.current = false; setChangingMedia(false) }
  }

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function persistDraft() {
    if (invalidHours) return { error: 'Gib für Helfer ganze Stunden von 0 bis 24 ein oder lass das Feld leer.' }
    const prepared = await prepareDay()
    if (!prepared.id) return { error: prepared.error }
    const assignments = attendance?.hoursAvailable
      ? Object.fromEntries(helperEntries.map(([helper, hours]) => [helper, hours === '' ? null : Number(hours)]))
      : Object.keys(helpers)
    const result = await saveJournalDraft(id, draftVersion.current, snapshot, attendanceLoaded ? assignments : undefined)
    if (result.version === undefined) return { error: result.error }
    draftVersion.current = result.version
    setSaved({ snapshot, version: result.version, helpers })
    return { version: result.version }
  }

  async function saveDraft(openEditor = false) {
    if (locked.current || uploading) return
    locked.current = true
    setPending(true)
    setMessage({})
    try {
      const result = await persistDraft()
      if (result.version === undefined) setMessage({ error: result.error })
      else {
        setMessage({ success: 'Entwurf gespeichert.' })
        if (openEditor && initialVersion === 0) router.replace(`/admin/bautagebuch/${id}`)
      }
    } catch { setMessage({ error: 'Speicherung unterbrochen. Versuche es erneut.' }) }
    finally { locked.current = false; setPending(false) }
  }

  useEffect(() => {
    if (!initialVersion || !dirty || invalidHours || pending || uploading || changingMedia || message.error || !draft.title.trim() || !draft.day_date) return
    const timer = window.setTimeout(() => { void saveDraft() }, 1200)
    return () => window.clearTimeout(timer)
  })

  async function publish(value: boolean) {
    if (locked.current || uploading) return
    locked.current = true
    setPending(true)
    setMessage({})
    try {
      let version = saved.version
      if (value && (dirty || !version)) {
        const result = await persistDraft()
        if (!result.version) { setMessage({ error: result.error }); return }
        version = result.version
      }
      const result = await changePublication(id, version, value)
      setMessage(result)
      if (result.success) {
        setPublishedVersion(value ? version : null)
        if (initialVersion === 0) router.replace(`/admin/bautagebuch/${id}`)
        else {
          await reloadMedia()
          router.refresh()
        }
      }
    } catch { setMessage({ error: 'Die Freigabe konnte nicht geändert werden.' }) }
    finally { locked.current = false; setPending(false); setConfirm(false) }
  }

  function moveBlock(index: number, target: number) {
    setDraft((current) => {
      const blocks = [...current.blocks]
      ;[blocks[index], blocks[target]] = [blocks[target], blocks[index]]
      return { ...current, blocks }
    })
  }

  return <section className="form-panel section-stack">
    <div className="notice">
      {publishedVersion === null ? 'Dieser Bautag ist ein Entwurf.' :
        dirty || publishedVersion !== saved.version ? 'Die zuletzt veröffentlichte Fassung bleibt sichtbar.' :
        'Die gespeicherte Fassung ist veröffentlicht.'}
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="field">Datum
        <input type="date" min="1900-01-01" max="2200-12-31" required value={draft.day_date}
          onChange={(event) => setDraft({ ...draft, day_date: event.target.value })} />
      </label>
      <label className="field">Titel
        <input required maxLength={160} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
      </label>
    </div>
    <label className="field">Tagesbericht
      <textarea rows={7} maxLength={4000} value={report?.text ?? ''} onChange={(event) => {
        const text = event.target.value
        setDraft((current) => ({ ...current, blocks: report
          ? current.blocks.map((block) => block.key === report.key ? { ...block, text } : block)
          : [{ kind: 'text', text, key: crypto.randomUUID() }, ...current.blocks] }))
      }} />
    </label>
    {attendanceLoaded && attendance ? <DayHelperSelection helpers={attendance.helpers} selected={helpers}
      onChange={setHelpers} hoursAvailable={attendance.hoursAvailable} published={publishedVersion !== null} /> :
      <p className="notice" role="status">Die Helferauswahl ist gerade nicht verfügbar. Prüfe das SQL-Upgrade und lade den Bautag neu.</p>}
    <PhotoUploader prepareDay={async () => {
      if (locked.current) return { error: 'Warte, bis der Bautag gespeichert wurde.' }
      if (draftVersion.current > 0) return { id }
      const result = await persistDraft()
      return result.version ? { id } : { error: result.error }
    }} onBusy={setUploading} onDone={reloadMedia} disabled={pending || changingMedia} />
    {mediaMessage.error && <p className="notice notice-error" role="alert">{mediaMessage.error}</p>}
    {files.length > 0 && <section className="section-stack">
      <h2>Medien zum Bautag</h2>
      <ul className="journal-media-edit">
        {files.map((item, index) => <li key={item.id} className="panel section-stack p-3 break-words">
          {item.status === 'ready' && (item.original_mime.startsWith('video/')
            ? <video src={`/api/medien/${item.id}`} controls playsInline preload="none" aria-label="Videovorschau" />
            // eslint-disable-next-line @next/next/no-img-element -- Authorized storage derivative.
            : <img src={`/api/medien/${item.id}?format=klein`} alt={item.caption || item.original_name} loading="lazy" />)}
          <p>{item.original_name}</p>
          <p className="text-sm text-muted">{item.status === 'original_only' ? 'Original gespeichert · keine Web-Vorschau' :
            item.is_published ? 'Freigegeben' : item.share_with_day ? 'Wird mit dem Bautag freigegeben' : 'Privat'}
            {item.day_cover_requested ? ' · Gewähltes Titelbild' : item.is_cover ? ' · Aktuelles Titelbild' : ''}</p>
          <form action={(values) => saveMedia(item.id, 'caption', String(values.get('caption') ?? ''))} className="section-stack">
            <label className="field">Bildunterschrift<input name="caption" maxLength={500} defaultValue={item.caption} /></label>
            <button type="submit" className="button button-secondary" disabled={uploading || pending || changingMedia}>Bildunterschrift speichern</button>
          </form>
          <div className="flex flex-wrap gap-2">
            {item.status === 'ready' && item.original_mime.startsWith('image/') && (item.share_with_day || item.is_published) &&
              <button type="button" className="button button-secondary" disabled={uploading || pending || changingMedia || item.day_cover_requested}
                onClick={() => saveMedia(item.id, 'cover')}>Als Titelbild wählen</button>}
            <button type="button" className="button button-secondary" disabled={index === 0 || uploading || pending || changingMedia}
              onClick={() => saveMedia(item.id, 'earlier')}>Nach oben</button>
            <button type="button" className="button button-secondary" disabled={index === files.length - 1 || uploading || pending || changingMedia}
              onClick={() => saveMedia(item.id, 'later')}>Nach unten</button>
            <button type="button" className="button button-secondary" disabled={uploading || pending || changingMedia}
              onClick={() => saveMedia(item.id, 'detach')}>Aus Bautag entfernen</button>
          </div>
        </li>)}
      </ul>
    </section>}
    <details className="section-stack">
      <summary>Weitere Angaben und Berichtsblöcke</summary>
      <div className="grid gap-4 sm:grid-cols-2">
        {Object.entries(journalFields).filter(([field]) => field !== 'title').map(([field, { label, max }]) => {
          const key = field as keyof typeof journalFields
          return <label key={field} className={max > 300 ? 'field sm:col-span-2' : 'field'}>{label}
            {max > 300
              ? <textarea maxLength={max} rows={3} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
              : <input maxLength={max} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />}
          </label>
        })}
      </div>
      {draft.blocks.map((block, index) => (
        <fieldset key={block.key} className="panel section-stack p-4">
          <legend className="px-2">{blockLabels[block.kind]} {index + 1}</legend>
          {isMediaBlock(block.kind) && <>
            <fieldset className="section-stack">
              <legend>Medien zum Bautag</legend>
              {inlineMedia.filter((item) => block.kind === 'video' ? (item.kind === 'guest-video' || item.kind === 'video') : (item.kind !== 'guest-video' && item.kind !== 'video'))
                .map((item) => <label key={item.id} className="check-field">
                  <input type={block.kind === 'gallery' ? 'checkbox' : 'radio'} name={block.key}
                    checked={block.mediaIds?.includes(item.id) ?? false}
                    onChange={(event) => {
                      const current = block.mediaIds ?? []
                      const mediaIds = block.kind !== 'gallery' ? [item.id] : event.target.checked
                        ? [...current, item.id].slice(0, 12) : current.filter((id) => id !== item.id)
                      setDraft({ ...draft, blocks: draft.blocks.map((entry) => entry.key === block.key ? { ...entry, mediaIds } : entry) })
                    }} />
                  <span>{item.caption}{!item.shared && ' · Noch privat'}</span>
                </label>)}
            </fieldset>
            <p className="text-sm text-muted">Für Medienblöcke stehen die Dateien dieses Bautags und freigegebene Besucherbeiträge zur Auswahl.</p>
          </>}
          <label className="field">{isMediaBlock(block.kind) ? 'Bild- oder Videounterschrift' : 'Inhalt'}
            <textarea maxLength={4000} rows={3} value={block.text}
              onChange={(event) => setDraft({
                ...draft, blocks: draft.blocks.map((item) => item.key === block.key ? { ...item, text: event.target.value } : item),
              })} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="button button-secondary" disabled={index === 0} onClick={() => moveBlock(index, index - 1)}>Nach oben</button>
            <button type="button" className="button button-secondary" disabled={index === draft.blocks.length - 1} onClick={() => moveBlock(index, index + 1)}>Nach unten</button>
            <button type="button" className="button button-secondary" onClick={() => setDraft({ ...draft, blocks: draft.blocks.filter((item) => item.key !== block.key) })}>Block entfernen</button>
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        {Object.entries(blockLabels).map(([kind, label]) => (
          <button key={kind} type="button" className="button button-secondary" disabled={draft.blocks.length >= 60}
            onClick={() => setDraft({ ...draft, blocks: [...draft.blocks, { ...normalizeBlock({ kind: kind as JournalBlock['kind'], text: '' }), key: crypto.randomUUID() }] })}>
            {label} hinzufügen
          </button>
        ))}
      </div>
    </details>
    {message.error && <p className="notice notice-error" role="alert">{message.error}</p>}
    <p role="status">{pending ? 'Wird gespeichert …' : dirty ? 'Es gibt ungespeicherte Änderungen.' : message.success ?? (saved.version ? 'Entwurf gespeichert.' : 'Noch kein Entwurf gespeichert.')}</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="button button-secondary" disabled={(!dirty && initialVersion > 0) || invalidHours || pending || uploading || changingMedia || !draft.title.trim() || !draft.day_date} onClick={() => saveDraft(true)}>Als Entwurf speichern</button>
      {saved.version > 0 && !dirty && !pending && <a className="button button-secondary" href={`/admin/bautagebuch/${id}/vorschau`}>Vorschau</a>}
      {publishedVersion !== null && <button type="button" className="button button-secondary" disabled={pending} onClick={() => publish(false)}>Freigabe zurücknehmen</button>}
      {publishedVersion !== null && <a className="button button-secondary" href={`/admin/teilen?bautag=${id}`}>Diesen Bautag teilen</a>}
    </div>
    {(publishedVersion === null || publishedVersion !== saved.version || dirty || mediaPending) && <div className="section-stack">
      <label className="check-field">
        <input type="checkbox" checked={confirm} onChange={(event) => setConfirm(event.target.checked)} />
        <span>Ich habe den Inhalt geprüft und gebe ihn für eingeladene Besucher frei.</span>
      </label>
      <button type="button" className="button" disabled={pending || uploading || invalidHours || changingMedia || !confirm || !draft.title.trim() || !draft.day_date} onClick={() => publish(true)}>Fassung veröffentlichen</button>
    </div>}
  </section>
}
