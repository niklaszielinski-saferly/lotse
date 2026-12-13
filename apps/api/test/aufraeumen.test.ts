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
import { ClaudeProvider } from "../src/ai.js";
import { MockTransport } from "../src/ki-mock.js";
import { fortschritt, leseKi, regeln, rauschquellen, uebersicht, zahlen, type Bestand } from "../src/aufraeumen.js";
import type { FastifyInstance } from "fastify";

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://lotse@localhost:5499/postgres";
const dbName = `lotse_aufr_${crypto.randomBytes(4).toString("hex")}`;
let pool: pg.Pool;
let appPool: pg.Pool; // wie im Betrieb: die App läuft als lotse_system
let serverPool: pg.Pool;
let app: FastifyInstance;
const mock = new MockTransport();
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
  app = await buildApp({ pool: appPool, server: serverPool, ai: new ClaudeProvider(mock), filesDir: fs.mkdtempSync(path.join(os.tmpdir(), "lotse-files-")), inviteCode: "einladung-123" });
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

const leer: Bestand = { bereiche: [], dokumente: [], fristen: [], vertraege: [], vorhaben: [], gedaechtnis: [], freigaben: 0, ungelesen: 0, ungesehen: 0 };

test("Regeln: Rauschquelle, doppelte Verträge, Vergangenes, Doppeltes, Ablage nach Absender", () => {
  const now = new Date("2026-12-13T10:00:00Z");
  const b: Bestand = {
    ...leer,
    bereiche: [{ code: "B1", id: "b1", name: "Wohnen", state: "aktiv", zuletzt: "2026-12-01" }, { code: "B2", id: "b2", name: "Verein", state: "aktiv", zuletzt: "2026-08-01" }],
    dokumente: [
      ...Array.from({ length: 7 }, (_, i) => ({ code: `D${i + 1}`, id: `n${i}`, titel: `Angebot ${i}`, von: "Shop", adresse: "news@shop.de", bereichId: null, datum: "2026-12-0" + (i + 1), kurz: null, newsletter: true, aussortiert: false, abmelden: "https://shop.de/ab" })),
      { code: "D8", id: "w1", titel: "Nebenkosten", von: "Hausverwaltung", adresse: "hv@haus.de", bereichId: "b1", datum: "2026-11-01", kurz: null, newsletter: false, aussortiert: false, abmelden: null },
      { code: "D9", id: "w2", titel: "Wartung", von: "Hausverwaltung", adresse: "hv@haus.de", bereichId: "b1", datum: "2026-11-05", kurz: null, newsletter: false, aussortiert: false, abmelden: null },
      { code: "D10", id: "w3", titel: "Hausordnung", von: "Hausverwaltung", adresse: "hv@haus.de", bereichId: null, datum: "2026-12-05", kurz: null, newsletter: false, aussortiert: false, abmelden: null },
    ],
    fristen: [
      { code: "F1", id: "f1", titel: "Rundfunkbeitrag zahlen", art: "zahlung", faellig: "2026-11-01", bereichId: null, erstellt: "2026-10-01", dokumentId: null },
      { code: "F2", id: "f2", titel: "Rückruf Bank", art: "antwort", faellig: "2026-12-20", bereichId: null, erstellt: "2026-12-01", dokumentId: null },
      { code: "F3", id: "f3", titel: "Rückruf Bank", art: "antwort", faellig: "2026-12-20", bereichId: null, erstellt: "2026-12-02", dokumentId: null },
    ],
    vertraege: [
      { code: "K1", id: "k1", name: "Netflix", anbieter: null, kategorie: "streaming", monatCent: 1399, bereichId: null },
      { code: "K2", id: "k2", name: "Disney+", anbieter: null, kategorie: "streaming", monatCent: 999, bereichId: null },
    ],
  };
  assert.equal(rauschquellen(b, now).length, 1);
  const r = regeln(b, now);
  const titel = r.map((s) => `${s.teil}:${s.art}:${s.titel}`);
  assert.ok(titel.includes("leben:du:Weniger Rauschen von Shop"), titel.join("\n"));
  assert.equal(r.find((s) => s.titel.startsWith("Weniger Rauschen"))!.abmelden, "https://shop.de/ab");
  assert.ok(titel.includes("leben:du:2 Verträge bei Streaming"));
  assert.ok(titel.includes("leben:freigabe:Verein ruhen lassen"));
  assert.ok(titel.includes("pearl:freigabe:Eine vergangene Frist abhaken"));
  assert.ok(titel.includes("pearl:freigabe:Eine doppelte Aufgabe zusammenlegen"));
  const ab = r.find((s) => s.aktion?.typ === "ablegen")!;
  assert.deepEqual(ab.posten.map((p) => p.id), ["w3"]);
  // Leben zuerst
  assert.equal(r[0].teil, "leben");

  // Übersicht für die KI: Newsletter nur gebündelt, keine ids
  const u = uebersicht(b, r, now);
  assert.match(u, /<rauschquellen>Shop: 7 Mails/);
  assert.ok(!u.includes("Angebot 3"));
  assert.ok(!u.includes("w3"));

  // KI-Antwort: unbekannte Kürzel fallen weg, ablegen nur mit gültigem Bereich
  const k = leseKi({ bild: "Ruhig.", zusammenhaenge: [{ titel: "Haus", text: "x", belege: ["D8", "D9", "X99"] }],
    fragen: [{ frage: "Nutzt du beide?", optionen: ["Ja", "Nur eins"], belege: ["K1", "K2"] }, { frage: "Nur eine Option", optionen: ["Ja"], belege: [] }],
    schritte: [{ teil: "pearl", art: "ablegen", titel: "Hausordnung ablegen", warum: "w", belege: ["D10"], bereich: "B1", frage_an_pearl: "" },
      { teil: "pearl", art: "ablegen", titel: "Kaputt", warum: "w", belege: ["D10"], bereich: "B9", frage_an_pearl: "" },
      { teil: "leben", art: "du", titel: "Streaming bündeln", warum: "w", belege: ["K1"], bereich: "", frage_an_pearl: "Hilf mir beim Streaming." }] }, b)!;
  assert.equal(k.zusammenhaenge[0].posten.length, 2);
  assert.equal(k.fragen.length, 1);
  assert.equal(k.schritte[0].aktion?.typ, "ablegen");
  assert.equal(k.schritte[1].art, "du");
  assert.equal(k.schritte[2].frage, "Hilf mir beim Streaming.");
  assert.equal(leseKi({ bild: "" }, b), null);
});

