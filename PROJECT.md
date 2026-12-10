# Casa del Holei – Lastenheft v2.0

## Ziel
Privates, bildorientiertes Bautagebuch und geschützte Bauverwaltung, optimiert für iPad, iPhone und Desktop. Langfristig unabhängig exportierbare Baudokumentation. Deutsch, EUR, Europe/Berlin. Zunächst ein Bauprojekt; Datenmodell für weitere Projekte vorbereitet, keine öffentliche Selbstregistrierung.

## Design
Warm & Home: Terrakotta #AD6E52, Sand #CBB69B, Beige #E5D7C3, Creme #FBF7F0, Espresso #493E35. Kontrastreiche Texte und Bedienelemente (WCAG AA), großzügige Abstände, dezente Rahmen, abgerundete Karten, große Fotos, klare Typografie, responsive obere Navigation mit mobilem Menü. Keine erfundenen Live-Kennzahlen. Lade-, Leer- und Fehlerzustände.

## Rollen und Navigation
Nicht eingeladene Personen erhalten einen neutralen Zugangshinweis und können die Admin-Anmeldung öffnen. Eingeladene Besucher ohne Konto sehen das Dashboard und freigegebene Bautage, Medien und Meilensteine. Sie können Beiträge einreichen. Einladungen für einzelne Bautage beschränken den Zugriff auf diesen Bautag. Upload-Zugänge erlauben ausschließlich die Abgabe eines Beitrags. Administratoren verwalten das Projekt, Rollen, Zugänge, Fachmodule und die Freigabe von Inhalten.

Einladungslinks und QR-Codes werden erstellt, kopiert, über das Betriebssystem geteilt und als PNG oder druckfähige PDF gespeichert. Ablauffrist, Deaktivierung und Rotation gelten serverseitig. Zufällige Tokens werden gehasht gespeichert, beim Einstieg aus der Browseradresse entfernt und gegen eine sichere Sitzung getauscht. Ein Widerruf sperrt bereits ausgestellte Sitzungen. Alte anonyme Projektionen verlieren ihre Leseberechtigung. Suchmaschinen, Metadaten, Referrer, öffentliche Caches und Analytics erhalten keine Projektdaten oder Tokens.

