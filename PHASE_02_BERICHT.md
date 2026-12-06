# Unser Hausbau 2.0 · Erster Entwicklungszwischenstand

Für den aktuellen Stand gilt der [Entwicklungsbericht der Fortsetzung](PHASE_02_FORTSETZUNG.md).

Ausgangsbasis ist der getestete Phase-1-Commit `5d9662f` auf `phase-1`. Der Entwicklungsstand liegt auf `phase-2-full`. Der Zwischenstand umfasst die private Zugangsschicht, ein textbasiertes Bautagebuch, Fotoverwaltung für Admins und Textbeiträge ohne Benutzerkonto. Der Gesamtauftrag bleibt offen. Produktionsanwendung und Produktionsdatenbank wurden in diesem Durchlauf nicht verändert.

## Status aller Module

| Modul | Stand | Implementiert und noch offen |
| --- | --- | --- |
| 01 Bautagebuch | Teilweise | Anlegen, bearbeiten, automatisch speichern, Vorschau, getrennte Veröffentlichung, Rücknahme, Löschen mit Bestätigung. Text-, Überschrift- und Zitatblöcke sind umsortierbar. Timeline, Kalender und Filter für Titel, Datum, Gewerk und Bauphase. Fotos und ein Titelbild lassen sich einem Bautag zuordnen. Offen sind Inline-Medienblöcke, Video, Helfer, Stunden und weitere Modulverknüpfungen. |
| 02 Medien und iCloud | Teilweise | Mehrfachauswahl, Kamera- und Dateieingabe für Admin-Fotos, Direktupload, Fortschritt, Wiederholung während der geöffneten Sitzung, separate WebP-Vorschau, Originaldownload, Aufnahmedatum nach Verfügbarkeit, Datumszuordnungsvorschlag, Bildunterschrift, Sortierung, Galerie und Öffnen der Vorschau in voller Größe. Offen sind Geräteprüfung der iOS-Fotoauswahl, Videos, Zeichnungen, eine echte Archivierung und Bereinigung abgebrochener Uploads. |
| 03 Besucherbeiträge | Teilweise | Textbeiträge ohne Konto, optionaler Name, Bautag oder Datum, Vorschau, Limits, Bestätigung und Medieneingang mit Statusfiltern, Zähler, Bearbeitung, Zuordnung, Freigabe, Ablehnung und Löschung. Name bleibt intern. Foto- und Videoanhänge, Quarantäne und deren Dateiprüfung stehen aus. |
| 04 Private Zugänge und QR | Implementiert | Einladungen für Projekt, einzelnen Bautag oder Beitragsformular. Verwaltung, Kopieren, natives Teilen nach Browserunterstützung, QR-PNG, QR-PDF, Ablauf, Rotation und Widerruf. Prüfung auf echten Geräten sowie mit Vercel und Supabase steht aus. |
| 05 Helfer | Offen | Profile, Kontakte, Arbeitszeiten, Summen, Diagramme, Kennzahlen und Exporte. |
| 06 Budget | Offen | Gewerke, Cent-Beträge, Belege, Zahlungen, Teilzahlungen, Prognose, Übersichten und XLSX. |
| 07 Kontakte | Offen | Firmenkartei, Dokumente, Filter und Verknüpfungen. |
| 08 Besprechungen | Offen | Protokolle, Zeichnungen mit Apple Pencil, Audio, Aufgaben, Fristen und PDF. |
| 09 Bauzeitenplan | Offen | Aufgaben, Abhängigkeiten, Gantt, Kalender, Soll-Ist sowie Pflege neuer Meilensteine. Vorhandene freigegebene Phase-1-Meilensteine sind mit Projektzugang sichtbar. |
| 10 Mängel | Offen | Erfassung, Historie, Fotos, Markierungen, Fristen, Status, PDF. |
| 11 Wetter | Offen | Manuelles Wetter-Textfeld am Bautag vorhanden. Anbieterprüfung, Standortverwaltung, strukturierte Wetterdaten und historische Zuordnung stehen aus. |
| 12 KI | Offen | Server-Schnittstelle, Nutzungslimits, Freigabe, Vorschläge und Transkription. |
| 13 Export und Backup | Offen | QR-PDF und QR-PNG sind vorhanden. Fachliche PDF-, XLSX- und ZIP-Exporte, Backup und Wiederherstellungstest stehen aus. |
| 14 PWA | Offen | Manifest, App-Symbol, Installation und Offline-Hinweise. Der Zwischenstand nutzt keinen Service Worker. |

