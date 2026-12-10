'use client'

import { useEffect, useState } from 'react'

export function RedeemInvitation() {
  const [message, setMessage] = useState('')
  useEffect(() => {
    let active = true
    let pending: AbortController | undefined
    async function redeem() {
      if (!active) return
      pending?.abort()
      const token = window.location.hash.slice(1)
      if (token) window.history.replaceState(window.history.state, '', '/einladung')
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
        setMessage('Öffne den vollständigen Link aus deiner Einladung.')
        return
      }
      const request = new AbortController()
      pending = request
      setMessage('')
      try {
        const response = await fetch('/api/einladung', {
          method: 'POST', credentials: 'same-origin', cache: 'no-store', body: token, signal: request.signal,
        })
        const result = await response.json()
        if (!active || request.signal.aborted) return
        if (response.ok && (result.destination === '/' || result.destination === '/beitragen' || result.destination === '/bautagebuch')) {
          window.location.replace(result.destination)
          return
        }
        setMessage(result.error ?? 'Der Zugang konnte nicht geöffnet werden.')
      } catch {
        if (active && !request.signal.aborted) setMessage('Der Zugang konnte gerade nicht geprüft werden. Öffne den Einladungslink erneut.')
      }
    }
    queueMicrotask(() => { void redeem() })
    window.addEventListener('hashchange', redeem)
    return () => {
      active = false
      pending?.abort()
      window.removeEventListener('hashchange', redeem)
    }
  }, [])
  return <>
    <p role={message ? 'alert' : 'status'}>{message || 'Dein Zugang wird geprüft …'}</p>
    <noscript>Aktiviere JavaScript in deinem Browser und öffne den Einladungslink erneut.</noscript>
  </>
}
