# Datenbank

## Migration und Modell

`supabase/migrations/20261206000100_phase_1.sql` legt die Projektbasis an. Die App verwendet in Phase 1 den Slug `unser-hausbau`. Die Tabellen und Zuordnungen nehmen weitere Projekt-UUIDs auf.

| Tabelle | Zweck und Zugriff |
| --- | --- |
| `projects` | Private Projektidentität. Projektadmins lesen nur eigene Projekte. |
| `project_public_settings` | Titel, Beschreibung, Phase und optionaler Fortschritt als Entwurf für öffentliche Angaben. Standardmäßig privat. Projektadmins dürfen nur die Einstellungen ihres Projekts ändern. |
| `profiles` | Private Profilbasis. Angemeldete Personen lesen ausschließlich das eigene Profil. |
| `project_members` | Eindeutige Zuordnung von Auth-Konto und Projekt. Rolle `admin`. |
| `project_milestones` | Datumsoption und ausdrücklicher Veröffentlichungsstatus pro Meilenstein. Pflege in Phase 1 nur über den Supabase-Adminzugang. |

RLS ist auf allen Projekttabellen aktiv. Migration `20261206000200_private_access.sql` entzieht die Ausführungsrechte für `read_public_project`. Die Tabelle `project_public_settings` behält Namen und Daten. `is_published` gibt die Felder nun für eingeladene Besucher frei.

`visitor_invites` enthält projektbezogene Einladungen mit SHA-256-Digest eines 256-Bit-Tokens. Admins können eigene Zugänge auflisten und rotieren. Die Projektion der Verwaltungsabfrage enthält keinen Digest. `visitor_sessions` speichert ausschließlich Digests unabhängiger 256-Bit-Sitzungsschlüssel. Beide Tabellen verwenden RLS. Leser erhalten Zugriff nur über eng begrenzte RPCs. Die interne Auflösung prüft Schlüssel, Zeitgrenze, Einladung, Bereich und Widerruf. Der Austausch sperrt die Einladungszeile und begrenzt die Ausstellung je Einladung auf 60 Sitzungen pro Stunde. Rotation und Widerruf löschen zugehörige Sitzungen in derselben Transaktion. Abgelaufene Sitzungen werden beim nächsten Einlösen derselben Einladung entfernt. Für dauerhaft inaktive Einladungen ist eine planmäßige Bereinigung noch offen.

`is_project_admin` prüft die Projektmitgliedschaft sowie die E-Mail-Bestätigung des Auth-Kontos. Die Mitgliedschafts-RPCs prüfen den Aufrufer über die Session und können nur Mitglieder des ausgewählten Projekts verwalten. Sie verwenden eine Aktualisierung derselben Projektzeile als Schreibsperre. Nach dem Sperren prüfen sie die Rolle erneut. Der Entzug lässt mindestens eine bestätigte Admin-Mitgliedschaft bestehen. Unbestätigte Einladungen zählen dabei nicht mit. Fremdschlüssel mit `ON DELETE RESTRICT` verhindern die indirekte Entfernung über das Löschen eines Auth-Kontos. Für den Versand neuer Auth-Einladungen verwendet der Server den Dienstschlüssel. Weitere eng begrenzte Verwendungen für Medien und Archiv sind unten dokumentiert. Ein wiederholter Versuch kann ein zuvor eingeladenes Konto nach einem Teilfehler mit dem Projekt verknüpfen.

## Testmatrix für eine isolierte Supabase-Instanz

`npm test` wendet die versionierte Migration in PostgreSQL über PGlite an. Dabei ersetzt ein kleines Fixture Supabase Auth durch Testrollen, eine minimale `auth.users`-Tabelle und `auth.uid()`. Der Test deckt die SQL-Berechtigungen ab. Die folgenden Schritte prüfen die tatsächliche Auth-, Mail- und HTTP-Integration.

