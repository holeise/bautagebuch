# Design

„Unser Hausbau“ ist die Marke. „Unser Zuhause. Unsere Geschichte.“ ist der Untertitel.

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

Leerzustände benennen den fehlenden Inhalt. Kennzahlen ohne freigegebene Daten erscheinen mit einem Gedankenstrich. Ein explizit gesetzter Fortschritt von 0 % wird als solcher angezeigt. Asynchrone Formulare zeigen Lade- und Rückmeldestatus. Texte und Fehlermeldungen bleiben in deutscher Sprache. Datumsangaben werden mit `de-DE` und Zeitzone Europe/Berlin formatiert.

Axe überprüft die öffentlichen Routen auf automatisiert erkennbare WCAG-A/AA-Verstöße. Das Test-Setup prüft Layoutbreiten und Tastaturinteraktionen in Chromium. Reale Geräte und Safari gehören zur manuellen Abnahme.
