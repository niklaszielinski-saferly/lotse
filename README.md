# Lotse

Adaptiver KI-Life-Manager, Arbeitstitel. Jarvis versteht, organisiert und managt den Alltag eines Menschen und handelt nur nach Freigabe.

Konzept und Bauplan: siehe Konzeptpapier „Jarvis als Produkt“ im Projekt.

## Grundsätze

- **Getrennt von Niklas' Jarvis.** Eigenes Repo, eigene Container, eigene Datenbank, eigene Subdomain, eigene API-Schlüssel. Keine Daten fließen zwischen den Systemen.
- **Mehrnutzerfähig von Anfang an.** Jede Tabelle hat `user_id`, Postgres Row Level Security erzwingt die Trennung.
- **Nichts verlässt das System ohne Freigabe.** Aktionen laufen nur mit gültigem Freigabe-Token.
- **Jeder Fakt kennt seine Quelle.** Erkanntes verweist auf Dokument und Stelle.

## Aufbau

| Ordner | Inhalt |
| --- | --- |
| `apps/api` | HTTP-API (Node 22, TypeScript, Fastify) |
| `packages/db` | Datenmodell des Lebensgraphen und Migrationen (PostgreSQL 16 + pgvector) |
| `deploy` | Docker Compose für Staging auf dem Server |
| `docs` | Architektur und Entscheidungen |

## Was schon geht

- Anmeldung mit Einladungscode, Passwort (scrypt) und optionaler Zwei-Faktor-Anmeldung (TOTP)
- Jetzt: Begrüßung, Ampel und Morgen-Briefing aus festen Regeln
- Gespräch: persönlicher Chat mit Verlauf und Belegen; ohne KI-Schlüssel antwortet ein ehrlicher Platzhalter
- Aufgaben: Fristen anlegen und erledigen, Freigabe-Karten mit Ja und Nein
- Eingang: Briefe als Foto oder PDF, verschlüsselt gespeichert (AES-256-GCM)
- Aktionsprotokoll: alles, was passiert, nur ergänzbar
- Postfach: iCloud per IMAP mit App-Passwort, nur lesend, alle 10 Minuten
- Geld-Radar: doppelte Abbuchungen, Preiserhöhungen, Gebühren, Ansprüche aus dem Kennenlernen und ein kurzer Ja-Nein-Check (Flug, Bahn, Kaution, Nebenkosten, Sparzulage, Rundfunkbeitrag). Beim Erledigen zählt, was wirklich zurückkam; die Bilanz „Unnoise hat mir X € zurückgeholt“ lässt sich als Bild teilen, ohne Anbieter oder Daten
- Pearl zurücksetzen (unter „Mehr“ → Meine Daten): löscht Gespräche, Kennenlernen, Netz, Briefe, Fristen, Verträge, Tresor und Ziele nach Passwort und getipptem ZURÜCKSETZEN. Konto, Tarif, Verbindungen, Geteiltes und die KI-Zähler bleiben
- KI-Kosten: Tokens und Euro je Aufruf in `ai_usage`, Gesamtbudget pro Tag, Monat und für Free/Probezeit (`KI_BUDGET_*`), Übersicht für den Betreiber unter „Mehr“ → KI-Kosten
- Backup: verschlüsselte Gesamtsicherung inkl. FILES_KEY, nächtlich per iOS-Kurzbefehl in iCloud Drive, Wiederherstellung per Skript (siehe [docs/backup.md](docs/backup.md))

## Bezahlen (Stripe)

