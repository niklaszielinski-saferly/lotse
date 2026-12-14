// Pearl sendet selbst und hält nach: Regeln ohne Datenbank, dann der ganze Weg mit Datenbank und Postfach-Attrappen.
// Alle Namen, Adressen und Beträge sind erfunden.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { migrate } from "../src/migrate.js";
import { APP_ROLE, SERVER_ROLE } from "../src/db.js";
import { buildApp } from "../src/app.js";
import { PlaceholderProvider } from "../src/ai.js";
import { sealSecret, syncAccount, type MailFetcher, type FetchedMail } from "../src/mail.js";
import { antwortAuf, luecken, meldungen, nachfassenAm, nachfassText, pruefeAusgang, smtpFuer, standSatz, type Ausgang, type PostfachSender, type PostfachZugang, type SendungStand } from "../src/senden.js";
import type { FastifyInstance } from "fastify";

// ---------- Regeln ----------

test("Senden: SMTP passend zum Postfach", () => {
  assert.deepEqual(smtpFuer("imap.mail.me.com"), { host: "smtp.mail.me.com", port: 587 });
  assert.deepEqual(smtpFuer("imap.gmx.net"), { host: "mail.gmx.net", port: 587 });
  assert.deepEqual(smtpFuer("imap.beispiel-mail.de"), { host: "smtp.beispiel-mail.de", port: 587 });
});

test("Senden: nichts mit offenen Stellen, ohne Adresse oder an no-reply", () => {
  const gut = { an: "service@stadtwerke-beispiel.de", betreff: "Rechnung 2026-114: Bitte um Ratenzahlung", text: "Sehr geehrte Damen und Herren,\n\nich bitte um Raten.\n\nMit freundlichen Grüßen\nAlex Beispiel" };
  assert.equal(pruefeAusgang(gut), null);
  assert.match(pruefeAusgang({ ...gut, text: gut.text.replace("Alex Beispiel", "[dein Name]") })!, /\[dein Name\]/);
  assert.match(pruefeAusgang({ ...gut, an: "noreply@stadtwerke-beispiel.de" })!, /Empfängeradresse/);
  assert.match(pruefeAusgang({ ...gut, an: "kein-at" })!, /Empfängeradresse/);
  assert.match(pruefeAusgang({ ...gut, betreff: "Hallo\r\nBcc: x@y.de" })!, /Betreff/);
  assert.deepEqual(luecken("a [Datum] b [Datum] c [Betrag]"), ["[Datum]", "[Betrag]"]);
});

test("Senden: Nachfassen nach 7 Tagen, Kündigung nach 14, vor einer erbetenen Frist", () => {
  const am = new Date("2026-12-14T10:00:00Z");
  assert.equal(nachfassenAm(am, "antwort"), "2026-12-21");
  assert.equal(nachfassenAm(am, "kuendigung"), "2026-12-28");
  assert.equal(nachfassenAm(am, "zahlfrist", "2026-12-18"), "2026-12-16");
  assert.equal(nachfassenAm(am, "zahlfrist", "2026-12-15"), "2026-12-15", "nie vor morgen");
  assert.equal(nachfassenAm(am, "stundung", "2027-02-01"), "2026-12-21");
});

test("Senden: Antwort über Kopfzeilen, sonst Absender, gleiche Domain nur mit Betreff", () => {
  const s = [
    { id: "a", an: "service@stadtwerke-beispiel.de", betreff: "Rechnung 2026-114: Bitte um Ratenzahlung", message_id: "<pearl-1@icloud.com>", gesendet_at: "2026-12-14T10:00:00Z" },
    { id: "b", an: "kontakt@fitness-beispiel.de", betreff: "Kündigung, Mitgliedsnummer 4711", message_id: "<pearl-2@icloud.com>", gesendet_at: "2026-12-14T11:00:00Z" },
  ];
  const nach = new Date("2026-12-16T09:00:00Z");
  assert.equal(antwortAuf({ from: "Irgendwer <x@anders.de>", subject: "x", date: nach, headers: { "in-reply-to": "<pearl-2@icloud.com>" } }, s)?.id, "b");
  assert.equal(antwortAuf({ from: "Stadtwerke <service@stadtwerke-beispiel.de>", subject: "Ihre Anfrage", date: nach }, s)?.id, "a");
  assert.equal(antwortAuf({ from: "buchhaltung@stadtwerke-beispiel.de", subject: "AW: Rechnung 2026-114: Bitte um Ratenzahlung", date: nach }, s)?.id, "a");
  assert.equal(antwortAuf({ from: "newsletter@stadtwerke-beispiel.de", subject: "Winterangebot", date: nach }, s), null, "andere Adresse, anderer Betreff");
  assert.equal(antwortAuf({ from: "service@stadtwerke-beispiel.de", subject: "x", date: new Date("2026-12-13T09:00:00Z") }, s), null, "vor dem Senden");
  assert.equal(antwortAuf({ from: "jemand@gmail.com", subject: "AW: Kündigung, Mitgliedsnummer 4711", date: nach }, [{ ...s[1], an: "trainer@gmail.com" }]), null, "Freemail-Domain reicht nie");
});

