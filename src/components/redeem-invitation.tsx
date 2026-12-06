'use client'

import { useEffect, useRef, useState } from 'react'

export function RedeemInvitation() {
  const started = useRef(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (started.current) return
    started.current = true
    const token = window.location.hash.slice(1)
    window.history.replaceState(window.history.state, '', '/einladung')
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      queueMicrotask(() => setMessage('Öffne den vollständigen Link aus deiner Einladung.'))
      return
    }
    void (async () => {
      try {
        const response = await fetch('/api/einladung', {
          method: 'POST', credentials: 'same-origin', cache: 'no-store', body: token,
        })
        const result = await response.json()
        if (response.ok && (result.destination === '/' || result.destination === '/beitragen' || result.destination === '/bautagebuch')) {
          window.location.replace(result.destination)
          return
        }
        setMessage(result.error ?? 'Der Zugang konnte nicht geöffnet werden.')
      } catch {
        setMessage('Der Zugang konnte gerade nicht geprüft werden. Öffne den Einladungslink erneut.')
      }
    })()
  }, [])
  return <>
    <p role={message ? 'alert' : 'status'}>{message || 'Dein Zugang wird geprüft …'}</p>
    <noscript>Aktiviere JavaScript in deinem Browser und öffne den Einladungslink erneut.</noscript>
  </>
}
