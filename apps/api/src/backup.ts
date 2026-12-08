import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import type pg from "pg";

/**
 * Backup-Format „LOTSEBK1“:
 *   8 Byte Magic | 32 Byte flüchtiger X25519-Schlüssel | 12 Byte IV | 16 Byte Tag | AES-256-GCM(gzip(JSON))
 * Schlüssel = HKDF-SHA256(X25519(flüchtig, Empfänger), salt = flüchtig || Empfänger).
 * Der Server braucht nur den öffentlichen Schlüssel. Entschlüsseln kann nur, wer den Wiederherstellungscode hat.
 * Inhalt: alle Tabellen (ohne Sitzungen), alle Dateien (weiterhin mit FILES_KEY verschlüsselt) und FILES_KEY selbst.
 */
const MAGIC = Buffer.from("LOTSEBK1");
const INFO = Buffer.from("lotse-backup-v1");
const PKCS8_PREFIX = Buffer.from("302e020100300506032b656e04220420", "hex");
const SPKI_PREFIX = Buffer.from("302a300506032b656e032100", "hex");
/** Diese Tabellen kommen nicht ins Backup: Sitzungen sind kurzlebig, Migrationen setzt die Wiederherstellung selbst. */
const SKIP_TABLES = new Set(["sessions", "schema_migrations"]);

// ---------- Schlüssel und Wiederherstellungscode ----------
const B32 = "ABCDEFGHJKMNPQRSTVWXYZ0123456789"; // ohne I, L, O, U: nichts zum Verwechseln

function b32encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function b32decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error("Der Wiederherstellungscode enthält ungültige Zeichen.");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export function newRecoveryKeys(): { recoveryCode: string; publicKey: Buffer } {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("x25519");
  const priv = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32);
  const pub = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  const code = b32encode(Buffer.from(priv)).match(/.{1,4}/g)!.join("-");
  return { recoveryCode: `LOTSE-${code}`, publicKey: Buffer.from(pub) };
}

function privateFromCode(code: string): crypto.KeyObject {
  const raw = b32decode(code.trim().replace(/^LOTSE-?/i, "")).subarray(0, 32);
  if (raw.length !== 32) throw new Error("Der Wiederherstellungscode ist unvollständig.");
  return crypto.createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, raw]), format: "der", type: "pkcs8" });
}

function publicFromRaw(raw: Buffer): crypto.KeyObject {
  return crypto.createPublicKey({ key: Buffer.concat([SPKI_PREFIX, raw]), format: "der", type: "spki" });
}

function deriveKey(shared: Buffer, ephemeralPub: Buffer, recipientPub: Buffer): Buffer {
  return Buffer.from(crypto.hkdfSync("sha256", shared, Buffer.concat([ephemeralPub, recipientPub]), INFO, 32));
}

export function sealBackup(plain: Buffer, recipientPublicKey: Buffer): Buffer {
  const eph = crypto.generateKeyPairSync("x25519");
  const ephPub = Buffer.from(eph.publicKey.export({ format: "der", type: "spki" }).subarray(-32));
  const shared = crypto.diffieHellman({ privateKey: eph.privateKey, publicKey: publicFromRaw(recipientPublicKey) });
  const key = deriveKey(shared, ephPub, recipientPublicKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(MAGIC);
  const enc = Buffer.concat([cipher.update(zlib.gzipSync(plain)), cipher.final()]);
  return Buffer.concat([MAGIC, ephPub, iv, cipher.getAuthTag(), enc]);
}

export function openBackup(blob: Buffer, recoveryCode: string): Buffer {
  if (blob.length < 68 || !blob.subarray(0, 8).equals(MAGIC)) throw new Error("Das ist keine Unnoise-Backup-Datei.");
  const priv = privateFromCode(recoveryCode);
  const recipientPub = Buffer.from(crypto.createPublicKey(priv).export({ format: "der", type: "spki" }).subarray(-32));
  const ephPub = blob.subarray(8, 40);
  const shared = crypto.diffieHellman({ privateKey: priv, publicKey: publicFromRaw(ephPub) });
  const key = deriveKey(shared, ephPub, recipientPub);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, blob.subarray(40, 52));
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(blob.subarray(52, 68));
  try {
    return zlib.gunzipSync(Buffer.concat([decipher.update(blob.subarray(68)), decipher.final()]));
  } catch {
    throw new Error("Der Wiederherstellungscode passt nicht zu diesem Backup.");
  }
}

// ---------- Inhalt ----------
interface BackupPayload {
  format: 1;
  createdAt: string;
  migrations: string[];
  filesKey: string;
  tables: Record<string, Record<string, unknown>[]>;
  files: Record<string, string>;
}

