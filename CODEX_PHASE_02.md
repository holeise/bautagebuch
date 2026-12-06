# Codex-Auftrag 02 · Unser Hausbau

Ziel ist die vollständig nutzbare private Bautagebuch- und Bauverwaltungsanwendung gemäß [PROJECT.md](PROJECT.md). Technische Basis ist der auf `phase-1` getestete Commit `5d9662f` mit korrigierter Admin-Navigation und Einstellungen. Entwicklung auf `phase-2-full`. `phase-1` bleibt Rückfallstand. Preview ausschließlich mit Testdaten. Merge, Produktionsveröffentlichung, Produktionsmigrationen und kostenpflichtige Dienste erfordern Freigabe.

## Implementierungscheckliste

- [x] A · Phase 1 gesichert, Anforderungen dokumentiert, alte anonyme Projektion mit versionierter Migration gesperrt.
- [x] B · Private Sitzungen, Projekt-, Einzel- und Beitragslinks, Verwaltung, Rotation, Widerruf, QR-PNG und QR-PDF implementiert. Geräte- und Storage-Abnahme folgt in J.
- [ ] C · Bautage, Textblock-Editor, getrennte Veröffentlichung, Timeline, Kalender und Fotoverwaltung implementiert. Offen sind Helferbezüge, Video, Medienblöcke, Bildmarkierungen, Speicherbereinigung und iPad-Integrationstest.
- [ ] D · Textbeiträge mit Datum oder Bautag, Vorschau, Limits, Prüfung, Zuordnung und Freigabe implementiert. Offen sind Gast-Fotos/Videos, private Quarantäne und deren Freigabe.
- [ ] E · Helfer und Arbeitszeiten, Kontakte, Budget und Belege.
- [ ] F · Besprechungen, Stifteingabe, Audio und Protokolle.
- [ ] G · Bauzeitenplan und Mängel.
- [ ] H · Wetter und optionale KI.
- [ ] I · PDF, XLSX, ZIP, Wiederherstellung und PWA.
- [ ] J · Sicherheits-, Integrations-, Browser- und Gerätematrix, Dokumentation und Pull Request.

Nach jedem größeren Arbeitsschritt Tests und eigenständiger Git-Commit. Offene Arbeit bleibt in der Checkliste und im Abschlussbericht sichtbar. Reale Geräte, Mailzustellung, Storage und Wiederherstellung getrennt von lokalen Tests ausweisen.

## Abnahme und Lieferumfang

Privatzugriff für direkte URLs, Data API, Medien, Sitzungen und Exporte nach Rolle und Projekt testen. Anonyme Erstanfragen, abgelaufene und widerrufene Einladungen, QR-Einstieg, echte Admin-Anmeldung, Navigation, Logout und gespeicherte Einstellungen prüfen. Getrennte Datenbankprojekte mit synthetischen Konten nutzen. Fachliche Tests decken CRUD, Upload-/Freigabefluss, fehlerfreie Stunden-/Budgetberechnung, Teilzahlungen, Verknüpfungen, Exportdateien und PWA ab. ESLint, TypeScript, PostgreSQL-Tests, Production Build, Chromium und nach Möglichkeit WebKit ausführen. iPhone, iPad und Desktop in Hoch- und Querformat testen. Die Preview-Einrichtung, Migrationen, Umgebungsvariablen, Rückfalloptionen und iPad-Abnahme im Review dokumentieren.

[Zwischenbericht und iPad-Abnahme](PHASE_02_BERICHT.md) · [Sicherheit](SECURITY.md)
