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
import { aktivitaetText, rundenEinreihen, MAX_PUNKTE } from "../src/tagesrunde.js";
import { NEUIGKEITEN, ungelesen } from "../src/neuigkeiten.js";
import { nochRelevant, nurBelegteFristen, pruefGrund, ALT_TAGE } from "../src/lesen.js";
import { fristBelegt } from "../src/frist.js";
import type { FastifyInstance } from "fastify";

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://lotse@localhost:5499/postgres";
const dbName = `lotse_runde_${crypto.randomBytes(4).toString("hex")}`;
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
const call = (cookie: string, method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) =>
  app.inject({ method, url, headers: { ...H, cookie }, ...(payload ? { payload } : {}) });

const tage = (n: number) => new Date(Date.now() + n * 86400_000).toISOString();

test("Tägliche Runde: Freigabe zuerst, dann Dringendes, neue Post, Rest; einmal am Tag; abarbeiten bis geschafft", async () => {
  const cookie = await register("runde@example.org");
  const leer = await call(cookie, "GET", "/api/tagesrunde");
  assert.equal(leer.statusCode, 200, leer.body);
  // Runde von heute steht schon (leer) und wird nicht neu gebaut
  assert.equal(leer.json().punkte.length, 0);
  const uid = (await pool.query("SELECT id FROM users WHERE email = 'runde@example.org'")).rows[0].id;
  await pool.query("DELETE FROM tagesrunde WHERE user_id = $1", [uid]);

  const frist = async (title: string, dueAt: string) => (await call(cookie, "POST", "/api/obligations", { title, dueAt })).json().id as string;
  const rot = await frist("Steuererklärung abgeben", tage(1));
  const gelb = await frist("Semesterbeitrag überweisen", tage(5));
  await frist("Weit weg", tage(40));
  const vorschlag = (await pool.query(
    "INSERT INTO proposals (user_id, action_kind, title, reason, payload) VALUES ($1, 'termin_eintragen', 'Zahnarzt eintragen', 'Steht im Brief', '{}') RETURNING id", [uid])).rows[0].id;
  const brief = (await pool.query("INSERT INTO documents (user_id, source, title) VALUES ($1, 'upload', 'Einladung Laufgruppe') RETURNING id", [uid])).rows[0].id;
  await pool.query("INSERT INTO documents (user_id, source, title, category) VALUES ($1, 'mail', 'Rabatte', 'newsletter')", [uid]);
  // Nachgelesene alte Mail und eine Frist, die beim Anlegen schon abgelaufen war: beide nicht in der Runde
  const altBrief = (await pool.query("INSERT INTO documents (user_id, source, title, received_at) VALUES ($1, 'mail', 'Alte Mail', now() - interval '60 days') RETURNING id", [uid])).rows[0].id;
  await pool.query("INSERT INTO obligations (user_id, kind, title, due_at, source_document_id) VALUES ($1, 'frist', 'Längst vorbei', now() - interval '30 days', $2)", [uid, altBrief]);

  const r = (await call(cookie, "GET", "/api/tagesrunde")).json();
  assert.deepEqual(r.punkte.map((p: { art: string; id: string }) => [p.art, p.id]), [["freigabe", vorschlag], ["frist", rot], ["post", brief], ["frist", gelb]]);
  assert.ok(r.punkte.length <= MAX_PUNKTE);
  assert.equal(r.offen, 4);
  assert.equal(r.punkte[1].dringend, true);

  // Woanders erledigt zählt mit
  await call(cookie, "PATCH", `/api/obligations/${rot}`, { status: "erledigt" });
  assert.equal((await call(cookie, "GET", "/api/tagesrunde")).json().offen, 3);
  // Neue Frist taucht nicht mitten am Tag auf: die Runde bleibt die von heute morgen
  await frist("Später dazugekommen", tage(2));
  assert.equal((await call(cookie, "GET", "/api/tagesrunde")).json().punkte.length, 4);

  assert.equal((await call(cookie, "POST", "/api/tagesrunde/punkt", { id: "00000000-0000-0000-0000-000000000000", status: "erledigt" })).statusCode, 404);
  await call(cookie, "POST", "/api/tagesrunde/punkt", { id: vorschlag, status: "spaeter" });
  await call(cookie, "POST", "/api/tagesrunde/punkt", { id: brief, status: "erledigt" });
  const fertig = (await call(cookie, "POST", "/api/tagesrunde/punkt", { id: gelb, status: "erledigt" })).json();
  assert.equal(fertig.offen, 0);
  assert.equal(fertig.abgeschlossen, true);

  const akt = (await call(cookie, "GET", "/api/aktivitaet")).json();
  assert.ok(akt.some((a: { art: string; wer: string }) => a.art === "tagesrunde_erstellt" && a.wer === "pearl"));
  assert.ok(akt.some((a: { art: string; text: string }) => a.art === "tagesrunde_geschafft" && /3 erledigt, 1 verschoben/.test(a.text)), JSON.stringify(akt));

  // Andere sehen nichts davon
  const fremd = await register("andere@example.org");
  assert.equal((await call(fremd, "GET", "/api/tagesrunde")).json().punkte.length, 0);
  assert.equal((await call(fremd, "POST", "/api/tagesrunde/punkt", { id: gelb, status: "erledigt" })).statusCode, 404);
});

