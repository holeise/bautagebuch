# Roadmap

[Lastenheft 2.0](PROJECT.md) · [Implementierungscheckliste](CODEX_PHASE_02.md)

| Abschnitt | Arbeit |
| --- | --- |
| A | Getesteter Ausgangsstand, Dokumentation, Datenbank- und Zugriffsschutz |
| B | Gästeeinladungen, QR-Codes, private Sitzungen und Widerruf |
| C | Bautage, Editor, Medien und Apple-Fotoauswahl |
| D | Besucherbeiträge, Quarantäne und Medieneingang |
| E | Helfer, Budget und Kontakte |
| F | Besprechungen, Zeichenfläche und Audio |
| G | Bauzeitenplan und Mängel |
| H | Wetter und optionale KI |
| I | Export, Backup, Archiv und PWA |
| J | Sicherheit, Bedienbarkeit, Tests und Dokumentation |


Der Fortsetzungsstand liefert Funktionen in sämtlichen Modulen. Der [Entwicklungsbericht](PHASE_02_FORTSETZUNG.md) hält fachliche Restarbeiten und noch nicht ausgeführte Abnahmen fest. Die [Implementierungscheckliste](CODEX_PHASE_02.md) trennt diese Punkte von den vorhandenen Funktionen.

## Phase 3 · iCloud und Veröffentlichungsvorbereitung

1. **Archiv vor Datenablage.** Validierte Originale mit Projektbezug erfassen. Mac-Client verbinden, Wiederaufnahme und Prüfsummen unterstützen. Online-Originale erst nach ausdrücklicher Cloud-Bestätigung und Wartefrist bereinigen.
2. **Web-Vorschauen und Uploadgrenzen.** Vorschauen online ausliefern, Projektbudgets und Bildqualität anwenden und Video-Uploads für Admins anbieten.
3. **Öffentliche Freigaben.** Private Standardeinstellung erhalten. Öffentliche Übersicht und ausgewählte Fassungen und Medien gezielt öffnen. Einladungen und Originale weiterhin getrennt absichern.
4. **Bauverwaltung und Backup.** Abhängigkeiten über mehrere Vorgänger, Vorher-Nachher-Fotos in Mängel-PDFs und geprüften ZIP-Zusammenbau ergänzen.
5. **Ausstehende Entwicklung und Abnahme.** Reale Apple-Geräte, macOS-Build, iCloud, Supabase-Storage und einen Preview-Domainwechsel prüfen. Fortsetzbare Uploads mit echtem Supabase Storage, PDF-Planhintergründe mit Safari und das Layout der Aufgabenansichten auf Geräten prüfen. Größere und längere Medien für die spätere Mac-Verarbeitung einplanen. [Phasencheckliste](CODEX_PHASE_03.md) · [Geräteabnahme](ACCEPTANCE_CHECKLIST.md)

## Casa del Holei · Mobile Aktualisierung

Die Aktualisierung bündelt Einstieg, Medien und Besucherbeiträge für die Baustelle im bestehenden Branch `phase-3-icloud`. Der Stand und die Abnahme sind im [Entwicklungsbericht](PHASE_04_BERICHT.md) dokumentiert.
