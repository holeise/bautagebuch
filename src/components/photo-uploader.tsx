'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { finishPhoto, startPhoto } from '@/app/actions/media'
import { uploadResumable } from '@/lib/resumable-upload'
import { uploadDirect } from '@/lib/direct-upload'
import { acceptedPhotos, adminVideoLimit, isProjectVideo, photoLimit } from '@/lib/media-fields'

type Task = { id: string; file: File; mime: string; progress: number; state: 'ready' | 'busy' | 'error' | 'done'; message?: string; resumableUrl?: string; resumeFailed?: boolean }

function LocalPreview({ task }: { task: Task }) {
  const element = useRef<HTMLImageElement | HTMLVideoElement | null>(null)
  useEffect(() => {
    const target = element.current
    if (!target) return
    const url = URL.createObjectURL(task.file)
    target.src = url
    return () => URL.revokeObjectURL(url)
  }, [task.file])
  if (task.mime === 'image/heic' || task.mime === 'image/heif') return null
  const assign = (node: HTMLImageElement | HTMLVideoElement | null) => { element.current = node }
  if (isProjectVideo(task.mime)) return <video ref={assign} controls playsInline preload="none" aria-label="Lokale Videovorschau" className="max-h-48" />
  // eslint-disable-next-line @next/next/no-img-element -- Local file selection uses a temporary blob URL.
  return <img ref={assign} alt="Lokale Fotovorschau" className="max-h-48 object-contain" />
}