1. Richte eine separate Testinstanz gemäß [README.md](README.md) mit gültiger lokaler oder HTTPS-Origin ein. Alternativ initialisiere mit der Supabase CLI eine lokale Instanz (`supabase init`, `supabase start`, `supabase db reset`), setze den Mailpit-Eingang ein und wende die gleichen Mailvorlagen sowie Redirects an. Der Reset löscht die lokale Testdatenbank. Verwende isolierte Testadressen.
2. Richte einen bestätigten Admin für `unser-hausbau`, einen bestätigten Admin für einen zweiten Projekt-Slug und ein bestätigtes Auth-Konto ohne Projektmitgliedschaft ein. Lege in beiden Projekten unveröffentlichte Einstellungen und je einen freigegebenen und einen privaten Meilenstein an.
3. Rufe ohne Session `/admin`, `/admin/nutzer` und `/admin/einstellungen` direkt auf. Prüfe die Weiterleitung zur Anmeldung und `private, no-store`. Rufe die URLs mit dem Nichtadmin und dem Admin des zweiten Projekts auf. Beide erhalten die Meldung über fehlenden Zugriff. Wechsle als Projektadmin im selben Safari-Tab von `/admin` zu `/` und über „Adminbereich“ zurück. Wiederhole den Ablauf nach Reload und nach Tabwechsel. Verwende durchgehend denselben Vercel-Host. Melde dich ab und versuche dann erneut, eine Admin-URL zu öffnen.
4. Authentifiziere die Data-API-Anfrage ausschließlich mit dem Publishable Key. `GET /rest/v1/projects?select=*`, Zugriffe auf Einladungstabellen und `POST /rest/v1/rpc/read_public_project` müssen den Zugriff verweigern. Bei `read_visitor_project` darf ein fehlender oder ungültiger Sitzungsschlüssel keine Zeile liefern. Wiederhole die privaten Tabellenabfragen mit einem projektfremden Admin und einem Konto ohne Mitgliedschaft.
5. Lege einen Projektlink in „Teilen & Einladen“ an. Öffne ihn in einem getrennten Browserprofil. Prüfe, dass das Fragment aus der Adresszeile entfernt wurde, der Cookie HttpOnly, Secure und SameSite=Lax verwendet und freigegebene Projektdaten beim nächsten Laden erscheinen. Speichere und kontrolliere leeren, 0 % und 100 % Fortschritt. Prüfe fehlende, abgelaufene, rotierte, widerrufene und Upload-only-Einladungen. Ein vorhandener eingeladener Tab muss nach Widerruf beim Reload den Zugriff verlieren. Scanne den exportierten QR-Code. Rufe dieselben Seiten ohne Sitzung und das RPC direkt mit einem Upload-Sitzungsschlüssel auf.
6. Lade ein neues Konto ein und nimm den Link aus dem Testpostfach an. Setze ein Passwort, melde dich ab und wieder an. Prüfe, dass ein ungültiger oder wiederverwendeter Link fehlschlägt. Wiederhole den Ablauf mit „Passwort vergessen“. Prüfe außerdem, dass ein bestehendes bestätigtes Testkonto nach dem Hinzufügen Projektzugriff erhält. Stelle sicher, dass öffentliche Selbstregistrierung fehlschlägt.
7. Versuche mit nur einem bestätigten Admin und einer offenen Einladung den bestätigten Admin zu entfernen. Nach Bestätigung eines zweiten Admins starte aus zwei unterschiedlichen Sitzungen gleichzeitig den Entzug der jeweils eigenen Mitgliedschaft per RPC. Genau ein Entzug darf gelingen. Überprüfe in der verbleibenden Sitzung den Mitgliederbestand und in der entzogenen Sitzung den direkten URL- und API-Zugriff.

## Bautage, Fotos und Beiträge

- `20261206000300_journal.sql` legt `journal_days` und `journal_publications` an. Die Versionsnummer verhindert das Überschreiben neuerer Entwürfe. Der Veröffentlichungs-RPC verlangt die gespeicherte Entwurfsversion und kopiert geprüfte Felder atomar. Zugänge für einzelne Bautage verwenden einen projektbezogenen Fremdschlüssel.
- `20261206000400_media.sql` legt `project_media`, das lesebeschränkte View `published_media` und die privaten Buckets `house-originals` und `house-previews` an. Objektpfade verwenden ausschließlich Projekt- und Medien-UUIDs. Die Storage-Policies gestatten Zugriff auf registrierte Objekte nur für Projektadmins. Die Besucherprojektion verlangt einen veröffentlichten Bautag und ein freigegebenes Foto. Bautag-Löschung hebt die Zuordnung auf und erhält die Originale.
- `20261206000500_contributions.sql` legt `visitor_contributions` an. Der anonyme Einreichungs-RPC setzt den Projektkontext aus der Sitzung, akzeptiert höchstens zwölf Beiträge pro Stunde und Einladung und garantiert wiederholbare Übermittlung mit derselben Beitrags-ID. Ein Upload-Zugang muss ein freies Datum verwenden. Veröffentlichte Beiträge benötigen geprüften Status und einen veröffentlichten Bautag. Die Autorenangabe bleibt im Adminbereich.

