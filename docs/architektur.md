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

## Datenbankrechte

Vier Rollen, von stark nach schwach:

| Rolle | Wer | Darf |
| --- | --- | --- |
| Eigentümer (`POSTGRES_USER`) | Migrationen beim Start, `restore.js` | alles, auch Schema ändern |
| `lotse_server` | `createServerPool`, im Code `sys`: Hintergrundläufe (Mailabruf, Lesen, Mitteilungen, Speicher), Anmeldung und Sitzungen, Stripe, Betreiber-Ansichten, Beitreten per Code, Begleiten | Zeilen über Personen hinweg lesen und schreiben (umgeht RLS). Kein Superuser, keine Schemaänderungen, `action_log` nur ergänzen |
| `lotse_system` | `createAppPool`, im Code `pool` | umgeht RLS **nicht**. Ohne Person dahinter liefert sie aus geschützten Tabellen nichts oder bricht ab |
| `lotse_app` | jede Abfrage im Namen einer Person (`asUser(pool, …)`, `als(pool, …)`) | nur eigene Zeilen; bei Haushalt und Vorhaben alles, wo die Person Mitglied ist |

Regel für neuen Code: Was eine Person sieht oder ändert, läuft über `asUser(pool, …)` oder `als(pool, …)`. `sys` nur, wenn es wirklich mehrere Personen betrifft, vor der Anmeldung oder Mitgliedschaft passiert, oder ein Hintergrundlauf ist. Neue Tabellen mit `user_id` bekommen in ihrer Migration RLS und eine Policy; geteilte Tabellen eine Policy über `lotse_im_haushalt`/`lotse_im_vorhaben`.

## Persönliches Gedächtnis

Pearl baut ihr Wissen über eine Person im Gespräch auf, egal zu welchem Thema (Tabelle `gedaechtnis`, Migration 035). Jede Erinnerung ist ein kurzer Satz mit Quelle (`gespraech` mit Verweis auf die Nachricht, `kennenlernen` oder `du`), Zeitpunkt, Bereich und `privat`. Nichts wird überschrieben: Ändert sich etwas, bekommt die alte Zeile `ersetzt_am` und `ersetzt_durch` und bleibt als Verlauf. Auch eine geänderte Kennenlern-Antwort landet so im Verlauf.

Im Gespräch sieht Pearl die aktuellen Erinnerungen mit Kürzel (G1 …) und liefert in derselben Antwort `merken` (höchstens drei, mit `ersetzt`). Unter der Antwort steht „Gemerkt: …“ mit „vergessen“. Unter „Du“ zeigt „Was Pearl über dich weiß“ alles mit Quelle; die Person ergänzt, korrigiert, markiert als privat oder löscht (Löschen nimmt den Verlauf mit). Im Netz erscheint Privates nur als „Privat“. Gehört zu Export und „Pearl zurücksetzen“.

## Ein Bereichssystem

Lebensbereiche gibt es nur noch an einer Stelle: `life_areas`, mit freien Namen pro Person (Promotion, Kunden, Garten …). Jeder Bereich gehört zu einer von acht Grundarten (`grundart`: arbeit, lernen, geld, wohnen, gesundheit, menschen, freizeit, unterwegs, Liste in `bereiche.ts`). Die Grundart bestimmt Farbe und Regeln, die Person sieht immer ihren eigenen Namen.

- Wer einen Bereich ohne Grundart anlegt, bekommt sie per Trigger aus dem Namen geraten (`bereich_art()`, Migration 036). Unbekannte Namen bleiben neutral. Legt Pearl im Gespräch einen neuen Bereich an, gibt sie die Grundart selbst mit.
- Ziele hängen an `life_area_id` statt an der alten festen Liste. Die API nimmt die id eines eigenen Bereichs, eine Grundart (erster eigener Bereich dieser Art, sonst ein neuer) oder einen alten Schlüssel an. `ziele.bereich` wird nicht mehr geschrieben und bleibt nur für ein Zurückrollen stehen.
- Gesundheitsziele (Art. 9 DSGVO): alles in einem Bereich der Grundart gesundheit braucht die Einwilligung, und ein Widerruf löscht genau diese Ziele.
- Pearl sieht bei den Ablageorten die Grundart in Klammern („Sport (Gesundheit)“) und ordnet Themen auch dann zu, wenn der Bereichsname im Gespräch nicht vorkommt.
- Die App färbt über `farben.js`: `/api/me` liefert `bereichArten` (Name → Grundart), der alte Abgleich über den Namen bleibt als Rückfall.
- Bewusst noch fest: die Vorhaben-Typen (Umzug, Urlaub) sind Vorlagen für Projekte, keine Bereiche. Die Themen der Kennenlern-Fragen bleiben Gesprächsthemen und landen über den Namen in derselben Grundart.

