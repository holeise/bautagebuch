# Sicherheit · Unser Hausbau 2.0

## Berechtigungen

| Rolle | Zugriff |
| --- | --- |
| Ohne Sitzung | Neutraler Zugangshinweis, Admin-Anmeldung und Datenschutzseite |
| Projekt-Einladung | Freigegebene Projektdaten, Bautage, Fotos und geprüfte Texte; eigene Text-, Foto- und Videobeiträge |
| Einzelner Bautag | Freigegebener Bautag und zugehörige freigegebene Fotos und Texte; eigene Text-, Foto- und Videobeiträge |
| Upload-Einladung | Beitrag mit freiem Datum, ohne Leserechte |
| Bestätigter Projektadmin | Projektverwaltung, Einladungen und Originalfotos des eigenen Projekts |

Jede Admin-Abfrage prüft die Supabase-Sitzung und Projektmitgliedschaft. Projektfremde UUIDs gewähren keinen Zugriff. RLS und zusammengesetzte Fremdschlüssel sichern die Projektgrenzen auf Datenbankebene. Supabase erhält keine anonymen Leserechte auf alte Projektdaten. Visitor-RPCs verwenden nur explizite Spalten und einen gültigen Sitzungsschlüssel. Die Projektion von Bautagen enthält weder interne offene Punkte noch nächste Schritte. Veröffentlichungen sind Kopien der geprüften Version. Der Medieneingang liefert Besuchern ausschließlich freigegebene Texte und geprüfte Web-Vorschauen. Namen aus den Namensfeldern bleiben intern.

## Sitzungen und Einladungslinks

- Einladungs- und Sitzungsschlüssel bestehen aus jeweils 32 Zufallsbytes. PostgreSQL speichert SHA-256-Digests.
- Der Einladungslink enthält den Schlüssel im URL-Fragment. Der Browser entfernt das Fragment vor dem Austausch und sendet den Schlüssel im POST-Body an die eigene Origin. Keine externen Skripte und kein Analytics-Instrument für diesen Ablauf. Aktiviere keine Session-Replays oder Protokollierung von Request-Bodies für Einladungen.
- Der sichere HttpOnly-Cookie in HTTPS-Umgebungen ist hostgebunden und verwendet SameSite=Lax. Sitzungen enden spätestens nach sieben Tagen oder bei Ablauf der Einladung. Rotation und Widerruf beenden frühere Sitzungen. Ein aus der Adresszeile entfernter Schlüssel kann aus einer zuvor geteilten Nachricht erneut eingelöst werden, bis der Link endet oder deaktiviert wird.
- `APP_ORIGIN` muss exakt zum aufgerufenen Preview-Host passen. Der Austausch prüft die Request-Origin. Server Actions verwenden Next.js-Originprüfung und serverseitige Rollenprüfung.
- Einlösungen und Textbeiträge unterliegen Limits je Einladung. Anfrageschutz und Telemetrie auf Plattformebene sind für den Produktivbetrieb separat zu prüfen.
- `Cache-Control: private, no-store`, `X-Robots-Tag`, `robots.txt` und `Referrer-Policy: no-referrer` schützen die vorgesehenen Routen. Beim Zurückkehren aus dem Browser-Seitenpuffer wird der Zugriff neu geprüft. Empfänger können sichtbare Inhalte speichern und weitergeben. Bereits geladene Inhalte bleiben im gerade geöffneten Tab bis zur nächsten Abfrage sichtbar.

## Fotos

Originale und Vorschauen liegen in privaten Storage-Buckets. Der Browser lädt Originale direkt mit einem objektgebundenen Storage-Upload-Link hoch. Der Server prüft Dateigröße und decodierbares Bildformat und rendert eine separate WebP-Datei ohne übernommene EXIF-Metadaten. Nicht decodierbare HEIC-Originale können beim erkannten Format privat erhalten bleiben und erhalten keine Besucherfreigabe. Die App reicht für Besucher ausschließlich skalierte WebP-Bilder nach Autorisierung und ohne dauerhaft nutzbare Storage-URL weiter. Der serverseitige Dienstschlüssel wird nach Autorisierung für objektgebundene Fotovorschauen, eng begrenzte Gastmedienoperationen und Auth-Einladungen verwendet. Projektadmins können geprüfte Originale über 30 Sekunden gültige Downloadlinks laden.