In der Übersicht erscheinen wirkliche Projektangaben, freigegebene Meilensteine, letzte Bautage, veröffentlichte Fotos und deren Anzahl, sofern verfügbar. Die Adminübersicht zeigt ungeprüfte Textbeiträge und den registrierten Speicherbedarf der Fotos. Budget, Aufgaben, Termine, Mängel und Arbeitsstunden setzen die offenen Fachmodule voraus.

## Dateien und Migrationen

| Bereich | Geänderte Dateien |
| --- | --- |
| Vorgaben und Betrieb | `PROJECT.md`, `CODEX_PHASE_02.md`, `ROADMAP.md`, `DATABASE.md`, `SECURITY.md`, `DESIGN.md`, `CHANGELOG.md`, `README.md`, `AGENTS.md`, dieser Bericht |
| Besucher | `src/app/page.tsx`, `src/app/bautagebuch/`, `src/app/galerie/`, `src/app/beitragen/`, `src/app/einladung/`, `src/app/datenschutz/`, `src/app/api/einladung/`, `src/app/api/medien/`, `src/app/robots.ts` |
| Admin | `src/app/admin/` mit Zugangsverwaltung, Bautagebuch, Medien, Medieneingang, Übersicht und Einstellungen |
| Logik und UI | `src/app/actions/`, `src/lib/`, `src/components/`, `src/app/layout.tsx`, `src/app/globals.css`, `src/proxy.ts`, `next.config.ts` |
| Werkzeuge und Tests | `package.json`, `package-lock.json`, `tests/permissions.test.mjs`, `tests/fixtures/serve.mjs`, `tests/public.spec.ts`, `tests/regression.spec.ts` |

`git diff --name-status origin/phase-1...HEAD` zeigt alle Dateipfade des Entwicklungsstands.

| Migration | Inhalt |
| --- | --- |
| `20261206000100_phase_1.sql` | Vorhandene Phase-1-Projektbasis. Bei leerer Testdatenbank zuerst anwenden. |
| `20261206000200_private_access.sql` | Alte anonyme Projektion sperren. Einladungen, Sitzungen, Schutz und eng begrenzte Besucher-RPCs. |
| `20261206000300_journal.sql` | Bautagsentwürfe, veröffentlichte Fassungen, Einzelzugänge und Versionsschutz. |
| `20261206000400_media.sql` | Fotoregister, getrennte private Buckets, Storage-Regeln und Ausgabe freigegebener Vorschauen. |
| `20261206000500_contributions.sql` | Textbeiträge, projektbezogene Prüfung, Rate Limit und Beenden einer Besuchersitzung. |

## Tests und Sicherheitsprüfung

- `npm ci`, `npm run lint`, `npm run typecheck` und `npm run build` ausgeführt.
- `npm audit --omit=dev` meldete keine bekannten Schwachstellen in den Produktionsabhängigkeiten.
- `npm test` prüft acht Fälle mit den versionierten Migrationen in PostgreSQL über PGlite. Dazu gehören die Sperre des alten RPC, Projektgrenzen, ungültige und widerrufene Zugangsschlüssel, Entwurfsschutz, direkter Zugriff auf Storage-Objekte, Freigaben, Beitragslimits und der Schutz des letzten Admins.
- Alle zwölf Chromium-Tests sind bestanden. Die Suite prüft die Eintrittsrouten mit Axe bei 390, 768, 1024 und 1440 px, Phase-1-Anmeldezustand und Projekteinstellungen, Bautags-CRUD, QR-Exporte, Wiedereinlösen und Widerruf, Textbeiträge und Abmeldung.
- WebKit-Download ist in der Cloud-Umgebung mit HTTP 403 `Domain forbidden` gescheitert. Reale Geräte, Kamera, iCloud-Fotoauswahl, native Teilen-Funktion und das Scannen eines ausgedruckten QR-Codes bleiben offen.
- Der lokale HTTP-Testdienst simuliert Supabase Auth und PostgREST mit Testkonten. Reale Supabase-Integration einschließlich Mail, Storage, signierter URLs und Vercel bleibt gesondert zu prüfen. Für Wiederherstellung gibt es in diesem Stand noch keinen ausgeführten Test. [Sicherheitsmodell](SECURITY.md)

