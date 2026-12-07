# Changelog

## In Entwicklung · Version 2.0

- Fortsetzung mit gemeinsam eingereichten Gastfotos, Videos und Texten, privater Quarantäne, Web-Vorschauen, Freigabe und RLS-geschützter Bereinigung.
- Inline-Medienblöcke und nicht destruktive Markierungen für Projektfotos.
- Helfer und Arbeitszeiten, Baukosten mit Teilzahlungen, Kontakte und private Belege.
- Besprechungen, Zeichnungen, Audio, Bauzeitenplan, Meilensteine und Mängelverwaltung.
- Private Wetterdaten, optionaler selbst betriebener KI-Assistent, PDF/XLSX/CSV/ZIP und eine installierbare PWA ohne privaten Offline-Cache.

### Erster Entwicklungszwischenstand

- Private Besucher- und Upload-Zugänge mit verwaltbaren Einladungen, zeitlich begrenzten Sitzungen, Rotation und Widerruf. QR-Code, PNG- und PDF-Export werden lokal erzeugt.
- Projektdaten erscheinen nur mit gültigem Zugriff. Die bisherige anonyme Projektion ist gesperrt.
- Bautage mit versioniertem Texteditor, automatischem Speichern, Vorschau, Timeline, Kalender und getrennter Veröffentlichung.
- Private Foto-Originale, direkte Storage-Uploads, getrennte WebP-Vorschauen und Freigabe je Foto.
- Kontofreie Textbeiträge mit Vorschau und Statusprüfung im Medieneingang.

## 0.1.0 – Phase 1

- Öffentliche Übersicht mit aktuellem Projektstand, manueller Fortschrittsanzeige, Meilensteinen und Leerzuständen für Bautagebuch, Galerie und Kennzahlen.
- Responsive Navigation und deutsches Warm-&-Home-Design mit lokal geladenen Schriften.
- Supabase-Anmeldung, Abmeldung, Einladungs- und Rücksetzlinks, geschützte Projektverwaltung und Projektfreigabe.
- Versionierte PostgreSQL-Migration mit RLS, öffentlicher Projektion und transaktionalem Schutz der letzten bestätigten Admin-Mitgliedschaft.
- Einrichtung für Supabase und Vercel sowie automatisierte Berechtigungs-, Layout- und Zugänglichkeitsprüfungen.

### Korrekturen nach dem Preview-Praxistest

- Der Link „Adminbereich“ führte von öffentlichen Seiten immer nach `/login`. Im Regressionstest blieb das Session-Cookie vorhanden, während die Loginseite trotzdem das Anmeldeformular zeigte. Die Navigation führt direkt nach `/admin`. Die serverseitige Prüfung entscheidet über den Zugriff. Auch ein direkter Login-Aufruf erkennt einen bereits angemeldeten Projektadmin.
- Wenn der Build ohne Supabase erstellt und Supabase erst zur Laufzeit konfiguriert wurde, konnte Next.js die statische Startseite ausliefern oder beim erneuten Rendern am Wechsel von statisch zu dynamisch scheitern. Dieser Fehler war lokal reproduzierbar. Die Supabase-Konfiguration wird serverseitig zur Laufzeit gelesen. Die Übersicht wird bei jedem Aufruf aus der anonymen, ungecachten Projektion gerendert.
- Die frühere Erfolgsmeldung unterschied private Speicherung und öffentliche Freigabe nicht. Das Formular benennt jetzt die vier betroffenen Felder. Die Meldung verwendet den in Supabase gespeicherten Freigabestatus. Eine fehlende oder abgelehnte Aktualisierung meldet einen Fehler auf Deutsch.
- Der Production Build wurde lokal mit drei Chromium-Regressionen geprüft. Der Download des Playwright-WebKit wurde von der Cloud-Netzwerkregel mit HTTP 403 blockiert. Die Wiederholung in Vercel Preview mit echter Supabase-Instanz und auf einem realen iPad steht noch aus. Die konkrete Ursache des Anzeigeproblems in der gemeldeten Preview wurde dort nicht verifiziert.

## Phase 3 · In Entwicklung

- Private Archivwarteschlange, projektspezifische widerrufbare Mac-Zugänge und SwiftUI-Menüleistenclient.
- Archivnachweis per SHA-256, manuelle Cloud-Bestätigung, Wartefrist, kontrollierte Bereinigung und Wiederherstellung.
- Registrierter und reservierter Speicherbedarf, serverseitige Projektgrenzen, konfigurierbare Bildqualität, kleine Vorschauen und Foto-Dublettenprüfung.
- Separater privater, öffentlicher und gemischter Modus mit fassungsbezogenen Bautags- und Medienfreigaben.
- Direkte MP4/MOV-Uploads für Admins, fortsetzbare Uploads größerer Dateien, Video-Vorschauen mit Bytebereich und Videoblöcke im Bautagebuch.
- Nicht destruktive Gastfotomarkierungen, mehrere Aufgabenvorgänger und private Mängel-PDFs mit Vorher-/Nachher-Bildern und importierbare PDF-Planseiten für Besprechungen.
- Prüfsummenmanifest, Online-Medienteile und lokaler ZIP-Zusammenbau mit iCloud-Originalen.
- Diagnose der Phase-3-Navigation und erneute Statusprüfung lokal verifizierter Kopien über den Mac-Client.

## Casa del Holei

- Neuer Name für Web-App, PWA, Sync-Oberfläche und Exporte.
- Mobile Navigation, private Startseite, Bildkacheln und gemeinsame Galerie.
- Medien direkt im Bautagseditor, Titelbild, Reihenfolge und bewusste Freigabe.
- Wiederverwendbarer QR-Zugang und vereinfachte Moderation neuer Besucherbeiträge.
- Additives SQL-Upgrade 026–028 für das vorhandene Projekt.

## Helfertage in Casa del Holei

- Anwesende Helfer direkt im Bautag auswählen. Die Verwaltung zählt je Helfer und Kalenderdatum einen Einsatz, sobald mindestens ein zugeordneter Bautag veröffentlicht ist.
- Chronologische Helferprofile, sortierbare Helferliste und Tagesexporte. Historische Stunden sind separat als CSV, XLSX und PDF exportierbar.
- Eingeladene sehen am Bautag die Namen. Migration 029 sichert alte Buchungen und entzieht dem früheren Besucher-Endpunkt für Stundensummen die Ausführungsberechtigung.

## Kontaktverwaltung

- Mobile Karteikarten, Suche, Filter, separate Lese- und Bearbeitungsansichten und eine chronologische Kontakthistorie.
- Native Dateiauswahl und Wiederverwendung privater Originale. Neues SQL-Upgrade 030 für die vorhandene Supabase-Instanz.
- Einzelne und mehrere Kontakte als PDF-Karteikarten, kompakte PDF-Liste, XLSX mit Filtern und vCard.

## Helferstunden am Bautag

- Optionale ganze Stunden je Anwesenheit, direkt im Bautag. Die Helferkartei und private Exporte zeigen Einsätze, Stunden und Tagessummen. Tagessummen über 24 Stunden werden kenntlich gemacht.
- Migration 031 ergänzt die Stunden an der vorhandenen Helferzuordnung. Historische Minuten bleiben separat exportierbar. Besucher sehen weiterhin ausschließlich die Namen im freigegebenen Bautag.
