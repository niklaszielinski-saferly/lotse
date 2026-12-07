import pg from "pg";

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

/**
 * Führt Arbeit im Namen genau eines Nutzers aus.
 * Row Level Security in Postgres sorgt dafür, dass nur dessen Zeilen sichtbar sind.
 */
export async function asUser<T>(userId: string, work: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE lotse_app");
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
