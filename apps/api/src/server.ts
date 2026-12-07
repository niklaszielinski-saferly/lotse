import Fastify from "fastify";
import { pool } from "./db.js";

const app = Fastify({ logger: true });

app.get("/health", async () => {
  await pool.query("SELECT 1");
  return { ok: true, service: "lotse-api", env: process.env.NODE_ENV ?? "dev" };
});

const port = Number(process.env.API_PORT ?? 4100);
app.listen({ port, host: "0.0.0.0" }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
