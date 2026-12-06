# Sicherheit · Unser Hausbau 2.0

## Berechtigungen

| Rolle | Zugriff |
| --- | --- |
| Ohne Sitzung | Neutraler Zugangshinweis, Admin-Anmeldung und Datenschutzseite |
| Projekt-Einladung | Freigegebene Projektdaten, Bautage, Fotos und geprüfte Texte; eigene Textbeiträge |
| Einzelner Bautag | Freigegebener Bautag und zugehörige freigegebene Fotos und Texte; eigener Textbeitrag |
| Upload-Einladung | Textbeitrag mit freiem Datum, ohne Leserechte |
| Bestätigter Projektadmin | Projektverwaltung, Einladungen und Originalfotos des eigenen Projekts |

Jede Admin-Abfrage prüft die Supabase-Sitzung und Projektmitgliedschaft. Projektfremde UUIDs gewähren keinen Zugriff. RLS und zusammengesetzte Fremdschlüssel sichern die Projektgrenzen auf Datenbankebene. Supabase erhält keine anonymen Leserechte auf alte Projektdaten. Visitor-RPCs verwenden nur explizite Spalten und einen gültigen Sitzungsschlüssel. Die Projektion von Bautagen enthält weder interne offene Punkte noch nächste Schritte. Veröffentlichungen sind Kopien der geprüften Version. Der Medieneingang liefert Besuchern ausschließlich freigegebene Texte. Namen aus den Namensfeldern bleiben intern.

## Sitzungen und Einladungslinks

- Einladungs- und Sitzungsschlüssel bestehen aus jeweils 32 Zufallsbytes. PostgreSQL speichert SHA-256-Digests.
- Der Einladungslink enthält den Schlüssel im URL-Fragment. Der Browser entfernt das Fragment vor dem Austausch und sendet den Schlüssel im POST-Body an die eigene Origin. Keine externen Skripte und kein Analytics-Instrument für diesen Ablauf. Aktiviere keine Session-Replays oder Protokollierung von Request-Bodies für Einladungen.
- Der sichere HttpOnly-Cookie in HTTPS-Umgebungen ist hostgebunden und verwendet SameSite=Lax. Sitzungen enden spätestens nach sieben Tagen oder bei Ablauf der Einladung. Rotation und Widerruf beenden frühere Sitzungen. Ein aus der Adresszeile entfernter Schlüssel kann aus einer zuvor geteilten Nachricht erneut eingelöst werden, bis der Link endet oder deaktiviert wird.
- `APP_ORIGIN` muss exakt zum aufgerufenen Preview-Host passen. Der Austausch prüft die Request-Origin. Server Actions verwenden Next.js-Originprüfung und serverseitige Rollenprüfung.
- Einlösungen und Textbeiträge unterliegen Limits je Einladung. Anfrageschutz und Telemetrie auf Plattformebene sind für den Produktivbetrieb separat zu prüfen.
- `Cache-Control: private, no-store`, `X-Robots-Tag`, `robots.txt` und `Referrer-Policy: no-referrer` schützen die vorgesehenen Routen. Beim Zurückkehren aus dem Browser-Seitenpuffer wird der Zugriff neu geprüft. Empfänger können sichtbare Inhalte speichern und weitergeben. Bereits geladene Inhalte bleiben im gerade geöffneten Tab bis zur nächsten Abfrage sichtbar.

## Fotos

Originale und Vorschauen liegen in privaten Storage-Buckets. Der Browser lädt Originale direkt mit einem objektgebundenen Storage-Upload-Link hoch. Der Server prüft Dateigröße und decodierbares Bildformat und rendert eine separate WebP-Datei ohne übernommene EXIF-Metadaten. Nicht decodierbare HEIC-Originale können beim erkannten Format privat erhalten bleiben und erhalten keine Besucherfreigabe. Die App reicht für Besucher ausschließlich skalierte WebP-Bilder nach Autorisierung und ohne dauerhaft nutzbare Storage-URL weiter. Der serverseitige Dienstschlüssel signiert zu diesem Zweck nur den berechtigten Vorschaupfad. Seine weitere Verwendung beschränkt sich auf die bestehenden Supabase-Auth-Einladungen. Projektadmins können geprüfte Originale über 30 Sekunden gültige Downloadlinks laden.

Der Produktivbetrieb braucht eine isolierte Prüfung der Storage-Policies, Testdateien mit GPS-Daten und Checks für Größenlimits und unvollständige Uploads. Offene Arbeit umfasst Dateiquarantäne für Gastbeiträge, Video, projektweite Quoten und Bereinigung abgebrochener Uploads.

## Betrieb und Datenschutz

Teile Preview-Links ausschließlich mit Testdaten. Deaktiviere öffentliche Auth-Registrierung. Prüfe Mailzustellung, Admin-Rollen und Widerruf über zwei unabhängige Browserprofile. Ergänze vor produktivem Betrieb die anwendbaren Datenschutzinformationen einschließlich Verantwortlichem, Kontakt, Aufbewahrung, Empfängern und Betroffenenrechten. Dokumentiere Einwilligungen bei personenbezogenen Veröffentlichungen.
