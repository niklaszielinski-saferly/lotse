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
const dbName = `lotse_routine_${crypto.randomBytes(4).toString("hex")}`;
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
import { naechsterZeitpunkt, leseRegel, regelText, routineAnlegen, routinenAusloesen, berlinZeit } from "../src/routinen.js";
import { werkzeugeFuer, brauchtWerkzeuge, fuehreAus } from "../src/werkzeuge.js";
import { asUser } from "../src/db.js";

const berlin = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

test("Routinen: nächster Zeitpunkt in Berliner Zeit, auch über Zeitumstellung und kurze Monate", () => {
  const mo = new Date("2026-12-14T10:00:00Z"); // Montag 11:00 Berlin
  assert.equal(berlin(naechsterZeitpunkt({ rhythmus: "taeglich", tag: null, uhrzeit: "09:00" }, mo)), "Di., 15.12.2026, 09:00");
  assert.equal(berlin(naechsterZeitpunkt({ rhythmus: "taeglich", tag: null, uhrzeit: "19:00" }, mo)), "Mo., 14.12.2026, 19:00");
  assert.equal(berlin(naechsterZeitpunkt({ rhythmus: "woechentlich", tag: 7, uhrzeit: "19:00" }, mo)), "So., 20.12.2026, 19:00");
  assert.equal(berlin(naechsterZeitpunkt({ rhythmus: "monatlich", tag: 1, uhrzeit: "09:00" }, mo)), "Fr., 01.01.2027, 09:00");
  assert.equal(berlin(naechsterZeitpunkt({ rhythmus: "monatlich", tag: 31, uhrzeit: "09:00" }, new Date("2027-02-01T10:00:00Z"))), "So., 28.02.2027, 09:00");
  // Sommerzeit: 9 Uhr bleibt 9 Uhr
  assert.equal(berlin(naechsterZeitpunkt({ rhythmus: "taeglich", tag: null, uhrzeit: "09:00" }, new Date("2027-03-28T05:00:00Z"))), "So., 28.03.2027, 09:00");
  assert.equal(berlinZeit(2027, 7, 1, 9, 0).toISOString(), "2027-07-01T07:00:00.000Z");
  assert.equal(regelText({ rhythmus: "monatlich", tag: 1, uhrzeit: "09:00" }), "Jeden Monat am 1. um 9:00 Uhr");
  assert.equal(regelText({ rhythmus: "woechentlich", tag: 1, uhrzeit: "18:30" }), "Jeden Montag um 18:30 Uhr");
});

test("Routinen: Eingaben von Pearl werden geprüft", () => {
  assert.deepEqual(leseRegel({ rhythmus: "woechentlich", tag: "Sonntag", uhrzeit: "19:00" }), { rhythmus: "woechentlich", tag: 7, uhrzeit: "19:00" });
  assert.deepEqual(leseRegel({ rhythmus: "monatlich", tag: "letzter", uhrzeit: "8:05" }), { rhythmus: "monatlich", tag: 31, uhrzeit: "08:05" });
  assert.deepEqual(leseRegel({ rhythmus: "taeglich", tag: "", uhrzeit: "" }), { rhythmus: "taeglich", tag: null, uhrzeit: "09:00" });
  assert.equal(typeof leseRegel({ rhythmus: "einmal", tag: "", uhrzeit: "09:00" }), "string");
  assert.equal(typeof leseRegel({ rhythmus: "woechentlich", tag: "irgendwann", uhrzeit: "09:00" }), "string");
  assert.equal(typeof leseRegel({ rhythmus: "monatlich", tag: "32", uhrzeit: "09:00" }), "string");
  assert.equal(typeof leseRegel({ rhythmus: "taeglich", tag: "", uhrzeit: "25:00" }), "string");
});

test("Routinen: Werkzeug nur bei Wiederkehrendem, sonst bleibt alles wie bisher", () => {
  const hat = (t: string) => werkzeugeFuer(t).some((w) => w.name === "routine_anlegen");
  assert.ok(hat("Erinnere mich jeden Monatsanfang an die Miete."));
  assert.ok(hat("Frag mich jeden Sonntagabend, wie die Woche war"));
  assert.ok(hat("Kannst du mich täglich ans Trinken erinnern?"));
  assert.ok(brauchtWerkzeuge("Frag mich jeden Sonntagabend, wie die Woche war"));
  assert.ok(!hat("Erinnere mich morgen an den Zahnarzt"));
  assert.ok(!hat("Was steht diese Woche an?"));
  assert.ok(!hat("Jeden Tag kommt so viel Post."));
  assert.ok(!hat("Ich denke jeden Abend an die Prüfung"));
  assert.ok(!hat("Sag jeden Tag, was du willst"));
  assert.ok(hat("Meld dich jeden Freitag wegen der Steuer"));
});

