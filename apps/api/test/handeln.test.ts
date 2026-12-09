import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { PlaceholderProvider, type Draft, type DraftInput } from "../src/ai.js";
import { sealSecret } from "../src/mail.js";
import { wege, pruefeFreigabe, istBehoerde, empfohlenerKanal, antragVorlage, widerspruchVorlage, type Aktion } from "../src/handeln.js";
import { smtpFuer, istMailadresse, type MailSender, type SmtpZugang, type AusgehendeMail, type BriefDienst } from "../src/versand.js";

class TestAi extends PlaceholderProvider {
  drafts: DraftInput[] = [];
  draftResult: Draft | null = null;
  async draft(input: DraftInput) { this.drafts.push(input); return this.draftResult; }
}
const testAi = new TestAi();
const kiAn = (on: boolean) => { (testAi as unknown as { name: string }).name = on ? "claude" : "platzhalter"; };

class FakeSender implements MailSender {
  sent: { zugang: SmtpZugang; mail: AusgehendeMail }[] = [];
  fail = false;
  async send(zugang: SmtpZugang, mail: AusgehendeMail) {
    if (this.fail) throw new Error("535 auth failed");
    this.sent.push({ zugang, mail });
    return { messageId: `<${this.sent.length}@test>` };
  }
}
class FakeBrief implements BriefDienst {
  readonly name = "testpost";
  sent: { pdf: Buffer; einschreiben: boolean }[] = [];
  async send(pdf: Buffer, o: { einschreiben: boolean; referenz: string }) { this.sent.push({ pdf, einschreiben: o.einschreiben }); return { auftrag: `A-${this.sent.length}`, kostenCents: 180 }; }
}
const sender = new FakeSender();
const post = new FakeBrief();

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://lotse@localhost:5499/postgres";
const dbName = `lotse_test_${crypto.randomBytes(4).toString("hex")}`;
let pool: pg.Pool;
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
    let sql = fs.readFileSync(path.join(src, f), "utf8").replace("CREATE ROLE lotse_app NOLOGIN;", "DO $r$ BEGIN CREATE ROLE lotse_app NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $r$;");
    if (!hasVector) sql = sql.replace(/CREATE EXTENSION IF NOT EXISTS vector;/, "").replace(/vector\(1024\)/g, "text");
    fs.writeFileSync(path.join(dir, f), sql);
  }
  pool = new pg.Pool({ connectionString: ADMIN_URL.replace(/\/[^/]*$/, `/${dbName}`) });
  await migrate(pool, dir);
  process.env.FILES_KEY ??= crypto.randomBytes(32).toString("hex");
  app = await buildApp({ pool, ai: testAi, filesDir: fs.mkdtempSync(path.join(os.tmpdir(), "lotse-files-")), inviteCode: "einladung-123", sender, brief: post });
});

after(async () => {
  await app?.close();
  await pool?.end();
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.end();
});

async function register(email: string): Promise<{ cookie: string; uid: string }> {
  const r = await app.inject({ method: "POST", url: "/api/auth/register", headers: H, payload: { email, password: "sehr-geheimes-pw", displayName: "Kim Muster", inviteCode: "einladung-123" } });
  assert.equal(r.statusCode, 201, r.body);
  const c = r.cookies.find((x) => x.name === "lotse_session")!;
  const uid = (await pool.query("SELECT id FROM users WHERE email = $1", [email])).rows[0].id;
  return { cookie: `lotse_session=${c.value}`, uid };
}
const call = (cookie: string, method: "GET" | "POST" | "PATCH", url: string, payload?: object) =>
  app.inject({ method, url, headers: { ...H, cookie }, ...(payload ? { payload } : {}) });

async function postfach(uid: string, email: string) {
  const r = await pool.query(`INSERT INTO mail_accounts (user_id, provider, email, host, port, username, secret_enc) VALUES ($1,'icloud',$2,'imap.mail.me.com',993,'kim',$3) RETURNING id`,
    [uid, email, sealSecret("abcd-efgh-ijkl-mnop", uid)]);
  return r.rows[0].id as string;
}

// ---------- Regeln ----------

