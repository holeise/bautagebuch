# Isoliertes Preview mit Supabase und Vercel

Diese Schritte betreffen eine Testumgebung für `phase-3-icloud`. Das produktive Supabase-Projekt und der Production Branch bleiben unberührt.

## Supabase vorbereiten

1. Öffne im iPad-Browser das Supabase-Dashboard und lege in einer EU-Region ein separates Projekt mit Testnamen an. Prüfe den Tarif vor der Einrichtung. Verwende Testdaten und ein separates Admin-Passwort.
2. Öffne **Authentication → Providers**. Aktiviere E-Mail/Passwort. Deaktiviere öffentliche Registrierungen und anonyme Benutzerkonten.
3. Öffne **SQL Editor**. Führe auf einer leeren Testinstanz die Dateien aus `supabase/migrations/` in der Reihenfolge der Dateinamen aus. Bei einer isolierten Phase-2-Testinstanz führe nur die folgenden neuen Dateien aus.

   | Reihenfolge | Datei |
   | --- | --- |
   | 17 | `20261206001700_icloud_archive.sql` |
   | 18 | `20261206001800_storage_reservations.sql` |
   | 19 | `20261206001900_web_publication.sql` |
   | 20 | `20261206002000_admin_video.sql` |
   | 21 | `20261206002100_expired_uploads.sql` |
   | 22 | `20261206002200_schedule_dependencies.sql` |
   | 23 | `20261206002300_guest_annotations.sql` |
   | 24 | `20261206002400_guest_attachments.sql` |
   | 25 | `20261206002500_archive_cloud_status.sql` |