Der Produktivbetrieb braucht eine isolierte Prüfung der Storage-Policies, Testdateien mit GPS-Daten und Checks für Größenlimits und unvollständige Uploads. Die technischen Grenzen der implementierten Quarantäne und Aufbereitung stehen im folgenden Abschnitt.

## Betrieb und Datenschutz

Teile Preview-Links ausschließlich mit Testdaten. Deaktiviere öffentliche Auth-Registrierung. Prüfe Mailzustellung, Admin-Rollen und Widerruf über zwei unabhängige Browserprofile. Ergänze vor produktivem Betrieb die anwendbaren Datenschutzinformationen einschließlich Verantwortlichem, Kontakt, Aufbewahrung, Empfängern und Betroffenenrechten. Dokumentiere Einwilligungen bei personenbezogenen Veröffentlichungen.

## Fortsetzung · Quarantäne und Verwaltung

Gastreservierungen sind an Einladung, Besuchersitzung und Beitrags-ID gebunden. Neue signierte PUT-Berechtigungen können nur in den ersten 45 Minuten einer Reservierung ausgestellt werden. Supabase lässt bereits ausgestellte Upload-Berechtigungen bis zu deren Ablauf gelten. Der Widerruf sperrt neue Berechtigungen, Verarbeitung, Einreichung und Besucherausgabe sofort für Folgeanfragen. Ein verspäteter Upload kann höchstens im privaten Quarantäneobjekt landen. Die Bereinigung beginnt frühestens vier Stunden nach Reservierung, um laufende bzw. noch signierte PUTs auslaufen zu lassen.

Der Storage-Bucket akzeptiert Dateien bis 40 MiB. Fotos werden bei 12 MiB, Videos bei 40 MiB begrenzt. Je Beitrag gelten zehn Dateien und 120 MiB erklärtes Gesamtvolumen. Je Einladung sind 40 Reservierungen in 24 Stunden und zwölf Einreichungen pro Stunde möglich. Offene Reservierungen werden beim 600-MiB-Kontingent der Gastmedien mit dem maximalen Objektvolumen gerechnet. Zuordnungen, Typ, Bytezahl, Vorschauerzeugung und Adminfreigabe werden getrennt geprüft. Der Wartungsprozess entfernt abgelaufene Dateien ohne Beitrag mit einer zeitbegrenzten Datenbanksperre.

Videos werden als MP4 mit maximal 60 Sekunden Vorschau, ohne übernommene Quellmetadaten und ohne Daten-/Untertitelspuren ausgegeben. Die Videoverarbeitung begrenzt Dauer, Auflösung, Ausgabegröße und erlaubte Eingabeprotokolle. Gepflegte FFmpeg-Versionen und die Funktion auf dem gewählten Host gehören zur Betriebsabnahme. Keiner der Besucherpfade liefert Originaldateien. Einzelzugänge können nur dem jeweiligen Bautag und dessen freigegebenen Medien folgen. Upload-only kann Beiträge einreichen und erhält keine Leserechte.

Helferprofile und Arbeitsbuchungen, Kontakte, Budget, Besprechungen, Aufgaben, Mängel, Wetterstandort und Exportdaten sind auf Projektadmins beschränkt. Besuchern werden ausschließlich freiwillig freigegebene aggregierte Stunden und Meilensteine projiziert. Der Export filtert Einladungs- und Sitzungsgeheimnisse aus. Ein SQL-Betriebsbackup kann dagegen vertrauliche Auth- und Konfigurationsdaten enthalten und muss entsprechend geschützt werden. Die PWA speichert keine private Antwort über die Cache API.

Die optionale KI benötigt einen ausdrücklich aktivierten, selbst betriebenen Anbieter und eine Bestätigung bei jeder Übermittlung. In der Datenbank werden nur Zeitstempel zur Kontingentierung gespeichert. Ergebnisse sind editierbare Entwürfe. Der Projektstandort bleibt privat. Bei bestätigtem Wetterabruf werden nur das Datum und gerundete Koordinaten an Open-Meteo weitergegeben.
