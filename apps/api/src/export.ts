/**
 * Datenexport (DSGVO Art. 15 und 20): alles, was Lotse über eine Person weiß, als ZIP.
 * daten.json enthält jede Tabelle, Dokumente liegen entschlüsselt als Dateien daneben.
 * Geheimnisse (Passwort-Hash, 2FA, Postfach-Zugang, Kalender-Token, Push-Schlüssel) bleiben draußen.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import type pg from "pg";
import { asUser, als } from "./db.js";
import { decryptFile } from "./security.js";

export const EXPORT_TABLES = ["life_areas", "actors", "obligations", "documents", "contracts", "geld_funde", "einwilligungen", "tresor", "episoden", "ziele", "ziel_schritte", "ziel_eintraege", "proposals", "goals", "chat_messages", "gedaechtnis", "tagebuch", "richtung", "sendungen", "routinen", "anstehend", "profile_answers", "sender_rules", "mail_accounts", "bank_links", "action_log", "ai_usage", "beta_antworten", "beta_reservierungen", "rueckmeldungen"] as const;
/** Weitere eigene und mit anderen geteilte Daten (Tagesrunde, Erklärungen, Wunschliste, Verbindungen, gemeinsame Vorhaben). RLS zeigt nur, was die Person selbst sehen darf. */
export const EXPORT_WEITERE = ["tagesrunde", "erklaerungen", "pearl_wuensche", "pearl_verbindungen", "pearl_vorschlaege", "vorhaben", "vorhaben_teilnehmer", "vorhaben_schritte", "vorhaben_kosten", "vorhaben_hinweise", "aufraeumen"] as const;
const SECRET = /secret|hash|token|embedding|storage_key|_enc$|^keys$|^p256dh$|^auth$/;

/** Minimaler ZIP-Schreiber (Deflate), reicht für einen Export. */
export function zip(entries: { name: string; data: Buffer }[], now = new Date()): Buffer {
  const time = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff;
  const date = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, "utf8");
    const packed = zlib.deflateRawSync(e.data);
    const crc = zlib.crc32(e.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(time, 10); local.writeUInt16LE(date, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(e.data.length, 22); local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12); central.writeUInt16LE(date, 14); central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(e.data.length, 24); central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, packed);
    centrals.push(central, name);
    offset += local.length + name.length + packed.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "image/webp": "webp", "message/rfc822": "eml" };
const clean = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([k]) => !SECRET.test(k)));
const safeName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/\s+/g, " ").trim().slice(0, 80) || "Dokument";