async function userTables(db: pg.Pool | pg.PoolClient): Promise<string[]> {
  const r = await db.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
  );
  return r.rows.map((x) => x.tablename as string).filter((t) => !SKIP_TABLES.has(t));
}

function listFiles(root: string, dir = root, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listFiles(root, p, out);
    else if (e.isFile()) out.push(path.relative(root, p));
  }
  return out;
}

/** Erstellt ein vollständiges Backup. Braucht eine Datenbankverbindung mit Eigentümerrechten (umgeht RLS). */
export async function createBackup(pool: pg.Pool, filesDir: string, filesKeyHex: string, recipientPublicKey: Buffer): Promise<Buffer> {
  const client = await pool.connect();
  const payload: BackupPayload = { format: 1, createdAt: new Date().toISOString(), migrations: [], filesKey: filesKeyHex, tables: {}, files: {} };
  try {
    // Ein einheitlicher Schnappschuss über alle Tabellen
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    payload.migrations = (await client.query("SELECT name FROM schema_migrations ORDER BY name")).rows.map((r) => r.name);
    for (const t of await userTables(client)) {
      const r = await client.query(`SELECT row_to_json(x) AS j FROM ${quoteIdent(t)} x`);
      payload.tables[t] = r.rows.map((row) => row.j);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  for (const rel of listFiles(filesDir)) payload.files[rel] = fs.readFileSync(path.join(filesDir, rel)).toString("base64");
  return sealBackup(Buffer.from(JSON.stringify(payload)), recipientPublicKey);
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/**
 * Spielt ein Backup in eine frisch migrierte, leere Datenbank ein und legt die Dateien ab.
 * Gibt FILES_KEY zurück, der in die .env gehört.
 */
export async function restoreBackup(
  pool: pg.Pool, filesDir: string, blob: Buffer, recoveryCode: string,
): Promise<{ filesKey: string; tables: Record<string, number>; files: number; warnings: string[] }> {
  const payload = JSON.parse(openBackup(blob, recoveryCode).toString("utf8")) as BackupPayload;
  if (payload.format !== 1) throw new Error("Unbekanntes Backup-Format.");
  const warnings: string[] = [];
  const client = await pool.connect();
  const counts: Record<string, number> = {};
  try {
    const have = (await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name as string);
    const missing = payload.migrations.filter((m) => !have.includes(m));
    if (missing.length) throw new Error(`Diese Version kennt die Migrationen ${missing.join(", ")} nicht. Bitte eine neuere Unnoise-Version verwenden.`);
    const users = await client.query("SELECT count(*)::int AS n FROM users");
    if (users.rows[0].n > 0) throw new Error("Die Datenbank ist nicht leer. Wiederherstellung nur in eine frische Datenbank.");
    const existing = new Set(await userTables(client));
    await client.query("BEGIN");
    // Fremdschlüssel und Trigger während des Einspielens aussetzen, damit die Reihenfolge egal ist
    await client.query("SET LOCAL session_replication_role = replica");
    for (const [table, rows] of Object.entries(payload.tables)) {
      if (!existing.has(table)) { warnings.push(`Tabelle ${table} gibt es nicht mehr, übersprungen.`); continue; }
      counts[table] = rows.length;
      if (rows.length === 0) continue;
      const cols = (await client.query(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1", [table],
      )).rows.map((r) => r.column_name as string);
      const used = cols.filter((c) => c in rows[0]);
      const list = used.map(quoteIdent).join(", ");
      await client.query(
        `INSERT INTO ${quoteIdent(table)} (${list}) OVERRIDING SYSTEM VALUE SELECT ${list} FROM json_populate_recordset(NULL::${quoteIdent(table)}, $1::json)`,
        [JSON.stringify(rows)],
      );
      // Fortlaufende Nummern (z. B. Aktionsprotokoll) hinter dem höchsten eingespielten Wert weiterzählen lassen
      for (const c of used) {
        const seq = (await client.query("SELECT pg_get_serial_sequence($1, $2) AS s", [quoteIdent(table), c])).rows[0].s;
        if (seq) await client.query(`SELECT setval($1, (SELECT max(${quoteIdent(c)}) FROM ${quoteIdent(table)}))`, [seq]);
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  let files = 0;
  for (const [rel, b64] of Object.entries(payload.files)) {
    const target = path.resolve(filesDir, rel);
    if (!target.startsWith(path.resolve(filesDir) + path.sep)) { warnings.push(`Datei ${rel} liegt außerhalb, übersprungen.`); continue; }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.from(b64, "base64"));
    files++;
  }
  return { filesKey: payload.filesKey, tables: counts, files, warnings };
}
