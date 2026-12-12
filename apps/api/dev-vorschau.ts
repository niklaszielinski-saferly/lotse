import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import crypto from "node:crypto";
import pg from "pg";
import { migrate } from "./src/migrate.js";
import { buildApp } from "./src/app.js";
import { ClaudeProvider } from "./src/ai.js";
import { MockTransport } from "./src/ki-mock.js";
const ADMIN = "postgres://lotse@localhost:5499/postgres";
const db = "vorschau_" + Date.now();
const a = new pg.Client({ connectionString: ADMIN }); await a.connect(); await a.query(`CREATE DATABASE ${db}`); await a.end();
const url = ADMIN.replace(/\/[^/]*$/, `/${db}`);
const src = path.resolve("../../packages/db/migrations"); const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mig-"));
const p0 = new pg.Pool({ connectionString: url });
const hasVector = (await p0.query("SELECT 1 FROM pg_available_extensions WHERE name='vector'")).rowCount;
for (const f of fs.readdirSync(src)) { let s = fs.readFileSync(path.join(src, f), "utf8"); if (!hasVector) s = s.replace(/CREATE EXTENSION IF NOT EXISTS vector;/, "").replace(/vector\(1024\)/g, "text"); s = s.replace("CREATE ROLE lotse_app NOLOGIN;", "DO $r$ BEGIN CREATE ROLE lotse_app NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $r$;"); fs.writeFileSync(path.join(dir, f), s); }
await migrate(p0, dir);
process.env.FILES_KEY ??= crypto.randomBytes(32).toString("hex");
const app = await buildApp({ pool: new pg.Pool({ connectionString: url, options: "-c role=lotse_system" }), server: new pg.Pool({ connectionString: url, options: "-c role=lotse_server" }), ai: new ClaudeProvider(new MockTransport()), filesDir: fs.mkdtempSync(path.join(os.tmpdir(), "f-")), offen: true, secureCookies: false, publicDir: path.resolve("public"), logger: false } as any);
await app.listen({ port: 4199, host: "127.0.0.1" }); console.log("läuft", db);