test("Senden: Pearl meldet Antworten, fälliges Nachfassen, Fristen ohne Antwort", () => {
  const basis: SendungStand = { id: "1", status: "gesendet", art: "raten", an: "service@stadtwerke-beispiel.de", betreff: "Raten", gegenueber: "Stadtwerke Beispielstadt",
    gesendet_at: "2026-12-14T10:00:00Z", nachfassen_am: "2026-12-21", nachgefasst_at: null, antwort_at: null, antwort_document_id: null, obligation_id: null, fehler: null };
  const heute = new Date("2026-12-22T09:00:00Z");
  const m = meldungen([
    basis,
    { ...basis, id: "2", status: "beantwortet", art: "kuendigung", gegenueber: "Fitnessstudio Beispiel", antwort_at: "2026-12-20T09:00:00Z" },
    { ...basis, id: "3", art: "zahlfrist", gegenueber: "Versand Beispiel", nachfassen_am: "2026-12-30", frist: "2026-12-23" },
    { ...basis, id: "4", art: "antwort", gegenueber: "Hausverwaltung Beispiel", nachfassen_am: "2026-12-30" },
  ], heute);
  assert.deepEqual(m.map((x) => x.art), ["antwort", "nachfassen", "frist"]);
  assert.equal(m[0].satz, "Fitnessstudio Beispiel hat auf die Kündigung geantwortet.");
  assert.match(m[1].satz, /seit 8 Tagen keine Antwort\. Soll ich einmal freundlich nachfragen\?/);
  assert.match(m[2].satz, /Frist ist morgen/);
  assert.equal(meldungen([{ ...basis, nachfassen_am: "2026-12-30" }], heute)[0].satz, "Die Bitte um Raten an Stadtwerke Beispielstadt ist raus, ich warte auf Antwort.");
  assert.match(standSatz(basis, heute), /^Gesendet am 14\.12\.2026 an service@stadtwerke-beispiel\.de\. Ich warte auf Antwort\. Bisher kam nichts\.$/);
  const nf = nachfassText({ betreff: "Rechnung 2026-114: Bitte um Ratenzahlung", gesendetAm: "2026-12-14T10:00:00Z", name: "Alex Beispiel" });
  assert.equal(nf.betreff, "Nachfrage: Rechnung 2026-114: Bitte um Ratenzahlung");
  assert.match(nf.text, /am 14\.12\.2026 habe ich Ihnen/);
  assert.doesNotMatch(`${nf.text}${m.map((x) => x.satz).join("")}`, /\p{Extended_Pictographic}/u);
});

// ---------- Ganzer Weg mit Datenbank ----------

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://lotse@localhost:5499/postgres";
const dbName = `lotse_senden_${crypto.randomBytes(4).toString("hex")}`;
let pool: pg.Pool, appPool: pg.Pool, serverPool: pg.Pool, app: FastifyInstance;
const H = { "x-lotse": "1" };