test("Wege: Widerspruch an ein Amt nie per einfacher Mail, Kündigung per Mail ok", () => {
  assert.deepEqual(wege("widerspruch", true).kanaele, ["brief", "selbst"]);
  assert.ok(wege("widerspruch", false).kanaele.includes("mail"));
  assert.ok(wege("kuendigung", false).kanaele.includes("mail"));
  assert.equal(wege("antrag", true).kanaele[0], "brief");
  assert.equal(empfohlenerKanal(["mail", "brief", "selbst"], { an: "a@b.de", mailBereit: true, briefBereit: true }), "mail");
  assert.equal(empfohlenerKanal(["mail", "brief", "selbst"], { an: null, mailBereit: true, briefBereit: false }), "selbst");
  assert.equal(empfohlenerKanal(["brief", "mail", "selbst"], { an: "a@b.de", mailBereit: true, briefBereit: true }), "brief");
  assert.equal(empfohlenerKanal(["brief", "mail", "selbst"], { an: "a@b.de", mailBereit: true, briefBereit: false }), "mail");
  assert.ok(istBehoerde("Jobcenter Köln"));
  assert.ok(istBehoerde("Finanzamt Köln-Mitte"));
  assert.ok(istBehoerde("Irgendwer", "behoerde"));
  assert.ok(!istBehoerde("Vodafone GmbH"));
});

test("Freigabe prüft Weg, Empfänger und offene Lücken", () => {
  const a: Aktion = { art: "widerspruch", kanal: "brief", kanaele: ["brief", "selbst"], empfaenger: "Jobcenter", behoerde: true, an: null, anschrift: "Jobcenter Köln\nLuxemburger Str. 121\n50939 Köln",
    betreff: "Widerspruch", text: "Hiermit lege ich Widerspruch ein. Aktenzeichen [Aktenzeichen]", hinweis: null, form: "", warum: [], quelle: null, frist: null, bezug: {}, ki: false };
  assert.throws(() => pruefeFreigabe(a, { kanal: "mail", an: "post@jobcenter.de" }), /Brief/);
  assert.throws(() => pruefeFreigabe(a, {}), /Lücken/);
  assert.equal(pruefeFreigabe(a, { kanal: "selbst" }).kanal, "selbst");
  const ok = pruefeFreigabe(a, { text: "Hiermit lege ich Widerspruch ein. Aktenzeichen 123/45" });
  assert.equal(ok.kanal, "brief");
  assert.throws(() => pruefeFreigabe({ ...a, kanaele: ["mail", "brief", "selbst"] }, { kanal: "mail", an: "a@b.de, c@d.de", text: "x" }), /Mailadresse/);
  assert.throws(() => pruefeFreigabe(a, { anschrift: "nur eine Zeile", text: "x" }), /Anschrift/);
  assert.ok(istMailadresse("kuendigung@anbieter.de"));
  assert.ok(!istMailadresse("Name <a@b.de>"));
  assert.ok(!istMailadresse("a@b.de\r\nBcc: x@y.de"));
});

test("Vorlagen und Postausgang", () => {
  const w = widerspruchVorlage({ empfaenger: "Stadt Köln", titel: "Gebührenbescheid", datum: "2026-12-01", absender: "Kim", grund: "" });
  assert.match(w.text, /lege ich Widerspruch gegen „Gebührenbescheid“ vom 01\.12\.2026 ein/);
  assert.match(w.text, /Begründung reiche ich nach/);
  assert.match(antragVorlage("wohngeld", { absender: "Kim", monat: "Dezember 2026" })!.text, /beantrage ich Wohngeld ab Dezember 2026/);
  assert.equal(antragVorlage("steuer", { absender: null, monat: "x" }), null);
  assert.deepEqual(smtpFuer({ provider: "icloud", host: "imap.mail.me.com", email: "kim@icloud.com", username: "kim" }), { host: "smtp.mail.me.com", port: 587, username: "kim@icloud.com" });
  assert.equal(smtpFuer({ provider: "imap", host: "imap.posteo.de", email: "k@posteo.de", username: "k@posteo.de" }).host, "smtp.posteo.de");
});

// ---------- Ablauf ----------