## Funktionale Anforderungen
### Dashboard
Titelbild, aktuelle Bauphase, Meilensteine, letzte veröffentlichte Bautage, Anzahl Bautage und freigegebener Medien. Fortschritt manuell pflegbar, keine scheinpräzise automatische Schätzung. Private Admin-Kennzahlen separat.
### Bautagebuch
Datum, Titel, Kurzfassung, Wetter (später automatisch mit manueller Korrektur), Gewerk, Bauphase, anwesende Helfer, ausgeführte Arbeiten, offene Punkte, nächste Schritte. Entwurf/veröffentlicht, Vorschau, Bearbeiten, Löschen mit Bestätigung. Block-Editor mit Text, Überschrift, Bildern, Galerien, Videos, Zitaten und Bildunterschriften; Reihenfolge änderbar, automatische Zwischenspeicherung. Timeline und Kalender, Suche und Filter nach Datum, Gewerk und Bauphase. Mehrfachauswahl aus iCloud-Fotos über die Systemauswahl, Kamera und Dateien. Fortschritt, Wiederholung, JPEG, PNG, WebP, HEIC und Apple-Videoformate mit verständlichem Fallback. Originale bleiben privat und getrennt von optimierten Web-Dateien ohne GPS-Daten. Aufnahmedatum und Zuordnungsvorschläge, Bildunterschriften, Titelbilder, Galerien, Sortierung, Vollbild und nicht destruktive Markierungen mit Pfeilen, Freihandlinien, Text und Hervorhebungen. Speicherbedarf, Datei- und Transferlimits anzeigen. KI formuliert aus Stichpunkten, erfindet keine Fakten, Freigabe durch Admin.
### Besucherbeiträge
Druckbarer echter QR-Code mit widerrufbarem, rotierbarem Token. Mobile Seite ohne Konto, Datum oder bestehender Bautag, optional Name, Nachricht, mehrere Fotos und Videos, Vorschau und Bestätigung. Beitrag ohne Bautag nach Datum im Medieneingang führen. Admins können Beiträge filtern, bearbeiten, zuordnen, freigeben, ablehnen und löschen. Die Zahl ungeprüfter Beiträge erscheint im Adminbereich. Private Quarantäne, Größen-/Mengenlimits, Rate Limits, serverseitige Typprüfung, sichere Dateinamen, Missbrauchsschutz, Uploadfortschritt und Fehlerbehandlung. Admin ordnet Medien einem Bautag zu und gibt sie ausdrücklich frei. Keine automatische Veröffentlichung. Große Videos direkt in Storage, keine großen Uploads über Vercel-Funktionen. Freigegebene Derivate ohne sensible Metadaten; Originale privat.
### Helfer
Helferprofile unabhängig von Login-Konten mit Name, optionalem Foto, Kontakt und Notizen verwalten. Anwesende Helfer im Bautag auswählen und optional ganze Stunden von 0 bis 24 erfassen. Pro Helfer zählt jedes Kalenderdatum mit mindestens einem veröffentlichten zugeordneten Bautag einmal. Stunden mehrerer Bautage am selben Datum werden addiert und Tagessummen über 24 Stunden gekennzeichnet. Fehlende Angaben bleiben von ausdrücklich erfassten 0 Stunden unterscheidbar. Helferkonten, chronologische Einsatztage und Exporte sind der Verwaltung vorbehalten. Eingeladene sehen am freigegebenen Bautag die ausgewählten Namen. Frühere Arbeitszeitbuchungen bleiben als privates, separat exportierbares Archiv erhalten.
### Budget (nur Admin)
Gesamtbudget und Gewerke/Kategorien, optional DIN 276; Angebote, Aufträge, Nachträge, Rechnungen, Zahlungen, Dokumentanhänge, Kontakte. Beträge in Cent oder exaktem Dezimaltyp, EUR. Geplant, beauftragt, bezahlt, offen, Restbudget und Prognose klar unterscheiden; keine Doppelzählung von Rechnung und Auftrag. Teilzahlungen und mehrere Rechnungen je Auftrag. Excel-Export.
### Kontakte (nur Admin)
Private Karteikarten mit Firmen- und Kontaktdaten, freien Kategorien, getrenntem Bearbeitungsmodus, chronologischer Kontakthistorie, sicher zugeordneten Anhängen sowie Verknüpfungen zu Bautagen, Budget und Besprechungen. Suche, Filter und Sortierung sowie PDF-Karteikarten, kompakte PDF-Listen, Excel und vCard. vCards enthalten Stammdaten ohne interne Bemerkungen, Historie oder Anhänge.
### Besprechungsnotizen (nur Admin)
Datum, Titel, Gewerk, Kontakt, Teilnehmer, Text, Aufgaben und Fristen, Fotos, Dateien, Audio. Apple-Pencil-Zeichenfläche mit editierbaren Strichen, Radierer, Undo, Farben, Strichstärken und optional Planhintergrund. Audioaufnahme mit Einwilligung und sichtbarem Aufnahmestatus, optional Transkription und KI-Protokoll. Safari/iPad real testen; Handballenerkennung und Aufnahmeunterstützung nicht voraussetzen. PDF-Export.
### Mängel und Bauzeitenplan (nur Admin)
Mangel mit Beschreibung, Erfassungs- und Abschlussdatum, privaten Fotos und Bildmarkierungen, Gewerk, Kontakt, Priorität, Frist, Status, Verlauf und Vorher-Nachher-Dokumentation. Filter, überfällige Mängel und PDF-Export einzeln oder als Liste. Der Bauzeitenplan verknüpft Aufgaben, Bauabschnitte, Gewerke, Zeiträume, Zuständigkeiten und Meilensteine mit Besprechungen, Mängeln, Bautagen und Kontakten. Status, Fortschritt, Verzögerungen, Abhängigkeiten und Soll-Ist-Vergleich. Kalender, Liste und Gantt oder Zeitstrahl. Meilensteine einzeln für Besucher freigeben.

### Wetter und KI
Speichere Temperatur, Zustand, Niederschlag und Wind beim Bautag inklusive Quelle und manueller Korrektur. Kostenfreien Anbieter und Bedingungen prüfen. Der Standard ist ein privater Projektstandort. Historische Daten nach Verfügbarkeit.
Die optionale KI erstellt überprüfbare Entwürfe für Bautage, Wochen-, Monats- und Abschlussberichte, Textverbesserungen, Zusammenfassungen von Beiträgen, Besprechungen und offenen Punkten, Aufgabenvorschläge und Transkriptionen. Sie arbeitet mit vorgegebenen Fakten. Kein automatisches Publizieren. Server-Schnittstelle mit austauschbarem Anbieter, Kosten- und Nutzungslimits, serverseitigen Schlüsseln und expliziter Freigabe der Übergabe privater Daten. Kernanwendung bleibt ohne externe Dienste nutzbar.