class FakeSender implements PostfachSender {
  gesendet: { zugang: PostfachZugang; mail: Ausgang }[] = [];
  fehler: Error | null = null;
  async senden(zugang: PostfachZugang, mail: Ausgang) {
    if (this.fehler) throw this.fehler;
    this.gesendet.push({ zugang, mail });
  }
}
const sender = new FakeSender();
class FakeMail implements MailFetcher {
  mails: FetchedMail[] = [];
  async verify() {}
  async fetchNew(_c: unknown, state: { lastUid: number }) { return { uidValidity: 1, mails: this.mails.filter((m) => m.uid > state.lastUid) }; }
}
const fakeMail = new FakeMail();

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
  const url = ADMIN_URL.replace(/\/[^/]*$/, `/${dbName}`);
  pool = new pg.Pool({ connectionString: url });
  await migrate(pool, dir);
  process.env.FILES_KEY ??= crypto.randomBytes(32).toString("hex");
  appPool = new pg.Pool({ connectionString: url, options: `-c role=${APP_ROLE}` });
  serverPool = new pg.Pool({ connectionString: url, options: `-c role=${SERVER_ROLE}` });
  app = await buildApp({ pool: appPool, server: serverPool, ai: new PlaceholderProvider(), filesDir: fs.mkdtempSync(path.join(os.tmpdir(), "lotse-files-")), offen: true, mail: fakeMail, postfachSender: sender });
});

after(async () => {
  await app?.close();
  await appPool?.end(); await serverPool?.end(); await pool?.end();
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.end();
});

async function konto(email: string) {
  const r = await app.inject({ method: "POST", url: "/api/auth/register", headers: H, payload: { email, password: "sehr-geheimes-pw", zustimmung: true, displayName: "Alex Beispiel" } });
  assert.equal(r.statusCode, 201, r.body);
  const cookie = `lotse_session=${r.cookies.find((x) => x.name === "lotse_session")!.value}`;
  const uid = (await pool.query("SELECT id FROM users WHERE email = $1", [email])).rows[0].id as string;
  const acc = (await pool.query(
    "INSERT INTO mail_accounts (user_id, provider, email, host, port, username, secret_enc) VALUES ($1, 'icloud', $2, 'imap.mail.me.com', 993, $2, $3) RETURNING id",
    [uid, email.replace("@test.de", "@icloud.com"), sealSecret("abcd-efgh-ijkl-mnop", uid)])).rows[0].id as string;
  const doc = (await pool.query(
    "INSERT INTO documents (user_id, source, source_ref, title, text_content, received_at, status, sender_address) VALUES ($1, 'mail', '<rechnung-114@stadtwerke-beispiel.de>', 'Rechnung 2026-114', 'Bitte zahlen Sie 240 EUR.', now() - interval '2 days', 'verarbeitet', 'service@stadtwerke-beispiel.de') RETURNING id",
    [uid])).rows[0].id as string;
  const ob = (await pool.query(
    "INSERT INTO obligations (user_id, kind, title, amount_cents, due_at, source_document_id) VALUES ($1, 'zahlung', 'Rechnung Stadtwerke zahlen', 24000, now() + interval '5 days', $2) RETURNING id",
    [uid, doc])).rows[0].id as string;
  return { cookie, uid, acc, doc, ob };
}

const brief = (extra: Record<string, unknown> = {}) => ({
  an: "service@stadtwerke-beispiel.de", betreff: "Rechnung 2026-114: Bitte um längere Zahlungsfrist", vorlage: "zahlfrist", bis: "2027-01-15",
  text: "Sehr geehrte Damen und Herren,\n\nich bitte Sie, die Frist bis zum 15.1.2027 zu verlängern.\n\nMit freundlichen Grüßen\nAlex Beispiel",
  schluessel: crypto.randomUUID(), ...extra,
});

test("Selbst senden: ohne Schalter geht nichts raus", async () => {
  const k = await konto("ohne@test.de");
  assert.deepEqual((await app.inject({ method: "GET", url: "/api/senden", headers: { cookie: k.cookie } })).json(), { an: false });
  const r = await app.inject({ method: "POST", url: `/api/obligations/${k.ob}/senden`, headers: { ...H, cookie: k.cookie }, payload: brief() });
  assert.equal(r.statusCode, 403);
  assert.equal(sender.gesendet.length, 0);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM sendungen")).rows[0].n, 0);
});

