# Casa del Holei

Für das vorhandene Projekt **Bautagebuch-2** mit Migrationen 001–025 genügt das einmalige [SQL-Upgrade](supabase/upgrade_phase_4.sql) und das aktualisierte Preview des bestehenden Branches `phase-3-icloud`. Die Schritte für iPhone und iPad stehen im [Entwicklungsbericht](PHASE_04_BERICHT.md#aktualisierung-am-ipad).


Unser Zuhause. Unsere Geschichte.

Der Entwicklungsbranch für Version 2.0 enthält private Besucherzugänge, Gastmedien und Bauverwaltung. Den Stand je Modul dokumentiert [CODEX_PHASE_02.md](CODEX_PHASE_02.md). Das Lastenheft steht in [PROJECT.md](PROJECT.md).

## Lokal starten

Node.js 22.13 oder neuer und npm werden benötigt. Ohne Supabase erscheint ein neutraler Zugangshinweis. Für Zugang zum Adminbereich ist ein bestätigtes Supabase-Konto mit Projektmitgliedschaft erforderlich.

```sh
npm ci
npm run dev
```

Die App läuft unter `http://localhost:3000`. Kopiere für die Anbindung `.env.example` nach `.env.local`.

| Variable | Verwendung |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Projekt-URL aus Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Öffentlicher Publishable Key, alternativ kompatibler Legacy-Anon-Key |
| `SUPABASE_SERVICE_ROLE_KEY` | Serverseitiger Supabase-Service-Role-Key. Für Auth-Einladungen und die eng begrenzte Verarbeitung sowie Auslieferung privater Medien. |
| `APP_ORIGIN` | Feste App-Origin pro Umgebung, ohne Pfad. Für lokale Entwicklung beispielsweise `http://localhost:3000`. Erforderlich für E-Mail-Links und private Einladungslinks. |

## Supabase einrichten

1. Lege ein separates Supabase-Projekt für Entwicklung oder Preview an. Wähle eine EU-Region und prüfe vor dem Anlegen die Tarifauswahl. Wechsle unter **Authentication → Providers** zu **Email** und aktiviere E-Mail/Passwort. Deaktiviere **Allow new users to sign up** in den Auth-Einstellungen und lasse anonyme Konten deaktiviert. Verwende mindestens 12 Zeichen als Passwort-Mindestlänge.
2. Führe die SQL-Dateien unter `supabase/migrations/` einmal je Datei in aufsteigender Dateinamen-Reihenfolge über den **SQL Editor** der neuen Datenbank aus. Bei Verwendung der Supabase CLI kannst du auf der vorgesehenen Testinstanz alternativ `supabase link --project-ref ...` und `supabase db push` ausführen. Verwende für dieselbe Instanz einen einheitlichen Migrationsweg, damit der CLI-Migrationsstand konsistent bleibt.
3. Lege unter **Authentication → Users** den ersten Admin manuell an. Wähle **Add user → Create new user**, verwende eine kontrollierte E-Mail-Adresse und vergib ein individuelles starkes Passwort. Setze **Auto Confirm User** erst, nachdem du die Adresse geprüft hast. Kopiere die Benutzer-UUID. Führe nach Ersetzen von `ADMIN_UUID_HIER_EINSETZEN` im SQL Editor den Bootstrap aus.

   ```sql
   begin;

   with new_project as (
     insert into public.projects (slug)
     values ('unser-hausbau')
     returning id
   ),
   settings as (
     insert into public.project_public_settings (project_id, name)
     select id, 'Casa del Holei' from new_project
   )
   insert into public.project_members (project_id, user_id)
   select id, 'ADMIN_UUID_HIER_EINSETZEN'::uuid from new_project;

   commit;
   ```

4. Setze unter **Authentication → URL Configuration** die **Site URL** auf die App-Origin der jeweiligen Umgebung. Erlaube unter **Redirect URLs** exakt `http://localhost:3000/auth/confirm` für die lokale Entwicklung oder die entsprechende HTTPS-URL der Umgebung mit dem Pfad `/auth/confirm`. Die App verwendet `APP_ORIGIN` für diese URL.
5. Richte unter **Authentication → SMTP Settings** die Mailzustellung separat ein. Der Standardmailer von Supabase hat Einschränkungen bei Empfängern und Versandmenge. Verwende für echte Einladungen die konfigurierte Zustellung. Prüfe Absender und beide Mailvorlagen. Falls der Mailanbieter Linktracking aktiviert, deaktiviere es für Auth-Mails. Verwende im jeweiligen Template unter **Authentication → Email Templates** den passenden Link.

   **Invite user**

   ```html
   <a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=invite">Einladung annehmen</a>
   ```

   **Reset password**

   ```html
   <a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=recovery">Neues Passwort setzen</a>
   ```

6. Setze die Umgebungsvariablen und starte die App neu. Melde dich auf `/login` an. Unter **Einstellungen** kannst du Projektname, Beschreibung, Bauphase und Fortschritt bearbeiten. Standardmäßig bleiben diese vier Felder privat. Wenn du „für eingeladene Besucher anzeigen“ auswählst und speicherst, erscheinen die Angaben beim nächsten Laden der Übersicht mit gültiger Einladung. Links und QR-Codes findest du in „Teilen & Einladen“. Speichere neue Links bei der Erstellung. Bei einem verlorenen Link kannst du den Zugang erneuern. Die Speichermeldung nennt den gespeicherten Freigabestatus. Die Anwendung versendet Einladungen an neue Konten. Bei bestätigten bestehenden Konten wird der Projektzugriff zugeordnet. Teile diesen Personen die Anmeldeadresse mit.

## Vercel vorbereiten

1. Importiere das GitHub-Repository als **Next.js**-Projekt. Verwende das Repository-Hauptverzeichnis, Node.js **22.x** und Vercels Next.js-Standard für Build und Ausgabe. Der npm-Lockfile reproduziert die Abhängigkeiten.
2. Belasse die Production-Branch-Einstellung des bestehenden Projekts. Hinterlege die Variablen aus der Tabelle für ein isoliertes **Preview** von `phase-2-full`. Kopiere keine Production-Werte. Verknüpfe Preview mit einer isolierten Supabase-Instanz. Setze `SUPABASE_SERVICE_ROLE_KEY` als vertrauliche Variable und beschränke sie auf die vorgesehenen Umgebungen.
3. Verwende für die Preview eine feste Vorschau-Origin, etwa den Vercel-Branch-Alias. Melde dich auf diesem Host an und öffne die Übersicht und Verwaltung über dieselbe Adresse. Der Browser speichert das Session-Cookie nur für diesen Host. Ein Aufruf über eine andere Deployment-URL oder Custom Domain erfordert dort eine eigene Anmeldung. Setze `APP_ORIGIN` auf diese Origin und erlaube den exakten Pfad `/auth/confirm` in der Preview-Supabase-Instanz.
4. Kläre vor dem produktiven Einsatz die Datenschutzinformationen, ein ggf. erforderliches Impressum und Freigaben für personenbezogene Inhalte. Ein Preview mit Vercel-Deployment-Schutz braucht dessen Freigabe zusätzlich zum App-Einladungslink. Verwende für die Abnahme einen festen Preview-Host mit rein synthetischen Testdaten.

## Prüfen

```sh
npm run lint
npm run typecheck
npm test
NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY= npm run build
npx playwright install chromium
npm run test:browser
```

Mit bereits installiertem Chromium kann der Pfad über `PLAYWRIGHT_CHROMIUM_EXECUTABLE` gesetzt werden. Die Browsertests starten den Production Build einmal ohne Konfiguration und einmal mit einem lokalen HTTP-Testdienst für Supabase Auth und PostgREST. Der Testdienst verwendet synthetische Sitzungen und führt die versionierten Migrationen in PostgreSQL über PGlite aus. Für die Session-Regressionen wird mit OpenSSL ein temporäres HTTPS-Zertifikat erzeugt. Getestet werden Navigation, Reload, Tabwechsel, Session-Refresh und Logout sowie Speichern, Freigabe und Rücknahme der Freigabe.

WebKit lässt sich separat prüfen.

```sh
npx playwright install webkit
PLAYWRIGHT_WEBKIT=1 npm run test:browser -- --project=regression-webkit
```

Der lokale Testdienst prüft die Anwendungslogik. Die [Datenbank-Testmatrix](DATABASE.md) beschreibt die Abnahme von Auth, Mail und Data API mit einer isolierten Supabase-Instanz. Prüfe iPhone und iPad zusätzlich mit Safari auf realen Geräten.

[Aktueller Entwicklungsbericht und iPad-Abnahme](PHASE_02_FORTSETZUNG.md) · [Sicherheit](SECURITY.md) · [Design und Zustände](DESIGN.md) · [Datenbank und Rückrollen](DATABASE.md) · [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md)


## Gastmedien, PWA und Sicherung

Gastmedien werden mit signierter, objektgebundener Berechtigung direkt in Supabase geladen. Die Prüfung erstellt WebP- und MP4-Vorschauen. `npm ci` installiert dafür die gebündelte FFmpeg-Version. Unter einer selbst betriebenen Laufzeit kann `FFMPEG_BIN` auf eine gepflegte lokale Installation zeigen. Der Produktionsbetrieb braucht eine isolierte Geräte- und Storage-Abnahme.

Prüfe die privaten Buckets `house-originals`, `house-previews`, `house-guest-originals`, `house-guest-previews` und `house-documents`. Unter **Medieneingang → Abgebrochene Uploads bereinigen** lassen sich abgelaufene, nicht eingereichte Dateien entfernen. Für optionalen zeitgesteuerten Betrieb akzeptiert `GET /api/wartung/gastmedien` die exakte Autorisierung `Authorization: Bearer <CRON_SECRET>`. Setze ein eigenes zufälliges Geheimnis mit mindestens 32 Zeichen. Plane den Aufruf erst nach isolierter Prüfung ein. Der Branch richtet keinen externen Scheduler ein.

Die App lässt sich über `/installieren` zum iOS-Home-Bildschirm hinzufügen. Der Service Worker hält private Inhalte aus dem Offline-Cache heraus.

[Backup und Wiederherstellung](BACKUP.md) · [Optionale Wetter- und KI-Dienste](PHASE_02_FORTSETZUNG.md#optionale-dienste)

## Phase 3 ausprobieren

Die Weiterentwicklung liegt auf `phase-3-icloud` und bleibt standardmäßig privat. Für die bestehende Vorschau des Projekts Bautagebuch-2 gilt das [einmalige Upgrade](DEPLOYMENT.md#bestehendes-preview-aktualisieren--casa-del-holei). Isolierte Entwicklungs- und Gerätetests sind in der [Deployment-Anleitung](DEPLOYMENT.md) und der [Geräte-Checkliste](ACCEPTANCE_CHECKLIST.md) beschrieben.

- [iCloud auf iPad, iPhone und Mac](ICLOUD_SETUP.md)
- [Mac-Menüleistenclient lokal bauen und verbinden](MACOS_SYNC_SETUP.md)
- [Archiv und Wiederherstellung](BACKUP.md)
- [Umsetzung und verbleibende Anforderungen](CODEX_PHASE_03.md)
- [Entwicklungsbericht Phase 3](PHASE_03_BERICHT.md)

Der Production Build kann in Umgebungen mit eingeschränkten lokalen Sockets per `npm run build -- --webpack` ausgeführt werden. Das Hilfsskript für den lokalen ZIP-Zusammenbau benötigt Python 3.9 oder neuer. Seine isolierten Tests laufen mit `python3 tests/archive-assembly.test.py`.
