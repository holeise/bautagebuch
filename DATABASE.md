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

`is_project_admin` prüft die Projektmitgliedschaft sowie die E-Mail-Bestätigung des Auth-Kontos. Die Mitgliedschafts-RPCs prüfen den Aufrufer über die Session und können nur Mitglieder des ausgewählten Projekts verwalten. Sie verwenden eine Aktualisierung derselben Projektzeile als Schreibsperre. Nach dem Sperren prüfen sie die Rolle erneut. Der Entzug lässt mindestens eine bestätigte Admin-Mitgliedschaft bestehen. Unbestätigte Einladungen zählen dabei nicht mit. Fremdschlüssel mit `ON DELETE RESTRICT` verhindern die indirekte Entfernung über das Löschen eines Auth-Kontos. Der geheime Dienstschlüssel wird ausschließlich für den Versand neuer Auth-Einladungen verwendet. Ein wiederholter Versuch kann ein zuvor eingeladenes Konto nach einem Teilfehler mit dem Projekt verknüpfen.

## Testmatrix für eine isolierte Supabase-Instanz

`npm test` wendet die versionierte Migration in PostgreSQL über PGlite an. Dabei ersetzt ein kleines Fixture Supabase Auth durch Testrollen, eine minimale `auth.users`-Tabelle und `auth.uid()`. Der Test deckt die SQL-Berechtigungen ab. Die folgenden Schritte prüfen die tatsächliche Auth-, Mail- und HTTP-Integration.

1. Richte eine separate Testinstanz gemäß [README.md](README.md) mit gültiger lokaler oder HTTPS-Origin ein. Alternativ initialisiere mit der Supabase CLI eine lokale Instanz (`supabase init`, `supabase start`, `supabase db reset`), setze den Mailpit-Eingang ein und wende die gleichen Mailvorlagen sowie Redirects an. Der Reset löscht die lokale Testdatenbank. Verwende isolierte Testadressen.
2. Richte einen bestätigten Admin für `unser-hausbau`, einen bestätigten Admin für einen zweiten Projekt-Slug und ein bestätigtes Auth-Konto ohne Projektmitgliedschaft ein. Lege in beiden Projekten unveröffentlichte Einstellungen und je einen freigegebenen und einen privaten Meilenstein an.
3. Rufe ohne Session `/admin`, `/admin/nutzer` und `/admin/einstellungen` direkt auf. Prüfe die Weiterleitung zur Anmeldung und `private, no-store`. Rufe die URLs mit dem Nichtadmin und dem Admin des zweiten Projekts auf. Beide erhalten die Meldung über fehlenden Zugriff. Wechsle als Projektadmin im selben Safari-Tab von `/admin` zu `/` und über „Adminbereich“ zurück. Wiederhole den Ablauf nach Reload und nach Tabwechsel. Verwende durchgehend denselben Vercel-Host. Melde dich ab und versuche dann erneut, eine Admin-URL zu öffnen.
4. Authentifiziere die Data-API-Anfrage ausschließlich mit dem Publishable Key. `GET /rest/v1/projects?select=*`, Zugriffe auf Einladungstabellen und `POST /rest/v1/rpc/read_public_project` müssen den Zugriff verweigern. Bei `read_visitor_project` darf ein fehlender oder ungültiger Sitzungsschlüssel keine Zeile liefern. Wiederhole die privaten Tabellenabfragen mit einem projektfremden Admin und einem Konto ohne Mitgliedschaft.
5. Lege einen Projektlink in „Teilen & Einladen“ an. Öffne ihn in einem getrennten Browserprofil. Prüfe, dass das Fragment aus der Adresszeile entfernt wurde, der Cookie HttpOnly, Secure und SameSite=Lax verwendet und freigegebene Projektdaten beim nächsten Laden erscheinen. Speichere und kontrolliere leeren, 0 % und 100 % Fortschritt. Prüfe fehlende, abgelaufene, rotierte, widerrufene und Upload-only-Einladungen. Ein vorhandener eingeladener Tab muss nach Widerruf beim Reload den Zugriff verlieren. Scanne den exportierten QR-Code. Rufe dieselben Seiten ohne Sitzung und das RPC direkt mit einem Upload-Sitzungsschlüssel auf.
6. Lade ein neues Konto ein und nimm den Link aus dem Testpostfach an. Setze ein Passwort, melde dich ab und wieder an. Prüfe, dass ein ungültiger oder wiederverwendeter Link fehlschlägt. Wiederhole den Ablauf mit „Passwort vergessen“. Prüfe außerdem, dass ein bestehendes bestätigtes Testkonto nach dem Hinzufügen Projektzugriff erhält. Stelle sicher, dass öffentliche Selbstregistrierung fehlschlägt.
7. Versuche mit nur einem bestätigten Admin und einer offenen Einladung den bestätigten Admin zu entfernen. Nach Bestätigung eines zweiten Admins starte aus zwei unterschiedlichen Sitzungen gleichzeitig den Entzug der jeweils eigenen Mitgliedschaft per RPC. Genau ein Entzug darf gelingen. Überprüfe in der verbleibenden Sitzung den Mitgliederbestand und in der entzogenen Sitzung den direkten URL- und API-Zugriff.

## Storage und Wiederherstellung

Phase 1 legt keine Buckets an. Ab Phase 2 liegen Originale in privaten Buckets mit projektbezogenen Storage-Policies. Freigegebene Derivate liegen getrennt und werden erst nach ausdrücklicher Freigabe ausgeliefert. Vor Veröffentlichung müssen sensible Metadaten entfernt werden. QR-Uploads landen später in privater Quarantäne. Die Zuordnung zwischen Originalen und Derivaten soll über stabile IDs exportierbar sein. Ein Datenbankbackup ist separat von Storage-Dateien zu sichern und wiederherzustellen.

## Rückrollen

Bei einem Anwendungsfehler zuerst auf einen vorherigen App-Stand zurückgehen und die Migration beibehalten. Phase 1 ist additiv. Bei einem Datenschutzproblem können Projektadmins die betroffenen Besucherzugänge sofort widerrufen. Die Phase-1-App verwendet einen inzwischen gesperrten Projekt-RPC. Ein Rückwechsel der App allein öffnet die alte öffentliche Übersicht daher nicht. Behalte bei einem Rollback den Entzug der anonymen Berechtigungen bei. Vor Rücknahme der Migration Daten exportieren und den Wiederherstellungsweg in einer separaten Instanz prüfen. Eine vollständige Rücknahme entfernt nach abhängigen Policies und RPCs die Phase-1-Tabellen in Fremdschlüsselreihenfolge und löscht deren Daten. Supabase-Auth-Konten sind separat zu prüfen. Für Produktionsrücknahmen eine eigene geprüfte Folgemigration vorsehen.
