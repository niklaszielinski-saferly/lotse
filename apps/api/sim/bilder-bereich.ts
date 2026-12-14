import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import crypto from "node:crypto";
import pg from "pg"; import { createRequire } from "node:module";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { ClaudeProvider } from "../src/ai.js";
import { MockTransport } from "../src/ki-mock.js";
import { saveReading } from "../src/lesen.js";
const { chromium, devices } = createRequire(import.meta.url)("playwright");
const ADMIN = "postgres://lotse@localhost:5499/postgres", PORT = 4312, B = `http://127.0.0.1:${PORT}`;
const dbName = "bildb_" + Date.now();
{ const a = new pg.Client({ connectionString: ADMIN }); await a.connect(); await a.query(`CREATE DATABASE ${dbName}`); await a.end(); }
const url = ADMIN.replace(/\/[^/]*$/, `/${dbName}`);
const admin = new pg.Pool({ connectionString: url });
{ const src = path.resolve("../../packages/db/migrations"); const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mig-"));
  for (const f of fs.readdirSync(src)) { let s = fs.readFileSync(path.join(src, f), "utf8").replace(/CREATE EXTENSION IF NOT EXISTS vector;/, "").replace(/vector\(1024\)/g, "text");
    s = s.replace("CREATE ROLE lotse_app NOLOGIN;", "DO $r$ BEGIN CREATE ROLE lotse_app NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $r$;"); fs.writeFileSync(path.join(dir, f), s); }
  await migrate(admin, dir); }
process.env.FILES_KEY ??= crypto.randomBytes(32).toString("hex");
const heute = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
const morgen = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date(Date.now() + 86400000));
class T extends MockTransport {}
const t = new T();
const chat = (antwort: string, anstehend: unknown[] = []) => JSON.stringify({ antwort, belege: [], ablage: { ziel: "keins", neuer_bereich: "", grundart: "", aufgaben: [] }, merken: [], anhang_ablegen: false, kapitel: { thema: "Vorstellungsgespräch", neu: false }, oeffnen: null, anstehend });
const ai = new ClaudeProvider(t);
const zahlung = { name: "fake", async kunde(o: any) { return "cus_" + o.userId.slice(0, 8); }, async checkout(o: any) { return { url: "https://x/" + o.plan }; }, async portal() { return { url: "https://x/p" }; }, async kuendigen() { return { bis: new Date() }; }, async beenden() {}, ereignis() { throw new Error("x"); } };
const appPool = new pg.Pool({ connectionString: url, options: "-c role=lotse_system" });
const serverPool = new pg.Pool({ connectionString: url, options: "-c role=lotse_server" });
const push = { async send() { return { statusCode: 201 }; } };
const app = await buildApp({ zahlung, pool: appPool, server: serverPool, ai, push, filesDir: fs.mkdtempSync(path.join(os.tmpdir(), "bf-")), offen: true, secureCookies: false, publicDir: path.resolve("public"), logger: false } as any);
await app.listen({ port: PORT, host: "127.0.0.1" });
const reg = async (email: string) => { const r = await fetch(`${B}/api/auth/register`, { method: "POST", headers: { "x-lotse": "1", "content-type": "application/json" }, body: JSON.stringify({ email, password: "einlangespasswort1", zustimmung: true, displayName: "Lea" }) }); return r.headers.get("set-cookie")!; };
await reg("betreiber@sim.de");
const ck = await reg("lea@beispiel.de");
const [name, val] = ck.split(";")[0].split("=");
await admin.query(`UPDATE users SET preferences = preferences || '{"onboarded": true, "kennengelernt": "1", "anrede": "du"}'::jsonb WHERE email = 'lea@beispiel.de'`);
const uid = (await admin.query("SELECT id FROM users WHERE email = 'lea@beispiel.de'")).rows[0].id;
const tag = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
let nr = 0;
const lies = async (bereich: string, absender: string, titel: string, zusammenfassung: string, tasks: any[], tageAlt = 3) => {
  const doc = (await admin.query(`INSERT INTO documents (user_id, source, source_ref, title, text_content, status, received_at) VALUES ($1, 'mail', $2, $3, 'Text', 'wartet_auf_ki', now() - make_interval(days => $4)) RETURNING id`, [uid, "b-" + ++nr, titel, tageAlt])).rows[0].id;
  await saveReading(serverPool, uid, doc, { title: titel, summary: zusammenfassung, sender: { name: absender, kind: "organisation" }, area: bereich, urgency: "gelb", werbung: false, bezug: null, antwortAn: null,
    tasks: tasks.map((x) => ({ excerpt: x.due ? `${x.title}, fällig am ${x.due}` : x.title, ...x })) } as any);
};
await lies("Uni", "Prüfungsamt Biologie", "Anmeldung Klausur Biochemie I", "Die Anmeldung zur Klausur Biochemie I läuft bis zum 18. Dezember.", [{ kind: "frist", title: "Für Biochemie I anmelden", due: tag(4) }]);
await lies("Uni", "Prüfungsamt Biologie", "Klausurtermin Biochemie I", "Die Klausur Biochemie I findet am 8. Januar statt, Hörsaal 2.", [{ kind: "termin", title: "Klausur Biochemie I", due: tag(25) }], 6);
await lies("Uni", "Studierendenwerk", "Rückmeldung Sommersemester", "Semesterbeitrag 312,40 Euro für die Rückmeldung.", [{ kind: "zahlung", title: "Semesterbeitrag überweisen", due: tag(9), amountCents: 31240 }], 5);
await lies("Uni", "Dr. Anna Weber", "Protokoll Praktikum Enzymkinetik", "Bitte das Protokoll bis Freitag hochladen.", [{ kind: "antwort", title: "Protokoll Enzymkinetik abgeben", due: tag(2) }], 1);
await lies("Uni", "Fachschaft Biologie", "Altklausuren-Sammlung", "Neue Altklausuren für Biochemie und Zellbiologie sind online.", [], 9);
await lies("Geld", "Stadtwerke", "Abschlagsrechnung Strom", "Abschlag Strom 64,00 Euro.", [{ kind: "zahlung", title: "Strom-Abschlag bezahlen", due: tag(6), amountCents: 6400 }]);
await lies("Geld", "Beispiel Mobilfunk", "Vertragsverlängerung", "Der Vertrag verlängert sich ohne Kündigung bis 31. Januar um zwölf Monate.", [{ kind: "kuendigung", title: "Handyvertrag kündigen oder behalten", due: tag(20) }], 8);
await lies("Familie", "Mama", "Weihnachten bei uns?", "Mama fragt, ob du am 24. zum Essen kommst.", [{ kind: "antwort", title: "Mama wegen Heiligabend antworten", due: tag(3) }], 1);
await lies("Wohnen", "Hausverwaltung Nord", "Nebenkostenabrechnung 2025", "Nachzahlung 86,20 Euro aus der Nebenkostenabrechnung.", [{ kind: "zahlung", title: "Nebenkosten nachzahlen", due: tag(13), amountCents: 8620 }], 4);
const area = async (n: string) => (await admin.query("SELECT id FROM life_areas WHERE user_id = $1 AND name = $2", [uid, n])).rows[0].id;
const uni = await area("Uni");
for (const t of ["Studiert Biologie im 3. Semester", "Lernt am liebsten morgens, abends kaum", "Biochemie fällt schwerer als Zellbiologie"])
  await admin.query("INSERT INTO gedaechtnis (user_id, text, life_area_id, quelle) VALUES ($1, $2, $3, 'gespraech')", [uid, t, uni]);