test("Kündigung: Pearl bereitet vor, nichts geht ohne Ja raus, nach dem Ja per Mail aus dem eigenen Postfach", async () => {
  const { cookie, uid } = await register("kuendigt@test.de");
  const v = await call(cookie, "POST", "/api/vertraege", { name: "Fitnessstudio", provider: "FitX", category: "fitness", amountCents: 2999, billing: "monat", startDate: "2025-03-01", minTermMonths: 12, renewalMonths: 1, noticeValue: 1, noticeUnit: "monate", contactEmail: "kuendigung@fitx.de", customerNumber: "K-778" });
  assert.equal(v.statusCode, 201, v.body);
  const vid = v.json().id;

  // Ohne Postfach: Pearl schlägt „selbst“ vor, Mail ist nicht bereit
  const p1 = await call(cookie, "POST", "/api/handeln", { vertragId: vid });
  assert.equal(p1.statusCode, 201, p1.body);
  const h = p1.json();
  assert.equal(h.aktion.art, "kuendigung");
  assert.equal(h.aktion.an, "kuendigung@fitx.de");
  assert.match(h.aktion.text, /kündige ich meinen Vertrag Fitnessstudio bei FitX \(Kunden- bzw\. Vertragsnummer K-778\)/);
  assert.equal(h.aktion.kanal, "brief"); // Mail geht noch nicht, der Postdienst ist da
  assert.equal(h.bereit.mail.konto, null);
  assert.equal(sender.sent.length, 0);
  const noMail = await call(cookie, "POST", `/api/handeln/${h.id}/freigeben`, { kanal: "mail" });
  assert.equal(noMail.statusCode, 409);
  assert.match(noMail.json().error, /Postfach/);

  // Postfach verbinden, aber Senden noch nicht erlaubt
  const acc = await postfach(uid, "kim@icloud.com");
  const notAllowed = await call(cookie, "POST", `/api/handeln/${h.id}/freigeben`, { kanal: "mail" });
  assert.equal(notAllowed.statusCode, 409);
  assert.match(notAllowed.json().error, /Erlaube/);
  assert.equal((await call(cookie, "POST", `/api/mail-accounts/${acc}/senden`, { erlaubt: true })).statusCode, 200);

  // Nochmal vorbereiten frischt die vorhandene Freigabe auf statt eine zweite anzulegen; jetzt mit Mail als Weg
  const p2 = (await call(cookie, "POST", "/api/handeln", { vertragId: vid })).json();
  assert.equal(p2.id, h.id);
  assert.equal(p2.aktion.kanal, "mail");
  assert.equal((await pool.query("SELECT count(*) FROM proposals WHERE user_id = $1", [uid])).rows[0].count, "1");

  const ja = await call(cookie, "POST", `/api/handeln/${h.id}/freigeben`, { kanal: "mail", text: `${h.aktion.text}\n\nPS: Bitte auch die Lastschrift stoppen.` });
  assert.equal(ja.statusCode, 200, ja.body);
  assert.equal(ja.json().status, "ausgefuehrt");
  assert.equal(sender.sent.length, 1);
  const m = sender.sent[0];
  assert.equal(m.zugang.host, "smtp.mail.me.com");
  assert.equal(m.zugang.username, "kim@icloud.com");
  assert.equal(m.zugang.password, "abcd-efgh-ijkl-mnop");
  assert.equal(m.mail.from, "kim@icloud.com");
  assert.equal(m.mail.to, "kuendigung@fitx.de");
  assert.equal(m.mail.bcc, "kim@icloud.com");
  assert.match(m.mail.text, /Lastschrift stoppen/);
  assert.equal(m.mail.freigabeId, h.id);

  // Folgen: Vertrag gekündigt, Nachhaken in zwei Wochen, Protokoll mit Prüfsumme
  const vertrag = (await pool.query("SELECT status, ends_on FROM contracts WHERE id = $1", [vid])).rows[0];
  assert.equal(vertrag.status, "gekuendigt");
  assert.ok(vertrag.ends_on);
  const nach = (await pool.query("SELECT title, due_at FROM obligations WHERE user_id = $1 AND kind = 'antwort'", [uid])).rows;
  assert.equal(nach.length, 1);
  assert.match(nach[0].title, /Kündigungsbestätigung von FitX da\?/);
  const log = (await pool.query("SELECT action_kind, detail FROM action_log WHERE proposal_id = $1 ORDER BY id", [h.id])).rows;
  assert.deepEqual(log.map((l) => l.action_kind), ["handeln_vorbereitet", "handeln_vorbereitet", "freigabe_ja", "versendet"]);
  assert.match(log[3].detail.pruefsumme, /^[0-9a-f]{64}$/);
  assert.equal(log[2].detail.pruefsumme, log[3].detail.pruefsumme);

  // Doppelt tippen verschickt nicht doppelt
  const nochmal = await call(cookie, "POST", `/api/handeln/${h.id}/freigeben`, {});
  assert.equal(nochmal.statusCode, 409);
  assert.equal(sender.sent.length, 1);
  // Gekündigter Vertrag lässt sich nicht nochmal kündigen
  assert.equal((await call(cookie, "POST", "/api/handeln", { vertragId: vid })).statusCode, 409);
});