## Speicher, Hosting und Dienste

- Next.js App Router mit Node.js 22.x oder neuer. Vercel und Supabase reichen als Infrastruktur. Der Produktionsstand kann seine vorhandene Vercel-Adresse behalten.
- Maximal 12 MiB je Admin-Foto, 20 Fotos je Browser-Auswahl, erzeugte Vorschau mit höchstens 1800 Pixeln Kantenlänge und 4 MiB Objektlimit. Der registrierte Bedarf setzt sich aus Originalen, reservierten Uploads und Vorschauen zusammen. Prüfe freien Speicher, Transfer und Ausführungszeit im tatsächlich verwendeten Tarif. Der Upload geht direkt zu Supabase. Die serverseitige Bildverarbeitung liest jeweils das Original. Vorschauen werden über die App ausgeliefert.
- HEIC kann vom jeweiligen Browser oder Decoder abweichen. Bei fehlender Web-Vorschau bleibt das geprüfte HEIC-Original privat. Eine JPEG-Kopie lässt sich aus Fotos oder Dateien auswählen. Die iCloud-Fotomediathek wird über die iOS-Auswahl geöffnet. Der Browser erhält nur ausgewählte Dateien. Videos sind noch nicht unterstützt.
- Neuer Mailversand setzt die vorhandene Supabase-Auth-Mailkonfiguration voraus. Für diesen Stand werden weder ein Wetterdienst noch ein KI-Dienst benötigt.

## Isolierte Preview am iPad einrichten