## Pearls Werkzeuge

Pearl kann im Gespräch selbst nachsehen, statt nur mit dem vorab geladenen Kontext zu arbeiten (`werkzeuge.ts`, Schleife in `ClaudeProvider.chat`).

- Lesend: `suchen` (Volltext über Dokumente, Aufgaben samt erledigten, Verträge, frühere Nachrichten, Ziele, Gedächtnis samt überholter Stände), `dokument_lesen` (ganzer erkannter Text), `vertraege` (Kosten, Kündigungsfrist über `naechsteFrist`, Summe), `fristen` (Zeitraum, optional erledigte).
- Mit Wirkung: nur `termin_vorschlagen`. Es legt einen Eintrag in `proposals` an (`termin_eintragen`), der unter „Braucht dein Ja“ wartet. Erst das Ja trägt den Termin ein. Nach außen (Mail, Brief, Kündigung, Zahlung) gibt es bewusst kein Werkzeug.
- Jedes Werkzeug läuft in einer eigenen Transaktion als genau diese Person (`asUser`, RLS). Eingaben prüft der Server, Ergebnisse sind knapp und tragen Belegkürzel (D:, F:); was Pearl so findet, darf sie belegen.
- Grenzen: höchstens drei Runden mit je höchstens drei Aufrufen, danach `tool_choice: none`. Lehnt Bedrock Werkzeuge mit 400 ab, antwortet Pearl ohne. Drosselung (429) wird wie bisher vom SDK wiederholt.
- Die Antwort an die App enthält `nachgesehen` (welche Werkzeuge) und `vorschlaege`; die App zeigt „Nachgesehen in …“ und „Wartet auf dein Ja“ unter der Antwort. Vorschläge landen außerdem im action_log (`vorschlag_von_pearl`).
- Messen: `node dist/eval/cli.js` läuft die Ablage jetzt mit Werkzeugen (wie im Betrieb, `--ohne-werkzeuge` zum Vergleich) und danach das Werkzeug-Testset (`eval/werkzeuge.ts`): richtiges Werkzeug, gesuchte Angabe in der Antwort, nichts erfunden, kein Werkzeug bei Smalltalk.

## Warteschlange für Hintergrundarbeit

- Statt einzelner Zeitschleifen im Server gibt es eine Tabelle `warteschlange` (Migration 037). Jede Aufgabe hat eine Art, optional einen Nutzer, eine Nutzlast und einen eindeutigen Schlüssel, damit dieselbe Aufgabe nicht doppelt eingereiht wird.
- `src/warteschlange.ts` holt fällige Aufgaben mit `FOR UPDATE SKIP LOCKED`, sperrt sie für eine Weile und markiert sie als erledigt. Fehler werden mit Text gespeichert und mit wachsender Pause (1, 2, 4 … höchstens 60 Minuten) erneut versucht, bis `max_versuche` erreicht ist. Stirbt ein Prozess mitten in einer Aufgabe, läuft die Sperre ab und die Aufgabe wird wieder aufgenommen.
- Wiederkehrende Arbeit (Post abholen, Post lesen, Morgenrunde, Erinnerungen, Speicherplatz, Aufräumen) wird als Takt eingereiht: ein Schlüssel je Art und Zeitfenster, so laufen auch mehrere Server-Prozesse jede Runde nur einmal.
- Die Tabelle hat RLS ohne Policy, nur der Server-Pool (BYPASSRLS) liest und schreibt sie. Erledigte Einträge werden nach 14 Tagen gelöscht.
- Prüfen im Betrieb: `SELECT art, count(*), max(erledigt_am), count(fehler) FROM warteschlange GROUP BY art;`

## Tägliche Runde und Aktivität

