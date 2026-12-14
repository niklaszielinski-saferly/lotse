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
import type { FastifyInstance } from "fastify";

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://lotse@localhost:5499/postgres";
const dbName = `lotse_herkunft_${crypto.randomBytes(4).toString("hex")}`;
let pool: pg.Pool;
let appPool: pg.Pool;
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

const registrieren = (email: string, von?: unknown) => app.inject({ method: "POST", url: "/api/auth/register", headers: H,
  payload: { email, password: "sehr-geheimes-pw", zustimmung: true, inviteCode: "einladung-123", ...(von !== undefined ? { von } : {}) } });
const herkunftVon = async (email: string) => (await pool.query("SELECT herkunft FROM users WHERE email = $1", [email])).rows[0]?.herkunft ?? null;

test("Herkunft: ein Wort aus dem Link wird bei der Registrierung gemerkt", async () => {
  assert.equal((await registrieren("a@herkunft.de", "Instagram")).statusCode, 201);
  assert.equal(await herkunftVon("a@herkunft.de"), "instagram");
  assert.equal((await registrieren("b@herkunft.de")).statusCode, 201);
  assert.equal(await herkunftVon("b@herkunft.de"), null);
});

test("Herkunft: Unbrauchbares wird verworfen, die Registrierung klappt trotzdem", async () => {
  assert.equal((await registrieren("c@herkunft.de", "<script>")).statusCode, 201);
  assert.equal(await herkunftVon("c@herkunft.de"), null);
  assert.equal((await registrieren("d@herkunft.de", "eine mail@x.de")).statusCode, 201);
  assert.equal(await herkunftVon("d@herkunft.de"), null);
});
