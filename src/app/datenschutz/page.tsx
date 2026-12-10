import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Datenschutz' }

export default function Privacy() {
  return <section className="form-panel section-stack">
    <h1>Datenschutz</h1>
    <p>Dieses private Bautagebuch verwendet Sitzungscookies für eingeladene Besucher und für die Administration. Die Besuchersitzung läuft spätestens nach sieben Tagen ab und kann durch den Widerruf des Links früher enden.</p>
    <p>Bei einem Beitrag über den gemeinsamen Besucherlink können Name, Kommentar, Datum, Fotos und Videos nach Prüfung für Eingeladene sichtbar werden. Wenn du „Namen auf diesem Gerät merken“ wählst, speichert der Browser deinen Namen. Kommentare und Dateien bleiben bis zur Übermittlung im geöffneten Formular.</p>
    <p>Wer einen Einladungslink hat, kann den zugehörigen Zugang öffnen. Bewahre ihn vertraulich auf. Wende dich bei Fragen zum Zugriff oder zu deinen Daten an die Person, die dich eingeladen hat.</p>
  </section>
}