export function PhotoUploader({ days = [], prepareDay, onBusy, onDone, disabled = false }: {
  days?: { id: string; date: string; title: string }[]
  prepareDay?: () => Promise<{ id?: string; error?: string }>
  onBusy?: (busy: boolean) => void; onDone?: () => Promise<void>; disabled?: boolean
}) {
  const router = useRouter()
  const [day, setDay] = useState('')
  const [tasks, setTasks] = useState<Task[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const lock = useRef(false)

  function choose(list: FileList | null) {
    if (!list?.length) return
    const available = Math.max(0, 20 - tasks.filter(({ state }) => state !== 'done').length)
    const selection = Array.from(list)
    setNotice(selection.length > available ? 'Es können bis zu 20 Dateien auf einmal vorbereitet werden.' : '')
    const newTasks = selection.slice(0, available).map((file): Task => {
      const ext = file.name.split('.').at(-1)?.toLowerCase()
      const mime = file.type || (ext === 'heic' || ext === 'heif' ? 'image/' + ext : ext === 'mov' ? 'video/quicktime' : ext === 'mp4' ? 'video/mp4' : '')
      const limit = isProjectVideo(mime) ? adminVideoLimit : photoLimit
      const large = file.size > limit
      return {
        id: crypto.randomUUID(), file, mime, progress: 0,
        state: large ? 'error' : 'ready', message: large ? `Die Datei ist größer als ${limit / 1048576} MiB.` : undefined,
      }
    })
    setTasks((current) => [...current.filter(({ state }) => state !== 'done'), ...newTasks])
  }

  function update(id: string, change: Partial<Task>) {
    setTasks((current) => current.map((task) => task.id === id ? { ...task, ...change } : task))
  }

  async function upload(selected: Task[], fallback = false) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    onBusy?.(true)
    try {
      const prepared = prepareDay ? await prepareDay() : { id: day }
      if (prepared.error || (prepareDay && !prepared.id)) {
        setNotice(prepared.error ?? 'Der Bautagsentwurf ist noch nicht verfügbar.')
        return
      }
      setNotice('')
      for (const task of selected) {
        update(task.id, { state: 'busy', progress: 0, message: 'Wird vorbereitet …' })
        try {
          const digest = await crypto.subtle.digest('SHA-256', await task.file.arrayBuffer())
          const checksum = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
          const start = await startPhoto(task.id, task.file.name, task.mime, task.file.size, prepared.id || null, checksum, fallback, Boolean(prepareDay))
          if (start.error) { update(task.id, { state: 'error', message: start.error }); continue }
          if (start.saved) { update(task.id, { state: 'done', progress: 100, message: start.duplicate ? 'Dieses Original gibt es bereits in den Projektmedien.' : 'Bereits gespeichert.' }); continue }
          if (start.resumable) {
            update(task.id, { message: task.resumableUrl ? 'Upload wird fortgesetzt …' : 'Wird in Teilen hochgeladen …' })
            const result = await uploadResumable(start.resumable, task.file, task.mime, task.resumableUrl,
              (value) => update(task.id, { progress: value }))
            if (!result.completed) {
              update(task.id, { state: 'error', resumeFailed: true, resumableUrl: result.uploadUrl,
                message: 'Der Upload wurde unterbrochen. Versuche ihn fortzusetzen oder starte einen Direktupload.' })
              continue
            }
          }
          if (start.url) {
            update(task.id, { message: 'Wird hochgeladen …' })
            const ok = await uploadDirect(start.url, task.file, task.mime, (value) => update(task.id, { progress: value }), start.apiKey)
            if (!ok) {
              update(task.id, { state: 'error', message: 'Upload unterbrochen. Versuche es mit derselben Auswahl erneut.' })
              continue
            }
          }
          update(task.id, { message: 'Das Original wird geprüft und die Vorschau erstellt …' })
          const finish = await finishPhoto(task.id)
          update(task.id, finish.error
            ? { state: 'error', message: finish.error }
            : { state: 'done', progress: 100, message: finish.status === 'ready'
              ? 'Original und Web-Vorschau gespeichert.'
              : 'HEIC-Original gespeichert. Lade eine JPEG-Kopie für die Galerie hoch.' })
        } catch { update(task.id, { state: 'error', message: 'Die Verbindung wurde unterbrochen.' }) }
      }
      await onDone?.()
    } catch { setNotice('Die Verbindung wurde unterbrochen. Versuche es mit derselben Auswahl erneut.') }
    finally {
      lock.current = false
      setBusy(false)
      onBusy?.(false)
      router.refresh()
    }
  }

  return <section className="form-panel section-stack">
    <h2>Fotos und Videos hinzufügen</h2>
    <p className="text-sm text-muted">Fotos bis 12 MiB, MP4/MOV bis 48 MiB (unter 90 Sekunden).</p>
    {!prepareDay && <label className="field">Bautag
      <select value={day} onChange={(event) => setDay(event.target.value)} disabled={busy || disabled}>
        <option value="">Später zuordnen</option>
        {days.map((item) => <option value={item.id} key={item.id}>{item.date} · {item.title}</option>)}
      </select>
    </label>}
    <label className="field">Fotomediathek oder Dateien
      <input type="file" accept={acceptedPhotos + ',video/mp4,video/quicktime,.mov,.mp4'} multiple disabled={busy || disabled} onChange={(event) => {
        choose(event.target.files)
        event.target.value = ''
      }} />
    </label>
    <div className="grid gap-3 sm:grid-cols-2">
    <label className="field">Foto aufnehmen
      <input type="file" accept="image/*" capture="environment" disabled={busy || disabled} onChange={(event) => {
        choose(event.target.files)
        event.target.value = ''
      }} />
    </label>
    <label className="field">Video aufnehmen
      <input type="file" accept="video/*" capture="environment" disabled={busy || disabled} onChange={(event) => {
        choose(event.target.files)
        event.target.value = ''
      }} />
    </label>
    </div>
    {notice && <p className="notice notice-error" role="alert">{notice}</p>}
    {tasks.map((task) => <div key={task.id} className="panel p-3 section-stack break-words">
      <span>{task.file.name}</span>
      {task.state === 'ready' && <LocalPreview task={task} />}
      <p role={task.state === 'error' ? 'alert' : 'status'}>{task.message}</p>
      {task.state === 'busy' && <progress aria-label={`Uploadfortschritt für ${task.file.name}`} value={task.progress} max={100} />}
      {!busy && !disabled && task.state === 'error' && task.file.size <= (isProjectVideo(task.mime) ? adminVideoLimit : photoLimit) &&
        <button type="button" className="button button-secondary" onClick={() => upload([task])}>Erneut versuchen</button>}
      {!busy && !disabled && task.state === 'error' && task.resumeFailed &&
        <button type="button" className="button button-secondary" onClick={() => upload([task], true)}>Als Direktupload erneut senden</button>}
      {!busy && !disabled && (task.state === 'ready' || task.state === 'error') &&
        <button type="button" className="button button-secondary" onClick={() => setTasks((current) => current.filter(({ id }) => id !== task.id))}>Aus Auswahl entfernen</button>}
    </div>)}
    <button className="button" type="button" disabled={busy || disabled || !tasks.some(({ state }) => state === 'ready')}
      onClick={() => upload(tasks.filter(({ state }) => state === 'ready'))}>Medien hochladen</button>
  </section>
}
