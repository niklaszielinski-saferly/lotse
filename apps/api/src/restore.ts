/**
 * Wiederherstellung aus einem Lotse-Backup in eine frische, leere Datenbank.
 *
 *   DATABASE_URL=... FILES_DIR=... node dist/restore.js /pfad/lotse-backup-2026-12-08.lotse
 *
 * Fragt nach dem Wiederherstellungscode (oder liest ihn aus RECOVERY_CODE).
 * Am Ende steht FILES_KEY in der Ausgabe: Er gehört unverändert in die .env.
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { createPool } from "./db.js";
import { migrate } from "./migrate.js";
import { restoreBackup } from "./backup.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2];
if (!file) {
  console.error("Aufruf: node dist/restore.js <backup-datei>");
  process.exit(2);
}

let code = process.env.RECOVERY_CODE ?? "";
if (!code) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  code = await rl.question("Wiederherstellungscode: ");
  rl.close();
}

const pool = createPool();
try {
  await migrate(pool, process.env.MIGRATIONS_DIR ?? path.resolve(here, "../../../packages/db/migrations"), (m) => console.error(m));
  const result = await restoreBackup(pool, process.env.FILES_DIR ?? path.resolve(here, "../../../data/files"), fs.readFileSync(file), code);
  for (const [t, n] of Object.entries(result.tables)) console.error(`  ${t}: ${n}`);
  console.error(`  Dateien: ${result.files}`);
  for (const w of result.warnings) console.error(`  Hinweis: ${w}`);
  console.error("Fertig. Diesen Wert unverändert als FILES_KEY in die .env eintragen:");
  console.log(`FILES_KEY=${result.filesKey}`);
} catch (err) {
  console.error(`Wiederherstellung abgebrochen: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
