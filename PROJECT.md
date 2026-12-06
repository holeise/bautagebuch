# Unser Hausbau – Lastenheft v1.0

## Ziel
Öffentliches, bildorientiertes Bautagebuch und geschützte Bauverwaltung, optimiert für iPad, iPhone und Desktop. Langfristig unabhängig exportierbare Baudokumentation. Deutsch, EUR, Europe/Berlin. Zunächst ein Bauprojekt; Datenmodell für weitere Projekte vorbereitet, keine öffentliche Selbstregistrierung in Version 1.

## Design
Warm & Home: Terrakotta #AD6E52, Sand #CBB69B, Beige #E5D7C3, Creme #FBF7F0, Espresso #493E35. Kontrastreiche Texte und Bedienelemente (WCAG AA), großzügige Abstände, dezente Rahmen, abgerundete Karten, große Fotos, klare Typografie, responsive obere Navigation mit mobilem Menü. Keine erfundenen Live-Kennzahlen. Lade-, Leer- und Fehlerzustände.

## Rollen und Navigation
Öffentliche Besucher: Dashboard, veröffentlichte Bautage, Galerie; kein Konto nötig. QR-Gäste: ausschließlich Upload über widerrufbaren Link, kein Zugriff auf private Medien. Admins: zusätzlich Budget, Kontakte, Besprechungen, Helfer, Mängel, Bauzeitenplan, Medieneingang, Export, Nutzerverwaltung und Einstellungen. Admins erstellen, ändern, löschen und veröffentlichen Inhalte. Admins laden weitere Admins ein; keine Selbstvergabe von Rollen. Öffentliche Daten bewusst freigeben; Namen, Einzelstunden und Fotos identifizierbarer Personen nur mit entsprechender Freigabe. Keine privaten Daten in öffentlichen Antworten, Metadaten oder Storage-URLs. Öffentliche Inhalte können von Dritten kopiert und indexiert werden.

## Funktionale Anforderungen
### Dashboard
Titelbild, aktuelle Bauphase, Meilensteine, letzte veröffentlichte Bautage, Anzahl Bautage und freigegebener Medien, freigegebene aggregierte Helferstunden und Helferanzahl. Fortschritt manuell pflegbar, keine scheinpräzise automatische Schätzung. Private Admin-Kennzahlen separat.
### Bautagebuch
Datum, Titel, Kurzfassung, Wetter (später automatisch mit manueller Korrektur), Gewerk, Bauphase, Helfer, Stunden, ausgeführte Arbeiten, offene Punkte, nächste Schritte. Entwurf/veröffentlicht, Vorschau, Bearbeiten, Löschen mit Bestätigung. Block-Editor mit Text, Überschrift, Bildern, Galerien, Videos und Bildunterschriften; Reihenfolge änderbar, automatische Zwischenspeicherung. Chronologische Übersicht, Suche, Filter nach Datum/Gewerk. Mehrfachupload vom iPad, Originale erhalten, Web-Vorschauen getrennt; Bildmarkierungen nicht destruktiv. KI formuliert aus Stichpunkten, erfindet keine Fakten, Freigabe durch Admin.
### QR-Uploads
Druckbarer echter QR-Code mit widerrufbarem, rotierbarem Token. Mobile Seite ohne Konto, Datum, optional Name und Nachricht, mehrere Fotos/Videos. Private Quarantäne, Größen-/Mengenlimits, Rate Limits, serverseitige Typprüfung, sichere Dateinamen, Missbrauchsschutz, Uploadfortschritt und Fehlerbehandlung. Admin ordnet Medien einem Bautag zu und gibt sie ausdrücklich frei. Keine automatische Veröffentlichung. Große Videos direkt in Storage, keine großen Uploads über Vercel-Funktionen. Öffentliche Derivate ohne sensible Metadaten; Originale privat.
### Helfer
Personen unabhängig von Login-Konten anlegen; Name, optional Foto und Notiz. Je Bautag Person, Tätigkeit und Stunden erfassen; nichtnegative Dezimalstunden, Summen aus Einträgen ableiten, Doppelzählung vermeiden. Detailhistorie und Gesamtstunden je Person, Filter, Excel/CSV und optional persönlicher PDF-Bericht. Personenbezogene Angaben standardmäßig privat.
### Budget (nur Admin)
Gesamtbudget und Gewerke/Kategorien, optional DIN 276; Angebote, Aufträge, Nachträge, Rechnungen, Zahlungen, Dokumentanhänge, Kontakte. Beträge in Cent oder exaktem Dezimaltyp, EUR. Geplant, beauftragt, bezahlt, offen, Restbudget und Prognose klar unterscheiden; keine Doppelzählung von Rechnung und Auftrag. Teilzahlungen und mehrere Rechnungen je Auftrag. Excel-Export.
### Kontakte (nur Admin)
Karteikarten mit Firma, Ansprechpartner, Gewerk, Telefon, E-Mail, Anschrift, Website, Beschreibung, Anhängen; Suche und Verknüpfungen zu Budget, Besprechungen und Dokumenten.
### Besprechungsnotizen (nur Admin)
Datum, Titel, Gewerk, Kontakt, Teilnehmer, Text, Aufgaben und Fristen, Fotos, Dateien, Audio. Apple-Pencil-Zeichenfläche mit editierbaren Strichen, Radierer, Undo, Farben, Strichstärken und optional Planhintergrund. Audioaufnahme mit Einwilligung und sichtbarem Aufnahmestatus, optional Transkription und KI-Protokoll. Safari/iPad real testen; Handballenerkennung und Aufnahmeunterstützung nicht voraussetzen. PDF-Export.
### Mängel und Bauzeitenplan (nur Admin)
Mangel mit Beschreibung, Fotos, Gewerk, Verantwortlichem, Frist, Status und Verlauf. Bauzeitenplan mit Aufgaben, Terminen, Meilensteinen, Status und optional Abhängigkeiten.
### Export und Archiv
PDF pro Bautag und gesamtes Baubuch mit Inhaltsverzeichnis; Excel (.xlsx) für Bautage, Helfer, Stunden, Budget, Kontakte und geeignete strukturierte Daten; CSV ergänzend. ZIP mit Originalmedien, Dokumenten, JSON und lesbarem HTML, stabile Zuordnung über Manifest. Private Exporte nur für Admins. Regelmäßige unabhängige Sicherung und Wiederherstellungstest; Datenbankbackup allein sichert Storage-Dateien nicht. Große Archive gestreamt oder asynchron erstellen. PWA später mit sicherer Cache-Strategie, keine privaten Inhalte im öffentlichen Offline-Cache.

