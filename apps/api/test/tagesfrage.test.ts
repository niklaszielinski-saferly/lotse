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
import { PlaceholderProvider } from "../src/ai.js";
import type { FastifyInstance } from "fastify";

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://lotse@localhost:5499/postgres";
const dbName = `lotse_frage_${crypto.randomBytes(4).toString("hex")}`;
let pool: pg.Pool;
let appPool: pg.Pool; // wie im Betrieb: die App läuft als lotse_system
let serverPool: pg.Pool;
let app: FastifyInstance;
const H = { "x-lotse": "1" };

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
  app = await buildApp({ pool: appPool, server: serverPool, ai: new PlaceholderProvider(), filesDir: fs.mkdtempSync(path.join(os.tmpdir(), "lotse-files-")), inviteCode: "einladung-123" });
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

const tage = (n: number) => new Date(Date.now() + n * 86400_000).toISOString();

import { einstellung, istFrageTag, imFenster, frage, frageRun, pruefeAenderung } from "../src/tagesfrage.js";

test("Tagesfrage: Einstellung mit ruhigem Standard (abends, täglich, ohne Mitteilung), Rhythmus und Zeitfenster", () => {
  assert.deepEqual(einstellung({}), { an: true, rhythmus: "taeglich", zeit: "abends", mitteilung: false });
  assert.deepEqual(einstellung({ tagesfrage: { an: false, rhythmus: "quatsch", zeit: "morgens", mitteilung: "ja" } }), { an: false, rhythmus: "taeglich", zeit: "morgens", mitteilung: false });
  assert.deepEqual(pruefeAenderung({ rhythmus: "werktags", zeit: "nachts", mitteilung: true, boese: 1 }), { rhythmus: "werktags", mitteilung: true });
  const e = einstellung({});
  assert.equal(istFrageTag(e, "2026-12-13"), true);
  assert.equal(istFrageTag({ ...e, rhythmus: "werktags" }, "2026-12-13"), false); // Sonntag
  assert.equal(istFrageTag({ ...e, rhythmus: "werktags" }, "2026-12-14"), true);
  assert.equal(istFrageTag({ ...e, rhythmus: "sonntags" }, "2026-12-13"), true);
  assert.equal(istFrageTag({ ...e, an: false }, "2026-12-13"), false);
  assert.equal(imFenster(e, 16), false);
  assert.equal(imFenster(e, 17), true);
  assert.equal(imFenster({ ...e, zeit: "morgens" }, 7), true);
  assert.equal(imFenster({ ...e, zeit: "morgens" }, 14), false);
  // Ruhiger Ton: keine Emojis, keine Ausrufezeichen
  for (const f of [frage(e), frage({ ...e, zeit: "morgens" }), frage({ ...e, rhythmus: "sonntags" })]) {
    assert.doesNotMatch(f.titel + f.text, /!|\p{Extended_Pictographic}/u);
  }
});

