'use client'

import { useEffect } from 'react'

export function RefreshRestoredPage() {
  useEffect(() => {
    const hide = (event: PageTransitionEvent) => {
      if (event.persisted) document.body.style.visibility = 'hidden'
    }
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', show)
    return () => {
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
    }
  }, [])
  return null
}
