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
import { APP_ROLE, SERVER_ROLE, asUser } from "../src/db.js";
import { PlaceholderProvider } from "../src/ai.js";
import { BedrockEinbetter, MAX_ZEICHEN, createEinbetter, einbettenRunde, aehnlicheDokumente, dokumentText, DIMENSIONEN, type Einbetter, type EinbettArt } from "../src/einbetten.js";
import { fuehreAus } from "../src/werkzeuge.js";
import type { FastifyInstance } from "fastify";

/** Test-Einbetter: drei „Bedeutungen“ statt eines echten Modells. Gleiche Bedeutung = gleiche Richtung. */
const THEMEN = [/kaution|mietsicherheit/i, /zahnarzt|kontrolle beim zahn/i, /semester|rückmeldung/i];
class FakeEinbetter implements Einbetter {
  readonly modell = "test-modell";
  aufrufe: { anzahl: number; art: EinbettArt }[] = [];
  async einbetten(texte: string[], art: EinbettArt) {
    this.aufrufe.push({ anzahl: texte.length, art });
    return texte.map((t) => { const v = new Array(DIMENSIONEN).fill(0); const i = THEMEN.findIndex((r) => r.test(t)); v[i >= 0 ? i : 10] = 1; v[20] = 0.1; return v; });
  }
}
const fake = new FakeEinbetter();

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://lotse@localhost:5499/postgres";
const dbName = `lotse_embed_${crypto.randomBytes(4).toString("hex")}`;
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
  app = await buildApp({ pool: appPool, server: serverPool, ai: new PlaceholderProvider(), einbetter: fake, filesDir: fs.mkdtempSync(path.join(os.tmpdir(), "lotse-files-")), inviteCode: "einladung-123" });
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
const call = (cookie: string, method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) =>
  app.inject({ method, url, headers: { ...H, cookie }, ...(payload ? { payload } : {}) });


test("Suche nach Bedeutung: Vektoren nachholen, nur eigene Dokumente, Werkzeug und Suche finden andere Wörter", async () => {
  const cookie = await register("embed@example.org");
  const uid = (await pool.query("SELECT id FROM users WHERE email = 'embed@example.org'")).rows[0].id;
  const doc = async (title: string, summary: string | null, extra = "") =>
    (await pool.query(`INSERT INTO documents (user_id, source, title, summary${extra ? ", category" : ""}) VALUES ($1, 'upload', $2, $3${extra ? ", $4" : ""}) RETURNING id`, extra ? [uid, title, summary, extra] : [uid, title, summary])).rows[0].id as string;
  const miete = await doc("Schreiben der Hausverwaltung", "Die Mietsicherheit wird nach Auszug innerhalb von sechs Monaten zurückgezahlt.");
  const zahn = await doc("Praxis Dr. Berg", "Erinnerung an die Kontrolle beim Zahnarzt im Januar.");
  await doc("Ohne Text", null);
  await doc("Rabatte", "Mietsicherheit sparen mit unserem Angebot", "newsletter");

  assert.equal(await einbettenRunde(serverPool, fake), 2, "nur Dokumente mit Inhalt, keine Newsletter");
  assert.equal(await einbettenRunde(serverPool, fake), 0, "schon erledigt");
  assert.equal(fake.aufrufe.at(-1)?.art, "dokument");

  const funde = await asUser(appPool, uid, (c) => aehnlicheDokumente(c, fake, "Wann bekomme ich die Kaution zurück?"));
  assert.deepEqual(funde.map((f) => f.id), [miete]);
  assert.ok(funde[0].naehe > 0.9);

  // Werkzeug: im Text steht nirgends „Kaution“, trotzdem findet Pearl den Brief
  const w = await asUser(appPool, uid, (c) => fuehreAus(c, uid, "suchen", { stichworte: "Kaution Rückgabe" }, "2026-12-13", fake));
  assert.match(w.text, /passt inhaltlich.*Schreiben der Hausverwaltung/);
  assert.deepEqual(w.belege.map((b) => b.id), [miete]);
  const ohne = await asUser(appPool, uid, (c) => fuehreAus(c, uid, "suchen", { stichworte: "Kaution Rückgabe" }, "2026-12-13"));
  assert.match(ohne.text, /Nichts gefunden/);

  // Suche in der App: genaue Treffer zuerst, inhaltlich passende danach
  const s = (await call(cookie, "GET", "/api/suche?q=Zahnarzt%20Termin")).json();
  assert.ok(s.treffer.some((t: { id: string; aehnlich?: boolean }) => t.id === zahn), JSON.stringify(s));
  const s2 = (await call(cookie, "GET", "/api/suche?q=Kaution")).json();
  assert.deepEqual(s2.treffer.map((t: { id: string; aehnlich?: boolean }) => [t.id, !!t.aehnlich]), [[miete, true]]);

  // Andere sehen nichts davon
  await register("fremd-embed@example.org");
  const fremd = (await pool.query("SELECT id FROM users WHERE email = 'fremd-embed@example.org'")).rows[0].id;
  assert.equal((await asUser(appPool, fremd, (c) => aehnlicheDokumente(c, fake, "Kaution"))).length, 0);

  // Wird ein Dokument neu gelesen, kommt der Vektor neu
  await pool.query("UPDATE documents SET embedding = NULL WHERE id = $1", [miete]);
  assert.equal(await einbettenRunde(serverPool, fake), 1);
});