## Storage und Wiederherstellung

Originale und WebP-Vorschauen belegen gemeinsam Speicher. Die Anzeige summiert die reservierten Originalgrößen und erzeugten Vorschauen pro Projekt. Speicher- und Transferverbrauch des gesamten Supabase-Projekts steht im Anbieter-Dashboard. Datenbank- und Auth-Backups sichern keine Objekte aus Storage. Sichere beide Buckets getrennt, falls du schon vor dem Archivmodul Testmaterial behalten willst. Ein automatisches ZIP-Archiv und ein verifizierter Wiederherstellungsweg für den gesamten Bestand bleiben offen. Verwende für Wiederherstellungstests ausschließlich eine neue isolierte Instanz.

## Rückrollen

Bei einem Anwendungsfehler zuerst auf einen vorherigen App-Stand zurückgehen und die Migration beibehalten. Phase 1 ist additiv. Bei einem Datenschutzproblem können Projektadmins die betroffenen Besucherzugänge sofort widerrufen. Die Phase-1-App verwendet einen inzwischen gesperrten Projekt-RPC. Ein Rückwechsel der App allein öffnet die alte öffentliche Übersicht daher nicht. Behalte bei einem Rollback den Entzug der anonymen Berechtigungen bei. Vor Rücknahme der Migration Daten exportieren und den Wiederherstellungsweg in einer separaten Instanz prüfen. Eine vollständige Rücknahme entfernt nach abhängigen Policies und RPCs die Phase-1-Tabellen in Fremdschlüsselreihenfolge und löscht deren Daten. Supabase-Auth-Konten sind separat zu prüfen. Für Produktionsrücknahmen eine eigene geprüfte Folgemigration vorsehen.

## Fortsetzung ab Migration 006

| Migration | Daten und Berechtigungen |
| --- | --- |
| `00600_guest_media` | `guest_media`, private Quarantäne und getrennte Vorschauen. Reservierung und Dateiprüfung an den Sitzungsdigest gebunden. Einreichung und Zuordnung atomar. Abgelaufene, nicht zugeordnete Dateien können geleast und bereinigt werden. |
| `00700_inline_media` | Erweiterte Editorblöcke. Der Veröffentlichungstrigger prüft Freigabe, Projekt, Bautag und Dateityp je Referenz. |
| `00800_photo_annotations` | Vektormarkierungen auf Projektfotos. Besucherausgabe verlangt weiterhin Foto- und Bautagsfreigabe. |
| `00900_helpers` | Helfer, Arbeitsminuten, profilbezogene Zuordnung und optional sichtbare Summen. Eindeutigkeit pro Helfer und Bautag. |
| `01000_contacts` | Projektbezogene Firmenkartei. |
| `01100_budget` | Positionen, Cent-Buchungen und Rechnungsstatus. Für Zahlungen werden Elternrechnung und vorhandene Zahlungen transaktional geprüft. |
| `01200_documents` | Private Belege und Kontaktdokumente mit projektbezogenen Fremdschlüsseln. |
| `01300_meetings_and_schedule` | Besprechungen, editierbare Striche, Anhänge und Audio. Aufgaben, Vorgänger und Freigabe einzelner Meilensteine. |
| `01400_defects` | Mängel, unveränderbarer Statusverlauf aus Anwendungssicht sowie private Vorher-/Nachher-Bilder. |
| `01500_weather_and_assistant` | Private Koordinaten, versioniert gespeicherte Wetterwerte und serverseitiges Assistenzkontingent. |
| `01600_gallery_and_storage_usage` | Galerie freigegebener Gastmedien und projektbezogener Platzbedarf für Medien und Dokumente. |

