# Entwicklungsbericht · Unser Hausbau Phase 3

Basis ist `phase-2-full` bei `eba98e8` mit [Draft-PR #2](https://github.com/holeise/bautagebuch/pull/2). Die Änderungen sind auf `phase-3-icloud` abgegrenzt. Es gab keine produktive Datenbankänderung und keinen Merge. Die Phase bleibt bis zur Geräte- und Storage-Abnahme in Entwicklung.

## Funktionsumfang und Stand der 14 Module

| Modul | Stand dieses Branches |
| --- | --- |
| 01 · Bautagebuch | Bestehende Entwürfe, Veröffentlichungen und Inlineblöcke bleiben erhalten. Projektvideos können als Videoblock eingefügt werden. Der Admin sieht beim Bautag verknüpfte Arbeitszeiten, Aufgaben, Mängel, Budgetpositionen und Kontakte. Die öffentliche Freigabe gilt nur für die bestätigte Fassung. |
| 02 · Medien | Native Mehrfachauswahl für Projektfotos und -videos, Kamera, lokale Vorschau und Fortschritt. Dokumente unterstützen Mehrfachauswahl pro Ziel. Große Admin-Dateien können innerhalb derselben Auswahl fortgesetzt werden. Foto-Dubletten werden über projektgebundene SHA-256-Werte erkannt. Private, optimierte Web-Vorschauen bleiben online, auch wenn Originale archiviert werden. |
| 03 · Besucherbeiträge | Bestehender Gastupload mit Foto, Video und Nachricht bleibt nutzbar. Gültige Einladungen und Upload-Links bleiben Voraussetzung. Gastfotos können nicht destruktiv markiert werden. Archivierung beginnt erst nach Dateiprüfung und Freigabe. Geprüfte Gast-PDFs und Audio werden nach Freigabe archiviert und bleiben ausschließlich für Admins abrufbar. |
| 04 · Besucherzugänge | Private Zugänge, Einzeltag, Upload-only, QR, Ablauf und Widerruf bestehen weiter. Drei Betriebsarten trennen freigegebene Online-Inhalte von Einladungen und Verwaltungsdaten. |
| 05 · Helfer | Vorhandene Profile, Arbeitszeiten und Auswertungen bleiben erhalten. Der Bautag zeigt im Adminbereich die verknüpften Helfer und gebuchten Summen. |
| 06 · Budget | Bestehende Kostenverwaltung und Exporte bleiben erhalten. Geprüfte Belege werden für iCloud erfasst und der Bautag verlinkt zugeordnete Budgetpositionen. |
| 07 · Kontakte | Bestehende Firmenkartei bleibt erhalten. Der Bautag zeigt über Aufgaben, Mängel und Budgetpositionen zugeordnete Kontakte. |
| 08 · Besprechungen | Ein PDF bleibt als privater Anhang erhalten. Eine ausgewählte Seite wird direkt im Browser für die Zeichenfläche gerastert und erscheint im exportierten Protokoll. Fingerkontakte lassen sich an der Zeichenfläche ignorieren. Tatsächliche Apple-Pencil- und Safari-Eingaben stehen zur Geräteabnahme. |
| 09 · Bauzeitenplan | Mehrere Vorgänger, projektbezogene Zyklenerkennung über alte und neue Verbindungen, Vorschlag für einen frühesten Start und Soll-/Ist-Balken für einen oder drei Monate und wählbare Tagesansichten im Monatskalender. Die Datumsfelder bleiben manuell zu bearbeiten. Die Geräteprüfung der Planung steht aus. |
| 10 · Mängel | Private PDF-Berichte enthalten verfügbare Vorher- und Nachher-Fotos, Bildmarkierungen und Statusverlauf. Die Zuordnung zum Bautag bleibt privat. |
| 11 · Wetter | Bestehender freiwilliger Anbieter, manueller Wetterstand und private Standortkonfiguration bleiben erhalten. |
| 12 · KI | Bestehende optionale selbst gehostete Schnittstelle bleibt erhalten. Es wurden kein externer Dienst und keine kostenpflichtigen Aufrufe aktiviert. |
| 13 · Export und Backup | ZIP-Manifest mit SHA-256, Online-Teile, kontrollierter HTTP-409-Hinweis für nicht online verfügbare Originale. Ein lokales Python-Werkzeug baut ein vollständiges ZIP aus Teil 0, Online-Teilen und verifizierten Archivdateien zusammen. Wiederherstellung an einer echten isolierten Supabase-Instanz ist offen. |
| 14 · PWA | Bestehendes Manifest und neutrale Offline-Ansicht bleiben erhalten. Private Inhalte werden weiterhin nicht im Service-Worker-Cache gehalten. |

## Speicherbetrieb und Grenzen

- Der projektspezifische Supabase-Rahmen beträgt standardmäßig 750 MiB. Die Anwendung zeigt registrierte und reservierte Bytes aus ihren Datensätzen. Für signierte Uploads kalkuliert sie mit dem möglichen temporären Höchstbedarf. Vergleiche den tatsächlichen Verbrauch einschließlich Altbestand mit dem Supabase-Dashboard und prüfe den freien iCloud-Platz in den Apple-Einstellungen.
- Projektfotos verwenden bis zu 12 MiB. Projektvideos folgen dem Adminlimit, mit 40 MiB als Vorgabe und höchstens 48 MiB. Veröffentlichbare Projektclips sind kürzer als 90 Sekunden und benötigen einen erfolgreichen FFmpeg-Durchlauf. Gastvideos bleiben bei höchstens 40 MiB. Für längere oder sehr aufwendige Medien fehlen aktuell separate Langvideo-Verarbeitung und Mac-Transkodierung. Die Web-App nutzt keine öffentlichen iCloud-Links.
- Ein Mac erhält ausschließlich den eng begrenzten Clientcode. Die lokal verifizierte Kopie bleibt bis zum separaten Cloud-Nachweis als solche gekennzeichnet. Die Verwaltungsoberfläche kann ohne manuelle Freigabe und Sicherheitsfrist keine Online-Originale über die Archivbereinigung entfernen.
- Die Website bleibt mit offline geschaltetem Mac erreichbar. Sobald keine weitere Storage-Reservierung möglich ist, werden neue Uploads abgewiesen. Bereits vergebene Archivpfade bleiben bei späterer Änderung der Bautagszuordnung stabil.
- Der TUS-Fortschritt überlebt eine Netzwerkunterbrechung in derselben geöffneten Auswahl. Browser-Neustart und erneute Dateiauswahl starten einen neuen Upload. Der Mac speichert heruntergeladene Fragmente unabhängig davon im lokalen Anwendungsordner.

## Geänderte Bereiche

| Pfad | Inhalt |
| --- | --- |
| `macos/` | SwiftUI-Menüleistenclient, Schlüsselbund, Archivtransfer, lokaler App-Build und ZIP-Zusammenbau |
| `supabase/migrations/` | Versionierte Änderungen 017 bis 025, vollständig in der Deployment-Anleitung aufgeführt |
| `src/app/admin/`, `src/app/actions/` | Archivverwaltung, Veröffentlichung, Uploads, Bautagsverknüpfungen, Bauzeitenplan, Besprechung und Exporte |
| `src/app/api/`, `src/lib/` | Signierte Medien- und Mac-Zugriffe, Datenprojektionen, Speicherreservierung, Prüfsummen, Exporte und direkte Storage-Transfers |
| `src/components/`, `src/app/pdf-worker/` | Uploaddialoge, Foto- und Videovorschauen, Gastfotomarkierungen und lokale PDF-Verarbeitung |
| `tests/` | Isolierte PGlite-, Browser- und ZIP-Wiederherstellungsprüfungen |

Die Anleitung für [Supabase und Vercel](DEPLOYMENT.md) enthält Variablennamen ohne geheime Werte, Reihenfolge der Migrationen und Rückrollmöglichkeiten. Die [iCloud-Einrichtung](ICLOUD_SETUP.md), [Mac-Installation](MACOS_SYNC_SETUP.md) und [Backup-Anleitung](BACKUP.md) beschreiben die einzelnen Geräte- und Wiederherstellungsschritte.

## Qualitätssicherung

Die Entwicklungsumgebung verwendet Linux. Die Tests laufen mit künstlichen Daten in PGlite und einem isolierten HTTP-Storage-Ersatz. Der Production Build läuft in dieser Umgebung mit Webpack, weil der Standardbuild mit Turbopack am lokalen Socket scheitert. Chromium prüft den bestehenden Phase-2-Umfang und neue Branch-Funktionen. Der WebKit-Download wurde vom Netzwerk mit HTTP 403 blockiert. Der Mac-Client wurde auf Linux nicht kompiliert. iCloud, echte Apple-Geräte, echte Supabase-Bucket-Routen, abweichende Vercel-Aliasse und Wiederherstellung mit Test-Auth stehen zur Abnahme aus. [Geräte-Checkliste](ACCEPTANCE_CHECKLIST.md)

| Prüfung | Ergebnis |
| --- | --- |
| `npm ci` | Erfolgreich mit Node.js 24.22.3 |
| `npm run lint`, `npm run typecheck` | Erfolgreich |
| `npm test` | 22 Datenbank- und Berechtigungsprüfungen bestanden |
| `npm run test:browser` | 25 Chromium-Tests bestanden. Dazu gehören die Ansichten bei 390, 768, 1024 und 1440 px, QR, Besucherwiderruf, TUS-Wiederaufnahme, privates PDF und Audio, öffentlicher Videobereich, Mac-Zugang und ZIP-Integrität. |
| `python3 tests/archive-assembly.test.py` | Zwei Tests bestanden. Geprüft wurden Zusammensetzen, fehlende Dateien, Duplikate, abweichende Prüfsummen und vorhandene Zieldateien. |
| `npm run build -- --webpack` | Production Build erfolgreich |
| `npm audit` | 0 gemeldete Schwachstellen |
| `bash -n macos/build-app.sh` | Erfolgreich |
| WebKit | Download des Playwright-Browsers mit HTTP 403 „Domain forbidden“ blockiert |
| macOS, iCloud und reale Geräte | Ausstehend |

Die vollständige Dateiübersicht ist im Git-Diff gegen Phase 2 verfügbar. [Änderungen gegenüber Phase 2](https://github.com/holeise/bautagebuch/compare/phase-2-full...phase-3-icloud)

## Fortsetzung der Prüfung von Startseite und iCloud

GitHub verweist mit der Homepage-Adresse auf `bautagebuch-psi.vercel.app`. Der aktualisierte Phase-3-Stand ist im separaten Preview des offenen [Entwurfs-PRs #3](https://github.com/holeise/bautagebuch/pull/3) sichtbar, sobald das Preview mit einer entsprechend migrierten Testdatenbank verbunden ist. Der Live-Abruf der öffentlichen Adresse war aus der Cloud-Umgebung blockiert. Der aktive Vercel-Commit des Homepage-Alias konnte daher nicht verifiziert werden. Der lokale Browsertest bestätigt den privaten Startseitenhinweis, die Übersicht nach Admin-Anmeldung und die Links der Phase-3-Module unter `/admin`. [Prüfung der Deployment-Zuordnung](DEPLOYMENT.md#wenn-die-übersicht-oder-neue-module-fehlen)

Migration 025 ergänzt die spätere iCloud-Statusprüfung bereits lokal verifizierter Originale. Der Mac darf den Hinweis nur für seine eigenen Kopien melden. Auch ein vom Mac gemeldeter Upload bestätigt kein Archiv und gibt kein Online-Original zur Bereinigung frei. Die Geräteabnahme bleibt offen.

## Fortsetzung

1. Einen isolierten Supabase- und Vercel-Preview-Zugang nach Anleitung einrichten.
2. Mac-App lokal bauen und die Testfälle für Offline-Betrieb, Wiederaufnahme, Prüfsumme, iCloud-Speicherknappheit und Wiedereinspielen eines Originals durchführen.
3. Auf iPad und iPhone Kamera, Dateiauswahl, TUS, HEIC, Gastvideo, QR, PDF-Planseite und Handballenauflage prüfen.
4. Längere Videos, robustere HEIC-Aufbereitung auf dem Mac sowie die revisionssichere Bereitstellung sehr großer Portfolios weiterentwickeln. [Phasencheckliste](CODEX_PHASE_03.md)
