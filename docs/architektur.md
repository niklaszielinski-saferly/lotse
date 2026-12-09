# Architektur

Fünf Schichten: Quellen → Verstehen → Lebensgraph → Planen → Handeln. Zwischen Planen und Handeln steht immer die Freigabe durch den Menschen.

## Entscheidungen

| Nr. | Entscheidung | Grund |
| --- | --- | --- |
| 1 | Eigenes Repo und eigenes Staging, getrennt von Niklas' Jarvis | Echte Fristen dürfen nie durch Experimente gefährdet werden |
| 2 | PostgreSQL mit Row Level Security pro Nutzer | Mandantentrennung in der Datenbank erzwingen, nicht nur im Code |
| 3 | pgvector in derselben Datenbank | Ein System statt zwei für das MVP |
| 4 | Node 22 + TypeScript + Fastify | Schnell, verbreitet, gut für KI-Anbindung |
| 5 | Modellmix: Haiku einordnen, Sonnet Gespräch, Opus Autopilot und Entwürfe | Kosten pro Nutzer um 10 € im Monat halten |
| 6 | Proposals + unveränderliches action_log | Nichts ohne Freigabe, alles nachvollziehbar |

## Wechsel von Jarvis zu Lotse

Beide laufen parallel. Sobald Lotse alles kann, was Jarvis heute für Niklas leistet, werden seine Daten per einmaligem Import übernommen und Jarvis abgeschaltet.

## Post lesen

Jedes neue Dokument (Foto, PDF, Mail) bekommt den Status `wartet_auf_ki`. Ein Leselauf (`src/lesen.ts`) startet direkt nach einem Upload, nach jedem Mailabruf und alle 5 Minuten. Er läuft pro Nutzer mit dessen Rechten und gibt der KI immer genau ein Dokument.

Die KI liefert per JSON-Schema: Titel, Erklärung in einfacher Sprache, Absender, Lebensbereich, Ampel, ob es Werbung ist, und Aufgaben (Art, Titel, Fälligkeit, Betrag, wörtliche Fundstelle). `parseReading` prüft alles, bevor es gespeichert wird. Daraus entstehen Kontakt, Bereich und Fristen mit Verweis auf das Dokument.

Die KI läuft nur über Amazon Bedrock in Frankfurt mit EU-Inferenzprofil (`AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` oder `AWS_BEARER_TOKEN_BEDROCK`, `AWS_REGION=eu-central-1`, `BEDROCK_MODEL=eu.anthropic.claude-sonnet-5-5`). Eine Region oder ein Modell außerhalb der EU schaltet die KI ab. Einzige Ausnahme ist der Prototyp auf Staging: `KI_PROVIDER=anthropic` mit `ANTHROPIC_API_KEY` nutzt die Anthropic-API direkt (außerhalb der EU). Das greift nur mit `NODE_ENV=staging`, sonst bleibt es bei Bedrock. Im Testbetrieb ist Pearl ausschließlich für Betreiber-Konten wach, alle anderen bekommen keine KI, egal welcher Tarif, und der Betreiber sieht in der App einen Hinweis „Testbetrieb“. Ohne Zugang passiert nichts, die Dokumente warten. Nach drei Fehlversuchen steht das Dokument auf `fehler` und lässt sich in der App neu anstoßen (`POST /api/documents/:id/lesen`). HEIC-Fotos kann die KI nicht lesen, sie werden sofort als nicht lesbar markiert.

## Gespräch, Entwürfe, Kostenbremse

Das Gespräch bekommt alles, was Lotse über den Nutzer weiß: Fristen mit Betrag, Absender, Bereich und Fundstelle, gelesene Dokumente, Kontakte, Lebensbereiche und die Antworten aus dem Kennenlernen. Private Antworten sind markiert und werden nur angesprochen, wenn der Nutzer selbst davon anfängt.

`POST /api/documents/:id/entwurf` schreibt einen Antwortentwurf. Was dem Nutzer wichtig ist, gibt er als `wunsch` mit. Verschickt wird nie etwas: Die App bietet Kopieren und „Als Mail öffnen“ an.

Kostenbremse (`src/budget.ts`, Tabelle `ai_usage`): Tageslimits pro Person und Bereich, anpassbar über `AI_LIMIT_GESPRAECH`, `AI_LIMIT_LESEN`, `AI_LIMIT_ENTWURF` und `AI_LIMIT_KENNENLERNEN`. Ist das Limit erreicht, antwortet das Gespräch freundlich ohne KI. Das Kennenlernen nimmt dann den Fragebaum, Post wartet bis morgen, und Entwürfe gibt es erst am nächsten Tag wieder.

## Pearl handelt

Pearl bereitet Kündigungen, Widersprüche, Anträge und Antworten fertig vor (`src/handeln.ts`, `src/handeln-routes.ts`). Jede Aktion ist eine Freigabe (`proposals`, Arten `kuendigung`, `widerspruch`, `antrag`, `antwort`), deren `payload` genau das enthält, was rausgeht. Quellen: ein Vertrag (feste Vorlage), ein Brief oder eine Mail (KI-Entwurf über `ai.draft`, ohne KI eine Vorlage mit [Lücken]) oder ein Fund aus dem Geld-Radar (Radar-Brief oder formloser Antrag aus dem Anspruchs-Check).

Wege: `mail` aus dem eigenen Postfach per SMTP (iCloud: `smtp.mail.me.com:587` mit demselben App-Passwort, Kopie an den Nutzer), `brief` über einen Druck- und Versanddienst (Schnittstelle `BriefDienst`, noch ohne Anbieter) und `selbst` (PDF oder Text, der Nutzer schickt). Welche Wege erlaubt sind, hängt an der Form: Kündigung von Verbraucherverträgen in Textform, also auch per Mail; Widerspruch gegen einen Bescheid nur mit Unterschrift, also nie per einfacher Mail.

Sicherungen: Senden aus dem Postfach ist eine eigene Erlaubnis (`mail_accounts.send_allowed`). Raus geht nur, was den Status `freigegeben` mit `approved_at` hat; ein atomarer Wechsel auf `sendet` verhindert doppelten Versand. Text mit offenen [Lücken] geht nicht raus. Höchstens 10 Sendungen pro Tag. Im Protokoll stehen Freigabe und Versand mit SHA-256-Prüfsumme des Textes. Danach: Vertrag auf gekündigt, Antwort-Aufgaben aus dem Brief erledigt, Nachhaken nach 14 bis 28 Tagen.
