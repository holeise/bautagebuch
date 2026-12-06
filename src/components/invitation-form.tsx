'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import type { InvitationState } from '@/app/actions/visitor'
import { Checkbox, TextField } from './form-fields'

function InviteLink({ link }: { link: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [message, setMessage] = useState('')
  const [qr, setQr] = useState('')
  useEffect(() => {
    let active = true
    void import('qrcode').then(async ({ default: QRCode }) => {
      const png = await QRCode.toDataURL(link, { width: 720, margin: 4, errorCorrectionLevel: 'M' })
      if (active) setQr(png)
    }).catch(() => { if (active) setMessage('Der QR-Code konnte nicht erstellt werden.') })
    return () => { active = false }
  }, [link])
  useEffect(() => {
    if (!qr) return
    const image = new Image()
    image.onload = () => canvas.current?.getContext('2d')?.drawImage(image, 0, 0)
    image.src = qr
    return () => { image.onload = null }
  }, [qr])

  return <section className="section-stack">
    <p>Der Link wird nach dem Erstellen einmal angezeigt. Kopiere oder speichere ihn jetzt.</p>
    <label className="field">Einladungslink
      <input className="input" type="url" readOnly value={link} onFocus={(event) => event.target.select()} />
    </label>
    <div className="flex flex-wrap gap-2">
      <button className="button button-secondary" type="button" onClick={async () => {
        try {
          await navigator.clipboard.writeText(link)
          setMessage('Link kopiert.')
        } catch { setMessage('Markiere den Link im Feld und kopiere ihn manuell.') }
      }}>Link kopieren</button>
      {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
        <button className="button button-secondary" type="button" onClick={async () => {
          try { await navigator.share({ title: 'Unser Hausbau', url: link }) }
          catch (error) {
            if (!(error instanceof DOMException && error.name === 'AbortError')) setMessage('Das Teilen-Menü konnte nicht geöffnet werden.')
          }
        }}>Teilen …</button>
      )}
    </div>
    {qr && <>
      <canvas ref={canvas} width={720} height={720} className="w-44 max-w-full" role="img" aria-label="QR-Code für den privaten Einladungslink" />
      <div className="flex flex-wrap gap-2">
        <a className="button button-secondary" href={qr} download="hausbau-einladung.png">QR-Code als PNG</a>
        <button className="button button-secondary" type="button" onClick={async () => {
          try {
            const { jsPDF } = await import('jspdf')
            const pdf = new jsPDF()
            pdf.text('Unser Hausbau', 20, 25)
            pdf.setFontSize(11)
            pdf.text('Private Einladung mit der Kamera öffnen', 20, 35)
            pdf.addImage(qr, 'PNG', 20, 45, 80, 80)
            pdf.save('hausbau-einladung.pdf')
          } catch { setMessage('Die PDF-Datei konnte nicht erstellt werden.') }
        }}>QR-Code als PDF</button>
      </div>
    </>}
    {message && <p role="status">{message}</p>}
  </section>
}

export function InvitationForm({ action, change = false, revoked = false, day }: {
  action: (_: InvitationState, values: FormData) => Promise<InvitationState>
  change?: boolean
  revoked?: boolean
  day?: { id: string; title: string }
}) {
  const [state, submit, pending] = useActionState(action, {})
  return <div className="section-stack">
    <form action={submit} className="section-stack">
      {!change && <>
        <label className="field">Interner Name<TextField name="label" required maxLength={100} /></label>
        {day ? <>
          <input type="hidden" name="scope" value="day" /><input type="hidden" name="day" value={day.id} />
          <p>Nur der Bautag „{day.title}“ wird geteilt.</p>
        </> : <label className="field">Zugang
          <select className="input" name="scope">
            <option value="project">Bautagebuch und Übersicht</option>
            <option value="upload">Nur Beiträge einreichen</option>
          </select>
        </label>}
      </>}
      <label className="field">{change ? 'Neues Ablaufdatum' : 'Ablaufdatum'} (optional)
        <TextField name="expires" type="date" />
        <small>Der Zugang endet zu Beginn dieses Tages (Uhrzeit in Berlin).</small>
      </label>
      {change && <label className="check-field"><Checkbox name="confirm" required />
        <span>Alten Link und bestehende Sitzungen sperren.</span>
      </label>}
      <div className="flex flex-wrap gap-2">
        <button className="button" type="submit" name="operation" value={change ? 'renew' : 'create'} disabled={pending}>
          {pending ? 'Wird gespeichert …' : change ? 'Zugang erneuern' : 'Link erstellen'}
        </button>
        {change && !revoked && <button className="button button-secondary" type="submit" name="operation" value="revoke" disabled={pending}>Deaktivieren</button>}
      </div>
    </form>
    {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
    {state.success && <p className="notice" role="status">{state.success}</p>}
    {state.link && <InviteLink key={state.link} link={state.link} />}
  </div>
}
