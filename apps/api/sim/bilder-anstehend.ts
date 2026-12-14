import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import crypto from "node:crypto";
import pg from "pg"; import { createRequire } from "node:module";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { ClaudeProvider } from "../src/ai.js";
import { MockTransport } from "../src/ki-mock.js";
import { anstehendNachfragen } from "../src/anstehend.js";
const { chromium, devices } = createRequire(import.meta.url)("playwright");
const ADMIN = "postgres://lotse@localhost:5499/postgres", PORT = 4311, B = `http://127.0.0.1:${PORT}`;
const dbName = "bild_" + Date.now();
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
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"] });
await ctx.addCookies([{ name, value: val, url: B }]);
const page = await ctx.newPage();
await page.goto(B); await page.waitForTimeout(6000);
await page.screenshot({ path: "/tmp/bild/0-start.png" });
fs.writeFileSync("/tmp/bild/html.txt", (await page.content()).slice(0, 3000));
// erstes Bild: Person erzählt, Pearl antwortet
t.dann(chat("Das klingt nach einer Stelle, die gut zu dir passt. Was macht dich am nervösesten, die Fragen oder das Gespräch an sich?", [{ was: "Vorstellungsgespräch beim Stadtwerk", am: morgen, frage: "Wie lief das Vorstellungsgespräch beim Stadtwerk? Kam die Frage nach deinen Schwächen?", privat: false }]));
const eingabe = page.locator("#m");
await eingabe.fill("Morgen hab ich das Vorstellungsgespräch beim Stadtwerk, bin echt nervös.");
await eingabe.press("Enter");
await page.waitForTimeout(2500);
await page.screenshot({ path: "/tmp/bild/1-erzaehlt.png" });
// Am nächsten Abend: Pearl fragt von selbst
await admin.query("UPDATE anstehend SET am = $1::date, fragen_am = now() - interval '1 minute'", [heute]);
await admin.query("UPDATE chat_messages SET created_at = created_at - interval '1 day'");
const n = await anstehendNachfragen(serverPool, push as any, new Date(), console.log);
console.log("nachgefragt", n, (await admin.query("SELECT * FROM anstehend")).rows);
await page.reload(); await page.waitForTimeout(2500);
await page.screenshot({ path: "/tmp/bild/2-nachfrage.png" });
await browser.close(); await app.close(); process.exit(0);