test("Routinen: anlegen über das Werkzeug, auslösen schreibt ins Gespräch, pausieren und löschen nur eigene", async () => {
  const cookie = await register("routine@example.org");
  const fremd = await register("fremd@example.org");
  const uid = (await pool.query("SELECT id FROM users WHERE email = 'routine@example.org'")).rows[0].id;
  const r = await asUser(appPool, uid, (c) => fuehreAus(c, uid, "routine_anlegen", { titel: "Miete prüfen", nachricht: "Es ist Monatsanfang. Ist die Miete schon raus!", rhythmus: "monatlich", tag: "1", uhrzeit: "09:00" }, "2026-12-14"));
  assert.ok(!r.fehler, r.text);
  assert.match(r.text, /Angelegt: „Miete prüfen“, jeden monat am 1\. um 9:00 uhr/);
  // Doppelt geht nicht
  const d = await asUser(appPool, uid, (c) => fuehreAus(c, uid, "routine_anlegen", { titel: "Miete prüfen", nachricht: "x", rhythmus: "monatlich", tag: "1", uhrzeit: "09:00" }, "2026-12-14"));
  assert.ok(d.fehler);

  const liste = JSON.parse((await call(cookie, "GET", "/api/routinen")).body);
  assert.equal(liste.length, 1);
  assert.equal(liste[0].regel, "Jeden Monat am 1. um 9:00 Uhr");
  assert.equal(liste[0].nachricht, "Es ist Monatsanfang. Ist die Miete schon raus.");
  assert.equal(JSON.parse((await call(fremd, "GET", "/api/routinen")).body).length, 0);
  assert.equal((await call(fremd, "DELETE", `/api/routinen/${liste[0].id}`)).statusCode, 404);

  // Im Blick zeigt sie
  const blick = JSON.parse((await call(cookie, "GET", "/api/im-blick")).body);
  assert.ok(blick.zeilen.some((z: { art: string; titel: string }) => z.art === "routine" && z.titel === "Miete prüfen"));

  // Auslösen: fällig machen, dann läuft der Takt
  await pool.query("UPDATE routinen SET naechste_am = now() - interval '1 minute' WHERE id = $1", [liste[0].id]);
  const gesendet: string[] = [];
  const push = { async send(_t: unknown, m: { body: string }) { gesendet.push(m.body); return { statusCode: 201 }; } };
  assert.equal(await routinenAusloesen(serverPool, push as never), 1);
  assert.equal(await routinenAusloesen(serverPool, push as never), 0, "nie doppelt");
  const msg = (await pool.query("SELECT role, content FROM chat_messages WHERE user_id = $1 ORDER BY id DESC LIMIT 1", [uid])).rows[0];
  assert.deepEqual(msg, { role: "assistant", content: "Es ist Monatsanfang. Ist die Miete schon raus." });
  const z = (await pool.query("SELECT naechste_am, letzte_am FROM routinen WHERE id = $1", [liste[0].id])).rows[0];
  assert.ok(z.letzte_am && new Date(z.naechste_am) > new Date());

  // Zu alt (Server war aus): still weiterstellen, nichts schreiben
  await pool.query("UPDATE routinen SET naechste_am = now() - interval '2 days' WHERE id = $1", [liste[0].id]);
  assert.equal(await routinenAusloesen(serverPool, null), 0);
  assert.ok(new Date((await pool.query("SELECT naechste_am FROM routinen WHERE id = $1", [liste[0].id])).rows[0].naechste_am) > new Date());

  // Pausieren: löst nicht aus
  assert.equal((await call(cookie, "PATCH", `/api/routinen/${liste[0].id}`, { aktiv: false })).statusCode, 200);
  await pool.query("UPDATE routinen SET naechste_am = now() - interval '1 minute' WHERE id = $1", [liste[0].id]);
  assert.equal(await routinenAusloesen(serverPool, null), 0);
  assert.equal((await call(cookie, "PATCH", `/api/routinen/${liste[0].id}`, { aktiv: true })).statusCode, 200);
  assert.ok(new Date((await pool.query("SELECT naechste_am FROM routinen WHERE id = $1", [liste[0].id])).rows[0].naechste_am) > new Date(), "nach der Pause nichts nachholen");

  assert.equal((await call(cookie, "DELETE", `/api/routinen/${liste[0].id}`)).statusCode, 200);
  assert.equal(JSON.parse((await call(cookie, "GET", "/api/routinen")).body).length, 0);
});
