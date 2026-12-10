# Arbeitsregeln für Casa del Holei

- Lies `PROJECT.md`, den aktuellen Phasenauftrag und relevante bestehende Dateien. Setze nur beauftragte Phasen um. Dokumentiere Entscheidungen, Migrationen und Rückrollmöglichkeiten.
- Arbeite auf einem separaten Branch. Änderungen an `main`, Produktionsdatenbanken, Tarifen und Deployments erfordern eine ausdrückliche Freigabe.
- Speichere keine Schlüssel, Konto- oder sonstigen personenbezogenen Daten im Repository. Verwende getrennte Datenbanken für Entwicklung, Preview und Produktion.
- Prüfe bei jeder privaten Abfrage und Mutation die Session und Projektrolle. Behandle RLS, minimale Grants und sitzungsgeschützte Besucherprojektionen als Vertragsgrenzen. Verwende den Dienstschlüssel serverseitig ausschließlich für autorisierte Auth-Einladungen und eng begrenzte Gastmedien- und Storage-Operationen.
- Stelle nur bewusst freigegebene Inhalte für eingeladene Besucher bereit. Halte Originalmedien und interne Daten privat. Gib keine unbestätigten Kennzahlen als echte Messwerte aus.
- Verwende Deutsch, Datumsformatierung für Europe/Berlin und EUR für spätere Beträge. Halte die UI tastaturbedienbar und prüfe sie bei 390, 768, 1024 und 1440 px.
- Führe `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` und bei UI-Änderungen `npm run test:browser` aus. Prüfe bei Auth- oder RLS-Änderungen zusätzlich die relevante Supabase-Testmatrix aus `DATABASE.md`. Berichte tatsächliche Ergebnisse und fehlende Prüfumgebungen.
