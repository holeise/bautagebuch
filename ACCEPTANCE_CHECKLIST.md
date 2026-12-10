# Geräteabnahme · Phase 3

Führe die Tests mit Beispieldateien und mit dem isolierten Testprojekt aus. Notiere Gerät, Systemversion, Browser, Ergebnis und gegebenenfalls Fehlermeldung. Ein leerer Haken bedeutet, dass der Schritt noch auf realen Geräten geprüft werden muss.

## iPad und iPhone

- [ ] Im Hoch- und Querformat mit Safari anmelden, durch mehrere Seiten wechseln und abmelden.
- [ ] Ohne Einladung auf Startseite, Bautag, Original-URL und Vorschau-URL zugreifen.
- [ ] In privatem, öffentlichem und gemischtem Modus jeweils bestätigte Inhalte, unveröffentlichte Bautage und direkte Medien-URLs prüfen.
- [ ] Mit privatem QR einsteigen und mit Upload-QR Fotos und Video gemeinsam beitragen. Einzeltag und widerrufene Einladung prüfen.
- [ ] Mehrere iCloud-Fotos und ein MOV aus der Fotomediathek, ein iCloud-Drive-Dokument aus Dateien und eine Kameraaufnahme auswählen.
- [ ] Langsames Netz, Upload über Projektgrenze, HEIC ohne Vorschau und Abbruch prüfen. Original und Vorschau sollen in der Administration unterscheidbar bleiben.
- [ ] Video in Safari öffnen, abspielen und an eine Stelle springen. Die Anzeige bei ausgeschaltetem Mac prüfen.
- [ ] Beiträge prüfen, Gastfoto markieren, Freigabe widerrufen und Seite neu laden.
- [ ] Eine PDF-Planseite auswählen, als Zeichenhintergrund übernehmen, mit Apple Pencil markieren und das PDF-Protokoll abgleichen. Fingerkontakte bei entsprechender Einstellung prüfen.
- [ ] Die PWA über Safari auf den Home-Bildschirm legen, offline öffnen und nach Logout prüfen.

## MacBook und iCloud

- [ ] App lokal bauen und starten. Nach Ab- und Anmeldung den optionalen Start verifizieren.
- [ ] Archivordner auswählen und Client verbinden. In Web-App und App den aktuellen Kontakt bzw. die Warteschlange prüfen.
- [ ] Mac ausschalten. Weitere Beiträge freigeben. Mac wieder starten und ausstehende IDs sowie Prüfsummen abgleichen.
- [ ] Während einer Übertragung das Netz trennen. Fortsetzung und identische Zielpfade prüfen.
- [ ] Gleichlautende und absichtlich geänderte Datei als vorhandenes Ziel prüfen. Im Konfliktfall darf die Datei unverändert bleiben.
- [ ] Fehler wegen Platzmangel in einem isolierten Testordner simulieren. Online-Original muss erhalten bleiben.
- [ ] Nach einer zunächst ausstehenden iCloud-Synchronisierung die Statusaktualisierung in der Web-App und die weiterhin erforderliche Admin-Bestätigung prüfen.
- [ ] Cloudkopie separat laden und bestätigen. Vor Ablauf der Sicherheitsfrist und ohne korrekte Prüfsumme darf keine Bereinigung möglich sein.
- [ ] In einem isolierten Datensatz die Bereinigung nach Ablauf der Frist und die Wiederherstellung mit richtiger und falscher Datei prüfen.
- [ ] Client widerrufen. Neue Aufträge müssen gesperrt sein. Bereits separat ausgestellte Download-URLs können höchstens bis zu ihrem Ablauf gelten.

## Export und Hosting

- [ ] Export mit verfügbaren Originalen sowie mit einem ausschließlich archivierten Original ausführen.
- [ ] Teil 0, Online-Teile und iCloud-Originale auf dem Mac zu einem vollständigen Projektarchiv verbinden. Manifest, HTML-Medien, XLSX und Prüfsummen vergleichen.
- [ ] Das vollständige ZIP auf einen separaten Datenträger kopieren, entpacken und stichprobenartig prüfen.
- [ ] Datenbank, Test-Auth und private Storage-Dateien in einer zweiten isolierten Instanz wiederherstellen.
- [ ] Domainwechsel mit Testalias, Auth-Redirect, QR und Mediensichtbarkeit prüfen.
- [ ] Vercel Deployment Protection und App-Berechtigungen separat abnehmen.

## Casa del Holei auf iPhone, Android und iPad

- [ ] In einem privaten Safari- oder Chrome-Fenster erscheint ohne Einladung ausschließlich die neutrale Startseite.
- [ ] Auf zwei Geräten öffnet der gemeinsame QR-Code ohne Vercel- oder Supabase-Anmeldung das Bautagebuch.
- [ ] Admin und Besucher sehen nur ihre eigenen Navigationsziele. In Hoch- und Querformat bleiben die unteren Links und der Schließen-Button erreichbar.
- [ ] Ein Neuer Bautag startet mit dem Berliner Datum. Fotos aus Mediathek und Kamera, ein Video, ein HEIC-Foto und eine Datei aus iCloud Drive oder Android-Dateien wählen.
- [ ] Dasselbe Foto erneut wählen, Bilder sortieren, Titelbild wechseln und nach Veröffentlichung ein weiteres Foto ergänzen. Besucher sehen nur ausdrücklich freigegebene Vorschauen.
- [ ] Gastformular mit vorausgewähltem Bautag und Pflichtfeldern ausfüllen. Netz bei einem Upload kurz ausschalten und danach erneut senden. Der Beitrag erscheint genau einmal im Medieneingang.
- [ ] Beitrag freigeben. Namen, Datum, Text und Medien beim Bautag prüfen. Galerie filtern, Vollbild öffnen und per Wischen zum nächsten Foto wechseln.
- [ ] Gemeinsamen Zugang deaktivieren. Aktualisieren und direkten Medienlink in beiden Gastsitzungen prüfen.
- [ ] Im Bereich „iCloud & Speicher“ die neuen Originale in der Warteschlange sehen. Auf dem Mac Sync anstoßen und prüfen, dass bestehende Pfade weiter verwendet werden.
