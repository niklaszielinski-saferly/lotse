/**
 * Testset gegen die echte KI laufen lassen (kostet ein paar Cent je Lauf, etwa 25 Gespräche).
 *   auf dem Server: podman-compose -f deploy/docker-compose.production.yml --env-file .env exec api node dist/eval/cli.js
 *   lokal:          AWS-Zugang wie in der .env setzen, dann npm run eval -w @lotse/api
 * Ausgabe: eine Zeile je Fall, am Ende die Quote. Mit --json zusätzlich alles als JSON.
 */
import { createAiProvider } from "../ai.js";
import { mitKiKontext } from "../ki-kosten.js";
import { laufeAblage, zusammenfassung } from "./ablage.js";
import { laufeWerkzeuge } from "./werkzeuge.js";

const ki = createAiProvider(process.env);
// Pause zwischen den Fällen (Standard 3 s), damit das Testset die Bedrock-Quote nicht selbst aufbraucht: --pause=0 schaltet sie ab
const pauseMs = Number(process.argv.find((a) => a.startsWith("--pause="))?.slice(8) ?? 3000);
if (ki.name !== "claude") {
  console.error("Keine KI eingerichtet (Platzhalter). Bitte AWS-Zugang wie für den Server setzen.");
  process.exit(1);
}
// --ohne-werkzeuge: Ablage wie vor Schritt 4, zum Vergleich
// --sprechweise=trocken: Testset mit einer Sprechweise (die Ablage darf dadurch nicht schlechter werden), Antworten werden mit ausgegeben
const sprechweise = process.argv.find((a) => a.startsWith("--sprechweise="))?.slice(14) ?? null;
const e = await mitKiKontext(() => laufeAblage(ki, undefined, { werkzeuge: !process.argv.includes("--ohne-werkzeuge"), pauseMs, sprechweise }));
for (const x of e) {
  console.log(`${x.richtig ? "ok  " : "FALSCH"} [${x.person}] ${x.satz}\n       erwartet: ${x.erwartet}  bekommen: ${x.bekommen}${x.ton.length ? `  Ton: ${x.ton.join(", ")}` : ""}${x.gemerkt.length ? `  gemerkt: ${x.gemerkt.join("; ")}` : ""}${x.merkenOk === false ? "  MERKEN FALSCH" : ""}${x.fehler ? `  Fehler: ${x.fehler}` : ""}${sprechweise && x.antwort ? `\n       Pearl: ${x.antwort}` : ""}`);
}
const s = zusammenfassung(e);
console.log(`\nAblage: ${s.richtig}/${s.faelle} richtig (${s.quote} %). Merken: ${s.merkenRichtig}/${s.merkenGeprueft}. Ton auffällig: ${s.tonAuffaellig}. Im Schnitt ${s.msSchnitt} ms je Antwort.`);

const w = await mitKiKontext(() => laufeWerkzeuge(ki, undefined, { pauseMs }));
console.log("\nWerkzeuge:");
for (const x of w) {
  console.log(`${x.richtig ? "ok  " : "FALSCH"} [${x.person}] ${x.satz}\n       erwartet: ${x.erwartet}  benutzt: ${x.benutzt.join(", ") || "keins"}${x.antwortOk ? "" : "  ANTWORT FALSCH"}${x.ton.length ? `  Ton: ${x.ton.join(", ")}` : ""}${x.fehler ? `  Fehler: ${x.fehler}` : ""}`);
}
const wr = w.filter((x) => x.richtig).length;
const wms = w.length ? Math.round(w.reduce((n, x) => n + x.ms, 0) / w.length) : 0;
console.log(`\nWerkzeuge: ${wr}/${w.length} richtig. Richtiges Werkzeug: ${w.filter((x) => x.werkzeugOk).length}/${w.length}. Im Schnitt ${wms} ms je Antwort.`);
if (process.argv.includes("--json")) console.log(JSON.stringify({ zusammenfassung: s, ergebnisse: e, werkzeuge: w }, null, 2));