test("Tägliche Runde: worum es geht, von wem, Knopf zum Handeln; bei alter Mail erst fragen, ob es noch ansteht", async () => {
  const cookie = await register("aktuell@example.org");
  const uid = (await pool.query("SELECT id FROM users WHERE email = 'aktuell@example.org'")).rows[0].id;
  const von = (await pool.query("INSERT INTO actors (user_id, name, kind) VALUES ($1, 'SoundCloud', 'organisation') RETURNING id", [uid])).rows[0].id;
  // Alte Mail (vor 40 Tagen), erst jetzt beim ersten Einlesen gefunden
  const alt = (await pool.query(
    "INSERT INTO documents (user_id, source, title, summary, sender_id, received_at) VALUES ($1, 'mail', 'Zahlung fehlgeschlagen', 'Die Abbuchung für SoundCloud Go ist fehlgeschlagen. Ohne neue Zahlungsmethode endet das Abo.', $2, now() - interval '40 days') RETURNING id",
    [uid, von])).rows[0].id;
  const o = (await pool.query("INSERT INTO obligations (user_id, kind, title, due_at, source_document_id) VALUES ($1, 'zahlung', 'SoundCloud-Zahlungsmethode aktualisieren', now() + interval '3 days', $2) RETURNING id", [uid, alt])).rows[0].id;
  await pool.query("DELETE FROM tagesrunde WHERE user_id = $1", [uid]);
  let p = (await call(cookie, "GET", "/api/tagesrunde")).json().punkte.find((x: { id: string }) => x.id === o);
  assert.match(p.warum, /fehlgeschlagen/);
  assert.equal(p.von, "SoundCloud");
  assert.ok(p.seit);
  assert.equal(p.pruefen, true, "aus alter Mail: erst fragen");
  assert.equal(p.handeln, "Bezahlen");
  // „Steht noch an“: wird gemerkt, nicht wieder gefragt, auch in der schon gespeicherten Runde
  assert.equal((await call(cookie, "PATCH", `/api/obligations/${o}`, { aktuell: true })).statusCode, 200);
  p = (await call(cookie, "GET", "/api/tagesrunde")).json().punkte.find((x: { id: string }) => x.id === o);
  assert.equal(p.pruefen, false);
  // Frische Aufgabe aus junger Mail wird nicht hinterfragt
  const jung = (await pool.query("INSERT INTO documents (user_id, source, title, summary, received_at) VALUES ($1, 'mail', 'Rechnung', 'Bitte zahlen.', now() - interval '1 day') RETURNING id", [uid])).rows[0].id;
  const o2 = (await pool.query("INSERT INTO obligations (user_id, kind, title, due_at, source_document_id) VALUES ($1, 'zahlung', 'Rechnung zahlen', now() + interval '2 days', $2) RETURNING id", [uid, jung])).rows[0].id;
  await pool.query("DELETE FROM tagesrunde WHERE user_id = $1", [uid]);
  p = (await call(cookie, "GET", "/api/tagesrunde")).json().punkte.find((x: { id: string }) => x.id === o2);
  assert.equal(p.pruefen, false);
});