## Technik und Sicherheit
Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui nach Bedarf, Supabase PostgreSQL/Auth/Storage, GitHub, Vercel. EU-Region für Supabase bevorzugt. SQL-Migrationen versionieren, RLS auf allen exponierten Tabellen, serverseitige Autorisierung für jede Mutation, Storage-Policies und private Buckets. Öffentliche Daten über explizit freigegebene Felder/Projektionen; keine service_role-Schlüssel im Browser oder Repository. Projektmitgliedschaft serverseitig prüfen. Datenschutzinformationen und ggf. Impressum vor Veröffentlichung klären; keine ungefragte Veröffentlichung personenbezogener Inhalte. Keine externen KI-/Wetterdienste ohne gesonderte Konfiguration und Kostenprüfung.

## Roadmap
1. Grundgerüst, Design, öffentliche Startseite, Navigation, Login, Adminbereich, Nutzerverwaltung, RLS und Projektbasis.
2. Bautage, Editor, Medien, Helfer und Arbeitsstunden.
3. QR-Upload, Medieneingang und Freigabe.
4. Budget und Kontakte.
5. Besprechungen, Pencil, Audio.
6. Wetter, KI, Mängel, Bauzeitenplan, Bildmarkierung.
7. PDF/Excel/Archiv, PWA, Optimierung und Wiederherstellungstest. Exportfähigkeit und Datenschutz von Anfang an berücksichtigen.

## Abnahme übergreifend
Responsive und tastaturbedienbar, öffentliche Besucher sehen nur veröffentlichte Inhalte; Admin-Aktionen und private Daten auch bei direkter URL/API geschützt. Tests für Rollen, Projektgrenzen, Uploads, Summen und Export je Phase. Keine Demo-Daten als echte Daten. Jede Phase dokumentiert Migrationen, Einrichtung, Tests, offene Punkte und Rückrollmöglichkeiten.

## Offene Entscheidungen
Domain, echte Projektdaten, initialer Admin, Veröffentlichungsfreigaben, Medienlimits, Budget-/Hostingtarife, KI- und Wetteranbieter, Backup-Ziel. Keine echten personenbezogenen Daten oder Schlüssel in GitHub. Design und Architektur sind Vorschläge; öffentliche Sichtbarkeit wurde ausdrücklich gewählt.