- Buchen über Stripe Checkout, Wechseln, Kündigen, Zahlungsart und Rechnungen im Stripe-Kundenportal (unter „Mehr“ → Dein Tarif).
- Stripe meldet jede Abo-Änderung an `POST /api/stripe/webhook` (Signatur wird geprüft, jedes Ereignis zählt nur einmal). Daraus setzt die API `users.plan`. Endet ein Abo, geht es auf Free: Pearl schweigt, Daten bleiben vollständig.
- Preise inklusive MwSt., Rechnungen mit deutscher Umsatzsteuer über Stripe Tax. Ein Tarif Pearl (12 € im Monat oder 120 € im Jahr, Lookup-Keys `unnoise_pearl_monat` und `unnoise_pearl_jahr`), ein Kundenportal zum Wechseln zwischen Monat und Jahr. Kein Gründerpreis, kein Preistest mehr.
- Wer noch in der Probezeit bucht, zahlt erst ab deren Ende. Wer sein Konto löscht, dessen Abo endet sofort.
- Einrichten: `STRIPE_SECRET_KEY=sk_test_... npm run stripe:einrichten -w @lotse/api`, dann in Stripe einen Webhook auf `<PUBLIC_BASE_URL>/api/stripe/webhook` mit den Ereignissen `checkout.session.completed`, `invoice.paid`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` anlegen und dessen `whsec_...` als `STRIPE_WEBHOOK_SECRET` setzen.
- Creator-Codes (Partnerprogramm, keine Gage): Wer über einen Code kommt, zahlt in den ersten 12 Monaten 10 % weniger (Coupon `unnoise_pearl_partner_10`; nicht zusammen mit dem Studienrabatt, es gilt der höhere). Der Creator bekommt 10 % des Nettobetrags der ersten 12 bezahlten Rechnungen, fällig 30 Tage nach Zahlung. Dafür braucht der Webhook zusätzlich das Ereignis `invoice.paid`. Verwaltung unter „Mehr“ → Creator (nur Betreiber), Follower-Link `<PUBLIC_BASE_URL>/#code/LENA`, Creator sehen ihre Summen über einen persönlichen Einblick-Link. In der Beta kann ein Code eine feste Zahl Beta-Plätze öffnen. Ausgezahlt wird per Überweisung mit Gutschrift, in der App nur als ausgezahlt markiert.
- Rechtliches beim Buchen: Pflicht-Häkchen im Checkout (AGB und sofortiger Start, Hinweis zum Widerruf), Hinweis „zahlungspflichtig“ am Kauf-Button, Fußzeile mit AGB, Widerrufsbelehrung und Kündigungsweg auf jeder Rechnung. Kündigungsbutton nach § 312k BGB unter „Mehr“ und öffentlich ohne Anmeldung unter `/kuendigen` (app.unnoise.app/kuendigen): Name, E-Mail, Zeitpunkt, „Jetzt kündigen“. Bestätigung in Textform per Mail über Resend (`RESEND_API_KEY`), auch wenn kein Abo gefunden wurde; die Antwort der Seite verrät nicht, ob es ein Konto gibt. Für das Häkchen muss die AGB-Adresse in Stripe unter Einstellungen → Öffentliche Details stehen.
- Testkarte: 4242 4242 4242 4242, beliebiges Datum in der Zukunft, beliebige Prüfziffer.

## Entwickeln

```bash
npm install
npm run typecheck
TEST_ADMIN_DATABASE_URL=postgres://user@localhost:5432/postgres npm test -w @lotse/api
```

Die Tests legen eine eigene Datenbank an, wenden alle Migrationen an und prüfen unter anderem, dass Nutzer A nie Daten von Nutzer B sieht.

## Staging (Podman auf dem Server)

```bash
cp .env.example .env   # Werte setzen, Rechte 600
podman-compose -f deploy/docker-compose.staging.yml --env-file .env up -d --build
curl http://127.0.0.1:4100/health
```

Bei Updates: `podman-compose ... build` und danach `up -d --force-recreate`, sonst startet Podman den alten Container wieder.

## Produktion

Produktion nutzt `deploy/docker-compose.production.yml` (`NODE_ENV=production`, KI nur über Bedrock in der EU). Die API bricht den Start ab, wenn `DATABASE_URL` oder `FILES_KEY` fehlen, und warnt bei Resten aus dem Staging (z. B. `ANTHROPIC_API_KEY`, Stripe-Testschlüssel). Umstellen siehe Kopf der Datei; Projektname und Volumes bleiben gleich, die Daten auch.

Das Image wird mit `npm ci` exakt aus der `package-lock.json` gebaut. Paketupdates also immer mit `npm install` lokal, Lockfile mit committen.

Migrationen wendet die API beim Start selbst an. Neue Tabellen nur als neue Migrationsdatei, bestehende nie ändern.

## MVP-Reihenfolge (10 Wochen)

1. Woche 1–2: Grundgerüst, Anmeldung, Mandantentrennung, Staging
2. Woche 2–4: Lebensgraph, Dokumenteingang per Foto und PDF, Einordnung mit Quelle
3. Woche 4–6: Mail-Anbindung, Fristen, Ampel und Morgen-Briefing
4. Woche 6–7: Onboarding-Gespräch, entstehende Lebensbereiche
5. Woche 7–9: Freigabe-Karten, Mailversand, Aktionsprotokoll, Gespräch
6. Woche 9–10: Niklas als erster Testnutzer, dann 10 Testnutzer
