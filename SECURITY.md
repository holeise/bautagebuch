# Sicherheit · Casa del Holei 2.0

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

Originale und Vorschauen liegen in privaten Storage-Buckets. Der Browser lädt Originale direkt mit einem objektgebundenen Storage-Upload-Link hoch. Der Server prüft Dateigröße und decodierbares Bildformat und rendert eine separate WebP-Datei ohne übernommene EXIF-Metadaten. Nicht decodierbare HEIC-Originale können beim erkannten Format privat erhalten bleiben und erhalten keine Besucherfreigabe. Die App reicht für Besucher autorisierte und getrennt erzeugte WebP-Bilder und MP4-Vorschauen ohne dauerhaft nutzbare Storage-URL weiter. Der serverseitige Dienstschlüssel wird nach Autorisierung für Auth-Einladungen und eng begrenzte Medien- und Archivoperationen verwendet. Projektadmins können geprüfte Online-Originale über 30 Sekunden gültige Downloadlinks laden.

Der Produktivbetrieb braucht eine isolierte Prüfung der Storage-Policies, Testdateien mit GPS-Daten und Checks für Größenlimits und unvollständige Uploads. Die technischen Grenzen der implementierten Quarantäne und Aufbereitung stehen im folgenden Abschnitt.

## Betrieb und Datenschutz

Teile Preview-Links ausschließlich mit Testdaten. Deaktiviere öffentliche Auth-Registrierung. Prüfe Mailzustellung, Admin-Rollen und Widerruf über zwei unabhängige Browserprofile. Ergänze vor produktivem Betrieb die anwendbaren Datenschutzinformationen einschließlich Verantwortlichem, Kontakt, Aufbewahrung, Empfängern und Betroffenenrechten. Dokumentiere Einwilligungen bei personenbezogenen Veröffentlichungen.

## Fortsetzung · Quarantäne und Verwaltung

Gastreservierungen sind an Einladung, Besuchersitzung und Beitrags-ID gebunden. Neue signierte PUT-Berechtigungen können nur in den ersten 45 Minuten einer Reservierung ausgestellt werden. Supabase lässt bereits ausgestellte Upload-Berechtigungen bis zu deren Ablauf gelten. Der Widerruf sperrt neue Berechtigungen, Verarbeitung, Einreichung und Besucherausgabe sofort für Folgeanfragen. Ein verspäteter Upload kann höchstens im privaten Quarantäneobjekt landen. Die Bereinigung beginnt frühestens vier Stunden nach Reservierung, um laufende bzw. noch signierte PUTs auslaufen zu lassen.

Der Storage-Bucket akzeptiert Dateien bis 40 MiB. Fotos werden bei 12 MiB, Videos bei 40 MiB begrenzt. Je Beitrag gelten zehn Dateien und 120 MiB erklärtes Gesamtvolumen. Je Einladung sind 40 Reservierungen in 24 Stunden und zwölf Einreichungen pro Stunde möglich. Offene Reservierungen werden beim 600-MiB-Kontingent der Gastmedien mit dem maximalen Objektvolumen gerechnet. Zuordnungen, Typ, Bytezahl, Vorschauerzeugung und Adminfreigabe werden getrennt geprüft. Der Wartungsprozess entfernt abgelaufene Dateien ohne Beitrag mit einer zeitbegrenzten Datenbanksperre.

Videos werden als MP4 mit maximal 60 Sekunden Vorschau, ohne übernommene Quellmetadaten und ohne Daten-/Untertitelspuren ausgegeben. Die Videoverarbeitung begrenzt Dauer, Auflösung, Ausgabegröße und erlaubte Eingabeprotokolle. Gepflegte FFmpeg-Versionen und die Funktion auf dem gewählten Host gehören zur Betriebsabnahme. Keiner der Besucherpfade liefert Originaldateien. Einzelzugänge können nur dem jeweiligen Bautag und dessen freigegebenen Medien folgen. Upload-only kann Beiträge einreichen und erhält keine Leserechte.

Helferprofile und Arbeitsbuchungen, Kontakte, Budget, Besprechungen, Aufgaben, Mängel, Wetterstandort und Exportdaten sind auf Projektadmins beschränkt. Besuchern werden ausschließlich freiwillig freigegebene aggregierte Stunden und Meilensteine projiziert. Der Export filtert Einladungs- und Sitzungsgeheimnisse aus. Ein SQL-Betriebsbackup kann dagegen vertrauliche Auth- und Konfigurationsdaten enthalten und muss entsprechend geschützt werden. Die PWA speichert keine private Antwort über die Cache API.

