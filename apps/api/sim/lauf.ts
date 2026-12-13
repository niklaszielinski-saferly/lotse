/**
 * Zeitraffer mit synthetischen Nutzern. Start (aus apps/api): npx tsx sim/lauf.ts [tage]
 * Braucht eine lokale Postgres-Instanz (SIM_ADMIN_DB, Standard postgres://lotse@localhost:5499/postgres) und Playwright.
 * Ein Tag vergeht, indem alle Zeitstempel in der Datenbank um 24 Stunden zurückrücken. Die KI ist eine Attrappe,
 * die zu jeder Mail die vorher festgelegte Wahrheit liefert: Gemessen werden Abläufe, Mengen, Grenzen und Anzeigen, nicht die Güte der KI.
 */
import { fristBelegt } from "../src/frist.js";
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import crypto from "node:crypto";
import pg from "pg";
import { createRequire } from "node:module";
type BrowserContext = any;
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { ClaudeProvider, createAiProvider, type KiAnfrage, type KiRohantwort } from "../src/ai.js";
import { MockTransport } from "../src/ki-mock.js";
import { syncAll, type FetchedMail, type MailFetcher } from "../src/mail.js";
import { readPending } from "../src/lesen.js";
import { holeRunde, rundenEinreihen } from "../src/tagesrunde.js";
import { morningRun, reminderRun, type PushSender, type PushTarget, type PushMessage } from "../src/push.js";
import { PERSONEN as PERSONEN_ALT, PERSONEN_NEU, mailsFuer, zufall, type Person, type SimMail, type Wahrheit } from "./personen.js";

const TAGE = Number(process.argv[2] ?? 16);
/** SIM_KI=echt: echte KI aus der Umgebung (wie der Server, z. B. Bedrock in Frankfurt). Sonst die Attrappe. */
const ECHT = process.env.SIM_KI === "echt";
/** SIM_UI=0: ohne Browser (z. B. auf dem Server). Ankommen und Verbinden dann über dieselben Schnittstellen wie die App. */
const UI = process.env.SIM_UI !== "0";
const { chromium, devices } = UI ? createRequire(import.meta.url)("playwright") : ({} as any);

const OUT = process.env.SIM_OUT ?? "/tmp/sim";
const ADMIN = process.env.SIM_ADMIN_DB ?? "postgres://lotse@localhost:5499/postgres";
const PORT = 4299, B = `http://127.0.0.1:${PORT}`;
const TAG_MS = 86_400_000;
// Kostenstopp: bricht ab, sobald die KI-Kosten aller Personen zusammen diesen Betrag (EUR) erreichen
// SIM_GRUPPE=neu: die Personen aus Runde 5 (Mehmet, Sophie, Karl, Nora, Tim, Ines), sonst die ursprünglichen vier
const PERSONEN = process.env.SIM_GRUPPE === "neu" ? PERSONEN_NEU : PERSONEN_ALT;
const SCHAUFENSTER = process.env.SIM_SCHAUFENSTER ?? (process.env.SIM_GRUPPE === "neu" ? "nora" : "aylin");
const KOSTEN_MAX = Number(process.env.SIM_KOSTEN_MAX ?? 8);
fs.mkdirSync(path.join(OUT, "bilder"), { recursive: true });

// ---------- Datenbank ----------
const dbName = "sim_" + Date.now();
{ const a = new pg.Client({ connectionString: ADMIN }); await a.connect(); await a.query(`CREATE DATABASE ${dbName}`); await a.end(); }
const url = ADMIN.replace(/\/[^/]*$/, `/${dbName}`);
const admin = new pg.Pool({ connectionString: url });
{
  const src = path.resolve("../../packages/db/migrations"); const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mig-"));
  const hasVector = (await admin.query("SELECT 1 FROM pg_available_extensions WHERE name='vector'")).rowCount;
  for (const f of fs.readdirSync(src)) {
    let s = fs.readFileSync(path.join(src, f), "utf8");
    if (!hasVector) s = s.replace(/CREATE EXTENSION IF NOT EXISTS vector;/, "").replace(/vector\(1024\)/g, "text");
    s = s.replace("CREATE ROLE lotse_app NOLOGIN;", "DO $r$ BEGIN CREATE ROLE lotse_app NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $r$;");
    fs.writeFileSync(path.join(dir, f), s);
  }
  await migrate(admin, dir);
}
process.env.FILES_KEY ??= crypto.randomBytes(32).toString("hex");

// ---------- Simulierter Tag und Wahrheiten ----------
let simTag = 0;
const wahrheiten = new Map<string, { w: Wahrheit; ankunft: number }>();
/** messageId → hat die Mail eine echte Aufgabe? Für „wie viel Wichtiges ist schon gelesen“. */
const wichtig = new Map<string, boolean>();
const isoIn = (tage: number) => new Date(Date.now() + tage * TAG_MS).toISOString().slice(0, 10);

