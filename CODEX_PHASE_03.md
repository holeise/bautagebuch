# Phase 3 · iCloud-Archiv und Online-Veröffentlichung

Basis ist `phase-2-full` bei `eba98e8` mit [Draft-PR #2](https://github.com/holeise/bautagebuch/pull/2). Die zusätzliche Entwicklung liegt in `phase-3-icloud`. Der Masterauftrag aus den Phasen 1 und 2 bleibt maßgeblich. Eine produktive Veröffentlichung, Migration oder ein Merge erfordern separate Freigabe.

| Bereich | Implementierter Stand | Verbleibende Arbeit |
| --- | --- | --- |
| A · Archivierung | Native Auswahldialoge der Website, Foto-/Video-Uploads, serverseitige Prüfung, SHA-256, Mac-Warteschlange, Prüfsummen, lokale Wiederaufnahme, kontrollierte Bereinigung und Wiederherstellung | Mac-App in Xcode kompilieren, reale iCloud-Synchronisierung und Mac-Ausfall prüfen. Besucher können zusätzlich private PDF- und Audiodateien einreichen. Die Format- und Geräteabnahme steht aus. |
| B · Medienanzeige | Private WebP-Vorschauen ohne EXIF, kleine Fotos für Karten, Lazy Loading, paginierte Galerien, serverseitige Speicherreservierungen | Viele Medien mit echten Supabase-Daten prüfen. Foto-Dubletten werden beim Upload erkannt. Automatische Zusammenführung über Medienarten und Gastbeiträge fehlt. |
| C · Veröffentlichung | Privat als Standard, öffentliche und gemischte Betriebsart, separate Freigaben pro Bautagsfassung und Medium, Uploadberechtigung über Einladungen | Späteren Domainwechsel im isolierten Preview mit QR und Rückkehr zur vorherigen Adresse erproben. |
| D · iCloud & Speicher | Status, Größen, bestätigte Originale, Warteschlange, jüngster Mac-Kontakt, Limits, Einmalcodes, Widerruf, Bestätigung, Bereinigung und Wiederherstellung | Status des iCloud-Kontos und tatsächlicher Tarifverbrauch stehen in Apple- bzw. Supabase-Einstellungen. Live-Storage, Kopie zwischen Buckets und Wiederherstellung testen. |
| E · Bauverwaltung und Exporte | Projektvideos und Videoblöcke, fortsetzbare größere Admin-Uploads, Gastfotomarkierungen, mehrere Vorgänger, PDF-Pläne für Besprechungen, Mängel-PDF mit Vorher/Nachher-Bildern, ZIP mit Prüfsummen und Mac-Zusammenbau | Live-Test des fortsetzbaren Uploads, längere Videos und rechenintensive Mac-Vorschauen, robuste HEIC-Konvertierung auf Apple-Geräten sowie Apple-Pencil- und Handballenabnahme. |
| F · Kosten und Sicherheit | Private Buckets, eng gebundene Serverfunktionen, unveränderte Standardprivatsphäre, gesonderter Public-Lesezugang, Begrenzung neuer Uploads und manuelle Originalbereinigung | Isolierte Supabase-Storage-Integration und operative Kostengrenzen vor realem Betrieb prüfen. |
| G · Abnahme | Berechtigungs-, Web-, Export- und Archivprüfungen in der Entwicklungsumgebung | Reale Apple-Geräte, macOS/iCloud Drive, abgesicherte Vorschau und Wiederherstellung über Storage. |
| H · Übergabe | Einrichtungs-, Migrations-, Backup- und Prüfunterlagen | Produktionsfreigabe nach Nutzerabnahme. |

## Verhalten der Archivierung

Das Archiv registriert validierte Projektmedien und Dokumente sowie Gastmedien mit geprüfter Vorschau erst nach Freigabe. Der Mac zieht Arbeit aus der Datenbank, setzt unterbrochene Downloads über einen Bytebereich fort und legt die Originale erst nach Prüfsummenprüfung ab. Bei einem vorhandenen Ziel übernimmt er eine gleichlautende Prüfsumme. Abweichende Dateien werden nicht überschrieben. Nachträgliche Zuordnungsänderungen erscheinen im Bautagebuch und im Zuordnungsmanifest. Bereits vergebene iCloud-Pfade bleiben stabil.

Eine lokal verifizierte Kopie und der optionale macOS-Hinweis zur iCloud-Übertragung werden in der Warteschlange protokolliert. Der Admin bestätigt den Cloudzustand anhand einer separat geladenen Datei. Die Sicherheitsfrist beträgt mindestens sieben Tage, standardmäßig 30 Tage. Sobald sie abgelaufen ist, kann der Admin die Bereinigung pro Original bewusst auslösen. Freigegebene Vorschauen liegen unabhängig in Supabase.

## Arbeitsstand

- [x] Phase-2-Basis und isolierten Arbeitsbranch sichern.
- [x] Warteschlange, Rollen, Zustandswechsel und private Storage-Pfade implementieren.
- [x] macOS-Menüleistenclient und lokale Prüfsummenprüfung entwickeln.
- [x] Speicherreservierungen, Web-Freigaben, Video-Uploads und Archivexport erweitern.
- [x] Weitere Vorgänger und private Mängel-PDFs mit Bildanhängen ergänzen.
- [x] Anleitung für ausgewählte iCloud-Dateien, Backup und Deployment dokumentieren.
- [ ] Geräteabnahme und verifizierte Wiederherstellung in einem isolierten Supabase-Projekt durchführen.
- [x] PDF-Planhintergründe und Wiederaufnahme größerer Admin-Uploads implementieren.
- [ ] Dauerhaft fortsetzbare Browseruploads über Tabwechsel und Wiederanmeldung hinweg sowie größere Videoformate mit Mac-Verarbeitung ergänzen.
