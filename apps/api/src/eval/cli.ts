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
import { laufeErinnern, laufeFestigen } from "./erinnern.js";
import { createEinbetter } from "../einbetten.js";
import { laufeAbliefern, abliefernZusammenfassung } from "./abliefern.js";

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
// --nur=abliefern: nur der Prüfsatz „Liefert Pearl ab?“ (rund 24 Gespräche plus je eine Bewertung)
if (process.argv.includes("--nur=abliefern") || process.argv.includes("--abliefern")) {
  const a = await mitKiKontext(() => laufeAbliefern(ki, undefined, { pauseMs }));
  for (const x of a) {
    console.log(`${x.summe}/5 [${x.bereich}] ${x.id}: ${x.satz}${x.regeln.length ? `\n       Regeln: ${x.regeln.join("; ")}` : ""}${x.urteil ? `\n       Urteil: ${x.urteil}` : ""}${x.fehler ? `\n       Fehler: ${x.fehler}` : ""}\n       Pearl: ${x.antwort.replace(/\n+/g, " / ").slice(0, 600)}`);
  }
  const z = abliefernZusammenfassung(a);
  console.log(`\nAbliefern gesamt: ${z.gesamt} von 100. Je Bereich: ${Object.entries(z.bereiche).map(([k, v]) => `${k} ${v}`).join(", ")}.`);
  console.log(`Je Punkt (Anteil erfüllt): zuerst ${z.punkte.zuerst} %, fertig ${z.punkte.fertig} %, stimmt ${z.punkte.stimmt} %, Ton ${z.punkte.ton} %, Thema ${z.punkte.thema} %.`);
  if (process.argv.includes("--json")) console.log(JSON.stringify({ zusammenfassung: z, ergebnisse: a }, null, 2));
  process.exit(0);
}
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
// Gedächtnis wie ein Gehirn: Erinnern (neueste 80 gegen nach Bedeutung) und Festigen
const er = await mitKiKontext(() => laufeErinnern(ki, createEinbetter(), { pauseMs }));
console.log("\nErinnern (die gesuchte Erinnerung ist die älteste von 120):");
for (const x of er) console.log(`${x.richtig ? "ok  " : "FALSCH"} [${x.modus}] ${x.frage}${x.imKontext ? "" : "  (nicht im Kontext)"}${x.fehler ? `  Fehler: ${x.fehler}` : ""}\n       Pearl: ${x.antwort.slice(0, 160)}`);
for (const m of ["neueste", "bedeutung"] as const) { const t = er.filter((x) => x.modus === m); if (t.length) console.log(`Erinnern ${m}: ${t.filter((x) => x.richtig).length}/${t.length} richtig, im Kontext ${t.filter((x) => x.imKontext).length}/${t.length}.`); }
const fe = await mitKiKontext(() => laufeFestigen(ki, { pauseMs }));
console.log("\nFestigen:");
for (const x of fe) console.log(`${x.ok ? "ok  " : "FALSCH"} ${x.name}: [${x.thema}] ${x.essenz}\n       merken: ${x.merken.join("; ") || "nichts"}${x.hinweis.length ? `  Hinweis: ${x.hinweis.join(", ")}` : ""}${x.fehler ? `  Fehler: ${x.fehler}` : ""}`);
console.log(`Festigen: ${fe.filter((x) => x.ok).length}/${fe.length} richtig.`);
if (process.argv.includes("--json")) console.log(JSON.stringify({ zusammenfassung: s, ergebnisse: e, werkzeuge: w, erinnern: er, festigen: fe }, null, 2));