test("Einbetter nur mit AWS-Zugang in der EU, abschaltbar", () => {
  assert.equal(createEinbetter({}), null);
  assert.equal(createEinbetter({ AWS_BEARER_TOKEN_BEDROCK: "x", AWS_REGION: "us-east-1" }), null);
  assert.equal(createEinbetter({ AWS_BEARER_TOKEN_BEDROCK: "x", EINBETTEN: "aus" }), null);
  assert.equal(createEinbetter({ AWS_BEARER_TOKEN_BEDROCK: "x" })?.modell, "cohere.embed-multilingual-v3");
  assert.equal(createEinbetter({ AWS_ACCESS_KEY_ID: "a", AWS_SECRET_ACCESS_KEY: "b", EMBED_MODELL: "amazon.titan-embed-text-v2:0" })?.modell, "amazon.titan-embed-text-v2:0");
  const t = dokumentText({ title: "A", von: "B", summary: "C", text_content: "x".repeat(5000) }); assert.ok(t.length <= 3000 && t.startsWith("A\nVon B\nC\n"));
});

test("Bedrock-Einbetter: kein Text über 2048 Zeichen, Cohere bekommt die richtige Art", async () => {
  const e = new BedrockEinbetter("cohere.embed-multilingual-v3");
  const gesendet: { texts: string[]; input_type: string }[] = [];
  (e as unknown as { client: unknown }).client = { send: async (cmd: { input: { body: string } }) => {
    const b = JSON.parse(cmd.input.body); gesendet.push(b);
    return { body: new TextEncoder().encode(JSON.stringify({ embeddings: b.texts.map(() => new Array(DIMENSIONEN).fill(0.01)) })) };
  } };
  const lang = "Mietsicherheit ".repeat(400);
  const v = await e.einbetten([lang, "kurz", dokumentText({ title: "T", summary: lang, text_content: lang })], "dokument");
  assert.equal(v.length, 3);
  assert.ok(gesendet[0].texts.every((t) => t.length <= MAX_ZEICHEN), gesendet[0].texts.map((t) => t.length).join(","));
  assert.equal(gesendet[0].input_type, "search_document");
  await e.einbetten([lang], "suche");
  assert.equal(gesendet[1].input_type, "search_query");
  assert.ok(gesendet[1].texts[0].length <= MAX_ZEICHEN);
});

test("Einbetten-Runde: lehnt das Modell einen Text ab, kommen die anderen trotzdem durch", async () => {
  const uid = (await pool.query("SELECT id FROM users WHERE email = 'embed@example.org'")).rows[0].id;
  await pool.query("INSERT INTO documents (user_id, source, title, summary) VALUES ($1, 'upload', 'Kaputt', 'KAPUTT'), ($1, 'upload', 'Heil', 'Rückmeldung zum Semester')", [uid]);
  const zickig: Einbetter = { modell: fake.modell, einbetten: async (texte, art) => {
    if (texte.some((t) => t.includes("KAPUTT"))) throw Object.assign(new Error("Malformed input request"), { name: "ValidationException", $metadata: { httpStatusCode: 400 } });
    return fake.einbetten(texte, art);
  } };
  assert.equal(await einbettenRunde(serverPool, zickig), 1);
  assert.equal((await pool.query("SELECT embedding IS NULL AS leer FROM documents WHERE title = 'Kaputt'")).rows[0].leer, true);
});
