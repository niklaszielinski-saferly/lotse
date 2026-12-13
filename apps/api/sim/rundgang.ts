/**
 * Rundgang: startet die App lokal mit KI-Attrappe und einem vorgefüllten Postfach (erfundene Person),
 * damit man sie wie ein ganz neuer Mensch durchgehen kann. Start (aus apps/api): npx tsx sim/rundgang.ts [person]
 * Läuft, bis man es beendet. Anmelden mit <person>@icloud.com als Postfach (App-Passwort beliebig).
 */
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import crypto from "node:crypto";
import pg from "pg";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { ClaudeProvider, type KiAnfrage, type KiRohantwort } from "../src/ai.js";
import { MockTransport } from "../src/ki-mock.js";
import { syncAll, type FetchedMail, type MailFetcher } from "../src/mail.js";
import { readPending } from "../src/lesen.js";
import { holeRunde, rundenEinreihen } from "../src/tagesrunde.js";
import { PERSONEN, mailsFuer, zufall, type SimMail, type Wahrheit } from "./personen.js";

const KEY = process.argv[2] ?? "jonas";
const PORT = Number(process.env.RG_PORT ?? 4300);
const ADMIN = process.env.SIM_ADMIN_DB ?? "postgres://lotse@localhost:5499/postgres";
const TAG_MS = 86_400_000;
const dbName = "rundgang_" + Date.now();
{ const a = new pg.Client({ connectionString: ADMIN }); await a.connect(); await a.query(`CREATE DATABASE ${dbName}`); await a.end(); }
const url = ADMIN.replace(/\/[^/]*$/, `/${dbName}`);
const admin = new pg.Pool({ connectionString: url });
{
  const src = path.resolve("../../packages/db/migrations"); const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mig-"));
  for (const f of fs.readdirSync(src)) {
    let s = fs.readFileSync(path.join(src, f), "utf8");
    s = s.replace("CREATE ROLE lotse_app NOLOGIN;", "DO $r$ BEGIN CREATE ROLE lotse_app NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $r$;");
    fs.writeFileSync(path.join(dir, f), s);
  }
  await migrate(admin, dir);
}
process.env.FILES_KEY ??= crypto.randomBytes(32).toString("hex");