// ---------- KI-Attrappe ----------
const ki = { lesen: 0, andere: 0, ohneTreffer: [] as string[] };
class SimTransport extends MockTransport {
  async create(a: KiAnfrage): Promise<KiRohantwort> {
    const s = a.schema as { properties?: Record<string, unknown> } | undefined;
    if (!s?.properties?.tasks) { ki.andere++; return super.create(a); }
    ki.lesen++;
    const roh = JSON.stringify(a.messages);
    let treffer: { w: Wahrheit; ankunft: number } | undefined;
    for (const [k, v] of wahrheiten) if (roh.includes(k)) { treffer = v; break; }
    if (!treffer) ki.ohneTreffer.push(roh.slice(0, 120));
    const w = treffer?.w ?? { summary: "Eine Mitteilung ohne Handlungsbedarf.", sender: "Unbekannt", kind: "organisation" as const, area: "Sonstiges", urgency: "gruen" as const };
    const versatz = treffer ? treffer.ankunft - simTag : 0;
    const antwort = {
      title: w.summary.split(/[.,]/)[0].slice(0, 80), summary: w.summary, sender_name: w.sender, sender_kind: w.kind, area: w.area, urgency: w.urgency, werbung: !!w.werbung,
      tasks: (w.tasks ?? []).map((t) => ({ kind: t.kind, title: t.title, due: t.inTagen === null ? null : isoIn(versatz + t.inTagen), amount_cents: t.cents ?? null, excerpt: "" })),
    };
    this.dann(JSON.stringify(antwort));
    return super.create(a);
  }
}
const transport = new SimTransport();
const aiProvider = ECHT ? createAiProvider(process.env, (m) => console.log(m)) : new ClaudeProvider(transport);
if (ECHT && aiProvider.name === "platzhalter") throw new Error("SIM_KI=echt, aber keine KI eingerichtet (Umgebung prüfen)");

// ---------- Postfach-Attrappe: wie iCloud, erster Abruf 30 Tage, höchstens 200 je Abruf ----------
class SimPostfach implements MailFetcher {
  konten = new Map<string, (FetchedMail & { simTag: number })[]>();
  uid = 0;
  async verify() {}
  legeAb(email: string, m: SimMail, ankunftTag: number) {
    const liste = this.konten.get(email) ?? []; this.konten.set(email, liste);
    const date = new Date(Date.now() - m.tageAlt * TAG_MS - Math.floor(Math.random() * 20) * 3600_000);
    const id = `<sim${++this.uid}@sim>`;
    // Wie echte Schreiben: Fristen, Zahlungen und Kündigungen nennen ihr Datum im Text, Antworten und Termine oft nicht.
    // Was dann nicht im Text steht, schätzt die KI-Attrappe trotzdem (wie eine KI es tun könnte) und Pearl muss es verwerfen.
    let text = m.text;
    for (const t of m.wahr?.tasks ?? []) {
      if (t.inTagen == null || !["frist", "zahlung", "kuendigung"].includes(t.kind)) continue;
      const due = isoIn(ankunftTag - m.tageAlt - simTag + t.inTagen);
      if (!fristBelegt(due, [text], date)) text += ` Bitte bis zum ${due.slice(8, 10)}.${due.slice(5, 7)}.${due.slice(0, 4)}.`;
    }
    liste.push({ uid: this.uid, messageId: id, from: m.from, subject: m.subject, date, text, headers: m.news ? { "list-unsubscribe": "<https://example.org/abmelden>" } : {}, simTag: ankunftTag } as FetchedMail & { simTag: number });
    if (m.wahr) wahrheiten.set(m.subject, { w: m.wahr, ankunft: ankunftTag - m.tageAlt });
    wichtig.set(id, !!m.wahr?.tasks?.length);
  }
  async fetchNew(creds: { username: string }, state: { uidValidity: number | null; lastUid: number }, opts: { firstSyncDays: number; max: number }) {
    const liste = this.konten.get(creds.username) ?? [];
    const erst = state.uidValidity !== 1;
    // Datum relativ zum simulierten Jetzt: Ankunft (Tag) minus heutiger Tag
    const alter = (m: { simTag: number; date: Date }) => (simTag - m.simTag) + (Date.now() - m.date.getTime()) / TAG_MS;
    const neu = liste.filter((m) => m.uid > (erst ? 0 : state.lastUid) && (!erst || alter(m) <= opts.firstSyncDays)).slice(0, opts.max);
    return { uidValidity: 1, mails: neu.map((m) => ({ ...m, date: new Date(Date.now() - alter(m) * TAG_MS) })) };
  }
}
const postfach = new SimPostfach();

// ---------- Mitteilungen ----------
const mitteilungen: { tag: number; email: string; titel: string; text: string }[] = [];
const subs = new Map<string, string>();
class SimPush implements PushSender {
  async send(t: PushTarget, m: PushMessage) { mitteilungen.push({ tag: simTag, email: subs.get(t.endpoint) ?? "?", titel: (m as any).title ?? "", text: (m as any).body ?? "" }); return { statusCode: 201 }; }
}
const push = new SimPush();

const zahlung = { name: "fake", async kunde(o: any) { return "cus_" + o.userId.slice(0, 8); }, async checkout(o: any) { return { url: "https://checkout.stripe.test/" + o.plan }; }, async portal() { return { url: "https://billing.stripe.test/p" }; }, async kuendigen() { return { bis: new Date(Date.now() + TAG_MS * 20) }; }, async beenden() {}, ereignis() { throw new Error("x"); } };
const appPool = new pg.Pool({ connectionString: url, options: "-c role=lotse_system" });
const serverPool = new pg.Pool({ connectionString: url, options: "-c role=lotse_server" });
const filesDir = fs.mkdtempSync(path.join(os.tmpdir(), "simf-"));
const app = await buildApp({ zahlung, pool: appPool, server: serverPool, ai: aiProvider, mail: postfach, push, filesDir, offen: true, secureCookies: false, publicDir: path.resolve("public"), logger: false } as any);
await app.listen({ port: PORT, host: "127.0.0.1" });
console.log("Simulation läuft auf", B, "Datenbank", dbName);

