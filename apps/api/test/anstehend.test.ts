import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { APP_ROLE, SERVER_ROLE } from "../src/db.js";
import { PlaceholderProvider, chatPrompt, type ChatContext, type ChatReply } from "../src/ai.js";
import type { FastifyInstance } from "fastify";

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://lotse@localhost:5499/postgres";
const dbName = `lotse_anstehend_${crypto.randomBytes(4).toString("hex")}`;
let pool: pg.Pool;
let appPool: pg.Pool; // wie im Betrieb: die App läuft als lotse_system
let serverPool: pg.Pool;
let app: FastifyInstance;
const H = { "x-lotse": "1" };

let naechsteAnstehend: unknown = [];
class TestKi extends PlaceholderProvider {
  async chat(ctx: ChatContext): Promise<ChatReply> {
    const r = await super.chat(ctx);
    return { ...r, provider: "claude", text: "Viel Glück!", anstehend: naechsteAnstehend } as ChatReply;
  }
}
const ki = new TestKi();
(ki as unknown as { name: string }).name = "claude";

before(async () => {
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${dbName}`);
  const hasVector = (await admin.query("SELECT 1 FROM pg_available_extensions WHERE name = 'vector'")).rowCount;
  await admin.end();
  const src = path.resolve(here, "../../../packages/db/migrations");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lotse-mig-"));
  for (const f of fs.readdirSync(src)) {
    let sql = fs.readFileSync(path.join(src, f), "utf8");
    if (!hasVector) sql = sql.replace(/CREATE EXTENSION IF NOT EXISTS vector;/, "").replace(/vector\(1024\)/g, "text");
    sql = sql.replace("CREATE ROLE lotse_app NOLOGIN;", "DO $r$ BEGIN CREATE ROLE lotse_app NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $r$;");
    fs.writeFileSync(path.join(dir, f), sql);
  }
  pool = new pg.Pool({ connectionString: ADMIN_URL.replace(/\/[^/]*$/, `/${dbName}`) });
  await migrate(pool, dir);
  process.env.FILES_KEY = crypto.randomBytes(32).toString("hex");
  appPool = new pg.Pool({ connectionString: ADMIN_URL.replace(/\/[^/]*$/, `/${dbName}`), options: `-c role=${APP_ROLE}` });
  serverPool = new pg.Pool({ connectionString: ADMIN_URL.replace(/\/[^/]*$/, `/${dbName}`), options: `-c role=${SERVER_ROLE}` });
  app = await buildApp({ pool: appPool, server: serverPool, ai: ki, filesDir: fs.mkdtempSync(path.join(os.tmpdir(), "lotse-files-")), inviteCode: "einladung-123" });
});

after(async () => {
  await app?.close();
  await appPool?.end();
  await serverPool?.end();
  await pool?.end();
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.end();
});
async function register(email: string): Promise<string> {
  const r = await app.inject({ method: "POST", url: "/api/auth/register", headers: H, payload: { email, password: "sehr-geheimes-pw", zustimmung: true, displayName: email.split("@")[0], inviteCode: "einladung-123" } });
  assert.equal(r.statusCode, 201, r.body);
  return `lotse_session=${r.cookies.find((x) => x.name === "lotse_session")!.value}`;
}
const call = (cookie: string, method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, payload?: object) =>
  app.inject({ method, url, headers: { ...H, cookie }, ...(payload ? { payload } : {}) });

import { asUser } from "../src/db.js";
import { leseAnstehend, fragezeit, anstehendNachfragen } from "../src/anstehend.js";

test("Anstehend: nur Gültiges von heute bis 30 Tage, höchstens zwei, Frage endet mit ?", () => {
  const heute = "2026-12-14";
  const ok = { was: "Vorstellungsgespräch bei der Stadtbibliothek", am: "2026-12-15", frage: "Wie lief das Vorstellungsgespräch?", privat: false };
  assert.deepEqual(leseAnstehend([ok], heute), [ok]);
  assert.deepEqual(leseAnstehend([{ ...ok, am: "2026-12-13" }], heute), [], "Vergangenes nicht");
  assert.deepEqual(leseAnstehend([{ ...ok, am: "2027-03-01" }], heute), [], "zu weit weg");
  assert.deepEqual(leseAnstehend([{ ...ok, am: "morgen" }], heute), [], "ohne Datum nicht");
  assert.deepEqual(leseAnstehend([{ ...ok, frage: "Erzähl mal." }], heute), [], "Frage muss eine Frage sein");
  assert.equal(leseAnstehend([ok, { ...ok, was: "Zahnarzt" }, { ...ok, was: "Umzug" }], heute).length, 2);
  assert.deepEqual(leseAnstehend("quatsch", heute), []);
  assert.equal(fragezeit("2026-12-15").toISOString(), "2026-12-15T18:00:00.000Z", "19 Uhr Berlin im Winter");
  assert.equal(fragezeit("2027-07-01").toISOString(), "2027-07-01T17:00:00.000Z", "19 Uhr Berlin im Sommer");
});

test("Anstehend: im Gespräch erkannt, im Kontext genannt, am Abend einmal nachgefragt", async () => {
  const cookie = await register("anstehend@test.de");
  const uid = (await pool.query("SELECT id FROM users WHERE email = 'anstehend@test.de'")).rows[0].id;
  const heute = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const morgen = new Date(Date.parse(`${heute}T12:00:00Z`) + 86400_000).toISOString().slice(0, 10);
  naechsteAnstehend = [{ was: "Vorstellungsgespräch bei der Stadtbibliothek", am: morgen, frage: "Wie lief das Vorstellungsgespräch bei der Stadtbibliothek?", privat: false }];
  const r = await app.inject({ method: "POST", url: "/api/chat", headers: { ...H, cookie }, payload: { message: "Morgen hab ich das Vorstellungsgespräch bei der Stadtbibliothek." } });
  assert.equal(r.statusCode, 200, r.body);
  naechsteAnstehend = [];
  let rows = (await pool.query("SELECT was, to_char(am, 'YYYY-MM-DD') AS am, gefragt_am FROM anstehend WHERE user_id = $1", [uid])).rows;
  assert.deepEqual(rows.map((x) => [x.was, x.am, x.gefragt_am]), [["Vorstellungsgespräch bei der Stadtbibliothek", morgen, null]]);
  // Dieselbe Sache noch einmal: bleibt eine
  naechsteAnstehend = [{ was: "vorstellungsgespräch bei der stadtbibliothek", am: morgen, frage: "Und, wie war's?", privat: false }];
  await app.inject({ method: "POST", url: "/api/chat", headers: { ...H, cookie }, payload: { message: "Bin echt nervös." } });
  naechsteAnstehend = [];
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM anstehend WHERE user_id = $1", [uid])).rows[0].n, 1);
  // Im Kontext steht es, damit Pearl es nicht doppelt einträgt
  const p = chatPrompt({ displayName: null, today: "x", obligations: [], documents: [], known: [], areas: [], history: [], message: "Hallo", anstehend: [{ was: "Vorstellungsgespräch", am: morgen }] } as ChatContext);
  assert.match(p.facts, /Was bei der Person ansteht.*Vorstellungsgespräch/);

  // Noch nicht fällig: nichts
  assert.equal(await anstehendNachfragen(serverPool, null), 0);
  // Fällig: Pearl schreibt die Frage ins Gespräch und meldet sich, einmal
  await pool.query("UPDATE anstehend SET fragen_am = now() - interval '1 minute' WHERE user_id = $1", [uid]);
  const gesendet: string[] = [];
  const push = { async send(_t: unknown, m: { body: string }) { gesendet.push(m.body); return { statusCode: 201 }; } };
  assert.equal(await anstehendNachfragen(serverPool, push as never), 1);
  assert.equal(await anstehendNachfragen(serverPool, push as never), 0, "nie doppelt");
  const msg = (await pool.query("SELECT role, content FROM chat_messages WHERE user_id = $1 ORDER BY id DESC LIMIT 1", [uid])).rows[0];
  assert.deepEqual(msg, { role: "assistant", content: "Wie lief das Vorstellungsgespräch bei der Stadtbibliothek?" });

  // Hat die Person am Tag selbst schon davon erzählt, fragt Pearl nicht
  await pool.query("INSERT INTO anstehend (user_id, was, am, frage, fragen_am) VALUES ($1, 'Zahnarzttermin', $2, 'Wie war der Zahnarzt?', now() - interval '1 minute')", [uid, heute]);
  await app.inject({ method: "POST", url: "/api/chat", headers: { ...H, cookie }, payload: { message: "Der Zahnarzttermin war halb so wild." } });
  assert.equal(await anstehendNachfragen(serverPool, null), 0);
  assert.equal((await pool.query("SELECT uebersprungen FROM anstehend WHERE was = 'Zahnarzttermin'")).rows[0].uebersprungen, true);

  // Privat: die Mitteilung verrät nichts
  await pool.query("INSERT INTO anstehend (user_id, was, am, frage, privat, fragen_am) VALUES ($1, 'Termin beim Psychologen', $2, 'Wie war es beim Psychologen?', true, now() - interval '1 minute')", [uid, heute]);
  const fremd: string[] = [];
  await pool.query("INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, 'https://push.example/x', 'k', 'a') ON CONFLICT DO NOTHING", [uid]).catch(() => {});
  await anstehendNachfragen(serverPool, { async send(_t: unknown, m: { body: string }) { fremd.push(m.body); return { statusCode: 201 }; } } as never);
  assert.ok(!fremd.some((b) => /Psycholog/.test(b)));

  // Zu alt (Server lag still): überspringen statt verspätet fragen
  await pool.query("INSERT INTO anstehend (user_id, was, am, frage, fragen_am) VALUES ($1, 'Fahrprüfung', $2, 'Wie lief die Fahrprüfung?', now() - interval '2 days')", [uid, heute]);
  assert.equal(await anstehendNachfragen(serverPool, null), 0);

  // Nur eigene Zeilen
  const anderer = await register("anstehend-fremd@test.de");
  void anderer;
  const fremdeSicht = await asUser(appPool, (await pool.query("SELECT id FROM users WHERE email = 'anstehend-fremd@test.de'")).rows[0].id, (c) => c.query("SELECT count(*)::int AS n FROM anstehend"));
  assert.equal(fremdeSicht.rows[0].n, 0);
});
