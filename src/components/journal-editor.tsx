'use client'

import { useEffect, useState } from 'react'
import { changePublication, saveJournalDraft } from '@/app/actions/journal'
import type { FormState } from '@/lib/form-state'
import { blockLabels, isMediaBlock, journalFields, type InlineMedia, type JournalBlock, type JournalDraft } from '@/lib/journal-fields'

type EditableBlock = JournalBlock & { key: string }
type DraftState = Omit<JournalDraft, 'blocks'> & { blocks: EditableBlock[] }

function normalizeBlock({ kind, text, mediaIds }: JournalBlock): JournalBlock {
  return isMediaBlock(kind) ? { kind, text, mediaIds: mediaIds ?? [] } : { kind, text }
}

export function JournalEditor({ id, initial, initialVersion, publishedVersion: startingPublication, media }: {
  id: string; initial: JournalDraft; initialVersion: number; publishedVersion: number | null; media: InlineMedia[]
}) {
  const [draft, setDraft] = useState<DraftState>(() => ({
    ...initial,
    blocks: initial.blocks.map((block, index) => ({ ...block, key: String(index) })),
  }))
  const [saved, setSaved] = useState({ snapshot: { ...initial, blocks: initial.blocks.map(normalizeBlock) }, version: initialVersion })
  const [publishedVersion, setPublishedVersion] = useState(startingPublication)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<FormState>({})
  const [confirm, setConfirm] = useState(false)

  const snapshot = { ...draft, blocks: draft.blocks.map(normalizeBlock) }
  const dirty = JSON.stringify(snapshot) !== JSON.stringify(saved.snapshot)

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function saveDraft() {
    setPending(true)
    setMessage({})
    try {
      const result = await saveJournalDraft(id, saved.version, snapshot)
      if (result.version === undefined) setMessage({ error: result.error })
      else {
        setSaved({ snapshot, version: result.version })
        setMessage({ success: 'Entwurf gespeichert.' })
      }
    } catch { setMessage({ error: 'Speicherung unterbrochen. Versuche es erneut.' }) }
    finally { setPending(false) }
  }

  useEffect(() => {
    if (!dirty || pending || message.error || !draft.title.trim() || !draft.day_date) return
    const timer = window.setTimeout(() => { void saveDraft() }, 1200)
    return () => window.clearTimeout(timer)
  })

  async function publish(value: boolean) {
    setPending(true)
    setMessage({})
    try {
      const result = await changePublication(id, saved.version, value)
      setMessage(result)
      if (result.success) setPublishedVersion(value ? saved.version : null)
    } catch { setMessage({ error: 'Die Freigabe konnte nicht geändert werden.' }) }
    finally { setPending(false); setConfirm(false) }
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
      {Object.entries(journalFields).map(([field, { label, max }]) => {
        const key = field as keyof typeof journalFields
        return <label key={field} className={max > 300 ? 'field sm:col-span-2' : 'field'}>{label}
          {max > 300
            ? <textarea maxLength={max} rows={3} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
            : <input required={key === 'title'} maxLength={max} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />}
        </label>
      })}
    </div>
    <h2>Tagesbericht</h2>
    {draft.blocks.map((block, index) => (
      <fieldset key={block.key} className="panel section-stack p-4">
        <legend className="px-2">{blockLabels[block.kind]} {index + 1}</legend>
        {isMediaBlock(block.kind) && <>
          <fieldset className="section-stack">
            <legend>Medien zum Bautag</legend>
            {media.filter((item) => block.kind === 'video' ? (item.kind === 'guest-video' || item.kind === 'video') : (item.kind !== 'guest-video' && item.kind !== 'video'))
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
          <p className="text-sm text-muted">Ordne Fotos in der Medienverwaltung und Videos im Medieneingang diesem Bautag zu. Zur Veröffentlichung müssen die gewählten Medien freigegeben sein.</p>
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
    {message.error && <p className="notice notice-error" role="alert">{message.error}</p>}
    <p role="status">{pending ? 'Wird gespeichert …' : dirty ? 'Es gibt ungespeicherte Änderungen.' : message.success ?? 'Entwurf gespeichert.'}</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="button button-secondary" disabled={!dirty || pending} onClick={saveDraft}>Entwurf speichern</button>
      {!dirty && !pending && <a className="button button-secondary" href={`/admin/bautagebuch/${id}/vorschau`}>Vorschau</a>}
      {publishedVersion !== null && <button type="button" className="button button-secondary" disabled={pending} onClick={() => publish(false)}>Freigabe zurücknehmen</button>}
      {publishedVersion !== null && <a className="button button-secondary" href={`/admin/teilen?bautag=${id}`}>Diesen Bautag teilen</a>}
    </div>
    {publishedVersion !== saved.version && <div className="section-stack">
      <label className="check-field">
        <input type="checkbox" checked={confirm} onChange={(event) => setConfirm(event.target.checked)} />
        <span>Ich habe den Inhalt geprüft und gebe ihn für eingeladene Besucher frei.</span>
      </label>
      <button type="button" className="button" disabled={dirty || pending || !confirm} onClick={() => publish(true)}>Fassung veröffentlichen</button>
    </div>}
  </section>
}