test("Fehlgeschlagener Versand bleibt sichtbar und lässt sich neu freigeben", async () => {
  const { cookie, uid } = await register("fehler@test.de");
  const acc = await postfach(uid, "f@icloud.com");
  await call(cookie, "POST", `/api/mail-accounts/${acc}/senden`, { erlaubt: true });
  const v = (await call(cookie, "POST", "/api/vertraege", { name: "Netflix", category: "streaming", contactEmail: "service@netflix.example" })).json();
  const h = (await call(cookie, "POST", "/api/handeln", { vertragId: v.id })).json();
  sender.fail = true;
  const r = await call(cookie, "POST", `/api/handeln/${h.id}/freigeben`, { kanal: "mail" });
  sender.fail = false;
  assert.equal(r.statusCode, 409);
  assert.match(r.json().error, /App-Passwort/);
  assert.equal((await pool.query("SELECT status FROM proposals WHERE id = $1", [h.id])).rows[0].status, "fehlgeschlagen");
  assert.equal((await pool.query("SELECT status FROM contracts WHERE id = $1", [v.id])).rows[0].status, "aktiv");
  const again = await call(cookie, "POST", `/api/handeln/${h.id}/freigeben`, { kanal: "mail" });
  assert.equal(again.statusCode, 200, again.body);
  assert.equal((await pool.query("SELECT status FROM contracts WHERE id = $1", [v.id])).rows[0].status, "gekuendigt");
});