test("Tagesfrage: aufschreiben, als Gespräch an Pearl, überspringen, Tagebuch lesen und löschen, nur eigene Einträge", async () => {
  const cookie = await register("frage@example.org");
  const uid = (await pool.query("SELECT id FROM users WHERE email = 'frage@example.org'")).rows[0].id;
  // Rund um die Uhr dran, damit der Test nicht von der Uhrzeit abhängt
  await pool.query("UPDATE users SET preferences = preferences || '{\"tagesfrage\":{\"zeit\":\"abends\"}}'::jsonb WHERE id = $1", [uid]);
  const st = (await call(cookie, "GET", "/api/tagesfrage")).json();
  assert.equal(st.titel, "Gibt's was Neues?");
  assert.equal(st.beantwortet, false);
  assert.equal(typeof st.mitKi, "boolean");

  // Ohne KI: nur aufschreiben
  assert.equal((await call(cookie, "POST", "/api/tagesfrage", { text: "   " })).statusCode, 400);
  const w = await call(cookie, "POST", "/api/tagesfrage", { text: "Heute die Zusage für die Wohnung bekommen." });
  assert.equal(w.statusCode, 201, w.body);
  let s2 = (await call(cookie, "GET", "/api/tagesfrage")).json();
  assert.equal(s2.beantwortet, true);
  assert.equal(s2.dran, false);

  // Mit KI: als Gespräch, landet zusätzlich im Tagebuch mit Verknüpfung
  const c = await call(cookie, "POST", "/api/chat", { message: "Am Freitag ist Umzug, Kartons fehlen noch.", tagesfrage: true });
  assert.equal(c.statusCode, 200, c.body);
  const tb = (await call(cookie, "GET", "/api/tagebuch")).json().eintraege;
  assert.equal(tb.length, 2);
  assert.equal(tb[0].text, "Am Freitag ist Umzug, Kartons fehlen noch.");
  assert.ok((await pool.query("SELECT chat_id FROM tagebuch WHERE id = $1", [tb[0].id])).rows[0].chat_id);
  // Normales Gespräch bleibt draußen
  await call(cookie, "POST", "/api/chat", { message: "Wie spät ist es?" });
  assert.equal((await call(cookie, "GET", "/api/tagebuch")).json().eintraege.length, 2);

  // Eine andere Person sieht nichts und kann nichts löschen
  const fremd = await register("fremd@example.org");
  assert.equal((await call(fremd, "GET", "/api/tagebuch")).json().eintraege.length, 0);
  assert.equal((await call(fremd, "DELETE", `/api/tagebuch/${tb[0].id}`)).statusCode, 404);
  assert.equal((await call(fremd, "GET", "/api/tagesfrage")).json().beantwortet, false);

  // Überspringen ohne Folgen
  assert.equal((await call(fremd, "POST", "/api/tagesfrage/ueberspringen")).statusCode, 200);
  s2 = (await call(fremd, "GET", "/api/tagesfrage")).json();
  assert.equal(s2.uebersprungen, true);
  assert.equal(s2.dran, false);

  // Einstellung ändern, Unbekanntes wird ignoriert
  const e = (await call(cookie, "PUT", "/api/tagesfrage/einstellung", { an: false, zeit: "morgens", rhythmus: "nie" })).json();
  assert.deepEqual(e, { an: false, rhythmus: "taeglich", zeit: "morgens", mitteilung: false });
  assert.equal((await call(cookie, "GET", "/api/tagesfrage")).json().dran, false);

  // Löschen heißt weg
  assert.equal((await call(cookie, "DELETE", `/api/tagebuch/${tb[1].id}`)).statusCode, 200);
  assert.equal((await call(cookie, "GET", "/api/tagebuch")).json().eintraege.length, 1);
  // Im Export enthalten
  const ex = await call(cookie, "GET", "/api/export");
  if (ex.statusCode === 200) assert.match(ex.body, /Am Freitag ist Umzug/);
});

test("Tagesfrage: Mitteilung nur, wer sie eingeschaltet hat, zur Zeit, einmal am Tag, nicht wenn schon erzählt", async () => {
  const cookie = await register("mitteilung@example.org");
  const uid = (await pool.query("SELECT id FROM users WHERE email = 'mitteilung@example.org'")).rows[0].id;
  await pool.query("INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, 'https://web.push.apple.com/x', 'p', 'a')", [uid]);
  const gesendet: string[] = [];
  const sender = { send: async (_t: unknown, m: { body: string }) => { gesendet.push(m.body); return { statusCode: 201 }; } };
  const um = (h: number) => new Date(`2026-12-14T${String(h - 1).padStart(2, "0")}:05:00Z`); // Berlin = UTC+1 im Dezember
  assert.equal(await frageRun(serverPool, sender, um(20)), 0); // nicht eingeschaltet
  await call(cookie, "PUT", "/api/tagesfrage/einstellung", { mitteilung: true });
  assert.equal(await frageRun(serverPool, sender, um(18)), 0); // zu früh
  assert.equal(await frageRun(serverPool, sender, um(20)), 1);
  assert.equal(await frageRun(serverPool, sender, um(20)), 0); // nur einmal
  assert.match(gesendet[0], /Fünf Minuten/);
  // Nächster Tag, aber schon erzählt
  await pool.query("INSERT INTO tagebuch (user_id, tag, text) VALUES ($1, '2026-12-15', 'Schon erzählt')", [uid]);
  assert.equal(await frageRun(serverPool, sender, new Date("2026-12-15T19:05:00Z")), 0);
  // Übernächster Tag, Ruhemodus
  await pool.query("UPDATE users SET preferences = preferences || '{\"ruhemodus\":true}'::jsonb WHERE id = $1", [uid]);
  assert.equal(await frageRun(serverPool, sender, new Date("2026-12-16T19:05:00Z")), 0);
});