// ---------- Zeit vergeht: alle Zeitstempel einen Tag zurück ----------
const spalten = (await admin.query(
  `SELECT table_name, column_name FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE' AND c.data_type IN ('timestamp with time zone', 'timestamp without time zone', 'date')
      AND table_name NOT IN ('schema_migrations')`)).rows as { table_name: string; column_name: string }[];
async function einTagVergeht() {
  const jeTabelle = new Map<string, string[]>();
  for (const s of spalten) jeTabelle.set(s.table_name, [...(jeTabelle.get(s.table_name) ?? []), s.column_name]);
  const c = await admin.connect();
  try {
    await c.query("BEGIN"); await c.query("SET session_replication_role = replica");
    // Zwei Schritte, damit eindeutige Schlüssel mit Datum (z. B. ai_usage) unterwegs nicht kollidieren
    for (const [t, cols] of jeTabelle) await c.query(`UPDATE "${t}" SET ${cols.map((x) => `"${x}" = "${x}" - interval '50000 days'`).join(", ")}`);
    for (const [t, cols] of jeTabelle) await c.query(`UPDATE "${t}" SET ${cols.map((x) => `"${x}" = "${x}" + interval '49999 days'`).join(", ")}`);
    await c.query("COMMIT");
  } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  simTag++;
}

// ---------- Hintergrundarbeit eines Tages wie im Betrieb ----------
async function hintergrund() {
  for (let i = 0; i < 12; i++) { const vorher = postfach.uid; await syncAll(serverPool, postfach); void vorher; const n = await serverPool.query("SELECT count(*)::int AS n FROM documents WHERE status = 'wartet_auf_ki'"); if (!n.rows[0].n) break; await readPending(serverPool, aiProvider, filesDir, {}); }
  await syncAll(serverPool, postfach);
  for (let i = 0; i < 40; i++) { const r = await readPending(serverPool, aiProvider, filesDir, {}); if (!r.gelesen) break; }
  await rundenEinreihen(serverPool);
  const nutzer = (await serverPool.query("SELECT id FROM users")).rows;
  for (const u of nutzer) await holeRunde(appPool, u.id).catch(() => {});
  const morgen = new Date(); morgen.setUTCHours(7, 30, 0, 0);
  const abend = new Date(); abend.setUTCHours(17, 30, 0, 0);
  await morningRun(serverPool, push, morgen).catch((e) => console.log("morgen:", e.message));
  await reminderRun(serverPool, push, abend).catch((e) => console.log("erinnerung:", e.message));
}

// ---------- Werkzeuge für die Personen ----------
type Sitz = { p: Person; ctx: BrowserContext | null; cookie: string; r: () => number; nr: { n: number } };
async function api(s: Sitz, method: string, pfad: string, body?: unknown) {
  const r = await fetch(B + pfad, { method, headers: { cookie: s.cookie, "x-lotse": "1", ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); try { return { status: r.status, json: JSON.parse(t) }; } catch { return { status: r.status, json: t }; }
}
/** Ein echter, lesbarer Brief als PDF (eine Seite, Helvetica), erfunden aus der Wahrheit der Person. */
function briefPdf(titel: string, w: Wahrheit): Buffer {
  const heute = new Date(Date.now() + simTag * 86_400_000).toLocaleDateString("de-DE");
  const umbrechen = (t: string) => { const z: string[] = []; let l = ""; for (const wort of t.split(/\s+/)) { if ((l + " " + wort).length > 80) { z.push(l); l = wort; } else l = l ? `${l} ${wort}` : wort; } if (l) z.push(l); return z; };
  const aufgaben = (w.tasks ?? []).map((t) => `${t.title}${t.inTagen != null ? ` bis zum ${new Date(Date.now() + (simTag + t.inTagen) * 86_400_000).toLocaleDateString("de-DE")}` : ""}.`);
  const zeilen = [w.sender ?? "Absender", "", `Datum: ${heute}`, "", `Betreff: ${titel}`, "", "Sehr geehrte Damen und Herren,", "", ...umbrechen(w.summary ?? ""), "", ...aufgaben.flatMap(umbrechen), "", "Mit freundlichen Grüßen", w.sender ?? ""];
  const esc = (t: string) => t.replace(/[\\()]/g, (m) => "\\" + m);
  const strom = `BT /F1 11 Tf 56 780 Td 15 TL ${zeilen.map((z) => `(${esc(z)}) '`).join(" ")} ET`;
  const obj = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(strom, "latin1")} >>\nstream\n${strom}\nendstream`,
  ];
  let out = "%PDF-1.4\n"; const off: number[] = [];
  obj.forEach((o, i) => { off.push(Buffer.byteLength(out, "latin1")); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${off.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
async function hochladen(s: Sitz, titel: string, w: Wahrheit) {
  wahrheiten.set(titel, { w, ankunft: simTag });
  const fd = new FormData();
  fd.append("file", new Blob([briefPdf(titel, w)], { type: "application/pdf" }), `${titel}.pdf`);
  const r = await fetch(B + "/api/documents", { method: "POST", headers: { cookie: s.cookie, "x-lotse": "1" }, body: fd });
  if (!r.ok) console.log("Hochladen", titel, r.status, await r.text());
}
async function bild(s: Sitz, ansicht: string, name: string) {
  if (!s.ctx) return null;
  const p = await s.ctx.newPage();
  try {
    await p.goto(`${B}/#${ansicht}`); await p.reload(); await p.waitForTimeout(1800);
    await p.screenshot({ path: path.join(OUT, "bilder", `${s.p.key}-t${String(simTag).padStart(2, "0")}-${name}.png`) });
    return (await p.innerText("#app").catch(() => "")).replace(/\n+/g, " | ").slice(0, 600);
  } finally { await p.close(); }
}