test("Tägliche Runde: Takt reiht ab 5 Uhr je aktiver Person einmal ein", async () => {
  await register("takt@example.org");
  const frueh = new Date("2026-12-14T03:00:00Z"); // 4 Uhr in Berlin
  assert.equal(await rundenEinreihen(serverPool, frueh), 0);
  const morgens = new Date("2026-12-14T06:00:00Z");
  const n = await rundenEinreihen(serverPool, morgens);
  assert.ok(n >= 1);
  assert.equal(await rundenEinreihen(serverPool, morgens), 0, "gleicher Tag: kein zweiter Auftrag");
});

test("Aktivität: Sätze statt Kürzel, wer es getan hat", () => {
  assert.deepEqual(aktivitaetText("dokument_gelesen", { title: "Mietvertrag" }), { text: "Gelesen und eingeordnet: Mietvertrag", wer: "pearl" });
  assert.equal(aktivitaetText("freigabe_ja", { title: "Termin" }).wer, "du");
  assert.equal(aktivitaetText("begleitung_angesehen", { title: "Sam" }).wer, "begleitung");
  assert.equal(aktivitaetText("etwas_neues", { title: "X" }).text, "Etwas neues: X");
});

test("Neu bei Unnoise: neueste zuerst, eindeutige ids, gesehen wird gemerkt", async () => {
  assert.equal(new Set(NEUIGKEITEN.map((n) => n.id)).size, NEUIGKEITEN.length);
  assert.deepEqual([...NEUIGKEITEN].sort((a, b) => b.datum.localeCompare(a.datum)).map((n) => n.id), NEUIGKEITEN.map((n) => n.id));
  for (const n of NEUIGKEITEN) assert.doesNotMatch(n.text + n.titel, /\p{Extended_Pictographic}/u, "keine Emojis");
  assert.equal(ungelesen(undefined), Math.min(3, NEUIGKEITEN.length));
  assert.equal(ungelesen(NEUIGKEITEN[0].id), 0);
  assert.equal(ungelesen(NEUIGKEITEN[2].id), 2);
  const cookie = await register("neu@example.org");
  assert.equal((await call(cookie, "GET", "/api/neuigkeiten")).json().ungelesen, 3);
  await call(cookie, "POST", "/api/neuigkeiten/gesehen");
  const r = (await call(cookie, "GET", "/api/neuigkeiten")).json();
  assert.equal(r.ungelesen, 0);
  assert.equal(r.eintraege[0].id, NEUIGKEITEN[0].id);
});

