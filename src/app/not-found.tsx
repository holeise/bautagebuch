import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="page-stack">
      <h1>Seite nicht gefunden</h1>
      <Link href="/" className="text-link">Zur Übersicht</Link>
    </div>
  )
}
