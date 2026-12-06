# iCloud Drive und Fotos einrichten

## Auf dem iPad oder iPhone

1. Öffne **Einstellungen → Apple Account → iCloud**. Aktiviere bei Bedarf **iCloud Drive** und **Fotos**. Überprüfe, dass auf dem bestehenden iCloud-Tarif Platz für die vorgesehenen Originale frei ist.
2. Prüfe in der App **Dateien**, ob deine gewünschten Ordner unter **iCloud Drive** erscheinen. Prüfe in **Fotos**, ob deine iCloud-Fotomediathek die gewünschten Medien enthält.
3. Melde dich auf der eingerichteten Vercel-URL unter **Adminbereich** an. Öffne **Medien** und wähle bei Bedarf einen Bautag.
4. Tippe auf **Fotomediathek oder Dateien**. Im Systemdialog kannst du mehrere Fotos und Videos auswählen. Über **Dateien** oder **Durchsuchen** kannst du auch iCloud Drive, lokale Ordner und eingebundene Dateianbieter auswählen. Die Auswahlmöglichkeiten hängen von der installierten iPadOS- oder iOS-Version ab. Dateien, die nur in iCloud liegen, lädt der Systemdialog bei verfügbarer Verbindung bei der Auswahl.
5. Tippe für neue Aufnahmen auf **Kamera**. Starte den Upload und warte auf die Dateiprüfung. Unter **Medien** kannst du danach Titel, Zuordnung und Freigabe bearbeiten.
6. PDF-, Bild- und Audiodokumente wählst du bei ihrem Ziel aus. Die native Dateiauswahl unterstützt mehrere Dokumente. Öffne zum Beispiel die Rechnung im Budget oder die Besprechung und füge sie unter **Anhänge** hinzu. Audio steht bei Besprechungen zur Verfügung.
7. Wenn ein HEIC-Original gespeichert wird, aber keine Web-Vorschau entsteht, exportiere eine JPEG-Kopie über das Gerät und lade sie für die Galerie hoch. Das HEIC-Original kann weiterhin archiviert werden.

Ein öffentliches Bautagebuch gewährt keinen Uploadzugang. Besucher verwenden die vorhandene Besuchereinladung oder einen Upload-Link. Sie laden ihre Fotos und Videos auf der Website hoch. PDF- und Audiodateien können sie zur privaten Prüfung hinzufügen. Geprüfte und freigegebene Gastdateien gehen in die Warteschlange für den Mac.

## Auf dem MacBook

1. Prüfe in **Systemeinstellungen → Apple Account → iCloud**, ob **iCloud Drive** aktiv ist.
2. Lege in Finder unter **iCloud Drive** einen übergeordneten Zielordner an, etwa `Hausbau-Ablage`. Wähle diesen Ordner später im Client aus. Der Client erzeugt darunter `Unser Hausbau`.
3. Installiere den Client nach [MACOS_SYNC_SETUP.md](MACOS_SYNC_SETUP.md). Verbinde ihn über einen Einmalcode aus **Admin → iCloud & Speicher**.
4. Prüfe nach dem ersten Sync im Finder Größe und Namen. In **iCloud Drive** kannst du über die Spalte **iCloud-Status** beobachten, wann Dateien hochgeladen sind. Der Client zeigt ergänzend den zum Prüfzeitpunkt verfügbaren macOS-Status. [Apple-Anleitung zum iCloud-Status](https://support.apple.com/de-de/guide/mac-help/mchlc994344b/mac)
5. Lade zum unabhängigen Nachweis dieselbe Datei auf einem anderen Gerät oder über iCloud.com. Vergleiche die SHA-256-Prüfsumme mit der Web-App und bestätige erst dann die Datei unter **iCloud & Speicher**. Die macOS-Meldung zur Übertragung ist ein Hinweis für diese Prüfung. [Apple-Dokumentation zum Uploadstatus](https://developer.apple.com/documentation/foundation/urlresourcevalues/ubiquitousitemisuploaded)
6. Lege für längerfristige Sicherung zusätzlich eine Kopie des vollständigen Projektarchivs und des Datenbank-Backups auf einem getrennten Datenträger ab. [BACKUP.md](BACKUP.md)

Bei ausgeschaltetem Mac zeigt die Website weiterhin die bereits in Supabase verfügbaren Vorschauen. Originale können bis zur konfigurierten Projektgrenze angenommen werden. Sobald der reservierbare Platz erschöpft ist, meldet der Upload eine klare Grenze. Die Warteschlange bleibt bis zur nächsten Verbindung bestehen.

Größere Admin-Medien nutzen nach Möglichkeit den signierten Supabase-TUS-Upload in 6-MiB-Schritten. Bei einer Unterbrechung kann die laufende Seite den bestätigten Bytebereich wiederverwenden. Bei ungeeigneter Speicheranbindung steht ein normaler Direktupload als Fallback bereit. Die Browserauswahl und Bearbeitung bleiben in Safari auf echten Geräten zu prüfen. [Supabase-Anleitung zu fortsetzbaren Uploads](https://supabase.com/docs/guides/storage/uploads/resumable-uploads)