- Einmal am Tag stellt Pearl eine Runde zusammen (`src/tagesrunde.ts`, Tabelle `tagesrunde`, Migration 038): erst was ein Ja braucht, dann Dringendes, dann neue Post seit gestern, dann der Rest der Woche. Höchstens sechs Punkte, aus allen Bereichen gleich behandelt. Keine KI nötig, also auch im kostenlosen Unnoise und ohne Kosten.
- Ab 5 Uhr (Berlin) reiht der Takt `tagesrunde` für jede Person, die in den letzten 30 Tagen da war, einen Auftrag `tagesrunde_nutzer` ein. Wer früher öffnet, bekommt die Runde beim ersten Abruf. Die Runde bleibt den Tag über gleich; was woanders erledigt wird, zählt automatisch als erledigt.
- In der Übersicht steht „Deine Runde heute“, durchgegangen wird im ruhigen Vollbild wie beim Fokus: Ja oder Ansehen bei Freigaben, Erledigt bei Fristen, Gesehen bei Post, oder Morgen. Nach außen passiert weiter nur etwas mit Ja.
- `/api/aktivitaet` macht aus dem `action_log` lesbare Sätze mit „Pearl“, „Du“ oder „Begleitung“, nach Tagen gruppiert (letzte 30 Tage). Die alte Ansicht „Aktionsprotokoll“ heißt jetzt „Aktivität“.

## Neu bei Unnoise

- `src/neuigkeiten.ts` hält die Einträge (neueste zuerst, feste id, kurzer ruhiger Text, optional ein Ziel in der App). Ein Eintrag kommt erst dazu, wenn die Sache live ist.
- `/api/neuigkeiten` liefert die Liste und wie viele neu sind; beim Öffnen merkt sich die App die neueste id in `preferences.neuGesehen`. Wer noch nie geschaut hat, sieht höchstens drei als neu.
- In den Einstellungen steht die Zeile „Neu bei Unnoise“ direkt unter dem Profil, für alle Tarife.

## Suche nach Bedeutung

- Jedes Dokument mit Inhalt bekommt einen Vektor (`documents.embedding`, 1024 Zahlen, Modell in `embedding_modell`, Migration 039). Erzeugt über Bedrock in Frankfurt (jeder Text höchstens 2048 Zeichen, sonst lehnt Cohere den ganzen Aufruf ab), Standard `cohere.embed-multilingual-v3` (gut für Deutsch), umstellbar per `EMBED_MODELL` (z. B. `amazon.titan-embed-text-v2:0`), abschaltbar mit `EINBETTEN=aus`. Ohne AWS-Zugang bleibt es bei der Wortsuche.
- Der Takt `einbetten` holt alle 10 Minuten bis zu 48 Dokumente ohne Vektor nach (keine Newsletter). Liest Pearl ein Dokument neu, wird der Vektor gelöscht und neu erzeugt.
- Pearls Werkzeug `suchen` und die Suche in der App ergänzen die Wort-Treffer um inhaltlich passende Dokumente (Kosinus-Nähe ab 0,35), markiert als „passt inhaltlich“. Gesucht wird immer im Namen der Person (RLS), nur unter Vektoren desselben Modells.
- Für ein paar hundert Dokumente je Person reicht die Suche ohne Index; ein HNSW-Index kommt, wenn es nötig wird.

## Wie Pearl spricht

- `src/sprechweise.ts`: wählbare Sprechweisen (Ruhig und klar als Standard, Nur das Nötige, Trocken mit etwas Humor, Warm und zugewandt, Ausführlich erklärt) und eine eigene Beschreibung (höchstens 300 Zeichen, bereinigt).
- Die Anweisung steht im persönlichen Teil des Kontexts, der gemeinsame Systemprompt bleibt für alle gleich. Der Standard fügt nichts hinzu. Jede Sprechweise gilt nur für `antwort`: Neutralität, Leitplanken, Belege, Ablage, Merken und Freigaben bleiben unverändert, bei ernsten Themen kein Humor, keine Anleihen bei Filmen oder Figuren. Die eigene Beschreibung steht in «…» und ist ausdrücklich nur ein Stilwunsch.
- Einstellungen → Pearl → „Wie Pearl spricht“, mit Beispielantwort je Sprechweise. Testset: `node dist/eval/cli.js --sprechweise=trocken` gibt die Antworten mit aus; die Ablage darf dadurch nicht schlechter werden.
