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
import { WebPushSender, morningRun, reminderRun } from "./push.js";
import { platzRun } from "./platz.js";
import { pruefeUmgebung } from "./startpruefung.js";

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
const app = await buildApp({
  pool,
  server,
  mail,
  push,
  ai: createAiProvider(),
  bank: EnableBanking.fromEnv(),
  zahlung: StripeZahlung.fromEnv(),
  versand: ResendVersand.fromEnv(),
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

// Postfächer alle 10 Minuten abholen, nie zwei Läufe gleichzeitig
const SYNC_MS = Number(process.env.MAIL_SYNC_MINUTES ?? 10) * 60_000;
let syncing = false;
const tick = async () => {
  if (syncing) return;
  syncing = true;
  try { await syncAll(server, mail, (m) => app.log.info(m)); }
  finally { syncing = false; }
  // Neue Mails gleich lesen lassen (ohne KI-Schlüssel passiert nichts)
  void app.leser.kick();
};
setInterval(tick, SYNC_MS).unref();
setTimeout(tick, 15_000).unref();

// Liegengebliebene Post alle 5 Minuten nochmal versuchen, z. B. nach einem Fehler oder einem Neustart
setInterval(() => { void app.leser.kick(); }, 5 * 60_000).unref();
setTimeout(() => { void app.leser.kick(); }, 20_000).unref();

// Morgen-Mitteilung: alle 5 Minuten prüfen, ob ab 8 Uhr (Berlin) jemand dran ist
setInterval(() => { morningRun(server, push, new Date(), (m) => app.log.info(m)).catch((e) => app.log.error(e)); }, 5 * 60_000).unref();

// Plattenplatz: stündlich prüfen, ab 70 % einmal am Tag den Betreiber warnen
const platzCheck = () => { platzRun(server, filesDir, push, new Date(), (m) => app.log.warn(m)).catch((e) => app.log.error(e)); };
setInterval(platzCheck, 60 * 60_000).unref();
setTimeout(platzCheck, 60_000).unref();

// Erinnerung am Vortag einer Frist: ab 18 Uhr, jede Frist nur einmal
setInterval(() => { reminderRun(server, push, new Date(), (m) => app.log.info(m)).catch((e) => app.log.error(e)); }, 10 * 60_000).unref();
