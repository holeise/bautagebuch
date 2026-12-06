# Unser Hausbau 2.0 · Entwicklungsbericht der Fortsetzung

Der Stand setzt auf `phase-2-full` und dem ersten überprüften Zwischenstand `f60ed85` auf. Die Umsetzung umfasst Funktionen in allen 14 Modulen. Der [Entwurfs-PR](https://github.com/holeise/bautagebuch/pull/2) vergleicht den Entwicklungsbranch mit der erprobten Phase 1. Produktionsmigration, produktive Veröffentlichung und Merge sind außerhalb dieses Entwicklungsstands.

## Status und offene Abnahme

| Modul | In diesem Stand nutzbar | Ausstehend oder eingeschränkt |
| --- | --- | --- |
| 01 Bautagebuch | Entwurf und getrennte Freigabe, Vorschau, Löschen, Timeline, Kalender und Filter. Umstellbare Text-, Bild-, Galerie- und Videoblöcke. Arbeitszeiten, Wetter, Aufgaben und Mängel lassen sich dem Bautag zuordnen. | Gastvideos müssen zur Inline-Nutzung geprüft und dem Bautag zugeordnet sein. |
| 02 Medien | Private Originale und Vorschauen, Fotoauswahl aus Dateien, Mediathek und Kamera, Sortierung, Bildunterschriften, Titelbilder, Aufnahmedatum nach Verfügbarkeit, Markierungen auf Projektfotos und Gastgalerie mit Videos. | Die Admin-Medienverwaltung nimmt Fotos entgegen. Videos nutzen den kontofreien Beitragsfluss mit anschließender Adminfreigabe. Markierungen auf Gastfotos und iOS-Geräteprüfung stehen aus. |
| 03 Besucherbeiträge | Gemeinsame Einreichung von Text, Fotos und MOV/MP4 ohne Benutzerkonto. Eigenes Datum oder freigegebener Bautag, Mehrfachauswahl, Kamera, Vorschau, Fortschritt, Wiederholung, Quarantäne, Typprüfung, Freigabe, Ablehnung, Löschung und Neuzuordnung. | Kontrolle mit echten iOS-Dateien, Supabase Storage und Vercel. HEIC ohne kompatible Vorschau bleibt privates Original. Erste 60 Sekunden als Videovorschau. |
| 04 Private Zugänge und QR | Projekt-, Einzel- und Upload-only-Link, sichere Besuchersitzung, Ablauf, Widerruf, Rotation, PNG, druckbares PDF und natives Teilen bei Browserunterstützung. | Physisches Scannen und iOS-Teilen abnehmen. Bereits übertragene Daten können im geöffneten Tab bis zur folgenden Abfrage sichtbar bleiben. |
| 05 Helfer | Profile, Fotoreferenz, Kontaktdaten, Tagesbuchungen in Minuten, Summen, Monats- und weitere Filter, Diagramme, XLSX/CSV/PDF und optionale aggregierte Besucherwerte. | Reale Mehrbenutzer- und Geräteabnahme. |
| 06 Budget | Limit, Positionen, Gewerke/Kategorien, DIN-276-Kostengruppe, Angebote, Aufträge, Nachträge, Rechnungen, Teilzahlungen, Belege, Fälligkeit, Übersichten und XLSX. Cent-Beträge und serverseitiger Überzahlungsschutz. | Belegupload und gleichzeitige Buchungen auf echter Supabase-Instanz prüfen. Validierte Beträge werden manuell erfasst, kein automatisches Auslesen von Belegen. |
| 07 Kontakte | Firmenkartei, Telefon- und Mailaktionen, Suche, Filter, private Dokumente und Links zu Budget, Besprechung, Aufgaben und Mängeln. | Reale Storage- und Safari-Abnahme. |
| 08 Besprechungen | Datum/Uhrzeit, Teilnehmer, Kontakte, Text, editierbare Striche, Radierer, Rückgängig/Wiederholen, JPG/PNG-Plan, Auto-Speicherung, Anhänge, Audio und Aufgaben. PDF enthält Notizen, Aufgaben und Skizze. | Apple Pencil, Handballenverhalten, Mikrofon und Safari-Wiedergabe auf echten Geräten prüfen. PDF-Pläne können als Dokument angehängt werden. Für den Zeichenhintergrund wird ein Bild benötigt. |
| 09 Bauzeitenplan | Liste, Kalender, Zeitstrahl, Abschnitte/Gewerke, Kontakte, Termine, Meilensteine, Fortschritt, Soll-Ist, Verzögerungen, Abhängigkeit und XLSX. | Ein Vorgänger je Aufgabe. Mehrfachabhängigkeiten und automatische Terminverschiebung sind offen. |
| 10 Mängel | Priorität, Frist, Status, Abschlussdatum, Verlauf, Vorher/Nachher, private Projektfotos und Markierungen, PDF einzeln oder als Liste sowie XLSX. | PDF enthält Fachangaben und Text. Einbettung der Mängelfotos in PDF bleibt offen. |
| 11 Wetter | Privater Standort, manuelle Werte und bestätigter Abruf je Bautag. Höchsttemperatur, Wetterzustand, Niederschlag und maximaler Wind mit Quellenangabe. | Live-Abruf und Verfügbarkeit auf dem vorgesehenen Preview-Host prüfen. Der Anbieter erhält gerundete Koordinaten bei Bestätigung des Abrufs. |
| 12 KI | Optionaler selbst betriebener Dienst, getrennte Textfunktionen und Transkription eingebundener Audioaufnahmen. Nutzungslimits und Bestätigung bei jeder Übermittlung. Entwürfe werden manuell übernommen. | Kein externer Dienst wurde aktiviert. Abnahme eines selbst betriebenen kompatiblen Text- und Audioanbieters offen. |
| 13 Export und Backup | PDF pro Tag, Baubuch mit Inhaltsverzeichnis, Fotos und Bildunterschriften, Fach-PDFs, XLSX, CSV und gestreamtes ZIP oder nummerierte Teile. Originalmedien, Audio, Dokumente, JSON, HTML und Manifest enthalten. | Realen Storage-/Auth-Restore nach Anleitung testen. Produktionsarchive in Tarifgröße und große Baubuch-PDFs auf der tatsächlichen Laufzeit prüfen. |
| 14 PWA | Warm-&-Home-App-Symbol, Manifest, Standalone-Modus, Safari-Anleitung und neutrale Offline-Ansicht. Kein privater Service-Worker-Cache. | Startbildschirm-Installation auf realem iPad/iPhone und Verhalten im Standalone-Modus prüfen. |

Der Besucherbereich zeigt freigegebene Projektdaten, Meilensteine, aktuelle Bautage, Fotos und Medienanzahlen sowie den Einstieg „Fotos & Erlebnisse beitragen“. Der Adminbereich gruppiert die Navigation und zeigt ungeprüfte Beiträge, Aufgaben und Termine, überfällige Mängel, Budget, Arbeitszeit und registrierten Speicherbedarf.

## Git und Migrationen

| Migration | Inhalt |
| --- | --- |
| 001–005 | Vorhandene Phase-1-Basis sowie private Zugänge, Bautage, Fotos und Textbeiträge. |
| `20261206000600_guest_media.sql` | Gastmedien mit sitzungsgebundener Reservierung, privater Quarantäne, Vorschauen, Filterung der Besucherprojektion und Bereinigung. |
| `20261206000700_inline_media.sql` | Medienblöcke und Schutz bei Veröffentlichung. |
| `20261206000800_photo_annotations.sql` | Separate Vektormarkierungen für Projektfotos. |
| `20261206000900_helpers.sql` | Helfer, eindeutige Stundenbuchungen und optionale aggregierte Freigabe. |
| `20261206001000_contacts.sql` | Firmenkartei und Suchdaten. |
| `20261206001100_budget.sql` | Kostenpositionen, Angebote, Aufträge, Nachträge, Rechnungen und Zahlungen in Cent. |
| `20261206001200_documents.sql` | Privater Dokumentenbucket und verknüpfte Belege. |
| `20261206001300_meetings_and_schedule.sql` | Besprechungen, Skizzen, Audio, Aufgaben und Meilensteine. |
| `20261206001400_defects.sql` | Mängel, Statushistorie und private Vorher-/Nachher-Zuordnung. |
| `20261206001500_weather_and_assistant.sql` | Standort, Wetterdaten und KI-Kontingent. |
| `20261206001600_gallery_and_storage_usage.sql` | Besuchergalerie für Beiträge und Speicherkennzahl. |

`git diff --name-status f60ed85...HEAD` zeigt alle Dateien der Fortsetzung. Die zentralen Änderungen liegen in `src/app/admin/`, `src/app/beitragen/`, `src/app/api/`, `src/components/`, `src/lib/`, `public/` sowie in den elf neuen SQL-Migrationen und Tests. Die Migrationen erhalten vorhandene Projektdaten. Ein App-Rollback auf den vorherigen Phase-2-Build ist getrennt von einer Datenbankrücknahme möglich. Behalte die private Zugriffsschicht bei. Für ein Zurücksetzen des Schemas sichere Daten und Storage getrennt und prüfe eine eigene Folgemigration in Isolation.

## Tests

- `npm ci`, ESLint, TypeScript und Production Build sind erfolgreich. `npm audit` meldet 0 bekannte Schwachstellen in den erfassten npm-Abhängigkeiten.
- Alle 14 PostgreSQL-Tests über PGlite sind bestanden. Die Suite prüft die versionierten Migrationen und Rollen, Sitzungswiderruf und Ablauf, den Upload-only-Scope, Quarantäne und Veröffentlichungen, projektübergreifende Fremdschlüssel, Teilzahlungen, Statusverlauf, Aufgabenzyklen, Wetter und KI-Kontingent.
- Alle 18 Playwright-Tests sind bestanden, darunter zwei Unit-Tests. Die Chromium-Suite nutzt die Produktions-App und einen lokalen Auth-, Data- und Storage-Testdienst. Sie prüft die Regressionen aus Phase 1, vier Layoutbreiten und Axe auf Einstiegsseiten, QR-Downloads, Foto/MOV-Upload einschließlich Freigabe, Range-Abruf, entfernte Testmetadaten und gesperrte Direkt-URLs. Sie prüft Stunden, Budget, Notizen, verknüpfte Aufgaben, Dokumentexporte, ZIP-Datei und Offline-Ansicht.
- Für den ZIP-Rundlauf werden die ZIP-Struktur, Manifest und HTML geprüft und ein archiviertes MOV-Original bytegenau mit der synthetischen Testdatei verglichen. Ein echter Supabase-Restore einschließlich Auth und Storage wurde in dieser Umgebung nicht ausgeführt.
- Der erneute WebKit-Download blieb an der Cloud-Netzwerkregel mit HTTP 403 `Domain forbidden` hängen. Safari/WebKit, echtes Supabase Auth/Mail/Storage, physisches QR-Scannen, Apple Pencil, PWA-Installation und Kamera sind Abnahmepunkte.

## Stellen und Grenzen

- Projektfotos bis 12 MiB je Datei. Gastfotos bis 12 MiB und MP4/MOV bis 40 MiB, bis zu zehn Dateien und 120 MiB pro Beitrag. Es gelten zusätzlich Gastreservierungs- und Projektgrenzen.
- Der Direktupload geht an die privaten Storage-Buckets. Next.js liest das Original zur serverseitigen Typ- und Größenprüfung und speichert getrennte WebP- oder MP4-Vorschauen. HEIC ohne Vorschau bleibt privat. Bei abgebrochenem Upload kann in derselben geöffneten Sitzung wiederholt werden. Die Wartungsfunktion kann abgelaufene Reservierungen bereinigen.
- Audioaufnahme dauert höchstens zwölf Minuten und belegt bis 12 MiB. Browserunterstützung und tatsächliche Bitrate können die Nutzbarkeit beeinflussen. Bei Dateiauswahl werden kompatible Audiodateien akzeptiert.
- Streaming vermeidet ein vollständiges ZIP im Arbeitsspeicher. Wenn Vercel einen Archivdownload unterbricht, stehen Metadatenbundle und nummerierte Medienteile zur Verfügung. Längere Videos und hochauflösende Originale erhöhen Storage und Transfer. Maßgeblich sind der tatsächlich konfigurierte Supabase- und Vercel-Tarif sowie die Angaben im Anbieter-Dashboard.

## Isolierte Preview einrichten

1. Erstelle ein **separates Supabase-Testprojekt** in einer EU-Region. Prüfe den gewählten Tarif und verwende ausschließlich synthetische Daten. Lasse die öffentliche Registrierung deaktiviert.
2. Öffne in Supabase **SQL Editor → New query**. Führe die Dateien unter `supabase/migrations/` einzeln in aufsteigender Nummerierung aus. Bei einer frischen Instanz beginnt die Reihenfolge mit 001. Bei einer Instanz des ersten Phase-2-Zwischenstands beginnt sie mit 006. Der Migrationsstand muss bekannt sein. Wende jede Datei genau einmal an.
3. Kontrolliere in **Storage**, dass `house-originals`, `house-previews`, `house-guest-originals`, `house-guest-previews` und `house-documents` privat sind. Lege unter **Authentication → Users** ein bestätigtes Test-Admin-Konto an und verwende den [Projekt-Bootstrap der README](README.md#supabase-einrichten).
4. Stelle in Vercel ein separates Testprojekt oder ein branchbezogen isoliertes Preview für `phase-2-full` bereit. Verwende Next.js, das Repository-Hauptverzeichnis und eine aktuelle Node-22-Laufzeit. In **Settings → Environment Variables** alle erforderlichen Werte ausschließlich für das Preview setzen. Dienste und Tarife aktivierst du nur nach eigener Freigabe.
5. Lege einen festen HTTPS-Branch-Alias als App-Origin fest. Setze in der separaten Supabase-Instanz unter **Authentication → URL Configuration** die Site URL und erlaube genau diese Origin plus `/auth/confirm`. Passe für Mailtests SMTP und die E-Mail-Templates nach der README an. Starte die Preview nach Änderung von Variablen neu.
6. Öffne auf derselben Preview-Origin `/login` und führe die folgende Checkliste mit einem zweiten Browserprofil aus. Ist Vercel Deployment Protection aktiv, gilt sie zusätzlich zu den App-Einladungslinks. Ein erfolgreicher automatischer Vercel-Build bestätigt Build und Bereitstellung, nicht die Isolation der Datenbank oder die Geräteabnahme.

| Variable | Verwendung |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase-URL der isolierten Testinstanz. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable Key oder kompatibler Legacy-Anon-Key dieser Instanz. |
| `SUPABASE_SERVICE_ROLE_KEY` | Vertrauliches serverseitiges Geheimnis für Auth-Einladungen und eng begrenzte Medienoperationen. |
| `APP_ORIGIN` | Feste HTTPS-Preview-Origin ohne Pfad. |
| `CRON_SECRET` | Optional, mindestens 32 Zeichen für den authentisierten Aufruf der Quarantänebereinigung. |
| `FFMPEG_BIN` | Optionaler Pfad zu einem gewarteten FFmpeg-Binary in einer eigenen Laufzeitumgebung. |
| `HAUSBAU_AI_SELF_HOSTED`, `HAUSBAU_AI_BASE_URL` | Optional. Aktivierung mit `1` und Basis-URL des eigenen kompatiblen Dienstes. |
| `HAUSBAU_AI_MODEL`, `HAUSBAU_AI_AUDIO_MODEL`, `HAUSBAU_AI_API_KEY` | Optionale Modellnamen und serverseitiger Schlüssel. |
| `HAUSBAU_AI_DAILY_CALLS` | Optionales Tageskontingent von 1–20 je Projekt, Standard 5. |

## Optionale Dienste

- Open-Meteo wird erst nach Auswahl in den Projekteinstellungen und Bestätigung des einzelnen Abrufs verwendet. Die freie API ist laut Anbieter auf nicht kommerzielle Nutzung beschränkt. Der Bautag zeigt die Herkunft der Daten. [Open-Meteo-Nutzungsbedingungen](https://open-meteo.com/en/terms) · [Datenquellen und historische API](https://open-meteo.com/en/docs/historical-weather-api)
- Der KI-Assistent erwartet einen eigenen OpenAI-kompatiblen HTTP-Dienst. Ein Audio-Endpunkt und ein Zugriffsschlüssel sind optional. Der Betreiber legt die Modelldienste und den Kostenschutz auf seinem System fest. Diese Entwicklung hat keine kostenpflichtige API eingerichtet. Text ist auf 8000 Zeichen begrenzt, die Ausgabeanforderung auf 700 Tokens. Audio ist auf 8 MiB begrenzt. Es werden nur ausdrücklich ausgewählte Inhalte übermittelt.
- Die Quarantänebereinigung kann aus dem Medieneingang gestartet werden. Ein optionaler Wartungsplan kann die vorhandene autorisierte Wartungsroute aufrufen. Dafür ist kein Scheduler in diesem Branch aktiviert.

## Abnahme auf iPad und iPhone

- [ ] Safari im Hoch- und Querformat testen. In einem zweiten Browserprofil Admin-Login, Tabwechsel, Logout, geschützte URLs und gespeicherte Einstellungen kontrollieren.
- [ ] Projekt-, Einzel- und Upload-only-Link öffnen, einen PNG/PDF-QR-Code mit der Kamera scannen, Ablauf und Widerruf im bestehenden Gastfenster prüfen.
- [ ] Als Gast Foto und MOV/MP4 gemeinsam mit Text einreichen. Fotoauswahl, Mehrfachauswahl, iCloud-Dateien, Kamera, Dateiauswahl und einen unterbrochenen Upload prüfen. Eine HEIC-Datei mit bekanntem Verhalten auswählen.
- [ ] Einen Beitrag mit freiem Datum prüfen, einem später angelegten Bautag zuordnen, freigeben, ablehnen und löschen. Eine Quarantänedatei nach Ablauf bereinigen und sicherstellen, dass sich ihre Berechtigung nicht erneut einlösen lässt.
- [ ] Als Gast vor und nach Freigabe Medien-URLs aufrufen, als Upload-only beide Arten von Vorschau sperren lassen. Test-GPS- und Videometadaten in Original und Vorschau vergleichen.
- [ ] Bautag mit Text, Foto, Galerie und Video veröffentlichen. Danach Entwurf ändern und die getrennte Freigabe prüfen. Auf einem privaten Projektfoto Markierungen speichern und das Original vergleichen.
- [ ] Helferstunden, Vermeidung von Doppelbuchungen, centgenaue Teilzahlungen, Belege und Firmenverknüpfungen prüfen.
- [ ] Besprechung mit Apple Pencil und Finger bearbeiten, Radierer und Strichänderungen prüfen, mit Einwilligung Audio aufnehmen und abspielen, Zeichnungs-PDF öffnen.
- [ ] Zeitplanansichten, Aufgabenabhängigkeit, Meilensteinfreigabe, Mängelfotos, Statusverlauf und private Berichte prüfen.
- [ ] Entwurfswetter manuell und optional über Open-Meteo speichern. Assistent deaktiviert prüfen und nur bei eigener Infrastruktur mit synthetischen Daten testen.
- [ ] PWA in Safari zum Home-Bildschirm hinzufügen. Offline-Ansicht und Cache überprüfen. ZIP und Teile in Dateien speichern und das Archiv auf einem zweiten Gerät öffnen. Vollständigen Betriebsrestore ausschließlich isoliert testen. [Backup und Wiederherstellung](BACKUP.md)