test("Widerspruch gegen einen Bescheid: ohne KI eine Vorlage, nur als Brief, Lücken blockieren den Versand", async () => {
  kiAn(false);
  const { cookie, uid } = await register("widerspricht@test.de");
  const actor = (await pool.query("INSERT INTO actors (user_id, kind, name) VALUES ($1, 'behoerde', 'Stadt Köln, Kassen- und Steueramt') RETURNING id", [uid])).rows[0].id;
  const doc = (await pool.query(`INSERT INTO documents (user_id, source, title, summary, status, sender_id) VALUES ($1, 'foto', 'Gebührenbescheid Müllabfuhr', 'Die Stadt verlangt 312 € Müllgebühren. Du kannst innerhalb eines Monats widersprechen.', 'verarbeitet', $2) RETURNING id`, [uid, actor])).rows[0].id;
  await pool.query("INSERT INTO obligations (user_id, kind, title, due_at, source_document_id) VALUES ($1, 'frist', 'Widerspruch Müllgebühren prüfen', now() + interval '20 days', $2)", [uid, doc]);

  const h = (await call(cookie, "POST", "/api/handeln", { dokumentId: doc, art: "widerspruch", wunsch: "Die Tonne wurde im März gar nicht geleert." })).json();
  assert.equal(h.aktion.art, "widerspruch");
  assert.equal(h.aktion.behoerde, true);
  assert.deepEqual(h.aktion.kanaele, ["brief", "selbst"]);
  assert.equal(h.aktion.kanal, "brief");
  assert.equal(h.aktion.ki, false);
  assert.equal(h.aktion.einschreiben, true);
  assert.match(h.aktion.text, /gegen „Gebührenbescheid Müllabfuhr“, bei mir eingegangen am \d{2}\.\d{2}\.\d{4}, ein/);
  assert.match(h.aktion.text, /Begründung: Die Tonne wurde im März gar nicht geleert\./);
  assert.match(h.aktion.form, /einfache Mail reicht dafür nicht/);
  assert.ok(h.aktion.frist);

  assert.equal((await call(cookie, "POST", `/api/handeln/${h.id}/freigeben`, { kanal: "mail", an: "steueramt@stadt-koeln.de" })).statusCode, 400);
  const luecken = await call(cookie, "POST", `/api/handeln/${h.id}/freigeben`, { anschrift: "Stadt Köln\nKassen- und Steueramt\n50605 Köln" });
  assert.equal(luecken.statusCode, 400);
  assert.match(luecken.json().error, /Lücken/);
  const fertig = h.aktion.text.replaceAll("[Aktenzeichen]", "550/2026/123");
  const betreff = h.aktion.betreff.replaceAll("[Aktenzeichen]", "550/2026/123");
  const ohneAdresse = await call(cookie, "POST", `/api/handeln/${h.id}/freigeben`, { anschrift: "Stadt Köln\nKassen- und Steueramt\n50605 Köln", text: fertig, betreff });
  assert.equal(ohneAdresse.statusCode, 400);
  assert.match(ohneAdresse.json().error, /deine eigene Adresse/);
  assert.equal(post.sent.length, 0);

  const ok = await call(cookie, "POST", `/api/handeln/${h.id}/freigeben`, { anschrift: "Stadt Köln\nKassen- und Steueramt\n50605 Köln", text: fertig, betreff, adresse: "Ringstr. 1, 50667 Köln" });
  assert.equal(ok.statusCode, 200, ok.body);
  assert.equal(post.sent.length, 1);
  assert.equal(post.sent[0].einschreiben, true);
  assert.ok(post.sent[0].pdf.subarray(0, 5).toString() === "%PDF-");
  const versand = (await pool.query("SELECT versand FROM proposals WHERE id = $1", [h.id])).rows[0].versand;
  assert.equal(versand.auftrag, "A-1");
  // Die Widerspruchs-Frist aus dem Brief ist erledigt, Nachhaken ist eingeplant
  const obs = (await pool.query("SELECT title, status FROM obligations WHERE source_document_id = $1 ORDER BY created_at", [doc])).rows;
  assert.equal(obs[0].status, "erledigt");
  assert.match(obs[1].title, /Widerspruch an Stadt Köln, Kassen- und Steueramt: Antwort da\?/);
});

test("Antwort und Widerspruch mit KI: Pearl schreibt mit klarem Ziel, Text vom Entwurf wird übernommen", async () => {
  kiAn(true);
  const { cookie, uid } = await register("ki@test.de");
  await pool.query("UPDATE users SET plan = 'plus' WHERE id = $1", [uid]).catch(() => {});
  const doc = (await pool.query(`INSERT INTO documents (user_id, source, title, summary, text_content, status, sender_address, original_name) VALUES ($1, 'mail', 'Preiserhöhung ab Februar', 'Der Strompreis steigt.', 'Ihr Preis steigt.', 'verarbeitet', 'service@strom.example', 'Stadtwerke <service@strom.example>') RETURNING id`, [uid])).rows[0].id;
  testAi.draftResult = { betreff: "Ihr Schreiben vom 1.12.", text: "Sehr geehrte Damen und Herren,\n\nich widerspreche der Preiserhöhung.\n\nMit freundlichen Grüßen\nKim Muster", hinweis: "Prüf das Datum." };
  const r = await call(cookie, "POST", "/api/handeln", { dokumentId: doc, art: "widerspruch", wunsch: "Ich will den alten Preis." });
  assert.equal(r.statusCode, 201, r.body);
  const h = r.json();
  assert.equal(h.aktion.ki, true);
  assert.equal(h.aktion.an, "service@strom.example");
  assert.equal(h.aktion.empfaenger, "Stadtwerke");
  assert.equal(h.aktion.behoerde, false);
  assert.ok(h.aktion.kanaele.includes("mail"));
  assert.equal(h.aktion.hinweis, "Prüf das Datum.");
  const w = testAi.drafts.at(-1)!.wunsch;
  assert.match(w, /Widerspruch einlegen/);
  assert.match(w, /Ich will den alten Preis\./);

  // Ein schon geschriebener Entwurf wird übernommen, ohne nochmal die KI zu fragen
  const n = testAi.drafts.length;
  const r2 = await call(cookie, "POST", "/api/handeln", { dokumentId: doc, art: "antwort", betreff: "Rückfrage", text: "Hallo, kurze Rückfrage." });
  assert.equal(r2.json().aktion.text, "Hallo, kurze Rückfrage.");
  assert.equal(testAi.drafts.length, n);
  kiAn(false);
});

