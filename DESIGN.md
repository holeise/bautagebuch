# Design

„Casa del Holei“ ist die Marke. „Unser Zuhause. Unsere Geschichte.“ ist der Untertitel.

## Warm & Home

| Farbe | Hexwert | Verwendung |
| --- | --- | --- |
| Terrakotta | `#AD6E52` | Akzente und Illustration |
| Sand | `#CBB69B` | Warme Flächen im Designsystem |
| Beige | `#E5D7C3` | Flächen und Fortschrittsspur |
| Creme | `#FBF7F0` | Seitenhintergrund |
| Espresso | `#493E35` | Standardtext |
| Dunkles Terrakotta | `#763C29` / `#874730` | Links, Fokus und primäre Schaltflächen |

DM Serif Display setzt die Titel, DM Sans die Fließtexte und Formulare. Beide Schriften werden lokal aus den Fontsource-Paketen geladen und stehen unter der SIL Open Font License. Lucide-Icons werden dekorativ ausgeblendet, wenn Text dieselbe Funktion benennt. Das Titelmotiv besteht aus CSS-Flächen und einem Haus-Icon. Es ist als Platzhalter gekennzeichnet.

## Layout und Zustände

Die obere Navigation zeigt bis einschließlich 720 px ein aufklappbares Menü. Escape schließt das Menü und setzt den Fokus auf den Auslöser zurück. Ein Sprunglink führt zum Hauptinhalt. Das Projekt-Dashboard nutzt auf breiteren Bildschirmen ein zweispaltiges Titelmotiv und mehrspaltige Karten. Interaktive Bedienelemente haben sichtbare Fokusmarkierungen und eine Mindesthöhe von 44 px.

Leerzustände benennen den fehlenden Inhalt. Kennzahlen basieren auf gespeicherten freigegebenen Daten. Ein explizit gesetzter Fortschritt von 0 % wird als solcher angezeigt. Asynchrone Formulare zeigen Lade- und Rückmeldestatus. Texte und Fehlermeldungen bleiben in deutscher Sprache. Datumsangaben werden mit `de-DE` und Zeitzone Europe/Berlin formatiert.

Axe überprüft die Einstiegsrouten auf automatisiert erkennbare WCAG-A/AA-Verstöße. Das Test-Setup prüft Layoutbreiten und Tastaturinteraktionen in Chromium. Reale Geräte und Safari gehören zur manuellen Abnahme.


## Fortsetzung

Der Besucherbereich führt Bildgalerien, Bautag, Gastbeiträge und Medienblöcke über die vorhandenen Warm-&-Home-Flächen zusammen. Die Verwaltung gruppiert Bautagebuch, Bauverwaltung und Projekt. Native Datei-, Foto- und Kameraauswahl, Statusmeldungen und Freigabeaktionen unterstützen die Touch-Bedienung. Zeichenflächen verwenden Pointer Events und bieten zusätzlich die individuelle Bearbeitung vorhandener Striche. Die Installation in Safari ist unter `/installieren` beschrieben. Der Service Worker zeigt bei fehlender Verbindung einen neutralen Hinweis.

## Archiv und Freigabe

In der Administration zeigt **iCloud & Speicher** den Unterschied zwischen lokal verifizierter Kopie, bestätigtem Cloud-Archiv und Online-Original. Gefährliche Aktionen sind vom Status getrennt, beschriftet und einzeln zu bestätigen. Konfigurierte Grenzen werden zusammen mit registrierten und reservierten Bytes gezeigt. Der Mac nutzt eine Menüleistenansicht mit Anzeige für Übertragung, letzte geprüfte Kopie und Fehler.

**Online-Veröffentlichung** steht neben den Einladungslinks. Inhalte bleiben bis zur jeweiligen Freigabe privat. In der Galerie und im Bautag bleibt die Wiedergabe im Browser über native Video-Steuerelemente verfügbar. Karten laden kleine Bildvorschauen, die große Vorschau wird erst beim Öffnen abgerufen. Klarer Tastaturfokus, sichtbare Bestätigungen und Touch-Flächen folgen dem Warm-&-Home-Design.

Eine Seite aus einem privaten PDF-Plan lässt sich als Bildhintergrund in der Besprechung verwenden. Das PDF bleibt als eigener Anhang erhalten. Striche liegen getrennt vom Hintergrund und können rückgängig gemacht oder einzeln geändert werden. Die Stiftoberfläche kann Fingerkontakte ignorieren. Eine Prüfung von Apple-Pencil-Eingaben und Handballenauflage auf einem realen iPad steht aus.

Die Startseite von Casa del Holei zeigt das Titelbild und aktuelle Bautage mit großen Bildkacheln. Besucher erhalten auf Telefon und Tablet eine untere Navigation. Die mobile Admin-Navigation führt direkt zu „Neuer Bautag“. Sekundäre Verwaltungsfunktionen stehen gebündelt unter „Weitere Verwaltung“. Karten, Medienraster und vertikal angeordnete Formulare bilden die schmalste Ansicht. Fokus, untere Safe Area und ein veränderter Tastaturviewport werden bei der Darstellung berücksichtigt.