test("Großes Aufräumen: Durchlauf mit KI, Rückfrage, Anpassen, Freigaben wirken nur nach Ja und nur auf Eigenes", async () => {
  const cookie = await register("aufr@example.org");
  const uid = (await pool.query("SELECT id FROM users WHERE email = 'aufr@example.org'")).rows[0].id;
  const bereich = (await pool.query("INSERT INTO life_areas (user_id, name) VALUES ($1, 'Wohnen') RETURNING id", [uid])).rows[0].id;
  const doc = async (title: string, area: string | null, adresse = "hv@haus.de") => (await pool.query(
    "INSERT INTO documents (user_id, source, title, status, sender_address, life_area_id, gesehen_am) VALUES ($1, 'mail', $2, 'verarbeitet', $3, $4, now()) RETURNING id", [uid, title, adresse, area])).rows[0].id;
  await doc("Nebenkosten", bereich); await doc("Wartung", bereich);
  const lose = await doc("Hausordnung", null);
  await doc("Konzert", null, "tickets@x.de"); await doc("Rechnung", null, "shop@y.de");
  const alt = (await call(cookie, "POST", "/api/obligations", { title: "Rundfunkbeitrag", dueAt: tage(-20) })).json().id;
  const weiter = (await call(cookie, "POST", "/api/obligations", { title: "Zahnarzt", dueAt: tage(-10) })).json().id;

  const gb = (await pool.query("INSERT INTO life_areas (user_id, name, grundart) VALUES ($1, 'Gesundheit', 'gesundheit') RETURNING id", [uid])).rows[0].id;
  await pool.query("INSERT INTO obligations (user_id, kind, title, life_area_id) VALUES ($1, 'termin', 'Physiotherapie Rezept', $2)", [uid, gb]);
  const vor = (await call(cookie, "GET", "/api/aufraeumen")).json();
  assert.equal(vor.letzter, null);
  assert.equal(vor.vorschau.mitKi, true);
  assert.ok(vor.vorschau.cent > 0 && vor.vorschau.cent < 20, String(vor.vorschau.cent));

  mock.dann((a) => {
    const t = String(a.messages[0].content);
    // Pearl bekommt Kürzel, nie ids, und die Regel-Funde, um sie nicht zu wiederholen
    assert.ok(!t.includes(lose));
    // Ohne Einwilligung bleibt Gesundheit draußen
    assert.ok(!t.includes("Physiotherapie") && !t.includes("Gesundheit"), t);
    assert.match(t, /Schon gefunden: .*abhaken/);
    assert.match(a.system, /deutest nicht die Person/);
    const d = (name: string) => t.match(new RegExp(`(D\\d+) \\S+ ${name}`))![1];
    return { text: JSON.stringify({
      bild: "Bei dir ist es überwiegend ruhig. Zwei Termine sind vorbei, und rund ums Wohnen liegt etwas verstreut.",
      zusammenhaenge: [{ titel: "Wohnen", text: "Alles zur Wohnung.", belege: [d("Nebenkosten"), d("Hausordnung")] }],
      fragen: [{ frage: "Ist der Zahnarzttermin erledigt?", optionen: ["Ja", "Noch nicht"], belege: [] }],
      schritte: [{ teil: "leben", art: "du", titel: "Wohnungsunterlagen an einem Ort", warum: "Steht verstreut.", belege: [d("Nebenkosten")], bereich: "", frage_an_pearl: "Hilf mir, meine Wohnungsunterlagen zu ordnen." }],
    }), usage: { input_tokens: 4000, output_tokens: 900, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } };
  });
  const r = await call(cookie, "POST", "/api/aufraeumen", {});
  assert.equal(r.statusCode, 200, r.body);
  const l = r.json().lauf;
  assert.equal(l.mitKi, true);
  assert.match(l.bild, /überwiegend ruhig/);
  assert.ok(l.kostenCent > 0);
  assert.equal(l.schritte[0].titel, "Wohnungsunterlagen an einem Ort");
  const abhaken = l.schritte.find((s: { aktion?: { typ: string } }) => s.aktion?.typ === "abhaken");
  const ablegen = l.schritte.find((s: { aktion?: { typ: string } }) => s.aktion?.typ === "ablegen");
  assert.ok(abhaken && ablegen, JSON.stringify(l.schritte));

  // Nichts passiert ohne Ja
  assert.equal((await pool.query("SELECT status FROM obligations WHERE id = $1", [alt])).rows[0].status, "offen");
  // Ja, aber den Zahnarzt abgewählt: nur der Rundfunkbeitrag wird abgehakt
  const ja = await call(cookie, "POST", `/api/aufraeumen/${l.id}/schritt`, { nr: abhaken.nr, entscheidung: "ja", ohne: [weiter] });
  assert.equal(ja.statusCode, 200, ja.body);
  assert.equal(ja.json().geaendert, 1);
  assert.equal((await pool.query("SELECT status FROM obligations WHERE id = $1", [alt])).rows[0].status, "erledigt");
  assert.equal((await pool.query("SELECT status FROM obligations WHERE id = $1", [weiter])).rows[0].status, "offen");
  assert.equal((await call(cookie, "POST", `/api/aufraeumen/${l.id}/schritt`, { nr: abhaken.nr, entscheidung: "ja" })).statusCode, 409);
  // Ein Schritt ohne Freigabe lässt sich nicht „freigeben“
  assert.equal((await call(cookie, "POST", `/api/aufraeumen/${l.id}/schritt`, { nr: l.schritte[0].nr, entscheidung: "ja" })).statusCode, 400);
  await call(cookie, "POST", `/api/aufraeumen/${l.id}/schritt`, { nr: ablegen.nr, entscheidung: "ja" });
  assert.equal((await pool.query("SELECT life_area_id FROM documents WHERE id = $1", [lose])).rows[0].life_area_id, bereich);

  // Rückfrage beantworten und Plan anpassen
  assert.equal((await call(cookie, "POST", `/api/aufraeumen/${l.id}/anpassen`)).statusCode, 400);
  await call(cookie, "POST", `/api/aufraeumen/${l.id}/frage`, { nr: 1, antwort: "Noch nicht" });
  mock.dann((a) => {
    assert.match(String(a.messages[0].content), /Ist der Zahnarzttermin erledigt\? -> Noch nicht/);
    return JSON.stringify({ bild: "Der Zahnarzt steht noch aus.", zusammenhaenge: [], fragen: [], schritte: [{ teil: "leben", art: "du", titel: "Zahnarzt neu ausmachen", warum: "Noch offen.", belege: [], bereich: "", frage_an_pearl: "Erinner mich an den Zahnarzt." }] });
  });
  const an = await call(cookie, "POST", `/api/aufraeumen/${l.id}/anpassen`);
  assert.equal(an.statusCode, 200, an.body);
  const l2 = an.json().lauf;
  assert.equal(l2.bild, "Der Zahnarzt steht noch aus.");
  assert.ok(l2.schritte.some((s: { titel: string }) => s.titel === "Zahnarzt neu ausmachen"));
  // Erledigte Regel-Schritte bleiben erledigt, Pearls alter offener Schritt ist ersetzt
  assert.equal(l2.schritte.find((s: { aktion?: { typ: string } }) => s.aktion?.typ === "abhaken").status, "erledigt");
  assert.ok(!l2.schritte.some((s: { titel: string }) => s.titel === "Wohnungsunterlagen an einem Ort"));
  assert.equal(l2.zusammenhaenge[0].titel, "Wohnen");

  // Automatisch läuft es nur einmal
  const auto = (await call(cookie, "POST", "/api/aufraeumen", { auto: true })).json();
  assert.equal(auto.lauf.id, l.id);

  // Tageslimit: nach drei KI-Aufrufen gibt es den Plan aus Regeln
  mock.dann(JSON.stringify({ bild: "Drei.", zusammenhaenge: [], fragen: [], schritte: [] }));
  assert.equal((await call(cookie, "POST", "/api/aufraeumen", {})).json().lauf.mitKi, true);
  const ohne = (await call(cookie, "POST", "/api/aufraeumen", {})).json();
  assert.equal(ohne.lauf.mitKi, false);
  assert.match(ohne.grund, /genug aufgeräumt/);
  assert.equal((await call(cookie, "GET", "/api/aufraeumen")).json().vorschau.mitKi, false);

  // Andere sehen und ändern nichts
  const fremd = await register("fremd-aufr@example.org");
  assert.equal((await call(fremd, "GET", "/api/aufraeumen")).json().letzter, null);
  assert.equal((await call(fremd, "POST", `/api/aufraeumen/${l.id}/schritt`, { nr: 1, entscheidung: "erledigt" })).statusCode, 404);
  assert.equal((await call(fremd, "POST", `/api/aufraeumen/${l.id}/frage`, { nr: 1, antwort: "Ja" })).statusCode, 404);

  const akt = (await call(cookie, "GET", "/api/aktivitaet")).json();
  assert.ok(akt.some((a: { art: string; wer: string }) => a.art === "aufraeumen_freigabe" && a.wer === "pearl"));
});