test("Selbst senden: freigeben, senden, Antwort erkennen, nachfassen", async () => {
  const k = await konto("mit@test.de");
  await pool.query("UPDATE users SET selbst_senden = true WHERE id = $1", [k.uid]);
  const st = (await app.inject({ method: "GET", url: "/api/senden", headers: { cookie: k.cookie } })).json();
  assert.deepEqual(st, { an: true, postfach: "mit@icloud.com", heuteNoch: 10 });

  // Offene Stelle: wird abgelehnt, nichts geht raus
  const luecke = await app.inject({ method: "POST", url: `/api/obligations/${k.ob}/senden`, headers: { ...H, cookie: k.cookie }, payload: brief({ text: "Sehr geehrte Damen und Herren,\n\nbis zum [Datum] bitte.\n\nGruß" }) });
  assert.equal(luecke.statusCode, 400);
  assert.match(luecke.json().error, /\[Datum\]/);

  // Senden mit Fehler am Server: sichtbar, nichts als gesendet markiert
  sender.fehler = new Error("535 5.7.8 Authentication failed for mit@icloud.com");
  const kaputt = await app.inject({ method: "POST", url: `/api/obligations/${k.ob}/senden`, headers: { ...H, cookie: k.cookie }, payload: brief() });
  assert.equal(kaputt.statusCode, 502);
  assert.match(kaputt.json().error, /Anmeldung abgelehnt.*Nichts ist rausgegangen/);
  assert.doesNotMatch(kaputt.json().error, /icloud\.com/, "keine Adressen aus der Server-Meldung");
  sender.fehler = null;

  // Richtig: genau dieser Text geht raus, als Antwort auf die Mail der Stadtwerke
  const p = brief();
  const ok = await app.inject({ method: "POST", url: `/api/obligations/${k.ob}/senden`, headers: { ...H, cookie: k.cookie }, payload: p });
  assert.equal(ok.statusCode, 200, ok.body);
  assert.equal(ok.json().status, "gesendet");
  assert.equal(sender.gesendet.length, 1);
  const g = sender.gesendet[0];
  assert.equal(g.zugang.password, "abcd-efgh-ijkl-mnop");
  assert.equal(g.zugang.host, "imap.mail.me.com");
  assert.equal(g.mail.von, "mit@icloud.com");
  assert.equal(g.mail.text, p.text);
  assert.equal(g.mail.inReplyTo, "<rechnung-114@stadtwerke-beispiel.de>");
  assert.match(g.mail.messageId, /^<pearl-[0-9a-f-]+@icloud\.com>$/);

  // Doppeltes Tippen: derselbe Schlüssel sendet nicht nochmal
  const doppelt = await app.inject({ method: "POST", url: `/api/obligations/${k.ob}/senden`, headers: { ...H, cookie: k.cookie }, payload: p });
  assert.equal(doppelt.statusCode, 200);
  assert.equal(sender.gesendet.length, 1);

  // Aufgabe weiß davon: erbetene Frist gemerkt, Fälligkeit bleibt (die Gegenseite hat noch nicht zugestimmt), bleibt offen
  const o = (await pool.query("SELECT status, due_at, handlung FROM obligations WHERE id = $1", [k.ob])).rows[0];
  assert.equal(o.status, "offen");
  assert.equal(o.handlung.gesendet, true);
  assert.equal(o.handlung.bis, "2027-01-15");
  assert.notEqual(new Date(o.due_at).toISOString().slice(0, 10), "2027-01-15");
  const s = (await pool.query("SELECT * FROM sendungen WHERE status = 'gesendet' AND user_id = $1", [k.uid])).rows[0];
  assert.equal(s.text_sha256, crypto.createHash("sha256").update(p.text).digest("hex"));
  const log = (await pool.query("SELECT action_kind, result FROM action_log WHERE user_id = $1 AND action_kind LIKE 'selbst_%' ORDER BY id", [k.uid])).rows;
  assert.deepEqual(log.map((x) => `${x.action_kind}:${x.result}`), ["selbst_senden_freigegeben:ok", "selbst_senden:fehler", "selbst_senden_freigegeben:ok", "selbst_senden:ok"]);

  // Andere Person sieht die Sendung nicht und kann nicht nachfassen
  const fremd = await konto("fremd@test.de");
  await pool.query("UPDATE users SET selbst_senden = true WHERE id = $1", [fremd.uid]);
  assert.equal((await app.inject({ method: "GET", url: "/api/sendungen", headers: { cookie: fremd.cookie } })).json().sendungen.length, 0);
  assert.equal((await app.inject({ method: "POST", url: `/api/sendungen/${s.id}/nachfassen`, headers: { ...H, cookie: fremd.cookie }, payload: { betreff: "Nachfrage", text: "Sehr geehrte Damen und Herren, wie ist der Stand?" } })).statusCode, 409);
  assert.equal(sender.gesendet.length, 1);

  // Nachfassen erst, wenn es fällig ist; dann mit eigener Freigabe und nur einmal
  await pool.query("UPDATE sendungen SET nachfassen_am = current_date - 1, gesendet_at = now() - interval '8 days' WHERE id = $1", [s.id]);
  const m = (await app.inject({ method: "GET", url: "/api/sendungen/meldungen", headers: { cookie: k.cookie } })).json().meldungen;
  assert.equal(m[0].art, "nachfassen");
  assert.match(m[0].entwurf.text, /Alex Beispiel$/);
  const nf = await app.inject({ method: "POST", url: `/api/sendungen/${s.id}/nachfassen`, headers: { ...H, cookie: k.cookie }, payload: m[0].entwurf });
  assert.equal(nf.statusCode, 200, nf.body);
  assert.equal(sender.gesendet.length, 2);
  assert.equal(sender.gesendet[1].mail.inReplyTo, s.message_id);
  assert.match(sender.gesendet[1].mail.text, /----- Meine Nachricht vom/);
  assert.equal((await app.inject({ method: "POST", url: `/api/sendungen/${s.id}/nachfassen`, headers: { ...H, cookie: k.cookie }, payload: m[0].entwurf })).statusCode, 409);
  assert.equal(sender.gesendet.length, 2);

  // Die Antwort kommt ins Postfach: Pearl ordnet sie der Sendung zu und meldet sie
  fakeMail.mails = [{ uid: 5, messageId: "<antwort-1@stadtwerke-beispiel.de>", from: "Stadtwerke Beispielstadt <service@stadtwerke-beispiel.de>", subject: "AW: Rechnung 2026-114", date: new Date(), text: "Die Frist ist verlängert.", headers: { "in-reply-to": s.message_id } }];
  await syncAccount(serverPool, k.uid, k.acc, fakeMail);
  const nach = (await pool.query("SELECT status, antwort_document_id FROM sendungen WHERE id = $1", [s.id])).rows[0];
  assert.equal(nach.status, "beantwortet");
  assert.ok(nach.antwort_document_id);
  const m2 = (await app.inject({ method: "GET", url: "/api/sendungen/meldungen", headers: { cookie: k.cookie } })).json().meldungen;
  assert.equal(m2[0].art, "antwort");
  assert.equal(m2[0].sendung.antwortTitel, "AW: Rechnung 2026-114");
  // Gesehen: Pearl meldet es nicht noch einmal
  assert.equal((await app.inject({ method: "POST", url: `/api/sendungen/${s.id}/gesehen`, headers: { ...H, cookie: k.cookie }, payload: {} })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/api/sendungen/meldungen", headers: { cookie: k.cookie } })).json().meldungen.length, 0);
  const liste = (await app.inject({ method: "GET", url: `/api/sendungen?aufgabe=${k.ob}`, headers: { cookie: k.cookie } })).json().sendungen;
  assert.match(liste.find((x: { status: string }) => x.status === "beantwortet").satz, /Die Antwort ist am/);
});

test("Selbst senden: Antwort an eine Person ist danach erledigt, höchstens 10 am Tag", async () => {
  const k = await konto("viel@test.de");
  await pool.query("UPDATE users SET selbst_senden = true WHERE id = $1", [k.uid]);
  const a = (await pool.query("INSERT INTO obligations (user_id, kind, title, source_document_id) VALUES ($1, 'antwort', 'Stadtwerke antworten', $2) RETURNING id", [k.uid, k.doc])).rows[0].id;
  const r = await app.inject({ method: "POST", url: `/api/obligations/${a}/senden`, headers: { ...H, cookie: k.cookie }, payload: brief({ vorlage: "antwort", bis: null }) });
  assert.equal(r.statusCode, 200, r.body);
  assert.equal((await pool.query("SELECT status FROM obligations WHERE id = $1", [a])).rows[0].status, "erledigt");
  for (let i = 0; i < 9; i++) assert.equal((await app.inject({ method: "POST", url: `/api/obligations/${k.ob}/senden`, headers: { ...H, cookie: k.cookie }, payload: brief() })).statusCode, 200);
  const zuViel = await app.inject({ method: "POST", url: `/api/obligations/${k.ob}/senden`, headers: { ...H, cookie: k.cookie }, payload: brief() });
  assert.equal(zuViel.statusCode, 429);
});
