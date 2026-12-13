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
import { Warteschlange, einreihen, fenster, pauseNach } from "../src/warteschlange.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://lotse@localhost:5499/postgres";
const dbName = `lotse_ws_${crypto.randomBytes(4).toString("hex")}`;
let pool: pg.Pool, server: pg.Pool, appPool: pg.Pool;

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
  server = new pg.Pool({ connectionString: url, options: `-c role=${SERVER_ROLE}` });
  appPool = new pg.Pool({ connectionString: url, options: `-c role=${APP_ROLE}` });
});
after(async () => {
  await server?.end(); await appPool?.end(); await pool?.end();
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.end();
});

test("Warteschlange: einreihen ohne Doppel, abarbeiten, Fehler mit wachsender Pause, Grenze der Versuche", async () => {
  const id = await einreihen(server, "test_ok", { schluessel: "einmal" });
  assert.ok(id);
  assert.equal(await einreihen(server, "test_ok", { schluessel: "einmal" }), null, "gleicher Schlüssel nur einmal");
  const gelaufen: number[] = [];
  let t = new Date(Date.now() - 60_000);
  const q = new Warteschlange(server, () => {}).bei("test_ok", async (a) => { gelaufen.push(a.id); })
    .bei("test_kaputt", async () => { throw new Error("Postfach nicht erreichbar"); });
  assert.equal(await q.runde(() => t), 0, "noch nichts fällig: faellig_am ist now() der Datenbank, die Uhr hier steht davor");
  t = new Date(Date.now() + 1000);
  assert.equal(await q.runde(() => t), 1);
  assert.deepEqual(gelaufen, [id]);
  assert.ok((await server.query("SELECT erledigt_am FROM warteschlange WHERE id = $1", [id])).rows[0].erledigt_am);

  const k = (await einreihen(server, "test_kaputt", { maxVersuche: 3 }))!;
  await q.runde(() => t);
  let z = (await server.query("SELECT versuche, fehler, faellig_am, erledigt_am FROM warteschlange WHERE id = $1", [k])).rows[0];
  assert.deepEqual([z.versuche, z.fehler, z.erledigt_am], [1, "Postfach nicht erreichbar", null]);
  assert.equal(new Date(z.faellig_am).getTime(), t.getTime() + 60_000, "nach dem ersten Fehler eine Minute Pause");
  assert.equal(await q.runde(() => t), 0, "in der Pause passiert nichts");
  t = new Date(t.getTime() + 61_000); await q.runde(() => t);
  t = new Date(t.getTime() + 121_000); await q.runde(() => t);
  z = (await server.query("SELECT versuche FROM warteschlange WHERE id = $1", [k])).rows[0];
  assert.equal(z.versuche, 3);
  t = new Date(t.getTime() + 3_600_000);
  assert.equal(await q.runde(() => t), 0, "nach max_versuche bleibt es stehen, mit Fehler sichtbar");
  assert.deepEqual([pauseNach(1), pauseNach(2), pauseNach(3), pauseNach(20)], [60_000, 120_000, 240_000, 3_600_000]);
});

test("Warteschlange: zwei Arbeiter nehmen nie denselben Auftrag; abgelaufene Sperre wird wieder frei", async () => {
  for (let i = 0; i < 12; i++) await einreihen(server, "test_parallel", { nutzlast: { i } });
  const gesehen: number[] = [];
  const h = async (a: { nutzlast: Record<string, unknown> }) => { await new Promise((r) => setTimeout(r, 5)); gesehen.push(Number(a.nutzlast.i)); };
  const a = new Warteschlange(server).bei("test_parallel", h), b = new Warteschlange(server).bei("test_parallel", h);
  const jetzt = () => new Date(Date.now() + 1000);
  const [na, nb] = await Promise.all([a.runde(jetzt), b.runde(jetzt)]);
  assert.equal(na + nb, 12);
  assert.deepEqual([...gesehen].sort((x, y) => x - y), [...Array(12).keys()], "jeder genau einmal");

  // Ein Prozess stirbt mitten in der Arbeit: die Sperre läuft ab, ein anderer übernimmt
  const id = (await einreihen(server, "test_absturz"))!;
  const tot = new Warteschlange(server, () => {}, { sperreMinuten: 10 }).bei("test_absturz", async () => {});
  assert.ok(await tot.nimm(jetzt()), "genommen und gesperrt, aber nie fertig");
  const neu = new Warteschlange(server).bei("test_absturz", async () => {});
  assert.equal(await neu.nimm(jetzt()), null, "solange gesperrt, nimmt es keiner");
  const spaeter = new Date(Date.now() + 11 * 60_000);
  assert.equal((await neu.nimm(spaeter))?.id, id);

  // Neustart beim Ausrollen: der neue Server löst die Sperre sofort, auch ein Takt-Auftrag mit nur einem Versuch läuft dann weiter
  const takt = (await einreihen(server, "test_neustart", { maxVersuche: 1 }))!;
  const alt = new Warteschlange(server, () => {}).bei("test_neustart", async () => {});
  assert.equal((await alt.nimm(jetzt()))?.id, takt);
  const nachStart = new Warteschlange(server).bei("test_neustart", async () => {});
  assert.equal(await nachStart.nimm(jetzt()), null);
  assert.ok((await nachStart.sperrenLoesen()) >= 1);
  assert.equal((await nachStart.nimm(jetzt()))?.id, takt);
});

test("Warteschlange: Takte reihen je Zeitfenster genau einmal ein; die App-Rolle sieht die Schlange nicht", async () => {
  assert.equal(fenster(new Date("2026-12-13T10:17:31Z"), 10), "2026-12-13T10:10");
  assert.equal(fenster(new Date("2026-12-13T10:17:31Z"), 60), "2026-12-13T10:00");
  let n = 0;
  const q = new Warteschlange(server, () => {}, { takte: [{ art: "test_takt", alleMinuten: 10 }] }).bei("test_takt", async () => { n++; });
  const t1 = new Date(Date.now() + 1000);
  await q.runde(() => t1);
  await q.runde(() => t1);
  assert.equal(n, 1, "zweimal im selben Fenster: einmal gelaufen");
  const t2 = new Date(t1.getTime() + 10 * 60_000);
  await q.runde(() => t2);
  assert.equal(n, 2, "nächstes Fenster: wieder");
  assert.equal((await appPool.query("SELECT count(*)::int AS n FROM warteschlange")).rows[0].n, 0, "RLS ohne Policy: App-Rolle sieht nichts");
  assert.ok((await server.query("SELECT count(*)::int AS n FROM warteschlange")).rows[0].n > 0);
});
