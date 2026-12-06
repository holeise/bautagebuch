'use client'

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="page-stack">
      <h1>Die Seite konnte nicht geladen werden.</h1>
      <button className="button" onClick={reset}>Erneut versuchen</button>
    </div>
  )
}
