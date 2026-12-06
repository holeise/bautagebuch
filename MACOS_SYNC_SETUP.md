# Casa del Holei Sync auf dem MacBook

Der Quellcode liegt unter `macos/`. Die App benötigt macOS 14 oder neuer und die Xcode Command Line Tools mit Swift 5.9 oder neuer. Der lokale Build benötigt keinen bezahlten Apple-Developer-Account. Resultat ist ein lokal ad hoc signiertes App-Bundle. Kompilierung, Verhalten der Anmeldung und iCloud-Synchronisierung müssen auf dem vorgesehenen Mac geprüft werden.

## Lokal bauen und starten

1. Lade den freigegebenen Entwicklungsbranch aus GitHub als ZIP herunter oder klone ihn mit Git. Speichere den Arbeitsordner lokal auf dem Mac.
   Alternativ im Terminal klonen und in den Projektordner wechseln.

   ```sh
   git clone --branch phase-3-icloud https://github.com/holeise/bautagebuch.git
   cd bautagebuch
   ```

2. Öffne **Terminal**. Wenn `xcode-select -p` kein Werkzeugverzeichnis meldet, starte `xcode-select --install` und schließe die Installation ab.
3. Wechsle im Terminal in den Ordner des ausgepackten Repositorys. Führe diese Befehle aus.

   ```sh
   bash macos/build-app.sh
   open macos/dist
   ```

4. Kopiere **Casa del Holei Sync.app** aus Finder nach **Programme**. Beende bei einer Aktualisierung vorher die alte App. Verwende anschließend die neue App mit der bestehenden Verbindung und dem bisherigen Archivordner. Das Haussymbol erscheint in der Menüleiste.
5. Melde dich auf der Web-App an und öffne **Admin → iCloud & Speicher → Mac-Clients**. Erstelle einen Zugang mit einem eindeutigen Namen, etwa **Büro-Mac**. Kopiere den einmal angezeigten Code.
6. Gib in der Menüleisten-App die kanonische HTTPS-Adresse des Preview-Projekts ohne Pfad und den Code ein. Wähle **Verbinden**. Der Code wird im Schlüsselbund abgelegt.
7. Wähle **iCloud-Drive-Ordner auswählen** und den in Finder angelegten Zielordner. Wähle **Jetzt synchronisieren**. Die Warteschlange wird auch im Hintergrund etwa alle 90 Sekunden abgefragt.
8. Aktiviere bei Bedarf **Nach Anmeldung starten**. Wenn macOS die Freigabe verlangt, prüfe **Systemeinstellungen → Allgemein → Anmeldeobjekte & Erweiterungen**. [Apple-Dokumentation zu SMAppService](https://developer.apple.com/documentation/servicemanagement/smappservice)

## Betrieb und Fehler

- Beim nächsten Start fragt der Mac die zentrale Warteschlange wieder ab. Unterbrochene Downloads bleiben im lokalen Anwendungsordner erhalten. Sobald die Download-Warteschlange leer ist, prüft der Client die iCloud-Hinweise seiner bereits kopierten Dateien erneut. Liefert Storage keinen gültigen Bytebereich, startet der Client den Download neu.
- Bei Prüfsummenabweichung bleibt das Online-Original erhalten. Prüfe Fehler und freien Platz im Menüleistenfenster und in der Web-App. Erneute Versuche verwenden den gleichen Zielpfad.
- Zur Prüfung einer separat geladenen iCloud-Datei gib im Terminal `shasum -a 256 ` ein, ziehe die Datei in das Terminalfenster und drücke die Eingabetaste. Vergleiche die ersten 64 Hexadezimalzeichen mit dem angezeigten Wert und übernimm sie in das Bestätigungsfeld.
- Beim Wechsel des Mac oder der Domain widerrufst du den alten Zugang in der Web-App und erzeugst einen neuen. Vorhandene Originale bleiben im gewählten Ordner. Ein alter Code lässt sich nach dem Widerruf serverseitig nicht weiterverwenden.
- Bei aktivem Vercel Deployment Protection muss der Mac-Sync-Endpunkt auf der Test-URL erreichbar sein. Teste ihn nur mit einer isolierten Datenbank. Die Admin- und Gastberechtigungen der App gelten unabhängig vom Schutz auf Vercel.

## Struktur

Das Archiv enthält `Unser Hausbau/<Jahr>/<Datum – Bautag>/Originalfotos`, `Originalvideos`, `Dokumente` und `Audio`, soweit diese Kategorien für einen Bautag vorkommen. Für unzugeordnete Originale, Rechnungen, Besprechungen und Mängelfotos werden Herkunftsordner verwendet. Auf dem Mac erzeugte Baubücher und Projektarchive können unter `Projektarchive` abgelegt werden. Eine automatische Archivierung redaktioneller Tagesberichte als eigene Dateien steht aus. Die Datenbank speichert den verifizierten Archivpfad und die Zuordnung unabhängig voneinander.
