# Lotse

Code von **Pearl von Unnoise**. Die App heißt Pearl, Unnoise ist die Marke dahinter (Verträge, Tarife, Rechtstexte, Rechnungen). `lotse` ist nur noch der Name des Repos. Aktueller Stand: Version 0.3.0.

Pearl ist ein persönlicher Life Manager: Sie lernt das Leben eines einzelnen Menschen kennen, ordnet, was ansteht, und handelt nur nach Freigabe. Es gibt keine thematische Nische; Briefe, Verträge und Fristen sind Werkzeuge, nicht der Kern.

## Grundsätze

- **Mehrnutzerfähig von Anfang an.** Jede Tabelle hat `user_id`, Postgres Row Level Security erzwingt die Trennung.
- **Nichts verlässt das System ohne Freigabe.** Aktionen laufen nur mit gültigem Freigabe-Token.
- **Jeder Fakt kennt seine Quelle.** Erkanntes und Gemerktes verweist auf Dokument, Gespräch und Stelle.
- **KI nur in der EU.** Bedrock in Frankfurt (eu-central-1), ohne Umweg über andere Regionen.
- **Ruhig und ohne Emojis.** Icons nur als SVG, Qualität über Schrift, Abstände und Glas statt über Effekte.

## Aufbau

| Ort | Inhalt |
| --- | --- |
| `apps/api` | API (Node 22, TypeScript, Fastify) und Web-App in `apps/api/public` |
| `packages/db` | Datenmodell und Migrationen (PostgreSQL 16 + pgvector) |
| `deploy` | Docker Compose für Staging und Produktion auf dem Server |
| `docs` | Architektur und Backup |
| Branch `claude/project-thread-t0j7t2` | Website unnoise.app (`apps/web`, eigene Historie, Vercel-Projekt unnoise-web) |

## Die App

Vier Tabs: **Übersicht** (dein Leben in Bereichen, als Nächstes, Morgenrunde), **Kalender** (Tag, Woche, Monat, Ruhemodus, Fokus), **Pearl** (Gespräch, deine Pearl als Kugel mit Wolke, Netz zum Eintauchen) und **Suche** (über alles, auch nach Bedeutung). Die Einstellungen liegen hinter dem Profilbild.

## Was schon geht

- Anmeldung mit Passwort (scrypt) und optionaler Zwei-Faktor-Anmeldung (TOTP), Beta-Codes und offene Registrierung
- Gespräch mit Pearl: persönliches Gedächtnis mit Quelle und Verlauf („Was Pearl über dich weiß“), Werkzeuge zum Selbst-Nachsehen (Dokumente, Fristen, Verträge, Terminvorschläge nur mit Freigabe), wählbare Sprechweisen
- Bereiche mit Grundart, Vorhaben an Bereichen, gemeinsame Vorhaben mit Album, Begleiten
- Netz und Pearl-Kugel: Wolke aus Bereichen, Gesprächen und Dingen; Pearl-Karte als Fingerabdruck, Verbinden zweier Pearls, freigegebener Bereich („Frag meine Pearl“, Wunschliste, frei/belegt nur nach Einschalten)
- Eingang: Briefe als Foto oder PDF, verschlüsselt gespeichert (AES-256-GCM), Postfach per IMAP nur lesend, Leselimit je Tag (`AI_LIMIT_LESEN`)
- Suche nach Bedeutung: Vektoren über Bedrock (Cohere multilingual) in Frankfurt
- Morgenrunde und Aktivität, Warteschlange in Postgres statt Zeitschleifen
- Übersicht als Gespräch (0.3): Pearl eröffnet mit der Lage seit dem letzten Besuch (`GET /api/lage`, ohne KI) und zeigt genau eine Sache; schnelle Antworten (Erledigt, Später, Brauch ich nicht, Was steht noch an?) laufen ohne KI über die normalen Schnittstellen
- Bereiche als Ordner und Akten (`src/ordner.ts`, `GET /api/bereich/:name/ordner`): je Gegenüber ein Ordner, darüber nach Art gegliedert; mehrere offene Schreiben derselben Art beim selben Gegenüber sind ein Vorgang, das neueste gilt (auch in der Übersicht)
- Großes Aufräumen (`src/aufraeumen.ts`, `public/aufraeumen.js`): Pearl schaut einmal über alles schon Gelesene, macht sich ein Bild, stellt Rückfragen und legt einen Plan in zwei Teilen vor (im Leben, in Pearl). Ein KI-Aufruf auf Kurzfassungen (Zählart `aufraeumen`, Standard 3 am Tag), ohne KI ein Plan aus festen Regeln. Ablegen, Abhaken, Zusammenlegen und Ruhen lassen nur nach Ja; läuft einmal von selbst, sobald alles Verbundene gelesen ist
- Handeln aus der Aufgabe (`src/handeln.ts`, `public/handeln.js`): neben „Erledigt“ die passende Handlung. Zahlungen mit Überweisungsdaten zum Kopieren (IBAN nur mit stimmender Prüfziffer, beim Lesen gemerkt), „Kann ich gerade nicht zahlen“ mit Bitte um Raten, Stundung oder längere Frist, Antworten, Fristverlängerung, Kündigung, Termin verschieben oder in den Kalender. Vorlagen ohne KI, Senden über die eigene Mail-App (mailto) oder Kopieren; „Von Pearl formulieren lassen“ nutzt den normalen Entwurf (Zählart `entwurf`). Nach „Abgeschickt“ merkt sich Pearl die neue Frist
- Looks (Still, Papier, Unnoise, Kontrast, Aurora, Magazin), Netz 2D/3D, Hinweise „Gut zu wissen“
- „Neu bei Pearl“ in den Einstellungen (Einträge in `apps/api/src/neuigkeiten.ts`, einer je Live-Feature)
- Geld-Radar, Haushalt, Ziele und Tresor sind gebaut, aber hinter dem Schalter `FEATURES` (z. B. `FEATURES=radar,haushalt,ziele,tresor`); ohne ihn zeigt die App sie als „bald“
- Pearl zurücksetzen (Einstellungen → Meine Daten): löscht Gespräche, Kennenlernen, Netz, Briefe, Fristen, Verträge, Tresor und Ziele nach Passwort und getipptem ZURÜCKSETZEN. Konto, Tarif, Verbindungen, Geteiltes und die KI-Zähler bleiben
- KI-Kosten: Tokens und Euro je Aufruf in `ai_usage`, Budget pro Tag, Monat und für Free/Probezeit (`KI_BUDGET_*`), Übersicht für den Betreiber in den Einstellungen
- Aktionsprotokoll: alles, was passiert, nur ergänzbar
- Backup: verschlüsselte Gesamtsicherung inkl. FILES_KEY, Wiederherstellung per Skript (siehe [docs/backup.md](docs/backup.md))
- Testset für die KI: `apps/api/src/eval` (Ablage, Merken, Werkzeuge, Sprechweisen)

