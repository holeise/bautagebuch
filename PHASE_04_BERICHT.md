# Casa del Holei · Mobile Aktualisierung

Der [bestehende Entwurfs-PR #3](https://github.com/holeise/bautagebuch/pull/3) enthält die Änderungen auf `phase-3-icloud`. Der Name Casa del Holei erscheint auf der Startseite, bei Einladungen, in Metadaten, im PWA-Manifest, im Sync-Client und in Exporten. Der technische Projektschlüssel `unser-hausbau`, die Medien-IDs, Buckets und der Ordner `Unser Hausbau` innerhalb des iCloud-Archivs bleiben erhalten.

## Bedienung

- Die private Startseite zeigt ohne Einladung nur die Marke und einen neutralen Hinweis. Einladungen öffnen die Fototagebuch-Ansicht. Baufortschritt und Meilensteine bleiben in den Projekteinstellungen.
- Die untere Navigation zeigt auf kleinen Bildschirmen die zum Zugang passenden Ziele. Die Projektverwaltung bündelt häufige Aktionen und stellt die übrigen Funktionen unter „Weitere Verwaltung“ bereit.
- **Verwaltung → Neuer Bautag** bietet Datum, Titel, Tagesbericht und Medien auf einer Seite. Das Datum startet mit dem heutigen Tag in Berlin. Der erste Upload speichert einen privaten Entwurf. Die Fotomediathek, die Kamera und Dateien verwenden denselben Supabase-Upload wie die Medienverwaltung. Die Auswahl kann mit Bildunterschriften, Sortierung und einem Titelbild bearbeitet werden.
- Ein Admin gibt den Bautag und die neu zugeordneten Web-Vorschauen bewusst frei. Ältere private Medien werden dabei nicht pauschal veröffentlicht. Ein entferntes Medium behält sein Original und erscheint ohne Zuordnung in der Admin-Galerie. Eine vorhandene Datei aus einem anderen Bautag lässt sich über die Medienverwaltung neu zuordnen. Mehrfachzuordnung desselben Originals zu verschiedenen Bautagen ist nicht vorgesehen.
- Die Galerie vereint zugeordnete Vorschauen und freigegebene Beiträge in Seiten zu 24 Medien. Bilder werden nach Bedarf geladen. Videos werden erst in der Vollbildansicht geladen. Die Vollbildansicht unterstützt horizontalen Wischwechsel bei Fotos, Pfeiltasten und Schließen mit Rückkehr zum vorherigen Fokus. Originale bleiben im bisherigen Speicher- und iCloud-Prozess.
- **Teilen & Einladen** zeigt den gemeinsamen Link mit speicherbarem und druckbarem QR-Code. Ein Scan öffnet eine anonyme Besuchersitzung. Der Link bleibt bis zur Deaktivierung oder Erneuerung gültig. Besuchersitzungen laufen spätestens nach sieben Tagen ab und lassen sich über den aktuellen Link erneut öffnen. Die nativen Teilziele hängen von Gerät und installierten Apps ab. Individuelle, einzelne Bautags- und Upload-Zugänge bleiben unter „Erweiterte Einladungen“.
- Gemeinsame Besucherbeiträge haben einen Pflichtnamen und Pflichtkommentar. Ein Link vom Bautag übernimmt die Zuordnung, andernfalls wird der neueste veröffentlichte Bautag vorausgewählt. Bei Bedarf ist ein freies Datum möglich. Freigegebene Beiträge zeigen Namen, Kommentar, Datum und freigegebene Vorschauen am Bautag. Die Namen älterer Beiträge bleiben im Adminbereich.

## Dateien und Migrationen

| Bereich | Geänderte Dateien |
| --- | --- |
| Start, Navigation und Galerie | `src/app/{page,layout}.tsx`, `src/app/manifest.ts`, `src/app/globals.css`, `src/app/{galerie,bautagebuch}/`, `src/components/{site-header,casa-gallery,legacy-gallery,journal-content}.tsx`, `src/lib/{visitor,journal,casa-media}.ts` |
| Admin, Upload und Besucher | `src/app/admin/`, `src/app/beitragen/`, `src/app/actions/{journal,media,visitor,contribution}.ts`, `src/components/{journal-editor,photo-uploader,admin-navigation,invitation-form,redeem-invitation,contribution-form}.tsx`, `src/lib/shared-invite.ts` |
| Marke, PWA und Sync | `src/app/{installieren,datenschutz}/`, `public/sw.js`, PDF/XLSX-Exporte, `macos/build-app.sh`, `macos/Sources/HausbauSync/HausbauSync.swift` |
| Datenbank und Tests | `supabase/migrations/20261206002{6,7,8}00_*.sql`, `supabase/upgrade_phase_4.sql`, `src/lib/supabase/types.ts`, `tests/` |

| Migration | Zweck |
| --- | --- |
| 026 | Projektname aktualisieren, gemeinsamer Besucherlink, Widerruf, Pflichtfelder und Freigabe neuer Namensangaben |
| 027 | Autorisierte Galerie- und Kachelprojektionen für Admins, eingeladene und öffentliche Besucher |
| 028 | Wiederholbares Anlegen interner Entwürfe, Medienzuordnung, Titelbild und Freigabe in einer Transaktion |

## Prüfung und Grenzen

- In isoliertem PostgreSQL 17.12 lief das Upgrade von 025 auf 028 als ein SQL-Aufruf mit drei Transaktionen. Der Projektname wurde geändert. Der vorhandene Fortschritt blieb erhalten. Der Datenbankkatalog entsprach der einzeln installierten Migrationsfolge, inklusive der sechs privaten Buckets.
- 23 Datenbank- und Berechtigungstests bestanden. Sie prüfen unter anderem die Projektgrenzen, den Zugriff ohne Sitzung, Upload-only- und Einzeltag-Zugänge, den gemeinsamen Link mit mehreren Sitzungen, die private Staging-Phase sowie Archivberechtigungen. Zwei lokale Tests für die Archivzusammenführung bestanden.
- `npm ci`, ESLint, TypeScript, der lokale Production Build mit Webpack und `npm audit` liefen erfolgreich. Die Prüfung meldete keine Abhängigkeitsschwachstellen.
- Alle 31 Chromium-Tests bestanden. Die neutrale Startseite wurde bei 320, 360, 375, 390, 430, 768, 1024 und 1440 CSS-Pixeln auf horizontalen Überlauf geprüft. Die neuen Abläufe wurden bei 320, 390 und 768 CSS-Pixeln sowie im simulierten Querformat geprüft. Dazu gehörten Mehrfach- und Nachtragsuploads, Titelbild, gemeinsamer Link, Besuchersitzungen, Netzunterbrechung, Namensspeicherung, Freigabe, Galerie-Geste und Erneuerung des Links im selben Tab.
- WebKit war nicht verfügbar. Der Download wurde aus der Cloud-Umgebung blockiert. Native Kamera, Fotomediathek, iCloud-Dateiauswahl, Safari-Tastatur, PWA-Installation und macOS-Synchronisierung wurden nicht auf realen Geräten geprüft. Die Abnahme verwendet den bestehenden Branch und eigene Testdateien.
- Die direkte HTTPS-Verbindung zur bestehenden Vercel-Adresse scheiterte am Netzwerkproxy. Die Vercel Deployment Protection muss deshalb im privaten Browserfenster geprüft werden. Der Anwendungszugang wurde über simulierte HTTPS-Besuchersitzungen getestet.
- Die vorhandenen Dateigrenzen gelten weiter. Admin-Fotos bis 12 MiB, Admin-Videos MP4/MOV bis 48 MiB und unter 90 Sekunden. Gastfotos bis 12 MiB, Gastvideos bis 40 MiB sowie bis zu zehn Dateien und 120 MiB pro Beitrag. Wenn der Server ein HEIC-Original prüfen, aber keine Web-Vorschau erzeugen kann, bleibt es in der Verwaltung verfügbar. Ein kompatibler JPEG-Export ermöglicht dann die Besucheransicht.

## Aktualisierung am iPad

1. Öffne in Supabase das Projekt **Bautagebuch-2** und den **SQL Editor**. Führe einmal die vollständige Datei [upgrade_phase_4.sql](supabase/upgrade_phase_4.sql) aus. Voraussetzung ist der vorhandene Stand 025.
2. Öffne das bestehende Vercel-Preview für `phase-3-icloud`. Prüfe, dass unter **Source** der neue Commit steht. Falls nötig, stelle genau diesen bestehenden Preview-Branch erneut bereit.
3. Öffne die [bestehende Vercel-Preview](https://bautagebuch-git-phase-3-icloud-holeises-projects.vercel.app), melde dich an und erstelle den gemeinsamen Link unter **Teilen & Einladen**.
4. Scanne den QR-Code auf einem zweiten Gerät oder ohne Admin-Sitzung. Teste danach anhand der [Abnahmecheckliste](ACCEPTANCE_CHECKLIST.md).

Die bestehende Adresse und die vorhandenen Variablen werden weiter verwendet. Auf den Stand vor der Aktualisierung lässt sich bei Bedarf durch Auswahl eines früheren Preview-Deployments zurückgehen. Die additiven Tabellenfelder und Funktionen dürfen dabei bestehen bleiben. Der Projektname ist als normale Projekteinstellung editierbar. Ein wiederherzustellendes Datenbank-Backup gehört zunächst auf eine isolierte Umgebung. [DEPLOYMENT.md](DEPLOYMENT.md) · [BACKUP.md](BACKUP.md)
