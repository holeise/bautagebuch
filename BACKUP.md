# Backup und Wiederherstellung

## Privates Archiv unabhängig vom Hosting

1. Melde dich auf der Projektadresse als Admin an und öffne **Export und Backup**.
2. Lade das Projektarchiv. Auf iPad oder iPhone in Safari „In Dateien sichern“ auswählen und bei Bedarf einen privaten Ordner in iCloud Drive verwenden.
3. Ist der Download für die Vercel-Laufzeit zu groß, lade zuerst **Metadaten und Zuordnungsmanifest** und dann die nummerierten Medienteile. Entpacke alle Teile in denselben Ordner. Bewahre die relative Ordnerstruktur der Dateien auf. Verwende eine Exportserie ohne parallele Änderungen, da Teilarchive aus dem jeweils aktuellen Bestand erzeugt werden.
4. Öffne lokal `bautagebuch.html` und die XLSX-Datei. Kontrolliere die Originalmedien und die Pfade in `manifest.json`. Die HTML-Version benötigt keine Anmeldung, weil sie als private lokale Sicherung gedacht ist.
5. Lege regelmäßige Sicherungstermine fest und verschlüssele bzw. beschränke den Speicherort. Ein Archiv enthält auch unveröffentlichte Bautage, Projektverwaltung, Medien und Audio.

Das App-Archiv enthält die registrierten, geprüften Dateien sowie strukturierte Projektdaten. Auth, aktive Einladungen und angefangene Quarantäne-Uploads gehören zum getrennten Betriebsbackup. Eine fehlende erwartete Storage-Datei beendet den ZIP-Stream mit Fehler. Ein abgebrochener Download muss erneut begonnen oder in Teile aufgeteilt werden.

## Betriebsbackup für Supabase