Die optionale KI benötigt einen ausdrücklich aktivierten, selbst betriebenen Anbieter und eine Bestätigung bei jeder Übermittlung. In der Datenbank werden nur Zeitstempel zur Kontingentierung gespeichert. Ergebnisse sind editierbare Entwürfe. Der Projektstandort bleibt privat. Bei bestätigtem Wetterabruf werden nur das Datum und gerundete Koordinaten an Open-Meteo weitergegeben.

## Phase 3 · Archivclient und öffentliche Inhalte

- Ein Mac erhält einen projektspezifischen Zufallscode im Schlüsselbund. In PostgreSQL bleibt ausschließlich der SHA-256-Digest. Der verwendete Code gehört weder in Logs noch in Speicherpfade oder Query-Parameter. Der Mac erhält genau einen leased Auftrag mit kurzlebiger URL zu einem zugelassenen Original. Neue Anforderungen und Auftragsergebnisse prüfen den Widerruf in PostgreSQL. Schon ausgegebene Storage-Links können für maximal 90 Sekunden gültig bleiben.
- Ein Client darf Originale weder aus Storage löschen noch Datenbanktabellen direkt lesen. Er kann den macOS-Status eigener, bereits lokal verifizierter Dateien aktualisieren. Dieser Hinweis verändert die Archiv- und Speicherfreigabe nicht. Der Prüfwert stammt serverseitig aus dem validierten Original. Die Archivbestätigung bleibt eine Adminentscheidung mit SHA-256 und Sichtprüfung einer separaten iCloud-Kopie. Die Wartefrist und eine zweite Adminaktion schützen die Bereinigung. Wiederherstellung setzt Dateigröße, Format, Prüfsummen der Zwischenkopie und Rückleseprüfung im Zielbucket voraus.
- Öffentliche Freigaben werden separat zu Besucherberechtigungen gespeichert und bei jeder relevanten Abfrage geprüft. Eine erneute Bautagsveröffentlichung verliert die bisherige öffentliche Freigabe. Entwürfe, eingeladene-only Inhalte, Originaldateien und Verwaltungsdaten bleiben außerhalb der öffentlichen Projektion. Gasttext und Gastmarkierungen werden über die Einladungsberechtigung angezeigt. Öffentliche Vorschau-URLs enthalten nur Medien-UUIDs und liefern keine Storage-Signaturen an den Browser.
- Beim Wechsel zu Privat widerruft die Web-App alle öffentlichen Freigaben. HTTP-Antworten bleiben `no-store`, und Robots-Hinweise bleiben auch im öffentlichen Modus restriktiv. Externe Kopien können nach einem Widerruf weiterbestehen. Prüfe Inhalte vor Freigabe auf personenbezogene Daten.
- Uploadreservierungen, serverseitige MIME-Prüfung, Datentypgrenzen und die Moderation von Gastdateien bestehen unabhängig von der Vercel Deployment Protection. Die App hat eine zusätzliche Budgetgrenze pro Projekt. Containerprüfung ersetzt keine Virenprüfung.

Die operative Abnahme prüft RLS, Storage-Policies, Auth-Cookies, Redirects, reale iCloud-Kopie und fehlerhafte Archive in einer separaten Testinstanz. [ACCEPTANCE_CHECKLIST.md](ACCEPTANCE_CHECKLIST.md)

## Gemeinsamer Besucherlink

Die Datenbank speichert den Token-Hash und einen zufälligen projektspezifischen Ableitungswert. Die Anwendung leitet den erneut anzeigbaren Token serverseitig mit HMAC-SHA-256 aus dem vorhandenen Service-Role-Schlüssel ab. Der dazugehörige RPC verwendet die bestehende Admin-Sitzung und prüft die Projektmitgliedschaft. Bei einer späteren Rotation dieses Schlüssels muss der Admin den gemeinsamen Link erneuern, damit der neue Link zum gespeicherten Hash passt.

Der Browser tauscht den Token aus dem URL-Fragment gegen ein sicheres Sitzungscookie. Der Widerruf und die Erneuerung löschen alle zugehörigen Sitzungen. Pro Link gelten über die bestehenden serverseitigen Funktionen 60 neue Sitzungen und 12 Beiträge pro Stunde sowie die bestehenden Datei-, Tages-, Batch- und Speicherkontingente. Der Name ist für diesen Zugang Pflicht. Erst nach Freigabe sehen Eingeladene den Namen. Öffentlich zugängliche Projektionen enthalten keine Namen oder Beitragstexte.
