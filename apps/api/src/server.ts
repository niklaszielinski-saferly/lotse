import "./env.js"; // zuerst: Compose-Platzhalter reparieren, bevor irgendwas die Umgebung liest
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPool, createAppPool, createServerPool } from "./db.js";
import { migrate } from "./migrate.js";
import { buildApp } from "./app.js";
import { EnableBanking } from "./bank.js";
import { createAiProvider } from "./ai.js";
import { StripeZahlung } from "./stripe.js";
import { ResendVersand } from "./versand.js";
import { ImapFetcher, syncAll } from "./mail.js";
import { routinenAusloesen } from "./routinen.js";
import { anstehendNachfragen } from "./anstehend.js";
import { SmtpSender } from "./senden.js";
import { WebPushSender, morningRun, reminderRun } from "./push.js";
import { platzRun } from "./platz.js";
import { pruefeUmgebung } from "./startpruefung.js";
import { Warteschlange } from "./warteschlange.js";
import { holeRunde, rundenEinreihen } from "./tagesrunde.js";
import { frageRun } from "./tagesfrage.js";
import { createEinbetter, einbettenRunde } from "./einbetten.js";
import { einreihen } from "./warteschlange.js";
import { erinnernNachBedeutung, festigeNutzer, gedaechtnisEinbetten } from "./erinnern.js";
import { takeAi } from "./budget.js";
import { kennzahlenRun } from "./kennzahlen.js";