test("Antrag aus dem Anspruchs-Check: formlos, an die zuständige Stelle, Ja auf der Jetzt-Karte reicht", async () => {
  const { cookie, uid } = await register("antrag@test.de");
  const fund = (await pool.query(`INSERT INTO geld_funde (user_id, art, schluessel, titel, text, detail) VALUES ($1, 'anspruch', 'anspruch:rundfunk', 'Vom Rundfunkbeitrag befreien lassen', 'Text', '{"weil":"Du studierst."}') RETURNING id`, [uid])).rows[0].id;
  const h = (await call(cookie, "POST", "/api/handeln", { fundId: fund })).json();
  assert.equal(h.aktion.art, "antrag");
  assert.equal(h.aktion.behoerde, true);
  assert.equal(h.aktion.anschrift, "ARD ZDF Deutschlandradio Beitragsservice\n50656 Köln");
  assert.match(h.aktion.text, /beantrage ich Befreiung von der Rundfunkbeitragspflicht ab/);
  assert.equal(h.aktion.kanal, "brief");
  await pool.query("UPDATE users SET preferences = preferences || '{\"adresse\":\"Ringstr. 1, 50667 Köln\"}'::jsonb WHERE id = $1", [uid]);
  const n = post.sent.length;
  // Das bekannte Ja aus der Freigabe-Karte nimmt denselben geprüften Weg
  const ja = await call(cookie, "POST", `/api/proposals/${h.id}/decision`, { decision: "ja" });
  assert.equal(ja.statusCode, 200, ja.body);
  assert.equal(ja.json().status, "ausgefuehrt");
  assert.equal(post.sent.length, n + 1);
  assert.equal(post.sent.at(-1)!.einschreiben, false);
  const aendern = await call(cookie, "POST", `/api/proposals/${h.id}/decision`, { decision: "aendern", payload: { text: "x" } });
  assert.equal(aendern.statusCode, 400);

  const steuer = (await pool.query(`INSERT INTO geld_funde (user_id, art, schluessel, titel, text) VALUES ($1, 'anspruch', 'anspruch:steuer:2026', 'Steuer', 'Text') RETURNING id`, [uid])).rows[0].id;
  const s = await call(cookie, "POST", "/api/handeln", { fundId: steuer });
  assert.equal(s.statusCode, 409);
  assert.match(s.json().error, /ELSTER/);
});

test("Fremde Freigaben bleiben fremd, PDF zum Selbst-Abschicken", async () => {
  const a = await register("a-handeln@test.de");
  const b = await register("b-handeln@test.de");
  const v = (await call(a.cookie, "POST", "/api/vertraege", { name: "Zeitung", category: "zeitung" })).json();
  const h = (await call(a.cookie, "POST", "/api/handeln", { vertragId: v.id })).json();
  assert.equal((await call(b.cookie, "GET", `/api/handeln/${h.id}`)).statusCode, 404);
  assert.equal((await call(b.cookie, "POST", `/api/handeln/${h.id}/freigeben`, { kanal: "selbst" })).statusCode, 404);
  assert.equal((await call(b.cookie, "POST", "/api/handeln", { vertragId: v.id })).statusCode, 404);
  const pdf = await call(a.cookie, "POST", `/api/handeln/${h.id}/pdf`, { anschrift: "Zeitung GmbH\nWeg 1\n10115 Berlin" });
  assert.equal(pdf.statusCode, 200);
  assert.equal(pdf.headers["content-type"], "application/pdf");
  // Selbst abgeschickt: nichts geht über Pearl raus, aber der Vertrag ist gekündigt
  const n = sender.sent.length;
  const selbst = await call(a.cookie, "POST", `/api/handeln/${h.id}/freigeben`, { kanal: "selbst" });
  assert.equal(selbst.statusCode, 200, selbst.body);
  assert.equal(sender.sent.length, n);
  assert.equal((await pool.query("SELECT status FROM contracts WHERE id = $1", [v.id])).rows[0].status, "gekuendigt");
});