for (const [f, a] of [["Wann genau ist die Biochemie-Klausur?", "Am 8. Januar, Hörsaal 2."], ["Hilf mir, die Woche vor der Klausur zu planen", "Gern, so würde ich die Woche aufteilen …"]]) {
  await admin.query("INSERT INTO chat_messages (user_id, role, content, created_at) VALUES ($1, 'user', $2, now() - interval '1 day')", [uid, f]);
  await admin.query("INSERT INTO chat_messages (user_id, role, content, ablage_bereich, created_at) VALUES ($1, 'assistant', $2, $3, now() - interval '1 day')", [uid, a, uni]);
}
fs.mkdirSync("/tmp/bild-bereich", { recursive: true });
const browser = await chromium.launch();
for (const schema of ["light", "dark"] as const) {
  const ctx = await browser.newContext({ ...devices["iPhone 13"], colorScheme: schema });
  await ctx.addCookies([{ name, value: val, url: B }]);
  const page = await ctx.newPage(); page.on("pageerror", (e) => console.log("FEHLER", e.message)); page.on("response", (r) => r.status() >= 500 && console.log("500", r.url()));
  const k = schema === "light" ? "hell" : "dunkel";
  await page.goto(`${B}/#pearl`); await page.waitForTimeout(4000);
  await page.screenshot({ path: `/tmp/bild-bereich/${k}-0-cloud.png` });
  await page.locator('.rk', { hasText: "Uni" }).first().dispatchEvent("click"); await page.waitForTimeout(2500);
  await page.screenshot({ path: `/tmp/bild-bereich/${k}-1-uni.png` });
  await page.screenshot({ path: `/tmp/bild-bereich/${k}-1-uni-ganz.png`, fullPage: true });
  await page.locator('[data-bptag]').nth(4).click(); await page.waitForTimeout(800);
  await page.screenshot({ path: `/tmp/bild-bereich/${k}-2-tag.png` });
  await page.locator('[data-bpwechsel="Geld"]').click(); await page.waitForTimeout(2500);
  await page.screenshot({ path: `/tmp/bild-bereich/${k}-3-geld.png` });
  await page.locator('#back').click(); await page.waitForTimeout(2500);
  await page.screenshot({ path: `/tmp/bild-bereich/${k}-4-zurueck.png` });
  console.log(schema, "zurück landet auf", page.url());
  await ctx.close();
}
await browser.close(); await app.close(); process.exit(0);
