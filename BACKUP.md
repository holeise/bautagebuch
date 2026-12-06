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