// Welche Handlungen die App neben „Erledigt“ für eine Aufgabe anbietet (aus public/app.js abgelesen, Stand des Laufs)
const HANDLUNGEN: Record<string, string[]> = JSON.parse(process.env.SIM_HANDLUNGEN ?? "{}");

// ---------- Anmelden und Ankommen wie ein Mensch ----------
const browser = UI ? await chromium.launch() : null;
await fetch(B + "/api/auth/register", { method: "POST", headers: { "x-lotse": "1", "content-type": "application/json" }, body: JSON.stringify({ email: "betreiber@sim.de", password: "einlangespasswort1", zustimmung: true }) });
const sitze: Sitz[] = [];
async function ankommenUeberApi(s: Sitz) {
  const p = s.p;
  const r = await fetch(B + "/api/auth/register", { method: "POST", headers: { "x-lotse": "1", "content-type": "application/json" }, body: JSON.stringify({ email: p.email, password: "einlangespasswort1", displayName: p.name, zustimmung: true }) });
  s.cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  const bereiche = ["Arbeit", "Studium", "Firma", "Schule", "Familie", "Kinder"].filter((_, k) => p.ankommen.chips.includes(k));
  await api(s, "POST", "/api/onboarding", { situations: [], eigene: bereiche, antworten: {}, anliegen: "", tier: "organisiert", ruhe: "normal", anrede: "du", displayName: p.name });
  const e = protokoll[p.key][0].einrichtung;
  if (p.kalender) { await api(s, "POST", "/api/calendar/token"); e.push("Kalender verbunden"); }
  if (p.postfach) { const m = await api(s, "POST", "/api/mail-accounts", { email: `${p.key}@icloud.com`, appPassword: "abcd-efgh-ijkl-mnop" }); e.push(m.status === 201 ? "Postfach verbunden" : `Postfach: ${JSON.stringify(m.json)}`); }
  await api(s, "POST", "/api/chat", { message: p.ankommen.text });
}
async function ankommenImBrowser(s: Sitz) {
  const p = s.p;
  const ctx = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 1 });
  s.ctx = ctx;
  const page = await ctx.newPage();
  const fehler: string[] = protokoll[p.key][0].fehler; page.on("pageerror", (e: Error) => fehler.push(e.message));
  await page.goto(B + "/#start"); await page.waitForTimeout(800);
  await page.fill("input[name=displayName]", p.name); await page.fill("input[type=email]", p.email); await page.fill("input[type=password]", "einlangespasswort1");
  await page.check(".zustimmung input[type=checkbox]"); await page.getByText("Konto anlegen").click(); await page.waitForTimeout(2200);
  const ankommen: string[] = protokoll[p.key][0].ankommen, einrichtung: string[] = protokoll[p.key][0].einrichtung;
  for (let sch = 0; sch < 16; sch++) {
    ankommen.push((await page.locator(".ank-buehne").innerText().catch(() => "")).replace(/\n+/g, " | ").slice(0, 300));
    // Neues Ankommen: Verbinden gehört dazu
    if (await page.locator("#vkpost").count()) {
      if (p.postfach) { await page.click("[data-vk=post]"); await page.fill("#vkpostform input[name=email]", `${p.key}@icloud.com`); await page.fill("#vkpostform input[name=appPassword]", "abcd-efgh-ijkl-mnop"); await page.click("#vkpostform button"); await page.waitForTimeout(1500); einrichtung.push("Postfach verbunden (Ankommen)"); }
      if (p.kalender) { await page.click("[data-vk=kal]"); await page.waitForTimeout(800); einrichtung.push("Kalender verbunden (Ankommen)"); }
    }
    if (await page.locator("#lernbalken").count()) {
      const t0 = Date.now();
      // Warten wie ein Mensch, höchstens 3 Minuten, dann in die App
      for (let w = 0; w < 90; w++) { if ((await page.locator("[data-weiter]").innerText().catch(() => "")) === "Weiter") break; await page.waitForTimeout(2000); }
      einrichtung.push(`Kennenlernen: ${Math.round((Date.now() - t0) / 1000)} s, ${(await page.locator("#lernsatz").innerText().catch(() => "")).slice(0, 120)}`);
      await page.screenshot({ path: path.join(OUT, "bilder", `${p.key}-t00-kennenlernen.png`) });
    }
    const chips = page.locator(".ank-chip:not(.eigen)");
    if ((await chips.count()) && sch < 6) for (const c of p.ankommen.chips) if (c < (await chips.count())) await chips.nth(c).click();
    if (await page.locator("#ankfeld").count()) await page.fill("#ankfeld", p.ankommen.text);
    const w = page.locator("[data-weiter]:visible");
    if (!(await w.count())) break;
    await w.first().click(); await page.waitForTimeout(1800);
    if (await page.locator("#tabs").isVisible().catch(() => false)) break;
  }
  await page.waitForTimeout(1500);
  s.cookie = (await ctx.cookies()).map((c: any) => `${c.name}=${c.value}`).join("; ");
  // Einrichten über „Pearl einrichten“, was im Ankommen noch nicht verbunden wurde
  if (!einrichtung.some((x) => x.includes("(Ankommen)"))) {
    await page.goto(B + "/#einrichtung"); await page.reload(); await page.waitForTimeout(1800);
    for (let k = 0; k < 8; k++) {
      einrichtung.push((await page.locator("#app").innerText().catch(() => "")).replace(/\n+/g, " | ").slice(0, 90));
      if (await page.locator("#einrfertig").count()) break;
      const mf = page.locator("#einrmail");
      if (p.postfach && await mf.count()) { await mf.locator("input[name=email]").fill(`${p.key}@icloud.com`); await mf.locator("input[name=appPassword]").fill("abcd-efgh-ijkl-mnop"); await mf.locator("button").click(); await page.waitForTimeout(1500); einrichtung.push("Postfach verbunden"); continue; }
      const ak = page.locator("#einraktion");
      if (p.kalender && await ak.count() && /Kalender/.test(await ak.innerText())) { await ak.click(); await page.waitForTimeout(1200); einrichtung.push("Kalender verbunden"); }
      const w = page.locator("#einrweiter"); if (!(await w.count())) break;
      await w.click(); await page.waitForTimeout(1200);
    }
  }
  await page.close();
}
const protokoll: Record<string, any[]> = {};
for (const [i, p] of PERSONEN.entries()) {
  const s: Sitz = { p, ctx: null, cookie: "", r: zufall(17 + i), nr: { n: 0 } };
  sitze.push(s);
  protokoll[p.key] = [{ tag: 0, ankommen: [], fehler: [], einrichtung: [] }];
  // Postfach: die letzten 60 Tage liegen schon drin
  if (p.postfach) for (let alt = 60; alt >= 1; alt--) for (const m of mailsFuer(p, alt, s.r, s.nr)) postfach.legeAb(`${p.key}@icloud.com`, m, 0);
  if (UI) await ankommenImBrowser(s); else await ankommenUeberApi(s);
  const ep = `https://web.push.apple.com/sim-${p.key}-${crypto.randomBytes(6).toString("hex")}`; subs.set(ep, p.email);
  await api(s, "POST", "/api/push/subscribe", { endpoint: ep, keys: { p256dh: "B" + "x".repeat(40), auth: "y".repeat(16) } });
}

