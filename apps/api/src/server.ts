import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPool } from "./db.js";
import { migrate } from "./migrate.js";
import { buildApp } from "./app.js";
import { createAiProvider } from "./ai.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const pool = createPool();
const migrationsDir = process.env.MIGRATIONS_DIR ?? path.resolve(here, "../../../packages/db/migrations");

await migrate(pool, migrationsDir, (m) => console.log(m));

const app = await buildApp({
  pool,
  ai: createAiProvider(),
  filesDir: process.env.FILES_DIR ?? path.resolve(here, "../../../data/files"),
  inviteCode: process.env.INVITE_CODE || undefined,
  secureCookies: process.env.NODE_ENV !== "development" && process.env.NODE_ENV !== "test",
  publicDir: process.env.PUBLIC_DIR ?? path.resolve(here, "../public"),
  logger: true,
});

const port = Number(process.env.API_PORT ?? 4100);
await app.listen({ port, host: "0.0.0.0" });