1. Verwende einen getrennten privaten Backup-Ordner auf einem Mac oder PC. Ermittle die Quellverbindung über **Supabase → Connect**. Bewahre die Verbindungsdaten außerhalb des Repositorys auf.
2. Sichere Rollen, Schema und Daten mit der Supabase CLI nach der offiziellen Anleitung. Sichere bei Bedarf Auth-Einstellungen, Redirect-URLs, SMTP-Konfiguration, Namensliste der Buckets und Storage-Policies zusätzlich getrennt. Bestehende Datenbankbackups enthalten keine Dateiobjekte. [Supabase CLI Backup und Restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
3. Lade aus `house-originals`, `house-previews`, `house-guest-originals`, `house-guest-previews` und `house-documents` die gewünschten Dateien getrennt herunter. Bewahre Bucket-Namen, Dateipfade und MIME-Typen auf. Das Archivmanifest dokumentiert die Pfade registrierter Dateien. Für einen vollständigen Betriebsbestand gleiche zusätzlich die Storage-Liste ab. Storage-Dateien werden über Storage/API oder S3-kompatible Tools kopiert, die Objektinhalte entstehen nicht durch Datenbank-Restore.

## Wiederherstellungstest ausschließlich isoliert

1. Erstelle ein neues leeres Testprojekt in Supabase und eine getrennte Vercel-Preview. Prüfe davon getrennt Projekt-ID und Branch. Verwende nur ein synthetisches Quellprojekt und einen dafür erstellten Dump.
2. Stelle Rollen, Schema und Daten nach der CLI-Anleitung in der **isolierten Zielinstanz** wieder her. Notiere den zugehörigen Git-Commit und die Migrationsnummer. Denselben Tabellenaufbau nicht zusätzlich per SQL Editor anlegen, wenn er bereits im Restore enthalten ist.
3. Kopiere Storage-Dateien in gleichnamige private Buckets mit ihren ursprünglichen Pfaden. Verifiziere die Zuordnung zur Datenbank und führe einen Größen- oder Hashvergleich stichprobenartig durch. Verwende frische Test-Admin-Zugänge und separate Preview-Umgebungsvariablen.
4. Prüfe die rekonstruierte App mit gespeicherten Testtagen, Textbeiträgen, Bildern, Video, Audio, Kontakten, Helferstunden und Teilzahlungen. Prüfe Rollen und direkte Medien-URLs erneut. Verwende für die isolierte Vorschau neue Besucherlinks. Prüfe anschließend PDF/XLSX/ZIP erneut.
5. Protokolliere Commit, Migrationsstand, Zeitpunkt, Dateianzahl, Stichproben und Ergebnis je Ort. Wiederhole die Prüfung bei einer Änderung des Backupverfahrens.

Das lokale Testsystem überprüft Integrität und Dateizuordnung des generierten ZIP-Exports. Eine vollständige Supabase-Wiederherstellung einschließlich Auth und Storage ist separat auszuführen.

## Phase 3 · Vollständiges Projektarchiv mit iCloud-Originalen

1. Lade unter **Admin → Export und Backup** zunächst **Metadaten und Zuordnungsmanifest** herunter. Dieses ZIP ist Teil 0. Es enthält HTML, XLSX und JSON, während die Medien in separaten Teilen oder in iCloud liegen.
2. Lade für die im Manifest aufgeführten Nummern die Medien herunter. Bei Teilen mit Archivoriginalen nutze **Nur online verfügbare Dateien dieses Teils herunterladen**. Die Online-Dateien sind im jeweiligen Manifest mit SHA-256 und `included: true` verzeichnet. Verwende Exporte desselben Projektstands.
3. Lade im Finder die benötigten iCloud-Originale vollständig. Verwende im folgenden Terminalbefehl als iCloud-Pfad den Ordner, der den Unterordner **Unser Hausbau** enthält. Wähle als Ausgabe einen Ordner auf der lokalen Mac-Festplatte mit hinreichend freiem Platz.

   ```sh
   python3 macos/assemble-archive.py \
     --metadaten "$PWD/hausbau-archiv-teil-0.zip" \
     --teile "$PWD"/hausbau-archiv-teil-*-online.zip \
     --icloud-ordner "/Pfad/zum/ausgewählten/iCloud-Ordner" \
     --ausgabe "$PWD/hausbau-geprueft.zip"
   ```

4. Bei einem Fehler veröffentlicht das Werkzeug keine ZIP-Zieldatei. Prüfe die gemeldete Datei, ergänze fehlende Teile oder lade das betroffene Original erneut aus iCloud. Das Werkzeug prüft alle Dateigrößen und Prüfsummen, verweigert widersprüchliche Teile und behält vorhandene Zieldateien unverändert.
5. Entpacke die fertige Datei lokal, öffne `bautagebuch.html` sowie die XLSX-Datei und prüfe eine Stichprobe der in `manifest.json` aufgeführten Pfade. Auf einer externen Festplatte kannst du anschließend eine zusätzliche Kopie ablegen. Kopiere das fertig geprüfte ZIP optional in `Projektarchive` im iCloud-Ordner.
6. Alternativ kannst du die benötigten Originale einzeln unter **Admin → iCloud & Speicher** online wiederherstellen und danach den vollständigen Web-Download anstoßen. Der Web-Export meldet fehlende Originale für Voll- und reguläre Teilarchive mit HTTP 409. Große ZIPs können bei der Vercel-Laufzeitgrenze abbrechen. Lade dann die Teile separat.

Das portable Projektarchiv ergänzt Postgres-, Auth- und Storage-Backups. Sichere ein DB-Schema mit Daten, Auth-Bestand nach dem bestehenden Supabase-Verfahren und private Storage-Objekte getrennt. Teste eine Rückspielung mit künstlichen Benutzern in einer neuen Supabase-Umgebung. Vergleiche Projekt-UUIDs, Admin-Login, öffentliche Freigaben, Archivwarteschlange und Storage-Prüfsummen. Eine Anlage in iCloud Drive ist erst nach verifiziertem Download eines unabhängigen Geräts oder von iCloud.com bestätigt. Ein Wiederherstellungstest auf einer echten isolierten Supabase-Instanz steht noch aus.