const pruefung = pruefeUmgebung(process.env);
for (const w of pruefung.warnungen) console.warn(`Start: ${w}`);
if (pruefung.fehler.length) {
  for (const f of pruefung.fehler) console.error(`Start abgebrochen: ${f}`);
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = process.env.MIGRATIONS_DIR ?? path.resolve(here, "../../../packages/db/migrations");

// Migrationen mit den Rechten des Datenbank-Eigentümers, danach läuft die App eingeschränkt (lotse_system)
const owner = createPool();
await migrate(owner, migrationsDir, (m) => console.log(m));
await owner.end();
// App-Rolle ohne RLS-Umgehung für alles im Namen einer Person, Server-Rolle für Hintergrundläufe und Aufgaben über Personen hinweg
const pool = createAppPool();
const server = createServerPool();

const mail = new ImapFetcher();
const push = new WebPushSender();
const filesDir = process.env.FILES_DIR ?? path.resolve(here, "../../../data/files");
const einbetter = createEinbetter();
const ai = createAiProvider();
const app = await buildApp({
  einbetter,
  pool,
  server,
  mail,
  push,
  ai,
  bank: EnableBanking.fromEnv(),
  zahlung: StripeZahlung.fromEnv(),
  versand: ResendVersand.fromEnv(),
  // Selbst senden: nur für Konten mit Schalter selbst_senden; SELBST_SENDEN=aus schaltet es für alle ab
  postfachSender: process.env.SELBST_SENDEN === "aus" ? null : new SmtpSender(),
  filesDir,
  inviteCode: process.env.INVITE_CODE || undefined,
  offen: process.env.REGISTRIERUNG_OFFEN?.trim() === "1",
  features: (process.env.FEATURES ?? "").split(",").map((x) => x.trim()).filter(Boolean),
  secureCookies: process.env.NODE_ENV !== "development" && process.env.NODE_ENV !== "test",
  publicDir: process.env.PUBLIC_DIR ?? path.resolve(here, "../public"),
  logger: true,
});

const port = Number(process.env.API_PORT ?? 4100);
await app.listen({ port, host: "0.0.0.0" });
// Nach einem Neustart (Ausrollen) gleich weiterlesen, statt bis zum nächsten Takt zu warten: wer gerade im Kennenlernen ist, merkt so nichts davon
setTimeout(() => { void app.leser.kick(); }, 5_000).unref();
// Lesen läuft neben der Warteschlange: ein langer Postfach-Abruf (post_abholen) hält sonst post_lesen minutenlang auf,
// und wer gerade im Kennenlernen wartet, sieht „0 von 111“. kick() tut nichts, wenn der Leser schon läuft oder nichts wartet.
setInterval(() => { void app.leser.kick(); }, 60_000).unref();

// Hintergrundarbeit über die Warteschlange in Postgres (warteschlange.ts): überlebt Neustarts, läuft nie doppelt,
// Fehler werden mit Pause wiederholt und sind in der Tabelle sichtbar. Takte reihen je Zeitfenster genau einen Auftrag ein.
const log = (m: string) => app.log.info(m);
const schlange = new Warteschlange(server, (m) => app.log.warn(m), {
  takte: [
    { art: "post_abholen", alleMinuten: Number(process.env.MAIL_SYNC_MINUTES ?? 10) },
    // Liegengebliebene Post nochmal versuchen, z. B. nach einem Fehler oder einem Neustart
    { art: "post_lesen", alleMinuten: 5 },
    // Morgen-Mitteilung: ab 8 Uhr (Berlin), wer dran ist
    { art: "morgen", alleMinuten: 5 },
    // Erinnerung am Vortag einer Frist: ab 18 Uhr, jede Frist nur einmal
    { art: "erinnerung", alleMinuten: 10 },
    // Routinen aus dem Gespräch („jeden Monatsanfang an die Miete erinnern“): Pearl schreibt ins Gespräch, ohne KI
    { art: "routinen", alleMinuten: 5 },
    // Anstehendes aus dem Gespräch („morgen Vorstellungsgespräch“): am Abend fragt Pearl nach, wie es war, ohne KI
    { art: "anstehend", alleMinuten: 10 },
    // „Gibt's was Neues?“: nur wer die Mitteilung selbst eingeschaltet hat, höchstens einmal am Tag
    { art: "tagesfrage", alleMinuten: 15 },
    // Plattenplatz: ab 70 % einmal am Tag den Betreiber warnen
    { art: "platz", alleMinuten: 60 },
    // Tägliche Runde: ab 5 Uhr (Berlin) je Person ein Auftrag, damit die Runde morgens bereitliegt
    { art: "tagesrunde", alleMinuten: 30 },
    // Suche nach Bedeutung: neue und neu gelesene Dokumente bekommen ihren Vektor
    ...(einbetter ? [{ art: "einbetten", alleMinuten: 10 }] : []),
    { art: "aufraeumen", alleMinuten: 24 * 60 },
    // Kennzahlen fürs Saferly-Dashboard (nur Zählwerte, eine Zeile je Tag in Supabase), nur wenn KENNZAHLEN_* gesetzt sind
    { art: "kennzahlen", alleMinuten: 30 },
  ],
})
  .bei("post_abholen", async () => { void app.leser.kick(); await syncAll(server, mail, log); void app.leser.kick(); })
  .bei("post_lesen", async () => { void app.leser.kick(); })
  .bei("morgen", async () => { await morningRun(server, push, new Date(), log); })
  .bei("erinnerung", async () => { await reminderRun(server, push, new Date(), log); })
  .bei("routinen", async () => { await routinenAusloesen(server, push, new Date(), log); })
  .bei("anstehend", async () => { await anstehendNachfragen(server, push, new Date(), log); })
  .bei("tagesfrage", async () => { await frageRun(server, push, new Date(), log); })
  .bei("platz", async () => { await platzRun(server, filesDir, push, new Date(), (m) => app.log.warn(m)); })
  .bei("tagesrunde", async () => { const n = await rundenEinreihen(server); if (n) log(`Tägliche Runde: ${n} eingereiht`); })
  .bei("tagesrunde_nutzer", async (a) => {
    if (!a.user_id) return;
    await holeRunde(pool, a.user_id);
    // Wie der Schlaf: morgens werden die Gespräche des Vortags gefestigt (nur mit Schalter „Erinnern nach Bedeutung“)
    await einreihen(server, "festigen_nutzer", { userId: a.user_id, schluessel: `festigen:${a.user_id}:${new Date().toISOString().slice(0, 10)}` });
  })
  .bei("festigen_nutzer", async (a) => {
    if (!a.user_id) return;
    const prefs = (await server.query("SELECT preferences FROM users WHERE id = $1", [a.user_id])).rows[0]?.preferences;
    if (!erinnernNachBedeutung(prefs)) return;
    const n = await festigeNutzer(pool, ai, a.user_id, () => takeAi(server, a.user_id!, "festigen"));
    if (n) log(`Festigen: ${n} Gespräche geordnet`);
  })
  .bei("einbetten", async () => {
    if (!einbetter) return;
    const n = await einbettenRunde(server, einbetter); if (n) log(`Suche nach Bedeutung: ${n} Dokumente eingeordnet`);
    const g = await gedaechtnisEinbetten(server, einbetter); if (g) log(`Erinnern nach Bedeutung: ${g} Erinnerungen und Gespräche eingeordnet`);
  })
  .bei("kennzahlen", async () => { await kennzahlenRun(server, log); })
  .bei("aufraeumen", async () => { log(`Warteschlange: ${await schlange.aufraeumen()} erledigte Einträge gelöscht`); });
schlange.start(30);