export async function buildExport(pool: pg.Pool, filesDir: string, userId: string, now = new Date()): Promise<Buffer> {
  const user = (await pool.query("SELECT email, display_name, autonomy_tier, preferences, created_at, push_morning FROM users WHERE id = $1", [userId])).rows[0];
  const tables = await asUser(pool, userId, async (c) => {
    const out: Record<string, Record<string, unknown>[]> = {};
    for (const t of [...EXPORT_TABLES, ...EXPORT_WEITERE]) out[t] = (await c.query(`SELECT * FROM ${t}`)).rows.map(clean);
    return out;
  });
  // Begleiten: eigene Verbindungen in beide Richtungen, ohne Daten der anderen Person
  const begleitung = (await pool.query(
    `SELECT CASE WHEN owner_id = $1 THEN 'begleitet_mich' ELSE 'ich_begleite' END AS richtung, scope, status, created_at, ended_at
       FROM care_links WHERE owner_id = $1 OR helper_id = $1 ORDER BY created_at`, [userId])).rows;
  const kuemmern = (await pool.query(
    "SELECT obligation_id, note, created_at, CASE WHEN owner_id = $1 THEN 'fuer_mich' ELSE 'von_mir' END AS richtung FROM care_claims WHERE owner_id = $1 OR helper_id = $1 ORDER BY created_at", [userId])).rows;
  // Gemeinsamer Haushalt: geteilte Posten und Aufgaben, ohne Kontodaten der anderen
  // Haushalte im Namen der Person: Postgres zeigt nur die, in denen sie Mitglied ist
  const hhs = (await als(pool, userId).query("SELECT h.id, h.name, h.art, m.joined_at FROM haushalt_mitglieder m JOIN haushalte h ON h.id = m.haushalt_id WHERE m.user_id = $1 ORDER BY m.joined_at", [userId])).rows;
  const haushalte = [];
  for (const hh of hhs) haushalte.push({
    name: hh.name, art: hh.art, beigetreten: hh.joined_at,
    posten: (await als(pool, userId).query("SELECT titel, anbieter, betrag_cents, takt, bezahlt_von = $2 AS ich_zahle, created_at FROM haushalt_posten WHERE haushalt_id = $1", [hh.id, userId])).rows,
    aufgaben: (await als(pool, userId).query("SELECT titel, faellig, wiederholung, zustaendig = $2 AS bei_mir, erledigt_at FROM haushalt_aufgaben WHERE haushalt_id = $1", [hh.id, userId])).rows,
  });
  const docs = await asUser(pool, userId, async (c) => (await c.query("SELECT id, title, mime_type, storage_key, received_at FROM documents WHERE storage_key IS NOT NULL ORDER BY received_at")).rows);
  const files: { name: string; data: Buffer }[] = [];
  const used = new Set<string>();
  for (const d of docs) {
    try {
      const data = decryptFile(fs.readFileSync(path.join(filesDir, d.storage_key)), userId);
      const day = new Date(d.received_at).toISOString().slice(0, 10);
      let name = `dokumente/${day} ${safeName(d.title ?? "Dokument")}`;
      for (let i = 2; used.has(name); i++) name = `dokumente/${day} ${safeName(d.title ?? "Dokument")} (${i})`;
      used.add(name);
      files.push({ name: `${name}.${EXT[d.mime_type] ?? "bin"}`, data });
    } catch { /* Datei fehlt oder ist beschädigt: Metadaten stehen trotzdem in daten.json */ }
  }
  const tresor = await asUser(pool, userId, async (c) => (await c.query("SELECT titel, fuer, mime_type, storage_key FROM tresor WHERE storage_key IS NOT NULL ORDER BY created_at")).rows);
  for (const t of tresor) {
    try {
      const data = decryptFile(fs.readFileSync(path.join(filesDir, t.storage_key)), userId);
      let name = `tresor/${safeName(t.fuer ? `${t.titel} (${t.fuer})` : t.titel)}`;
      for (let i = 2; used.has(name); i++) name = `tresor/${safeName(t.titel)} (${i})`;
      used.add(name);
      files.push({ name: `${name}.${EXT[t.mime_type] ?? "bin"}`, data });
    } catch { /* Datei fehlt: Metadaten stehen in daten.json */ }
  }
  const daten = { exportiertAm: now.toISOString(), konto: user, ...tables, begleitung, kuemmern, haushalte };
  const liesmich = [
    "Dein Unnoise-Export",
    "",
    `Erstellt am ${now.toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}.`,
    "",
    "daten.json  Alles, was Unnoise über dich gespeichert hat, maschinenlesbar (JSON).",
    "dokumente/  Deine Briefe, Fotos und PDFs, entschlüsselt.",
    "tresor/     Die Dateien aus deinem Dokumenten-Tresor, entschlüsselt.",
    "",
    "Nicht enthalten sind Geheimnisse: Passwort, 2FA-Schlüssel, Zugangsdaten zu Postfächern und Banken, Kalender- und Push-Schlüssel.",
  ].join("\n");
  return zip([{ name: "LIESMICH.txt", data: Buffer.from(liesmich) }, { name: "daten.json", data: Buffer.from(JSON.stringify(daten, null, 2)) }, ...files], now);
}
