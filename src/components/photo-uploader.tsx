'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { finishPhoto, startPhoto } from '@/app/actions/media'
import { acceptedPhotos, photoLimit } from '@/lib/media-fields'

type Task = { id: string; file: File; mime: string; progress: number; state: 'ready' | 'busy' | 'error' | 'done'; message?: string }

function putPhoto(url: string, task: Task, progress: (value: number) => void) {
  return new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.timeout = 120_000
    xhr.setRequestHeader('Content-Type', task.mime)
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(Math.round(100 * event.loaded / event.total))
    }
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300)
    xhr.onerror = xhr.onabort = xhr.ontimeout = () => resolve(false)
    xhr.send(task.file)
  })
}

export function PhotoUploader({ days }: { days: { id: string; date: string; title: string }[] }) {
  const router = useRouter()
  const [day, setDay] = useState('')
  const [tasks, setTasks] = useState<Task[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  function choose(list: FileList | null) {
    if (!list?.length) return
    const available = Math.max(0, 20 - tasks.filter(({ state }) => state !== 'done').length)
    const selection = Array.from(list)
    setNotice(selection.length > available ? 'Es können bis zu 20 Fotos auf einmal vorbereitet werden.' : '')
    const newTasks = selection.slice(0, available).map((file): Task => {
      const ext = file.name.split('.').at(-1)?.toLowerCase()
      const mime = file.type || (ext === 'heic' || ext === 'heif' ? 'image/' + ext : '')
      const large = file.size > photoLimit
      return {
        id: crypto.randomUUID(), file, mime, progress: 0,
        state: large ? 'error' : 'ready', message: large ? 'Das Foto ist größer als 12 MiB.' : undefined,
      }
    })
    setTasks((current) => [...current.filter(({ state }) => state !== 'done'), ...newTasks])
  }

  function update(id: string, change: Partial<Task>) {
    setTasks((current) => current.map((task) => task.id === id ? { ...task, ...change } : task))
  }

  async function upload(selected: Task[]) {
    setBusy(true)
    try {
      for (const task of selected) {
        update(task.id, { state: 'busy', progress: 0, message: 'Wird vorbereitet …' })
        try {
          const start = await startPhoto(task.id, task.file.name, task.mime, task.file.size, day || null)
          if (start.error) { update(task.id, { state: 'error', message: start.error }); continue }
          if (start.saved) { update(task.id, { state: 'done', progress: 100, message: 'Bereits gespeichert.' }); continue }
          if (start.url) {
            update(task.id, { message: 'Wird hochgeladen …' })
            const ok = await putPhoto(start.url, task, (value) => update(task.id, { progress: value }))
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
    } finally {
      setBusy(false)
      router.refresh()
    }
  }

  return <section className="form-panel section-stack">
    <h2>Fotos hinzufügen</h2>
    <p>Wähle Fotos aus der Fotomediathek oder aus Dateien. Pro Bild sind bis zu 12 MiB möglich.</p>
    <label className="field">Bautag
      <select value={day} onChange={(event) => setDay(event.target.value)} disabled={busy}>
        <option value="">Später zuordnen</option>
        {days.map((item) => <option value={item.id} key={item.id}>{item.date} · {item.title}</option>)}
      </select>
    </label>
    <label className="field">Fotomediathek oder Dateien
      <input type="file" accept={acceptedPhotos} multiple disabled={busy} onChange={(event) => {
        choose(event.target.files)
        event.target.value = ''
      }} />
    </label>
    <label className="field">Kamera
      <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={(event) => {
        choose(event.target.files)
        event.target.value = ''
      }} />
    </label>
    {notice && <p role="status">{notice}</p>}
    {tasks.map((task) => <div key={task.id} className="panel p-3 section-stack break-words">
      <span>{task.file.name}</span>
      <p role={task.state === 'error' ? 'alert' : 'status'}>{task.message}</p>
      {task.state === 'busy' && <progress aria-label={`Uploadfortschritt für ${task.file.name}`} value={task.progress} max={100} />}
      {!busy && task.state === 'error' && task.file.size <= photoLimit &&
        <button type="button" className="button button-secondary" onClick={() => upload([task])}>Erneut versuchen</button>}
      {!busy && (task.state === 'ready' || task.state === 'error') &&
        <button type="button" className="button button-secondary" onClick={() => setTasks((current) => current.filter(({ id }) => id !== task.id))}>Aus Auswahl entfernen</button>}
    </div>)}
    <button className="button" type="button" disabled={busy || !tasks.some(({ state }) => state === 'ready')}
      onClick={() => upload(tasks.filter(({ state }) => state === 'ready'))}>Fotos hochladen</button>
  </section>
}