test("Fortschritt nur positiv, so gelassene Schritte kommen nicht wieder", () => {
  const z = zahlen(leer);
  assert.deepEqual(fortschritt(null, z), []);
  const vorher = { zahlen: { ...z, fristenOffen: 5, ueberfaellig: 2, rauschen: 30, fixkostenCent: z.fixkostenCent + 1399 }, schritte: [{ status: "erledigt" as const }, { status: "offen" as const }, { status: "erledigt" as const }] };
  const f = fortschritt(vorher, z);
  assert.deepEqual(f, ["Vom letzten Plan sind 2 von 3 Schritten erledigt.", "5 Sachen weniger offen.", "Nichts mehr mit vergangenem Datum.", "Weniger Rauschen: 0 statt 30 Mails aus lauten Quellen in zwei Monaten."]);
  // Mehr offen als vorher: kein Vorwurf, einfach nichts
  assert.deepEqual(fortschritt({ zahlen: { ...z, fristenOffen: 0 }, schritte: [] }, { ...z, fristenOffen: 4 }), []);
  const b: Bestand = { ...leer, vertraege: [
    { code: "K1", id: "k1", name: "A", anbieter: null, kategorie: "fitness", monatCent: 2000, bereichId: null },
    { code: "K2", id: "k2", name: "B", anbieter: null, kategorie: "fitness", monatCent: 3000, bereichId: null }] };
  assert.equal(regeln(b).length, 1);
  assert.equal(regeln(b, new Date(), ["2 Verträge bei Fitness"]).length, 0);
  assert.match(uebersicht(b, [], new Date(), [], { soLassen: ["2 Verträge bei Fitness"], seit: ["Eine Sache weniger offen."] }), /<so_lassen>2 Verträge bei Fitness<\/so_lassen>/);
});