const wahrheiten = new Map<string, Wahrheit>();
const isoIn = (t: number) => new Date(Date.now() + t * TAG_MS).toISOString().slice(0, 10);
const KI_PAUSE = Number(process.env.RG_KI_MS ?? 250);
class RgTransport extends MockTransport {
  async create(a: KiAnfrage): Promise<KiRohantwort> {
    await new Promise((r) => setTimeout(r, KI_PAUSE));
    const s = a.schema as { properties?: Record<string, unknown> } | undefined;
    if (!s?.properties?.tasks) return super.create(a);
    const roh = JSON.stringify(a.messages);
    let w: Wahrheit | undefined;
    for (const [k, v] of wahrheiten) if (roh.includes(k)) { w = v; break; }
    w ??= { summary: "Eine Mitteilung ohne Handlungsbedarf.", sender: "Unbekannt", kind: "organisation", area: "Sonstiges", urgency: "gruen" };
    this.dann(JSON.stringify({
      title: w.summary.split(/[.,]/)[0].slice(0, 80), summary: w.summary, sender_name: w.sender, sender_kind: w.kind, area: w.area, urgency: w.urgency, werbung: !!w.werbung,
      tasks: (w.tasks ?? []).map((t) => ({ kind: t.kind, title: t.title, due: t.inTagen === null ? null : isoIn(t.inTagen), amount_cents: t.cents ?? null, excerpt: "" })),
    }));
    return super.create(a);
  }
}
class Postfach implements MailFetcher {
  liste: FetchedMail[] = []; uid = 0;
  async verify() {}
  legeAb(m: SimMail) {
    const date = new Date(Date.now() - m.tageAlt * TAG_MS - Math.floor(Math.random() * 20) * 3600_000);
    this.liste.push({ uid: ++this.uid, messageId: `<rg${this.uid}@sim>`, from: m.from, subject: m.subject, date, text: m.text, headers: m.news ? { "list-unsubscribe": "<https://example.org/abmelden>" } : {} } as FetchedMail);
    if (m.wahr) wahrheiten.set(m.subject, m.wahr);
  }
  async fetchNew(_c: unknown, state: { uidValidity: number | null; lastUid: number }, opts: { firstSyncDays: number; max: number }) {
    const erst = state.uidValidity !== 1;
    const neu = this.liste.filter((m) => m.uid > (erst ? 0 : state.lastUid) && (!erst || Date.now() - m.date.getTime() <= opts.firstSyncDays * TAG_MS)).slice(0, opts.max);
    return { uidValidity: 1, mails: neu };
  }
}
const p = PERSONEN.find((x) => x.key === KEY)!;
const postfach = new Postfach(); const r = zufall(17); const nr = { n: 0 };
for (let alt = 60; alt >= 1; alt--) for (const m of mailsFuer(p, alt, r, nr)) postfach.legeAb(m);
// Ein Bereich mit Tiefe (alles erfunden): mehrere Schreiben zur selben Forderung, ein Abo, Belege ohne Aufgabe
const G = (from: string, subject: string, tageAlt: number, w: Wahrheit) => postfach.legeAb({ from, subject, text: w.summary, news: false, wahr: w, tageAlt });
G("Nordpay <rechnung@nordpay.example>", "Ihre Rechnung November", 24, { summary: "Nordpay stellt 64,90 € für November in Rechnung.", sender: "Nordpay", kind: "organisation", area: "Geld", urgency: "gelb", tasks: [{ kind: "zahlung", title: "Nordpay-Rechnung bezahlen", inTagen: -10, cents: 6490 }] });
G("Nordpay <rechnung@nordpay.example>", "Zahlungserinnerung", 12, { summary: "Nordpay erinnert an die offene Rechnung, jetzt 69,90 € mit Gebühr.", sender: "Nordpay", kind: "organisation", area: "Geld", urgency: "gelb", tasks: [{ kind: "zahlung", title: "Offene Forderung bezahlen", inTagen: 2, cents: 6990 }] });
G("Nordpay Forderungsmanagement <mahnung@nordpay.example>", "Letzte Mahnung", 3, { summary: "Letzte Mahnung von Nordpay über 74,90 €, zahlbar in 8 Tagen.", sender: "Nordpay (Europe) GmbH", kind: "organisation", area: "Geld", urgency: "rot", tasks: [{ kind: "zahlung", title: "74,90 € an Nordpay überweisen", inTagen: 8, cents: 7490 }] });
G("Inkasso Brandt <post@brandt-inkasso.example>", "Forderung Az. 2291", 6, { summary: "Inkasso Brandt fordert 212,40 € für einen alten Mobilfunkvertrag.", sender: "Inkasso Brandt", kind: "organisation", area: "Geld", urgency: "rot", tasks: [{ kind: "zahlung", title: "Forderung Inkasso Brandt prüfen und zahlen", inTagen: 14, cents: 21240 }] });
G("Streamly <hello@streamly.example>", "Dein Abo verlängert sich", 9, { summary: "Das Streamly-Abo verlängert sich am 1. Januar um ein Jahr für 12,99 € im Monat.", sender: "Streamly", kind: "organisation", area: "Geld", urgency: "gruen", tasks: [{ kind: "kuendigung", title: "Streamly-Abo prüfen oder kündigen", inTagen: 16 }] });
for (const [t, m] of [[5, "November"], [35, "Oktober"], [58, "September"]] as const) G("Stadtsparkasse <service@sparkasse.example>", `Kontoauszug ${m}`, t, { summary: `Der Kontoauszug für ${m} ist da. Nichts zu tun.`, sender: "Stadtsparkasse", kind: "organisation", area: "Geld", urgency: "gruen" });
G("Lukas Meyer <lukas.meyer@mail.example>", "Geld für das Konzert", 4, { summary: "Lukas fragt, ob du ihm die 45 € fürs Konzertticket schon überwiesen hast.", sender: "Lukas Meyer", kind: "person", area: "Geld", urgency: "gelb", tasks: [{ kind: "antwort", title: "Lukas wegen Konzertticket antworten", inTagen: 3 }] });
const ai = new ClaudeProvider(new RgTransport());
const zahlung = { name: "fake", async kunde(o: any) { return "cus_" + o.userId.slice(0, 8); }, async checkout(o: any) { return { url: "https://checkout.stripe.test/" + o.plan }; }, async portal() { return { url: "https://billing.stripe.test/p" }; }, async kuendigen() { return { bis: new Date(Date.now() + TAG_MS * 20) }; }, async beenden() {}, ereignis() { throw new Error("x"); } };
const appPool = new pg.Pool({ connectionString: url, options: "-c role=lotse_system" });
const serverPool = new pg.Pool({ connectionString: url, options: "-c role=lotse_server" });
const filesDir = fs.mkdtempSync(path.join(os.tmpdir(), "rgf-"));
const push = { async send() { return { statusCode: 201 }; } };
const app = await buildApp({ zahlung, pool: appPool, server: serverPool, ai, mail: postfach, push, filesDir, offen: true, secureCookies: false, publicDir: path.resolve("public"), logger: false } as any);
await app.listen({ port: PORT, host: "127.0.0.1" });
// Betreiber zuerst, damit die Person ein normales Konto bekommt
await fetch(`http://127.0.0.1:${PORT}/api/auth/register`, { method: "POST", headers: { "x-lotse": "1", "content-type": "application/json" }, body: JSON.stringify({ email: "betreiber@sim.de", password: "einlangespasswort1", zustimmung: true }) });
console.log(`Rundgang (${p.name}, ${postfach.liste.length} Mails) auf http://127.0.0.1:${PORT}  DB ${dbName}`);
let laeuft = false;
setInterval(async () => {
  if (laeuft) return; laeuft = true;
  try {
    await syncAll(serverPool, postfach);
    for (let i = 0; i < 10; i++) { const x = await readPending(serverPool, ai, filesDir, {}); if (!x.gelesen) break; }
    await rundenEinreihen(serverPool);
    for (const u of (await serverPool.query("SELECT id FROM users")).rows) await holeRunde(appPool, u.id).catch(() => {});
  } catch (e) { console.log("hintergrund:", (e as Error).message); } finally { laeuft = false; }
}, 3000);