### Export und Archiv
PDF pro Bautag und gesamtes Baubuch mit Inhaltsverzeichnis; Excel (.xlsx) für Bautage, Helfertage, historische Stunden, Budget, Kontakte und geeignete strukturierte Daten; CSV ergänzend. ZIP mit Originalmedien, Dokumenten, JSON und lesbarem HTML, stabile Zuordnung über Manifest. Private Exporte nur für Admins. Regelmäßige unabhängige Sicherung und Wiederherstellungstest; Datenbankbackup allein sichert Storage-Dateien nicht. Große Archive gestreamt oder asynchron erstellen. Installierbare PWA mit Warm-&-Home-Symbol, Manifest und Standalone-Ansicht. Safari-Anleitung sowie Lade- und Offline-Hinweise. Private Daten bleiben außerhalb des Service-Worker-Caches und nach Logout oder Widerruf unzugänglich.

## Technik und Sicherheit
Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui nach Bedarf, Supabase PostgreSQL/Auth/Storage, GitHub, Vercel. EU-Region für Supabase bevorzugt. SQL-Migrationen versionieren, RLS auf allen exponierten Tabellen, serverseitige Autorisierung für jede Mutation, Storage-Policies und private Buckets. Besucherdaten über sitzungsgeschützte, explizit freigegebene Projektionen; keine service_role-Schlüssel im Browser oder Repository. Projektmitgliedschaft serverseitig prüfen. Datenschutzinformationen und ggf. Impressum vor Veröffentlichung klären; keine ungefragte Veröffentlichung personenbezogener Inhalte. Keine externen KI-/Wetterdienste ohne gesonderte Konfiguration und Kostenprüfung.

## Admin-Übersicht und Bedienung
Gruppierte Admin-Navigation für iPad und iPhone, Schnellzugriffe sowie tatsächliche Zahlen für ungeprüfte Beiträge, Aufgaben, überfällige Mängel, anstehende Termine, Budget, Helfertage und Speicher. Besucher sehen das Titelbild, aktuelle Projektbeschreibung, freigegebene Kennzahlen, zuletzt veröffentlichte Bautage und Bilder sowie „Fotos & Erlebnisse beitragen“.

## Sicherheit, Abnahme und Veröffentlichung
Projektbezogene UUIDs, Fremdschlüssel, Indizes, Constraints, RLS, minimale Grants, sichere Cookies und Storage-Policies. Serverseitige Authentisierung, Autorisierung, CSRF- und XSS-Schutz, Eingabeprüfung und begrenzte privilegierte Operationen. Dateityp- und Größenlimits, Metadatenbereinigung, kurzlebige Medienzugriffe, keine vertraulichen Logs. Datenschutzinformationen und Hinweise zur Veröffentlichung personenbezogener Inhalte.
Additive Migrationen, getrennte Preview-Datenbank, bestehender Phase-1-Stand bleibt als Rückfallmöglichkeit erhalten. Kein Merge oder produktiver Rollout ohne Freigabe. Lokal und in einer isolierten Datenbank testen. Chromium, WebKit und reale iPad-/iPhone-Tests nach Verfügbarkeit dokumentieren. Weitere Anforderungen an Durchführung und Abnahme stehen in [CODEX_PHASE_02.md](CODEX_PHASE_02.md).


## Entwicklungs- und Abnahmestand

Der Vollumfang bleibt verbindlich. Der Stand der Umsetzung und die verbleibenden Arbeiten stehen in der [Implementierungscheckliste](CODEX_PHASE_02.md) und im [aktuellen Entwicklungsbericht](PHASE_02_FORTSETZUNG.md). Preview und Wiederherstellung verwenden isolierte Testdaten und getrennte Storage-Buckets.

## Phase 3 · iCloud und öffentliche Freigaben

Der private Modus bleibt Standard. Ergänzend stehen eine öffentliche und eine gemischte Betriebsart zur Verfügung. Öffentliche Inhalte benötigen eine bewusste Freigabe. Die öffentliche Übersicht kann die ausdrücklich für Besucher freigegebenen Projektdaten und Meilensteine zeigen. Bautage sind an die freigegebene Fassung gebunden. Vorschauen von Projekt- und Gastmedien brauchen jeweils eine eigene öffentliche Freigabe. Originaldateien, Archiv, Administration und Verwaltungsdaten bleiben privat. Uploads erfordern weiterhin eine Einladung.

iCloud Drive ist das vorgesehene Archiv der Originaldateien. Über die Betriebssystemauswahl gelangen geeignete Fotos, Videos und private Dokumente aus iCloud in die Web-App. Administratoren verbinden einen macOS-Client zur Kopie in ihren persönlichen iCloud-Drive-Ordner. Die Anwendung bewahrt Online-Vorschauen in privaten Supabase-Buckets auf. Eine separate Cloud-Bestätigung, SHA-256 und eine Wartefrist sichern die bewusste Bereinigung. Speichergrenzen, Wiederherstellung und portable Projektarchive sind Teil dieser Phase. Der Entwicklungsauftrag mit offenen Anforderungen steht in [CODEX_PHASE_03.md](CODEX_PHASE_03.md).
