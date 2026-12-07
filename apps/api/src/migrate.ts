import fs from "node:fs";
import path from "node:path";
import type pg from "pg";

/**
 * Wendet alle noch nicht angewendeten SQL-Migrationen in Reihenfolge an.
 * Eine Datenbank, die vor dem Runner mit 001 initialisiert wurde, wird als Ausgangsstand erkannt.
 */
export async function migrate(pool: pg.Pool, dir: string, log: (m: string) => void = () => {}): Promise<string[]> {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(424242)");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const applied = new Set(
      (await client.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name),
    );
    const files = fs.readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();

    if (applied.size === 0 && files.length > 0) {
      const usersExists = (await client.query("SELECT to_regclass('public.users') AS t")).rows[0].t;
      if (usersExists) {
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [files[0]]);
        applied.add(files[0]);
        log(`Ausgangsstand erkannt: ${files[0]}`);
      }
    }

    const done: string[] = [];
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = fs.readFileSync(path.join(dir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
        done.push(file);
        log(`Migration angewendet: ${file}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file} fehlgeschlagen: ${(err as Error).message}`);
      }
    }
    return done;
  } finally {
    await client.query("SELECT pg_advisory_unlock(424242)").catch(() => {});
    client.release();
  }
}
