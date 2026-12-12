/**
 * Testset gegen die echte KI laufen lassen (kostet ein paar Cent je Lauf, etwa 25 Gespräche).
 *   auf dem Server: podman-compose -f deploy/docker-compose.production.yml --env-file .env exec api node dist/eval/cli.js
 *   lokal:          AWS-Zugang wie in der .env setzen, dann npm run eval -w @lotse/api
 * Ausgabe: eine Zeile je Fall, am Ende die Quote. Mit --json zusätzlich alles als JSON.
 */
import { createAiProvider } from "../ai.js";
import { mitKiKontext } from "../ki-kosten.js";
import { laufeAblage, zusammenfassung } from "./ablage.js";

const ki = createAiProvider(process.env);
if (ki.name !== "claude") {
  console.error("Keine KI eingerichtet (Platzhalter). Bitte AWS-Zugang wie für den Server setzen.");
  process.exit(1);
}
const e = await mitKiKontext(() => laufeAblage(ki));
for (const x of e) {
  console.log(`${x.richtig ? "ok  " : "FALSCH"} [${x.person}] ${x.satz}\n       erwartet: ${x.erwartet}  bekommen: ${x.bekommen}${x.ton.length ? `  Ton: ${x.ton.join(", ")}` : ""}${x.gemerkt.length ? `  gemerkt: ${x.gemerkt.join("; ")}` : ""}${x.merkenOk === false ? "  MERKEN FALSCH" : ""}${x.fehler ? `  Fehler: ${x.fehler}` : ""}`);
}
const s = zusammenfassung(e);
console.log(`\nAblage: ${s.richtig}/${s.faelle} richtig (${s.quote} %). Merken: ${s.merkenRichtig}/${s.merkenGeprueft}. Ton auffällig: ${s.tonAuffaellig}. Im Schnitt ${s.msSchnitt} ms je Antwort.`);
if (process.argv.includes("--json")) console.log(JSON.stringify({ zusammenfassung: s, ergebnisse: e }, null, 2));
