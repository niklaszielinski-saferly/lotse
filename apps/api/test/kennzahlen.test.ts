import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { migrate } from "../src/migrate.js";
import { SERVER_ROLE } from "../src/db.js";
import { ausnahmen, kennzahlenMelden, kennzahlenRechnen, kennzahlenRun, kennzahlenZiel } from "../src/kennzahlen.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://lotse@localhost:5499/postgres";
const dbName = `lotse_kennzahlen_${crypto.randomBytes(4).toString("hex")}`;
let pool: pg.Pool;
let serverPool: pg.Pool;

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
  serverPool = new pg.Pool({ connectionString: ADMIN_URL.replace(/\/[^/]*$/, `/${dbName}`), options: `-c role=${SERVER_ROLE}` });
});

after(async () => {
  await serverPool?.end();
  await pool?.end();
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.end();
});

async function konto(email: string, o: { erstellt: string; admin?: boolean; plan?: string; abo?: string | null; status?: string | null; kuendigt?: boolean; onboarded?: boolean; kennenlernenBis?: string | null }) {
  return (await pool.query(
    `INSERT INTO users (email, created_at, is_admin, plan, abo_id, abo_status, abo_kuendigt, preferences, kennenlernen, probe_bis)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [email, o.erstellt, !!o.admin, o.plan ?? "free", o.abo ?? null, o.status ?? null, !!o.kuendigt, o.onboarded ? { onboarded: true } : {}, !!o.kennenlernenBis, o.kennenlernenBis ?? null],
  )).rows[0].id as string;
}

test("Kennzahlen: Zählwerte je Berliner Tag, Betreiber und Testkonten herausgerechnet", async () => {
  const jetzt = new Date("2026-12-14T22:30:00Z"); // Montag 23:30 Berlin, also noch der 14.12.
  const niklas = await konto("Ich@Beispiel.de", { erstellt: "2026-12-13T16:10:00Z", onboarded: true });
  const admin = await konto("betreiber@sim.de", { erstellt: "2026-12-01T10:00:00Z", admin: true });
  await konto("tim@sim.de", { erstellt: "2026-12-14T08:00:00Z" });
  const marcel = await konto("m@freund.de", { erstellt: "2026-12-13T18:45:00Z", onboarded: true, kennenlernenBis: "2026-12-16T18:45:00Z" });
  const zahlt = await konto("z@kunde.de", { erstellt: "2026-11-20T10:00:00Z", plan: "pearl", abo: "sub_1", status: "active", kuendigt: true, onboarded: true });
  await konto("creator@kunde.de", { erstellt: "2026-11-01T10:00:00Z", plan: "pearl" });
  const neu = await konto("neu@kunde.de", { erstellt: "2026-12-14T21:00:00Z" }); // 22 Uhr Berlin, heute neu
  await konto("morgen@kunde.de", { erstellt: "2026-12-14T23:30:00Z" }); // schon der 15.12. in Berlin

  // Aktivität: Marcel heute (Sitzung), Zahlender vor 5 Tagen geschrieben, Creator zuletzt vor 20 Tagen, neu schreibt heute
  await pool.query("INSERT INTO sessions (id, user_id, expires_at, last_seen) VALUES ('s1', $1, now() + interval '30 days', '2026-12-14T09:00:00Z')", [marcel]);
  await pool.query("INSERT INTO sessions (id, user_id, expires_at, last_seen) VALUES ('s2', $1, now() + interval '30 days', '2026-12-14T09:00:00Z')", [niklas]);
  await pool.query("INSERT INTO sessions (id, user_id, expires_at, last_seen) VALUES ('s3', $1, now() + interval '30 days', '2026-12-14T09:00:00Z')", [admin]);
  await pool.query("INSERT INTO chat_messages (user_id, role, content, created_at) VALUES ($1, 'user', 'x', '2026-12-09T12:00:00Z'), ($2, 'user', 'a', '2026-12-14T21:10:00Z'), ($2, 'user', 'b', '2026-12-14T21:20:00Z'), ($2, 'assistant', 'c', '2026-12-14T21:21:00Z'), ($3, 'user', 'n', '2026-12-14T10:00:00Z')", [zahlt, neu, niklas]);
  await pool.query("INSERT INTO chat_messages (user_id, role, content, created_at) SELECT id, 'user', 'alt', '2026-11-24T12:00:00Z' FROM users WHERE email = 'creator@kunde.de'");
  await pool.query("INSERT INTO mail_accounts (user_id, provider, email, host, username, secret_enc) VALUES ($1, 'icloud', 'm@freund.de', 'imap', 'm', '\\x00')", [marcel]);
  // KI-Kosten: 0,40 € Marcel heute, 1,00 € Niklas heute (zählt nur bei *_alle), 2,00 € Marcel am 3.12.
  await pool.query("INSERT INTO ai_usage (user_id, day, kind, calls, kosten_mikroeur) VALUES ($1, '2026-12-14', 'lesen', 3, 400000), ($2, '2026-12-14', 'gespraech', 1, 1000000), ($1, '2026-12-03', 'lesen', 9, 2000000)", [marcel, niklas]);

  await pool.query("UPDATE users SET herkunft = 'instagram' WHERE id = ANY($1::uuid[])", [[marcel, neu]]);
  const z = await kennzahlenRechnen(serverPool, jetzt, ausnahmen(" ich@beispiel.de , @sim.de "));
  assert.equal(z.datum, "2026-12-14");
  assert.equal(z.ausgenommen, 3); // Niklas (Groß/klein egal), Betreiber, @sim.de
  assert.equal(z.konten, 4); // Marcel, Zahlender, Creator, neu (morgen@ zählt erst am 15.12.)
  assert.deepEqual(z.herkunft, { instagram: 2, ohne: 2 }); // ausgenommene Konten zählen nicht mit
  assert.equal(z.konten_neu, 1);
  assert.equal(z.konten_neu_7t, 2); // Marcel 13.12., neu 14.12.
  assert.equal(z.aktiv_tag, 2); // Marcel, neu
  assert.equal(z.aktiv_7t, 3); // + Zahlender
  assert.equal(z.aktiv_30t, 4); // + Creator
  assert.equal(z.ankommen_fertig, 2);
  assert.equal(z.kennenlernen_laeuft, 1);
  assert.equal(z.postfach_verbunden, 1);
  assert.equal(z.zahlende, 1);
  assert.equal(z.zahlende_kuendigen, 1);
  assert.equal(z.freie_plaetze, 1);
  assert.equal(z.nachrichten_tag, 2); // nur Nachrichten von Menschen, ohne Niklas
  assert.equal(z.ki_kosten_eur_tag, 0.4);
  assert.equal(z.ki_kosten_eur_tag_alle, 1.4);
  assert.equal(z.ki_kosten_eur_monat_alle, 3.4);
  assert.match(z.app_version ?? "", /^\d+\.\d+\.\d+$/);
  // Keine Namen, Adressen oder IDs in der Zeile
  const text = JSON.stringify(z);
  for (const s of ["@", marcel, "freund", "kunde"]) assert.ok(!text.includes(s), s);
});

test("Kennzahlen: ohne vollständige Einstellungen meldet Pearl nichts; Meldung geht an die eine Funktion", async () => {
  assert.equal(kennzahlenZiel({}), null);
  // Ohne URL und Key gelten die Standards des Projekts „unnoise“, leere Werte aus podman-compose auch
  assert.equal(kennzahlenZiel({ KENNZAHLEN_URL: "", KENNZAHLEN_KEY: "", KENNZAHLEN_SCHLUESSEL: "s" })?.url, "https://nlhmgahksmilpxlfptgi.supabase.co");
  assert.equal(kennzahlenZiel({ KENNZAHLEN_URL: "http://x", KENNZAHLEN_KEY: "k", KENNZAHLEN_SCHLUESSEL: "s" }), null);
  assert.equal(await kennzahlenRun(serverPool, () => {}, new Date(), null), false);
  const ziel = kennzahlenZiel({ KENNZAHLEN_URL: "https://abc.supabase.co/", KENNZAHLEN_KEY: "sb_publishable_x", KENNZAHLEN_SCHLUESSEL: "geheim" })!;
  assert.equal(ziel.url, "https://abc.supabase.co");
  let gesehen: { url: string; init: RequestInit } | null = null;
  const f = (async (url: string, init: RequestInit) => { gesehen = { url, init }; return new Response("\"2026-12-14\"", { status: 200 }); }) as unknown as typeof fetch;
  const zeile = await kennzahlenRechnen(serverPool, new Date("2026-12-14T12:00:00Z"));
  await kennzahlenMelden(ziel, zeile, f);
  assert.equal(gesehen!.url, "https://abc.supabase.co/rest/v1/rpc/pearl_kennzahlen_melden");
  assert.equal((gesehen!.init.headers as Record<string, string>).apikey, "sb_publishable_x");
  const body = JSON.parse(String(gesehen!.init.body));
  assert.equal(body.schluessel, "geheim");
  assert.equal(body.zeile.datum, "2026-12-14");
  const fehler = (async () => new Response("nicht erlaubt", { status: 403 })) as unknown as typeof fetch;
  await assert.rejects(kennzahlenMelden(ziel, zeile, fehler), /403/);
});