4. Lege den Testadmin an und verwende für den Bootstrap mit seiner UUID die vorhandenen Schritte im [README](README.md#supabase-einrichten).
5. Kontrolliere unter **Storage** alle Buckets. Originale, Vorschauen, Gastdateien, Belege und `house-restore` bleiben privat. Prüfe das tatsächliche globale Datei- und Speicherlimit des vorhandenen Tarifs. Der Projektschalter kann Tarifgrenzen von Supabase nicht anheben.
6. Übernimm nach Einrichtung der Vorschau deren HTTPS-Ursprung unter **Authentication → URL Configuration** als **Site URL**. Erlaube exakt den Ursprung mit `/auth/confirm` als Redirect. Prüfe die bestehenden Auth-E-Mail-Vorlagen.

## Vercel konfigurieren

1. Öffne im Browser das vorhandene Vercel-Projekt oder ein isoliertes Testprojekt mit Zugriff auf das Repository. Wähle Next.js und Node.js 22.13 oder neuer. Der Produktionsbranch bleibt unverändert.
2. Lege die Variablen in **Settings → Environment Variables** ausschließlich für Preview des Branches `phase-3-icloud` an. Prüfe bei jeder Supabase-Variable, dass sie zur gleichen Testinstanz gehört.

   | Variable | Wertquelle |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | URL des Preview-Supabase-Projekts |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable Key derselben Preview-Instanz |
   | `SUPABASE_SERVICE_ROLE_KEY` | Serverseitiger Service-Role-Schlüssel der Preview-Instanz |
   | `APP_ORIGIN` | Stabile HTTPS-Adresse des Preview-Branches ohne Pfad |
   | `CRON_SECRET` | Optional für geplante Gastbereinigung. Zufälliger Wert mit mindestens 32 Zeichen. |
   | `HAUSBAU_AI_SELF_HOSTED`, `HAUSBAU_AI_BASE_URL`, `HAUSBAU_AI_MODEL`, `HAUSBAU_AI_AUDIO_MODEL`, `HAUSBAU_AI_API_KEY`, `HAUSBAU_AI_DAILY_CALLS` | Optional. Lasse die KI für die Grundabnahme ausgeschaltet. |

3. Öffne das Branch-Deployment, kontrolliere **Preview** und lade nach Änderungen an den Variablen das Preview-Deployment neu. Der normale Build lautet `npm run build`. Wo die Umgebung Turbopack am lokalen Socket hindert, steht `npm run build -- --webpack` zur Verfügung.
4. Prüfe im ausgeloggten Safari, dass die Startseite ohne Einladung neutral ist. Melde dich mit dem Testadmin an, teste einen Upload und einen Invite-QR. Prüfe anschließend Storage und die Projektgrenzen.
5. Vercel **Deployment Protection** kann vor der Web-App eine eigene Anmeldung verlangen. Das ist bei internen Previews sinnvoll. Bei Gast- oder Mac-Abnahme muss der Client die Vorschau erreichen können. Für eine getrennte Testumgebung kann der Projektinhaber den Vercel-Schutz passend konfigurieren. Die App prüft ihre Zugänge, Originale, öffentlichen Freigaben und Storage-Routen weiterhin selbst.

## Spätere Domain und Rückfall

Die Medienpfade enthalten Projekt- und Medien-UUIDs. Ein Hostwechsel erfordert keine Kopie der Buckets. Ändere nach separater Freigabe den Vercel-Alias, `APP_ORIGIN` und die Supabase-Site-/Redirect-URLs gemeinsam. Stelle auf der neuen kanonischen Adresse frische Einladungslinks und QR-Codes aus. Die Browser-Cookies gehören zur ursprünglichen Domain. Erstelle auch für den Mac einen neuen Clientzugang mit der neuen URL.

Für den Vorabtest kann ein zurückliegendes Preview der Phase 2 weiterhin separat genutzt werden. Um eine migrierte Testinstanz auf ein vorheriges Schema zurückzusetzen, stelle den zugehörigen Datenbank- und Storage-Snapshot in einer neuen Testinstanz wieder her. Lasse Originale im Archiv und überprüfe die Formate, die der frühere Stand noch lesen kann. [BACKUP.md](BACKUP.md)

## Wenn die Übersicht oder neue Module fehlen

- GitHub führt `bautagebuch-psi.vercel.app` als Homepage. Vercel hat den Phase-3-Stand aus [Entwurfs-PR #3](https://github.com/holeise/bautagebuch/pull/3) separat als Preview gebaut. In **Vercel → Deployments → Deployment mit dem betreffenden Domain-Alias** zeigt **Source** den tatsächlich ausgelieferten Branch und Commit. Der Preview-Build allein ändert den Produktionsalias nicht.
- Der Phase-1-Stand `5d9662f` enthält unter `/admin` nur die Übersicht, Projekteinstellungen und Nutzerverwaltung. Die Bauverwaltung kam auf `phase-2-full` hinzu. **iCloud & Speicher** und **Online-Veröffentlichung** gehören zu `phase-3-icloud`. Der GitHub-Branch `main` enthält am Prüftag nur die Ausgangsdokumente. Aus diesem Git-Stand allein lässt sich der aktive Vercel-Commit der Homepage nicht ablesen.
- Auf dem Phase-3-Preview zeigt `/` im privaten Modus ohne gültige Sitzung bewusst den Zugangshinweis. Mit Admin-Anmeldung erscheint die Projektübersicht unter `/`. Die Verwaltungsnavigation mit Modulen liegt unter `/admin`. Ein Upload-Link führt zu `/beitragen`, und eine Einzeltag-Einladung öffnet das Bautagebuch.
- Bleibt die Übersicht nach dem Login privat, prüfe, ob Anmeldung und Navigation denselben Host verwenden. Bei einer Testinstanz ohne aktuelle Migrationen oder ohne Mitgliedschaft des Testadmins gilt die Zugriffssperre weiter. Prüfe deshalb ausschließlich die Preview-Variablen, Migrationen und Testrollen. [Supabase vorbereiten](#supabase-vorbereiten)

## Bestehendes Preview aktualisieren · Casa del Holei

Für **Bautagebuch-2** mit Migrationen 001–025 gelten ausschließlich die [vier Aktualisierungsschritte](PHASE_04_BERICHT.md#aktualisierung-am-ipad). Führe das neue SQL vor der Nutzung der neuen Funktionen aus. Verwende den bestehenden Entwurfs-PR #3, Branch `phase-3-icloud`, die unveränderte Branch-Adresse und die vorhandenen Zugangsdaten.

**Deployment Protection prüfen.** Öffne den gemeinsamen Besucherlink in einem privaten Browserfenster ohne Vercel-Sitzung. Erscheint zuerst eine Vercel-Anmeldung, prüfe beim bestehenden Projekt **Settings → Deployment Protection**. Erlaube, falls im vorhandenen Tarif unterstützt, ausschließlich den bestehenden Branch-Alias über eine Deployment-Protection-Ausnahme. Wenn dort keine einzelne Alias-Ausnahme verfügbar ist, prüfe als Projektinhaber eine auf Previews begrenzte Einstellung. Production und andere Deployments brauchen für den Gastzugang keine Änderung. Vercel schützt die Erreichbarkeit vor der Anwendung. Die Anwendung prüft danach Einladung, Sitzungen, Berechtigungen und jedes private Medium.

## Bestehendes Preview auf Helfertage umstellen

Führe in **Bautagebuch-2 → SQL Editor** einmal [upgrade_helfer.sql](supabase/upgrade_helfer.sql) aus. Die Datei enthält ausschließlich Migration 029 und setzt Stand 028 voraus. Bereits installierte Migrationen werden nicht wiederholt. Aktualisiere anschließend das bestehende Preview von `phase-3-icloud`. Adresse, Zugangsdaten, `APP_ORIGIN` und Supabase-Umgebungsvariablen werden weiter verwendet. Frühere Arbeitszeiten stehen unter **Helfer → Historische Arbeitszeiten exportieren** zur Verfügung.

## Bestehendes Preview für die Kontaktverwaltung aktualisieren

Führe in **Bautagebuch-2 → SQL Editor** einmal [upgrade_kontakte.sql](supabase/upgrade_kontakte.sql) aus. Das Skript enthält ausschließlich Migration 030 und setzt Stand 029 voraus. Verwende anschließend das aktualisierte Preview des bestehenden Branches `phase-3-icloud` mit dessen bisheriger Adresse und den vorhandenen Umgebungsvariablen.

Prüfe mit einem Admin eine vorhandene Karteikarte, einen neuen Historieneintrag, einen mehrfach ausgewählten Anhang und die Exporte. Beim Drucken öffnet die App ein privates A4-PDF. Auf iPhone und iPad stehen Speichern und Drucken im Menü des PDF-Viewers zur Verfügung. Teste danach mit dem Besucherlink, dass die Kontakt- und Exportseiten zur Admin-Anmeldung führen.

## Bestehendes Preview um Helferstunden erweitern

1. Öffne in **Bautagebuch-2 → SQL Editor** die Datei [upgrade_helferstunden.sql](supabase/upgrade_helferstunden.sql) und führe sie einmal aus. Das Skript enthält ausschließlich Migration 031 und benötigt die Helfertage aus Migration 029.
2. Öffne das automatisch aktualisierte Preview des bestehenden Branches `phase-3-icloud`. Falls es vor dem SQL-Upgrade bereits bereitgestellt wurde, lade die Seite nach dem Upgrade neu.
3. Öffne als Admin einen Bautag und erfasse für einen Helfer ganze Stunden. Lass bei einem zweiten Helfer die Stunden leer. Prüfe nach dem Speichern die Helferkartei und den Export. Öffne anschließend denselben veröffentlichten Bautag über den gemeinsamen Besucherlink und prüfe die Namensanzeige.