1. Öffne Supabase im Browser und erstelle eine **separate** Testdatenbank in einer EU-Region. Prüfe zuerst, ob der gewählte Tarif und die Projektquote ein zusätzliches kostenloses Projekt erlauben. Verwende ausschließlich erfundene Projektdaten und kontrollierte Testkonten.
2. Öffne im Supabase-Projekt **SQL Editor → New query**. Öffne die unter „Dateien und Migrationen“ genannten Dateien im Entwicklungsbranch auf GitHub und führe sie vollständig in aufsteigender Nummerierung aus. Nutze pro Datei eine neue Abfrage. Kontrolliere nach Migration 004 im Bereich **Storage**, dass beide Buckets privat sind. Für eine bereits mit Phase 1 initialisierte Testdatenbank beginne bei 002.
3. Deaktiviere unter **Authentication** die öffentliche Registrierung. Lege unter **Authentication → Users** ein bestätigtes Test-Admin-Konto an. Kopiere seine UUID und führe den Bootstrap aus der [Einrichtungsanleitung](README.md#supabase-einrichten) aus.
4. Öffne Vercel und verwende für den Branch `phase-2-full` ein getrenntes Preview-Deployment. Ein separates Testprojekt trennt Umgebungsvariablen und Deployments vom Produktionsprojekt. Prüfe vor dem Import die Einstellungen der Git-Integration und die erste Deployment-Zielumgebung. Die Produktionseinstellungen des vorhandenen Projekts bleiben bestehen. Die App verwendet Next.js, das Repository-Hauptverzeichnis und die bestehende Node.js-Vorgabe.
5. Hinterlege die unten aufgeführten Variablen in **Settings → Environment Variables** für den ausgewählten Preview-Branch. Wähle eine dauerhaft gleichbleibende HTTPS-Preview-Origin, beispielsweise den Branch-Alias. Verwende diese Adresse während des gesamten Tests. Die Vercel-Zugangskontrolle für Preview-Deployments kann zusätzlich zum App-Link eine Anmeldung verlangen.
6. Setze in der separaten Supabase-Instanz unter **Authentication → URL Configuration** die Site URL und erlaube genau diese Preview-Origin plus `/auth/confirm`. Passe bei Bedarf die E-Mail-Vorlagen und die Testzustellung nach der [Einrichtungsanleitung](README.md#supabase-einrichten) an. Starte das Preview nach Änderung seiner Variablen neu.
7. Öffne `/login` auf der vorgesehenen Preview-Adresse und arbeite die Abnahmecheckliste ab. Die Prüfung umfasst eine unabhängige Besuchersitzung, z. B. in einem privaten Tab. Teil die Preview-Adresse und ihre Einladungen nur mit den vorgesehenen Testpersonen.

| Variable | Wert aus der Testumgebung |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Projekt-URL der separaten Testinstanz |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable Key oder kompatibler Legacy-Anon-Key dieser Instanz |
| `SUPABASE_SERVICE_ROLE_KEY` | Vertraulicher serverseitiger Schlüssel dieser Instanz für Auth-Einladungen und Visitor-Fotovorschauen |
| `APP_ORIGIN` | Exakte HTTPS-Preview-Origin ohne Pfad oder abschließende Parameter |

## Rückfall

Die Phase-1-Revision `5d9662f` bleibt auf ihrem Branch erhalten. Das Preview kann jederzeit verworfen oder auf einen früheren Build zurückgesetzt werden. Bewahre die Testdatenbank und die privaten Buckets auf, falls Testdaten weiterverwendet werden sollen. Migration 002 sperrt die alte anonyme Phase-1-Projektion. Ein App-Rollback stellt diese Projektion daher nicht wieder her. Eine erneute anonyme Freigabe würde dem Lastenheft widersprechen. Bei einem Fehler in der privaten Zugriffslogik widerrufe betroffene Links und korrigiere die Migration durch eine geprüfte Folgemigration. Sichere Datenbank und Storage getrennt, bevor du Schemaänderungen zurücknimmst.

## iPad-Abnahme

- [ ] Safari im Hoch- und Querformat testen. Bereiche am iPhone und Desktop ebenfalls prüfen.
- [ ] Anmeldung, Navigation in Übersicht und Verwaltung, Tabwechsel, Neuladen und Logout mit demselben Preview-Host testen. Änderungen an Name, Beschreibung, Phase und 0 % Fortschritt dauerhaft speichern.
- [ ] Übersicht, Bautag, Galerie und konkrete Medien-URL im privaten Tab ohne Einladung aufrufen. Erwartet werden Zugangshinweis oder verweigerter Medienzugriff.
- [ ] Projekt-Link und Einzel-Link in separaten Sitzungen einlösen. QR-PNG und QR-PDF in Dateien speichern und einen gedruckten QR-Code mit der iPhone-Kamera scannen. Drehung und Widerruf mit bereits aktivem Tab prüfen. Das native Teilen-Menü auf Safari ausprobieren.
- [ ] Bautag erstellen, Bericht als Entwurf speichern, Block verschieben, Vorschau öffnen, veröffentlichen und einen geänderten Entwurf auf Besucherunsichtbarkeit prüfen. Veröffentlichung zurücknehmen und Löschung bestätigen.
- [ ] Je ein JPEG, PNG, WebP und HEIC aus Fotos oder Dateien wählen. Kamera, Fortschritt, Wiederholung, Reihenfolge, Zuordnung, Bildunterschrift und Titelbild prüfen. GPS-Werte in einer Testdatei verwenden und kontrollieren, dass die WebP-Vorschau sie nicht übernimmt. Original und Vorschau getrennt herunterladen und vergleichen.
- [ ] Upload-only-Link öffnen und eine Nachricht mit freiem Datum senden. Im Medieneingang den Eintrag einem veröffentlichten Bautag zuordnen und ausdrücklich freigeben. Prüfen, dass der Name intern bleibt und der Text erst nach Freigabe sichtbar wird.
- [ ] Im Supabase- und Vercel-Testprojekt Speicher, Transfer und Logs kontrollieren. Anonyme Data-API-Abfragen und Projektgrenzen mit zwei Projekt-Admins aus der isolierten Testmatrix prüfen.
- [ ] Nach Fertigstellung der offenen Module die restlichen fachlichen Tests sowie WebKit, PWA und isolierte Wiederherstellung abnehmen.