Die bestehende Testmatrix ist um Gastfoto, Gastvideo, nicht genehmigte Original- und Vorschau-URLs, Sitzungswiderruf während einer Wiedergabe, Teilzahlungen, Fremdschlüssel, Mängelfoto-Freigabe, Datenexport und PWA ergänzt. Die konkreten Prüfabläufe für die isolierte Instanz stehen im [Entwicklungsbericht](PHASE_02_FORTSETZUNG.md).

[Konzept für Backup und Wiederherstellung](BACKUP.md)

## Migrationen der Phase 3

| Migration | Neue Struktur |
| --- | --- |
| `20261206001700_icloud_archive.sql` | `archive_settings`, `archive_clients`, `archive_assets`, projektgebundene Warteschlange und Restore-Bucket |
| `20261206001800_storage_reservations.sql` | Transaktionale Datei- und Projektgrenzen, getrennte Werte für registrierte und reservierte Bytes, SHA-256 und WebP-Qualität |
| `20261206001900_web_publication.sql` | `web_publication`, Fassungsfreigaben `web_days` und unabhängige Freigaben in `web_photos` und `web_guest_media` |
| `20261206002000_admin_video.sql` | MP4/MOV in `project_media`, MIME-spezifische private Vorschauen und aktualisierte Videoblock-Prüfung |
| `20261206002100_expired_uploads.sql` | Zeitfenster für Direktuploads, verfolgte Zwischenobjekte für Restore, berechtigter Abgleich abgelaufener Reservierungen |
| `20261206002200_schedule_dependencies.sql` | Zusätzliche Kanten in `task_dependencies` mit gemeinsamem Zyklenschutz für alte und neue Verknüpfungen |
| `20261206002300_guest_annotations.sql` | Vektor-Markierungen an Gastfotos mit separater Besucherprojektion |
| `20261206002400_guest_attachments.sql` | Private PDF- und Audio-Gastdateien in Quarantäne und Archiv |
| `20261206002500_archive_cloud_status.sql` | Zeitpunkt der letzten iCloud-Statusprüfung und projekt- sowie clientgebundene Wiederabfrage |

Die Archivregistrierung übernimmt beim Einspielen bereits geeignete Daten aus dem aktuellen Projekt. Sie bleibt über Kombinationen aus Projekt-ID, Quelltyp und stabiler Medien-ID gebunden. Quellen, die entfernt wurden oder ihre Freigabe verloren haben, sind für neue Mac-Übertragungen gesperrt. Archivdateien werden dadurch auf dem Mac weder gelöscht noch verschoben. Einstellung, Freigabe und Archive arbeiten mit RLS; private Projektinhalte kommen weder aus anonymer Tabellenabfrage noch über öffentliche RPCs.

Für Storage-Kalkulationen werden privater Zwischenbedarf und die maximal mögliche Größe eines signierten Uploads konservativ reserviert. Angezeigte Werte stammen aus registrierten Datensätzen. Supabase-Tarifgrenze und Gesamtverbrauch können davon abweichen. Restore-Zwischenobjekte können nach Ablauf ihrer URL im Adminbereich bereinigt werden.

