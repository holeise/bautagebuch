# Codex-Auftrag 02 · Unser Hausbau

Ziel ist die vollständig nutzbare private Bautagebuch- und Bauverwaltungsanwendung gemäß [PROJECT.md](PROJECT.md). Technische Basis ist der auf `phase-1` getestete Commit `5d9662f` mit korrigierter Admin-Navigation und Einstellungen. Entwicklung auf `phase-2-full`. `phase-1` bleibt Rückfallstand. Preview ausschließlich mit Testdaten. Merge, Produktionsveröffentlichung, Produktionsmigrationen und kostenpflichtige Dienste erfordern Freigabe.

## Implementierungscheckliste

- [x] A · Ausgangsstand gesichert und alte anonyme Projektion mit versionierter Migration gesperrt.
- [x] B · Private Projekt-, Einzel- und Beitragslinks mit Sitzung, QR-PNG, QR-PDF, Ablauf, Rotation und Widerruf.
- [ ] C · Text- und Inline-Medienblöcke, Timeline, Kalender, zugeordnete Stunden, Originalfotos, Web-Vorschauen und Bildmarkierungen vorhanden. Admin-Videos laufen über Einreichung und Prüfung. Direkte Admin-Videoerfassung, Markierungen auf Gastfotos und iOS-Abnahme stehen aus.
- [ ] D · Kontofreie Foto-, MOV-/MP4- und Textbeiträge mit Systemauswahl, Direktupload, Quarantäne, Typprüfung, Medienvorschau, Prüfung und Löschung. Bereinigung per Admin oder autorisiertem Wartungsaufruf. Echte Supabase-Storage- und Apple-Geräteprüfung ausstehend.
- [x] E · Helfer, Arbeitszeiten, Kontakte, Budget inklusive Teilzahlungen und private Belege mit Auswertungen und Exporten implementiert.
- [ ] F · Besprechungen, Kontakte, Text, Zeichnung mit editierbaren Strichen, Bildhintergründe, Audio, Anhänge, Aufgaben und PDF vorhanden. Apple Pencil und Safari-Aufnahme vor Ort prüfen.
- [ ] G · Bauzeitenplan mit Listen-, Kalender- und Zeitstrahlansicht, Aufgaben, Soll-Ist, einem Vorgänger pro Aufgabe, Meilensteinen und XLSX. Mängel mit Verlauf, Vorher/Nachher und PDF. Mehrfachabhängigkeiten und Einbettung der Mängelfotos in PDF stehen aus.
- [ ] H · Manuelles Wetter, optionaler kostenloser Open-Meteo-Abruf und optionaler selbst betriebener KI-Dienst mit Vorschlägen und Transkription. Reale Providerprüfung ausstehend.
- [ ] I · PDF, XLSX, CSV, gestreamtes ZIP und teilweiser Archivdownload, Installationsmanifest und Offline-Hinweis. Supabase-Wiederherstellung und Safari-Installation ausstehend.
- [ ] J · PostgreSQL-, Chromium-, Lint-, Typ- und Build-Prüfungen lokal. WebKit-Download blockiert. Isolierte Preview-Abnahme und reale Geräte bleiben offen.

Nach jedem größeren Arbeitsschritt Tests und eigenständiger Git-Commit. Offene Arbeit bleibt in der Checkliste und im Abschlussbericht sichtbar. Reale Geräte, Mailzustellung, Storage und Wiederherstellung getrennt von lokalen Tests ausweisen.

## Abnahme und Lieferumfang

Privatzugriff für direkte URLs, Data API, Medien, Sitzungen und Exporte nach Rolle und Projekt testen. Anonyme Erstanfragen, abgelaufene und widerrufene Einladungen, QR-Einstieg, echte Admin-Anmeldung, Navigation, Logout und gespeicherte Einstellungen prüfen. Getrennte Datenbankprojekte mit synthetischen Konten nutzen. Fachliche Tests decken CRUD, Upload-/Freigabefluss, fehlerfreie Stunden-/Budgetberechnung, Teilzahlungen, Verknüpfungen, Exportdateien und PWA ab. ESLint, TypeScript, PostgreSQL-Tests, Production Build, Chromium und nach Möglichkeit WebKit ausführen. iPhone, iPad und Desktop in Hoch- und Querformat testen. Die Preview-Einrichtung, Migrationen, Umgebungsvariablen, Rückfalloptionen und iPad-Abnahme im Review dokumentieren.

[Aktueller Entwicklungsbericht und iPad-Abnahme](PHASE_02_FORTSETZUNG.md) · [Sicherheit](SECURITY.md)
