import pg from "pg";

export function createPool(connectionString = process.env.DATABASE_URL): pg.Pool {
  return new pg.Pool({ connectionString });
}

/**
 * Rolle der laufenden App: liest und schreibt Zeilen, darf aber nichts am Schema ändern, ist kein Superuser
 * und umgeht RLS nicht. Ohne Person dahinter (asUser/als) sieht sie in geschützten Tabellen nichts.
 */
export const APP_ROLE = "lotse_system";
/** Rolle für Aufgaben über Personen hinweg: Hintergrundläufe, Anmeldung, Stripe, Betreiber. Umgeht RLS. */
export const SERVER_ROLE = "lotse_server";

/**
 * Pool für die laufende App. Jede Verbindung startet direkt als lotse_system, egal mit welchem Konto
 * DATABASE_URL anmeldet. Fehlt die Rolle, kommt keine Verbindung zustande (nie still mit vollen Rechten).
 * Migrationen und Wiederherstellung nutzen createPool mit den Rechten des Datenbank-Eigentümers.
 */
export function createAppPool(connectionString = process.env.DATABASE_URL): pg.Pool {
  return new pg.Pool({ connectionString, options: `-c role=${APP_ROLE}` });
}

/** Pool für Aufgaben über Personen hinweg (lotse_server). Nur dort verwenden, wo es wirklich nötig ist. */
export function createServerPool(connectionString = process.env.DATABASE_URL): pg.Pool {
  return new pg.Pool({ connectionString, options: `-c role=${SERVER_ROLE}`, max: 5 });
}

/**
 * Führt Arbeit im Namen genau eines Nutzers aus.
 * Row Level Security in Postgres sorgt dafür, dass nur dessen Zeilen sichtbar sind.
 */
export async function asUser<T>(pool: pg.Pool, userId: string, work: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE lotse_app");
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Abfragen im Namen einer Person, eine Abfrage = eine Transaktion. Für geteilte Daten (Haushalt, Vorhaben):
 * Postgres prüft die Mitgliedschaft selbst, ein vergessenes WHERE zeigt trotzdem nichts Fremdes.
 */
export function als(pool: pg.Pool, userId: string) {
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    query: <R extends pg.QueryResultRow = any>(sql: string, params?: unknown[]) => asUser(pool, userId, (c) => c.query<R>(sql, params)),
  };
}