## Bezahlen (Stripe)

- Buchen über Stripe Checkout, Wechseln, Kündigen, Zahlungsart und Rechnungen im Stripe-Kundenportal (Einstellungen → Dein Tarif).
- Stripe meldet jede Abo-Änderung an `POST /api/stripe/webhook` (Signatur wird geprüft, jedes Ereignis zählt nur einmal). Daraus setzt die API `users.plan`. Endet ein Abo, geht es auf Free: Pearl schweigt, Daten bleiben vollständig.
- Preise inklusive MwSt., Rechnungen mit deutscher Umsatzsteuer über Stripe Tax. Ein Tarif Pearl (12 € im Monat oder 120 € im Jahr, Lookup-Keys `unnoise_pearl_monat` und `unnoise_pearl_jahr`), ein Kundenportal zum Wechseln zwischen Monat und Jahr. Kein Gründerpreis, kein Preistest mehr.
- Wer noch in der Probezeit bucht, zahlt erst ab deren Ende. Wer sein Konto löscht, dessen Abo endet sofort.
- Einrichten: `STRIPE_SECRET_KEY=sk_test_... npm run stripe:einrichten -w @lotse/api`, dann in Stripe einen Webhook auf `<PUBLIC_BASE_URL>/api/stripe/webhook` mit den Ereignissen `checkout.session.completed`, `invoice.paid`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` anlegen und dessen `whsec_...` als `STRIPE_WEBHOOK_SECRET` setzen.
- Creator-Codes (Partnerprogramm, keine Gage): Wer über einen Code kommt, zahlt in den ersten 12 Monaten 10 % weniger (Coupon `unnoise_pearl_partner_10`; nicht zusammen mit dem Studienrabatt, es gilt der höhere). Der Creator bekommt 10 % des Nettobetrags der ersten 12 bezahlten Rechnungen, fällig 30 Tage nach Zahlung. Dafür braucht der Webhook zusätzlich das Ereignis `invoice.paid`. Verwaltung unter Einstellungen → Creator (nur Betreiber), Follower-Link `<PUBLIC_BASE_URL>/#code/LENA`, Creator sehen ihre Summen über einen persönlichen Einblick-Link. In der Beta kann ein Code eine feste Zahl Beta-Plätze öffnen. Ausgezahlt wird per Überweisung mit Gutschrift, in der App nur als ausgezahlt markiert.
- Rechtliches beim Buchen: Pflicht-Häkchen im Checkout (AGB und sofortiger Start, Hinweis zum Widerruf), Hinweis „zahlungspflichtig“ am Kauf-Button, Fußzeile mit AGB, Widerrufsbelehrung und Kündigungsweg auf jeder Rechnung. Kündigungsbutton nach § 312k BGB in den Einstellungen und öffentlich ohne Anmeldung unter `/kuendigen` (app.unnoise.app/kuendigen): Name, E-Mail, Zeitpunkt, „Jetzt kündigen“. Bestätigung in Textform per Mail über Resend (`RESEND_API_KEY`), auch wenn kein Abo gefunden wurde; die Antwort der Seite verrät nicht, ob es ein Konto gibt. Für das Häkchen muss die AGB-Adresse in Stripe unter Einstellungen → Öffentliche Details stehen.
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