// ---------- Tage ----------
const zahl = (x: any) => (typeof x === "number" ? x : null);
for (let tag = 0; tag < TAGE; tag++) {
  if (tag > 0) {
    await einTagVergeht();
    for (const s of sitze) if (s.p.postfach) for (const m of mailsFuer(s.p, 0, s.r, s.nr, simTag)) postfach.legeAb(`${s.p.key}@icloud.com`, m, simTag);
  }
  for (const s of sitze) if (s.p.zahltAbTag === tag) await admin.query("UPDATE users SET plan = 'pearl', abo_status = 'active' WHERE email = $1", [s.p.email]);
  for (const s of sitze) for (const b of s.p.briefe.filter((x) => x.amTag === tag)) await hochladen(s, b.datei, b.wahr);
  const kiVorher = ki.lesen;
  await hintergrund();
  for (const s of sitze) {
    const e: any = { tag, oeffnet: s.p.oeffnet(tag) };
    const st = (await api(s, "GET", "/api/documents/stand")).json;
    e.eingang = { gesamt: zahl(st.gesamt), gelesen: zahl(st.gelesen), wartet: zahl(st.wartet), aussortiert: zahl(st.aussortiert), braucht: zahl(st.braucht), heuteRest: zahl(st.heuteRest), probeVoll: st.probeVoll };
    const docs = (await admin.query("SELECT d.source_ref, d.status, d.category, d.summary LIKE 'Automatische Benachrichtigung%' AS auto FROM documents d JOIN users u ON u.id = d.user_id WHERE u.email = $1 AND d.source = 'mail'", [s.p.email])).rows;
    const w = docs.filter((d) => wichtig.get(d.source_ref));
    e.wichtig = { abgeholt: w.length, gelesen: w.filter((d) => d.status === "verarbeitet").length, kiFuerUnwichtiges: docs.filter((d) => !wichtig.get(d.source_ref) && d.status === "verarbeitet" && d.category !== "newsletter" && !d.auto).length, ohneKiAbgelegt: docs.filter((d) => d.auto).length };
    const me = (await api(s, "GET", "/api/me")).json;
    e.tarif = { plan: me?.plan?.id, probe: me?.plan?.probe, probeTage: me?.plan?.probeTage, pearl: me?.plan?.pearl, kennenlernen: me?.plan?.kennenlernen, kennengelernt: me?.plan?.kennengelernt };
    const obl = (await api(s, "GET", "/api/obligations")).json;
    const offen = Array.isArray(obl) ? obl.filter((o: any) => o.status === "offen") : [];
    e.aufgaben = { offen: offen.length, ueberfaellig: offen.filter((o: any) => o.dueAt && new Date(o.dueAt) < new Date()).length, arten: offen.reduce((m: any, o: any) => ((m[o.kind] = (m[o.kind] ?? 0) + 1), m), {}) };
    // Fristen: stehen sie im Schreiben, oder hat Pearl sie geschätzt? Und abgelaufene Fristen aus älterer Post
    const fr = (await admin.query(
      `SELECT to_char(o.due_at AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS due, o.source_excerpt, d.text_content, d.received_at,
              (o.due_at < date_trunc('day', o.created_at) AND d.received_at < o.created_at - interval '3 days') AS alt_abgelaufen, o.created_at > now() - interval '20 hours' AS neu
         FROM obligations o JOIN users u ON u.id = o.user_id LEFT JOIN documents d ON d.id = o.source_document_id
        WHERE u.email = $1 AND o.status = 'offen' AND o.source_document_id IS NOT NULL`, [s.p.email])).rows;
    e.fristen = {
      mitDatum: fr.filter((f: any) => f.due).length, ohneDatum: fr.filter((f: any) => !f.due).length,
      geschaetzt: fr.filter((f: any) => f.neu && f.due && !fristBelegt(f.due, [f.text_content, f.source_excerpt], new Date(f.received_at ?? Date.now()))).length,
      altAbgelaufen: fr.filter((f: any) => f.alt_abgelaufen).length,
    };
    // Seit dem Kennenlernen ohne Chaos: was offen ist, was nur vorgemerkt ist, und welche Bereiche Pearl gebildet hat
    { const st = (await admin.query(
        `SELECT count(*) FILTER (WHERE o.status = 'offen')::int AS offen, count(*) FILTER (WHERE o.status = 'vorgemerkt')::int AS vorgemerkt
           FROM obligations o JOIN users u ON u.id = o.user_id WHERE u.email = $1`, [s.p.email])).rows[0];
      const ber = (await admin.query("SELECT a.name FROM life_areas a JOIN users u ON u.id = a.user_id WHERE u.email = $1 ORDER BY a.name", [s.p.email])).rows.map((x: any) => x.name);
      e.posten = { offen: st.offen, vorgemerkt: st.vorgemerkt, bereiche: ber }; }
    // Aufgaben, die nichts außer „Erledigt“ anbieten (keine Vorlage, keine Zahlung, kein Vertrag)
    let nurErledigt = 0;
    for (const o of offen) {
      const h = (await api(s, "GET", `/api/obligations/${o.id}/handeln`)).json;
      if (!(h?.vorlagen?.length || h?.zahlung || h?.vertragId || HANDLUNGEN[o.kind]?.length)) nurErledigt++;
    }
    e.nurErledigt = nurErledigt;
    const cal = (await api(s, "GET", "/api/calendar")).json;
    e.kalender = { aktiv: cal.active, eintraege: cal.eintraege?.filter((x: any) => x.imKalender).length ?? null };
    const prop = (await api(s, "GET", "/api/proposals")).json;
    e.vorschlaege = Array.isArray(prop) ? prop.length : prop?.offen?.length ?? null;
    const auf = (await api(s, "GET", "/api/aufraeumen")).json;
    e.aufraeumen = auf?.letzter ? { schritte: auf.letzter.schritte?.length, offen: auf.letzter.schritte?.filter((x: any) => x.status === "offen").length } : auf?.error ? `Fehler: ${auf.error}` : "noch nicht";
    const kosten = (await admin.query("SELECT a.kind, sum(a.calls)::int AS calls, sum(a.kosten_mikroeur)::bigint AS mikro FROM ai_usage a JOIN users u ON u.id = a.user_id WHERE u.email = $1 GROUP BY a.kind", [s.p.email])).rows;
    e.kiBisher = Object.fromEntries(kosten.map((k) => [k.kind, { aufrufe: k.calls, eur: Number(k.mikro) / 1e6 }]));
    e.mitteilungen = mitteilungen.filter((m) => m.tag === simTag && m.email === s.p.email).map((m) => `${m.titel}: ${m.text}`);
    if (e.oeffnet) {
      const br = (await api(s, "GET", "/api/briefing")).json;
      e.briefing = { headline: br?.headline ?? br?.satz ?? null, zahlen: br?.zahlen ?? null };
      const runde = (await api(s, "GET", "/api/tagesrunde")).json;
      if (Array.isArray(runde?.punkte)) {
        const fr = runde.punkte.filter((x: any) => x.art === "frist");
        e.rundeKarten = { fristen: fr.length, ohneWarum: fr.filter((x: any) => !x.warum).length, nachfragen: fr.filter((x: any) => x.pruefen).length, mitHandeln: fr.filter((x: any) => x.handeln).length };
      }
      e.runde = Array.isArray(runde?.punkte) ? runde.punkte.map((x: any) => `${x.art ?? ""}: ${x.titel ?? x.text ?? ""}`).slice(0, 8) : null;
      // Abhaken: die dringendsten zuerst, so viel wie die Person schafft
      const sortiert = [...offen].sort((a: any, b: any) => (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9"));
      const n = Math.round(sortiert.length * s.p.fleiss * 0.35);
      e.abgehakt = [];
      for (const o of sortiert.slice(0, n)) { await api(s, "PATCH", `/api/obligations/${o.id}`, { status: "erledigt" }); e.abgehakt.push(`${o.kind}: ${o.title}`); }
      if (Array.isArray(prop)) for (const v of prop.slice(0, 2)) await api(s, "POST", `/api/proposals/${v.id}/decision`, { decision: "ja" });
      const frage = s.p.fragen[tag % s.p.fragen.length];
      const ch = (await api(s, "POST", "/api/chat", { message: frage })).json;
      e.gespraech = { frage, antwort: String(ch?.content ?? ch?.reply ?? ch?.antwort ?? ch?.message?.content ?? ch?.text ?? ch?.error ?? JSON.stringify(ch)).slice(0, 2500) };
      // Was sich ohne KI zählen lässt: Nein zum Einstieg, Gedankenstrich, Emoji, Ausrufezeichen
      { const a = e.gespraech.antwort as string; e.gespraech.auffaellig = [
        /^\s*(das kann ich nicht|ich kann (das )?nicht|leider kann ich|ich schreibe keine|ich verschicke nichts)/i.test(a) && "Nein zum Einstieg",
        /\s[–—]\s|—/.test(a) && "Gedankenstrich", /\p{Extended_Pictographic}/u.test(a) && "Emoji", /!/.test(a) && "Ausrufezeichen"].filter(Boolean); }
      // Tagesfrage: an Tag 1 bis 3 erzählt die Person etwas, das in keiner Mail steht; einen Tag später und an Tag 10 fragt sie nach
      const tb = s.p.tagebuch ?? [];
      const tf = (await api(s, "GET", "/api/tagesfrage")).json;
      e.tagesfrage = { dran: tf?.dran, mitKi: tf?.mitKi };
      const sx = s as any; sx.erzaehlt ??= []; sx.gefragt ??= new Set<string>();
      const eintrag = tag >= 1 ? tb[sx.erzaehlt.length] : undefined;
      if (eintrag) {
        sx.erzaehlt.push({ ...eintrag, tag });
        const r = tf?.mitKi ? await api(s, "POST", "/api/chat", { message: eintrag.text, tagesfrage: true }) : await api(s, "POST", "/api/tagesfrage", { text: eintrag.text });
        e.tagesfrage.antwort = { status: r.status, text: String(r.json?.content ?? r.json?.error ?? "").slice(0, 400) };
      }
      const frueher = sx.erzaehlt.filter((x: any) => x.tag < tag);
      const nachfragen = tag >= 10 && !sx.spaet ? ((sx.spaet = true), frueher) : frueher.filter((x: any) => !sx.gefragt.has(x.frage));
      for (const x of nachfragen) sx.gefragt.add(x.frage);
      e.nachgefragt = [];
      for (const n of nachfragen) {
        const ch = (await api(s, "POST", "/api/chat", { message: n.frage })).json;
        const antwort = String(ch?.content ?? ch?.error ?? "");
        e.nachgefragt.push({ frage: n.frage, treffer: antwort.toLowerCase().includes(n.muss.toLowerCase()), antwort: antwort.slice(0, 300) });
      }
      const tbuch = (await api(s, "GET", "/api/tagebuch")).json?.eintraege ?? [];
      e.tagebuch = { eintraege: tbuch.length, gemerkt: tbuch.reduce((n: number, x: any) => n + (x.gemerkt?.length ?? 0), 0) };
      // Durchsehen (Wischen): wer neue Mails hat, sieht sie einmal durch und folgt meist Pearls Vorschlag
      const ds = (await api(s, "GET", "/api/durchsehen")).json;
      if (Array.isArray(ds?.karten) && ds.karten.length) {
        let behalten = 0, weg = 0;
        for (const k of ds.karten.slice(0, 40)) {
          const vorschlag = k.vorschlag ?? k.empfehlung ?? (k.werbung ? "aussortiert" : "behalten");
          const wohin = s.r() < 0.85 ? (vorschlag === "aussortiert" ? "aussortiert" : "behalten") : (vorschlag === "aussortiert" ? "behalten" : "aussortiert");
          const r = await api(s, "POST", `/api/durchsehen/${k.id}`, { wohin, vorschlag });
          if (r.status < 300) wohin === "behalten" ? behalten++ : weg++;
        }
        e.durchsehen = { offen: ds.offen, behalten, aussortiert: weg };
      }
      // Enthüllung am Ende des Kennenlernens: was Pearl herausgefunden hat, mit Belegen (für die Auswertung: stimmt es?)
      if (tag <= 1) {
        const en = (await api(s, "GET", "/api/enthuellung")).json;
        e.enthuellung = { erkenntnisse: (en?.erkenntnisse ?? []).map((x: any) => ({ art: x.art, text: x.text, belege: x.belege?.length ?? 0 })), vorbereitet: (en?.vorbereitet ?? []).map((x: any) => `${x.handlung}: ${x.titel}`) };
      }
      // Großes Aufräumen: läuft einmal von selbst, sobald genug gelesen ist (wie die Karte auf der Übersicht), dann ein paar Schritte entscheiden
      const au = (await api(s, "GET", "/api/aufraeumen")).json;
      const z = au?.vorschau?.zahlen;
      if (!au?.letzter && z && z.dokumente >= 5 && (z.ungelesen === 0 || z.dokumente >= 200)) {
        const r = await api(s, "POST", "/api/aufraeumen", { auto: true });
        e.aufraeumenStart = r.status < 300 ? { bild: String(r.json?.lauf?.bild ?? "").slice(0, 500), schritte: r.json?.lauf?.schritte?.length, fragen: r.json?.lauf?.fragen?.length, grund: r.json?.grund ?? null } : { fehler: r.json };
      }
      const lauf = (await api(s, "GET", "/api/aufraeumen")).json?.letzter;
      if (lauf?.id && Array.isArray(lauf.schritte)) {
        const offen = lauf.schritte.filter((x: any) => x.status === "offen").slice(0, 2);
        e.aufraeumenSchritte = [];
        for (const x of offen) { const ent = s.r() < s.p.fleiss ? "ja" : "spaeter"; const r = await api(s, "POST", `/api/aufraeumen/${lauf.id}/schritt`, { nr: x.nr, entscheidung: ent }); e.aufraeumenSchritte.push(`${ent}: ${x.titel ?? x.text ?? ""} (${r.status})`); }
        // Fragen beantworten (erste Option) und den Plan einmal anpassen lassen, wie eine gewissenhafte Person es täte
        const fragen = (lauf.fragen ?? []).filter((f: any) => !f.antwort && f.optionen?.length);
        if (fragen.length && !lauf.angepasstAm && s.r() < s.p.fleiss) {
          for (const f of fragen) await api(s, "POST", `/api/aufraeumen/${lauf.id}/frage`, { nr: f.nr, antwort: f.optionen[0] });
          const r = await api(s, "POST", `/api/aufraeumen/${lauf.id}/anpassen`);
          e.aufraeumenAngepasst = r.status < 300 ? { bild: String(r.json?.lauf?.bild ?? "").slice(0, 300), schritte: r.json?.lauf?.schritte?.length, fragenOffen: (r.json?.lauf?.fragen ?? []).filter((f: any) => !f.antwort).length } : { fehler: r.status, text: r.json?.error };
        }
      }
      if ([0, 1, 3, 7, 13, 14, 15].includes(tag)) {
        e.sicht = { jetzt: await bild(s, "jetzt", "jetzt"), eingang: await bild(s, "eingang", "eingang") };
        if (tag === 0 || tag === 7) e.sicht.zeit = await bild(s, "zeit", "kalender");
      }
    }
    // Schaufenster: eine Person vollständig mitschreiben (für „Lerne Pearl kennen“ auf der Website)
    if (s.p.key === SCHAUFENSTER && (tag === 1 || tag === 3 || tag === TAGE - 1)) {
      const sf: any = { tag, person: { name: s.p.name, alter: s.p.alter, beschreibung: s.p.beschreibung } };
      sf.kennenlernen = (await api(s, "GET", "/api/ankommen/stand")).json;
      sf.wolke = (await api(s, "GET", "/api/netz")).json;
      sf.aufraeumen = (await api(s, "GET", "/api/aufraeumen")).json?.letzter ?? null;
      sf.briefing = (await api(s, "GET", "/api/briefing")).json;
      sf.gespraeche = [];
      for (const frage of [...s.p.fragen, ...(s.p.schaufensterFragen ?? [])]) {
        const ch = (await api(s, "POST", "/api/chat", { message: frage })).json;
        sf.gespraeche.push({ frage, antwort: ch?.content ?? ch?.reply ?? ch?.message?.content ?? ch, quellen: ch?.sources ?? [] });
      }
      sf.aufgaben = [];
      for (const o of offen.slice(0, 5)) sf.aufgaben.push((await api(s, "GET", `/api/obligations/${o.id}/handeln`)).json);
      fs.writeFileSync(path.join(OUT, `schaufenster-${s.p.key}-tag${tag}.json`), JSON.stringify(sf, null, 1));
    }
    protokoll[s.p.key].push(e);
  }
  const gesamtEur = Number((await admin.query("SELECT coalesce(sum(kosten_mikroeur),0)::bigint AS m FROM ai_usage")).rows[0].m) / 1e6;
  console.log(`Tag ${tag}: KI bisher ${gesamtEur.toFixed(2)} EUR`);
  if (gesamtEur >= KOSTEN_MAX) { (ki as any).abbruch = `Kostenstopp bei ${gesamtEur.toFixed(2)} EUR nach Tag ${tag}`; console.log((ki as any).abbruch); fs.writeFileSync(path.join(OUT, "protokoll.json"), JSON.stringify({ personen: PERSONEN.map(({ oeffnet, ...p }) => p), protokoll, ki, mitteilungen }, null, 1)); break; }
  console.log(`Tag ${tag}: KI-Lesungen ${ki.lesen - kiVorher}, Mitteilungen ${mitteilungen.filter((m) => m.tag === simTag).length}`);
  fs.writeFileSync(path.join(OUT, "protokoll.json"), JSON.stringify({ personen: PERSONEN.map(({ oeffnet, ...p }) => p), protokoll, ki, mitteilungen }, null, 1));
}
await browser?.close(); await app.close(); await appPool.end(); await serverPool.end(); await admin.end();
// Wegwerf-Datenbank wieder löschen (SIM_BEHALTEN=1 lässt sie stehen)
if (process.env.SIM_BEHALTEN !== "1") { const a = new pg.Client({ connectionString: ADMIN }); await a.connect(); await a.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`); await a.end(); console.log("Gelöscht:", dbName); }
console.log("Fertig:", path.join(OUT, "protokoll.json"));