Größere Admin-Medien markieren ihre Reservierung für TUS. Diese Reservierung wird später als eine normale Direktreservierung zur Bereinigung angeboten, damit temporäre Uploads bis zu ihrem Ablauf berücksichtigt bleiben. [Supabase TUS](https://supabase.com/docs/guides/storage/uploads/resumable-uploads)

## Aktualisierung auf Casa del Holei

Für bestehende Installationen auf Migration 025 fasst [upgrade_phase_4.sql](supabase/upgrade_phase_4.sql) die Migrationen 026–028 mit je einer Transaktion zusammen. 026 aktualisiert den sichtbaren Projektnamen für den Slug `unser-hausbau`, ergänzt einen gemeinsamen Zugang pro Projekt und aktiviert die Namensanzeige ausschließlich bei neuen gemeinsamen Besucherbeiträgen. 027 liefert die gebündelten, rollenabhängigen Medien- und Kachelprojektionen. 028 ergänzt den internen Entwurf und die atomare Übernahme freigabefähiger Medien in eine Veröffentlichung. Archiv- und Storage-Schemata ändern sich dabei nicht. Das vollständige Skript ist beim Upgrade von 025 einmal auszuführen. Bei einem Teilfehler zeigt der SQL Editor die betroffene Transaktion. Führe nach der Prüfung nur deren einzelne Datei und die noch ausstehenden Dateien aus.

## Helfertage und historisches Stundenarchiv

[Migration 029](supabase/migrations/20261206002900_helper_attendance.sql) baut auf Stand 028 auf. `helper_attendance` verbindet Helfer und Bautage mit einem projektbezogenen zusammengesetzten Primärschlüssel. Der Editor speichert den Bautag und die Auswahl gemeinsam in einer Transaktion und prüft die Entwurfsversion. Die Admin-Auswertung gruppiert Anwesenheiten veröffentlichter Bautage je Person und gespeichertem Kalenderdatum. Bei Entzug der Veröffentlichung entfällt der Einsatz aus der Auswertung. Bei einem bereits veröffentlichten Bautag sehen Eingeladene die gespeicherte Namensauswahl sofort. Der übrige Bautagsinhalt verwendet weiterhin die veröffentlichte Fassung.

Das Upgrade übernimmt vorhandene Stundenbuchungen einmalig mit IDs, Zeitstempeln, Minuten, Tätigkeit sowie dem Helfernamen und den Bautagsangaben zum Upgradezeitpunkt in `helper_work_archive`. Im Migrationsschritt bleiben die ursprünglichen Zeilen erhalten. Löscht ein Admin später einen Bautag, kann dessen alte Zuordnung aus der Ursprungstabelle entfallen. Die vollständige historische Buchung bleibt im Stundenarchiv exportierbar. Der alte Besucher-Endpunkt für Stundensummen verliert seine Ausführungsberechtigung. Die Datenbank beschränkt neue Besucherauskünfte auf Namen des freigegebenen Bautags und auf gültige Projekt- oder Einzeltag-Sitzungen.

## Kontaktkarteikarten und Historie

[Migration 030](supabase/migrations/20261206003000_contact_cards.sql) ergänzt Kategorie, strukturierte Anschrift und Aktualisierungszeitpunkt. Die bisherige Freitextanschrift und allgemeine Bemerkung bleiben erhalten und editierbar. `contact_information` hält chronologische Einträge getrennt von den Stammdaten. `contact_directory` und `contact_attachments` verwenden die aufrufende Datenbankrolle und die bestehende Projekt-RLS.

`contact_document_links` ordnet vorhandene private Dokumente weiteren Karteikarten zu. Kontakt-Uploads prüfen SHA-256 und Dateigröße. Bereits geprüfte Originale mit bekannter Prüfsumme werden wiederverwendet. Altdateien ohne Prüfsumme lassen sich über „Vorhandene Datei zuordnen“ wiederverwenden. Eine Zuordnung ändert weder den Storage-Schlüssel noch den Archivauftrag. Verbundene Originale sind vor der Löschung geschützt. Anhänge können von einzelnen Karteikarten gelöst werden. Ein iCloud-Original ohne Online-Kopie verwendet den bisherigen Wiederherstellungsablauf.

## Stunden direkt am Bautag

[Migration 031](supabase/migrations/20261206003100_helper_day_hours.sql) ergänzt `helper_attendance.hours` als optionale ganze Zahl von 0 bis 24. Bestehende Anwesenheiten starten ohne erfasste Stunden. Der neue Admin-RPC speichert Stunden, Anwesenheit und die versionierte Bautagsfassung gemeinsam. Die Auswertung liest ausschließlich veröffentlichte Bautage und kennzeichnet Tagessummen über 24 Stunden. Entwürfe behalten ihre Zuordnungen für die spätere Veröffentlichung. Die Besucherprojektion liefert weiterhin nur Namen. Das historische Minutenarchiv bleibt getrennt und fließt nicht in neue Summen ein.

Bei einem Rückwechsel auf den vorherigen App-Stand bleibt die additive Migration installiert. Der bisherige Speicher-RPC erhält vorhandene Stunden unveränderter Zuordnungen. Wird eine Zuordnung entfernt oder ihr Bautag gelöscht, entfallen ihre Stunden wie im aktuellen Stand.
