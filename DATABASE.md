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

RLS ist auf allen fünf Tabellen aktiv. Anonyme Besucher haben keine Tabellenrechte. Der RPC `read_public_project` gibt nur freigegebene Projekttexte, Fortschritt und veröffentlichte Meilensteine aus. Der Aufruf der öffentlichen Seite nutzt immer den Publishable Key ohne Benutzersitzung und liest bei jeder neuen Navigation und jedem Reload ohne Daten-Cache. Der Projekt-Slug der öffentlichen Abfrage entspricht dem Slug, über den die Projekt-ID für Admin-Schreibzugriffe ermittelt wird.

`is_project_admin` prüft die Projektmitgliedschaft sowie die E-Mail-Bestätigung des Auth-Kontos. Die Mitgliedschafts-RPCs prüfen den Aufrufer über die Session und können nur Mitglieder des ausgewählten Projekts verwalten. Sie verwenden eine Aktualisierung derselben Projektzeile als Schreibsperre. Nach dem Sperren prüfen sie die Rolle erneut. Der Entzug lässt mindestens eine bestätigte Admin-Mitgliedschaft bestehen. Unbestätigte Einladungen zählen dabei nicht mit. Fremdschlüssel mit `ON DELETE RESTRICT` verhindern die indirekte Entfernung über das Löschen eines Auth-Kontos. Der geheime Dienstschlüssel wird ausschließlich für den Versand neuer Auth-Einladungen verwendet. Ein wiederholter Versuch kann ein zuvor eingeladenes Konto nach einem Teilfehler mit dem Projekt verknüpfen.

## Testmatrix für eine isolierte Supabase-Instanz

`npm test` wendet die versionierte Migration in PostgreSQL über PGlite an. Dabei ersetzt ein kleines Fixture Supabase Auth durch Testrollen, eine minimale `auth.users`-Tabelle und `auth.uid()`. Der Test deckt die SQL-Berechtigungen ab. Die folgenden Schritte prüfen die tatsächliche Auth-, Mail- und HTTP-Integration.

1. Richte eine separate Testinstanz gemäß [README.md](README.md) mit gültiger lokaler oder HTTPS-Origin ein. Alternativ initialisiere mit der Supabase CLI eine lokale Instanz (`supabase init`, `supabase start`, `supabase db reset`), setze den Mailpit-Eingang ein und wende die gleichen Mailvorlagen sowie Redirects an. Der Reset löscht die lokale Testdatenbank. Verwende isolierte Testadressen.
2. Richte einen bestätigten Admin für `unser-hausbau`, einen bestätigten Admin für einen zweiten Projekt-Slug und ein bestätigtes Auth-Konto ohne Projektmitgliedschaft ein. Lege in beiden Projekten unveröffentlichte Einstellungen und je einen freigegebenen und einen privaten Meilenstein an.
3. Rufe ohne Session `/admin`, `/admin/nutzer` und `/admin/einstellungen` direkt auf. Prüfe die Weiterleitung zur Anmeldung und `private, no-store`. Rufe die URLs mit dem Nichtadmin und dem Admin des zweiten Projekts auf. Beide erhalten die Meldung über fehlenden Zugriff. Wechsle als Projektadmin im selben Safari-Tab von `/admin` zu `/` und über „Adminbereich“ zurück. Wiederhole den Ablauf nach Reload und nach Tabwechsel. Verwende durchgehend denselben Vercel-Host. Melde dich ab und versuche dann erneut, eine Admin-URL zu öffnen.
4. Überprüfe die Data API mit ausschließlich dem Publishable Key. `GET /rest/v1/projects?select=*` und `GET /rest/v1/project_members?select=*` müssen für eine anonyme Anfrage abgelehnt werden. Rufe per POST `/rest/v1/rpc/read_public_project` mit `{"p_slug":"unser-hausbau"}` auf. Die Antwort muss vor Freigabe leer sein. Wiederhole die Anfragen mit dem JWT des Nichtadmins. Tabellenabfragen dürfen dabei keine fremden Datensätze liefern. Der direkte Aufruf von `list_project_admins`, `add_project_admin` oder `remove_project_admin` mit einer fremden Projekt-ID muss mit PostgreSQL-Code `42501` fehlschlagen.
5. Melde dich als Projektadmin an. Speichere nacheinander einen leeren, einen auf 0 % und einen auf 100 % gesetzten Fortschritt. Prüfe im selben Tab nach dem Speichern und zusätzlich in einer anonymen Sitzung, ob die gespeicherten Werte vor der Freigabe privat bleiben und nach Freigabe sofort auf der Übersicht erscheinen. Melde dich ab und wieder an und prüfe, ob die Werte im Formular erhalten sind. Verifiziere, dass die Projektion keine UUIDs, Kontodaten, privaten Meilensteine oder Zeitstempel enthält. Widerrufe die Freigabe und prüfe die öffentliche Ansicht erneut.
6. Lade ein neues Konto ein und nimm den Link aus dem Testpostfach an. Setze ein Passwort, melde dich ab und wieder an. Prüfe, dass ein ungültiger oder wiederverwendeter Link fehlschlägt. Wiederhole den Ablauf mit „Passwort vergessen“. Prüfe außerdem, dass ein bestehendes bestätigtes Testkonto nach dem Hinzufügen Projektzugriff erhält. Stelle sicher, dass öffentliche Selbstregistrierung fehlschlägt.
7. Versuche mit nur einem bestätigten Admin und einer offenen Einladung den bestätigten Admin zu entfernen. Nach Bestätigung eines zweiten Admins starte aus zwei unterschiedlichen Sitzungen gleichzeitig den Entzug der jeweils eigenen Mitgliedschaft per RPC. Genau ein Entzug darf gelingen. Überprüfe in der verbleibenden Sitzung den Mitgliederbestand und in der entzogenen Sitzung den direkten URL- und API-Zugriff.

## Storage und Wiederherstellung

Phase 1 legt keine Buckets an. Ab Phase 2 liegen Originale in privaten Buckets mit projektbezogenen Storage-Policies. Öffentliche Derivate liegen getrennt und werden erst nach ausdrücklicher Freigabe ausgeliefert. Vor Veröffentlichung müssen sensible Metadaten entfernt werden. QR-Uploads landen später in privater Quarantäne. Die Zuordnung zwischen Originalen und Derivaten soll über stabile IDs exportierbar sein. Ein Datenbankbackup ist separat von Storage-Dateien zu sichern und wiederherzustellen.

## Rückrollen

Bei einem Anwendungsfehler zuerst auf einen vorherigen App-Stand zurückgehen und die Migration beibehalten. Phase 1 ist additiv. Bei einem Datenschutzproblem kann ein berechtigter Betreiber die Projektfreigabe sofort deaktivieren. Vor Rücknahme der Migration Daten exportieren und den Wiederherstellungsweg in einer separaten Instanz prüfen. Eine vollständige Rücknahme entfernt nach abhängigen Policies und RPCs die Phase-1-Tabellen in Fremdschlüsselreihenfolge und löscht deren Daten. Supabase-Auth-Konten sind separat zu prüfen. Für Produktionsrücknahmen eine eigene geprüfte Folgemigration vorsehen.
