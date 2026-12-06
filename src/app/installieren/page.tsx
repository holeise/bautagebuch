import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'App installieren' }

export default function InstallPage() {
  return <section className="form-panel section-stack">
    <h1>Casa del Holei installieren</h1>
    <p>Öffne diese Adresse in Safari auf deinem iPhone oder iPad.</p>
    <ol className="ml-5 list-decimal space-y-3">
      <li>Tippe auf „Teilen“.</li>
      <li>Wähle „Zum Home-Bildschirm“.</li>
      <li>Aktiviere „Als Web-App öffnen“, falls Safari diese Auswahl zeigt. Tippe auf „Hinzufügen“.</li>
    </ol>
    <p>Öffne das App-Symbol und halte deinen Einladungslink oder die Admin-Anmeldung bereit. Das private Bautagebuch braucht eine Internetverbindung.</p>
  </section>
}
