# Datenschutzerklärung / Privacy policy – SyntaxShield (ENTWURF / DRAFT)

> Entwurf zur Prüfung durch den Betreiber. Vor Veröffentlichung: Name und ladungsfähige Anschrift
> des Verantwortlichen einsetzen. Hosting der Schnellkorrekturen: GitHub Pages (D4, entschieden 2026-12-01).
> Draft for review; fill in controller details before publishing. Quick-fix hosting: GitHub Pages (D4).

## Deutsch

**Verantwortlicher:** [Name, Anschrift, E-Mail – einzusetzen]

**Kurzfassung:** SyntaxShield erhebt keine personenbezogenen Daten. Die Erweiterung sendet keine
Telemetrie, keine Nutzungsstatistiken und keine besuchten Adressen an uns oder an Dritte.

1. **Verarbeitung auf dem Gerät.** Zum Blockieren wertet der Browser die Filterregeln selbst aus
   (declarativeNetRequest). Einstellungen, eigene Filter und Ausnahmen speichert SyntaxShield nur im
   Speicher der Erweiterung auf deinem Gerät. Für Einstellungen, die du ausdrücklich nutzt, ist das nach
   § 25 Abs. 2 Nr. 2 TDDDG unbedingt erforderlich.
2. **Schnellkorrekturen (optional, standardmäßig aus).** Schaltest du sie ein, ruft SyntaxShield
   höchstens einmal täglich eine signierte Regeldatei von `jc13376099.github.io` (GitHub Pages, betrieben von GitHub Inc.) ab.
   - Dabei verarbeitet der Server technisch bedingt deine IP-Adresse, Datum und Uhrzeit sowie den
     User-Agent. Es werden keine Cookies gesendet.
   - Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Unser berechtigtes Interesse ist die Auslieferung
     aktueller Filterkorrekturen.
   - Hosting: GitHub Pages (GitHub, Inc., USA). Wir selbst erhalten und speichern keine Zugriffsdaten.
     GitHub verarbeitet die Server-Logs in eigener Verantwortung, siehe
     https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement. Für Übermittlungen
     in die USA ist GitHub nach dem EU-US Data Privacy Framework zertifiziert [vor Veröffentlichung prüfen].
3. **Eigene Filterlisten (ab Version 2, optional).** Abonnierst du eine Liste, ruft der Browser sie
   direkt beim jeweiligen Anbieter ab. Dieser sieht deine IP-Adresse. Es gelten dessen
   Datenschutzbestimmungen.
4. **„Seite ist kaputt“-Meldung (optional).** Es öffnet sich nur ein vorausgefüllter GitHub-Link.
   Gesendet wird erst, wenn du dort selbst absendest. Dann gilt die Datenschutzerklärung von GitHub.
5. **Synchronisation (ab Version 2, abschaltbar).** Kleine Einstellungen (Modi, Ausnahmen, aktive Listen,
   Listen-Adressen, Domain-Regeln) können über die Synchronisation deines Browsers übertragen werden,
   sofern du sie im Browser aktiviert hast (Anbieter: Google, Microsoft, Mozilla bzw. Apple). Eigene
   Filter werden nicht synchronisiert. Abschaltbar unter Einstellungen → Allgemein → Synchronisation.
6. **Deine Rechte:** Auskunft, Berichtigung, Löschung, Einschränkung, Widerspruch (Art. 15–21 DSGVO)
   sowie Beschwerde bei einer Aufsichtsbehörde.

**Limited-Use-Erklärung (Chrome Web Store):** Die Nutzung von Informationen, die SyntaxShield über
Google-APIs erhält, entspricht der Chrome Web Store User Data Policy einschließlich der Limited-Use-Anforderungen.

## English

**Controller:** [name, address, e-mail – to be filled in]

**Summary:** SyntaxShield does not collect personal data. No telemetry, no usage statistics and no
visited addresses are sent to us or to third parties.

1. **On-device processing.** The browser itself evaluates the blocking rules (declarativeNetRequest).
   Settings, your own filters and exceptions are stored only in the extension storage on your device.
2. **Quick fixes (optional, off by default).** If you enable them, SyntaxShield downloads a signed
   rules file from `jc13376099.github.io` (GitHub Pages, operated by GitHub, Inc.) at most once a day.
   - For technical reasons the server processes your IP address, the date and time, and the user agent.
     No cookies are sent.
   - Legal basis: Art. 6(1)(f) GDPR. Our legitimate interest is delivering up-to-date filter fixes.
   - Hosting: GitHub Pages (GitHub, Inc., USA). We do not receive or store any access data ourselves.
     GitHub processes server logs under its own responsibility, see
     https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement. For transfers to
     the USA, GitHub is certified under the EU-US Data Privacy Framework [verify before publishing].
3. **Custom list subscriptions (version 2, optional).** If you subscribe to a list, the browser fetches
   it directly from that list's provider, who sees your IP address.
4. **"Page broken" report (optional).** This only opens a pre-filled GitHub link. Nothing is sent
   unless you submit it there yourself.
5. **Sync (version 2).** Small settings may be synced through your browser's sync, if you enabled it.
6. **Your rights** under Art. 15–21 GDPR, and the right to lodge a complaint with a supervisory authority.

**Limited Use (Chrome Web Store):** SyntaxShield's use of information received from Google APIs
adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.