test("Alte Post: nur Aufgaben mit Frist ab heute zählen, junge Post bleibt unverändert", () => {
  const now = new Date("2027-03-10T10:00:00Z");
  const tasks = [{ title: "vorbei", due: "2027-03-01" }, { title: "heute", due: "2027-03-10" }, { title: "später", due: "2027-04-01" }, { title: "ohne", due: null }];
  const jung = new Date(now.getTime() - 2 * 86_400_000);
  const alt = new Date(now.getTime() - (ALT_TAGE + 1) * 86_400_000);
  assert.equal(nochRelevant(tasks, jung, now).length, 4);
  assert.deepEqual(nochRelevant(tasks, alt, now).map((t) => t.title), ["heute", "später"]);
  // Ein paar Tage alt: Abgelaufenes fällt weg, Aufgaben ohne Datum bleiben
  const mittel = new Date(now.getTime() - 5 * 86_400_000);
  assert.deepEqual(nochRelevant(tasks, mittel, now).map((t) => t.title), ["heute", "später", "ohne"]);

  // Grund fürs Durchsehen nur bei alter Post ohne offene Aufgabe, nie bei Werbung
  const ohneFrist = { urgency: "gelb" as const, tasks: [{ due: null }] } as Parameters<typeof pruefGrund>[0];
  const dringend = { urgency: "rot" as const, tasks: [] } as Parameters<typeof pruefGrund>[0];
  const vorbei = { urgency: "gelb" as const, tasks: [{ due: "2027-03-01" }] } as Parameters<typeof pruefGrund>[0];
  assert.equal(pruefGrund(ohneFrist, [], true, false), "alt_ohne_frist");
  assert.equal(pruefGrund(dringend, [], true, false), "alt_dringend");
  assert.equal(pruefGrund(vorbei, [], true, false), null);
  assert.equal(pruefGrund(ohneFrist, [], false, false), null);
  assert.equal(pruefGrund(ohneFrist, [], true, true), null);
  assert.equal(pruefGrund(dringend, [{}], true, false), null);
});

test("Fristen nur, wenn sie im Schreiben stehen", () => {
  const brief = new Date("2027-03-10T08:00:00Z");
  // Datum in verschiedenen Schreibweisen
  assert.ok(fristBelegt("2027-03-24", ["Bitte zahlen Sie bis zum 24.03.2027."], brief));
  assert.ok(fristBelegt("2027-03-24", ["Bitte bis 24.3. zurückschicken."], brief));
  assert.ok(fristBelegt("2027-03-24", ["Frist: 24. März 2027"], brief));
  assert.ok(fristBelegt("2028-01-05", ["Bitte bis 5.1. melden."], new Date("2027-12-20T08:00:00Z")), "ohne Jahr: das nächste passende Jahr");
  // Dauer ab dem Schreiben, Wochentag, Monatsende
  assert.ok(fristBelegt("2027-03-24", ["Bitte reichen Sie die Unterlagen innerhalb von zwei Wochen ein."], brief));
  assert.ok(fristBelegt("2027-04-07", ["Sonderkündigungsrecht bis 4 Wochen nach Zugang."], brief));
  assert.ok(fristBelegt("2027-03-12", ["Abholung bis Freitag in der Packstation."], brief));
  assert.ok(fristBelegt("2027-03-31", ["Bitte bis Monatsende unterschrieben zurück."], brief));
  // Geschätzt: kein Datum, keine Dauer, falscher Wochentag, zu weit weg
  assert.equal(fristBelegt("2027-03-24", ["Können Sie uns die Rechnung vom Oktober noch schicken?"], brief), false);
  assert.equal(fristBelegt("2027-03-13", ["Hast du Freitag Zeit?"], brief), false);
  assert.equal(fristBelegt("2027-03-24", ["Bitte zahlen Sie bis zum 20.03.2027."], brief), false);
  assert.equal(fristBelegt("2027-05-24", ["Bitte innerhalb von 14 Tagen antworten."], brief), false);
  // Ohne Text (Foto ohne erkannten Text) lässt sich nichts prüfen
  assert.ok(fristBelegt("2027-03-24", [null, ""], brief));
  // Geschätzte Fristen werden zu Aufgaben ohne Datum
  const t = nurBelegteFristen([{ title: "a", due: "2027-03-24", excerpt: "bis zum 24.03.2027" }, { title: "b", due: "2027-03-17", excerpt: "" }], "Bitte schicken Sie uns die Unterlagen.", brief);
  assert.deepEqual(t.map((x) => x.due), ["2027-03-24", null]);
});
