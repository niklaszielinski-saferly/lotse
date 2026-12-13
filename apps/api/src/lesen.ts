import fs from "node:fs";
import path from "node:path";
import type pg from "pg";
import { asUser } from "./db.js";
import { decryptFile } from "./security.js";
import type { AiProvider, DocReading, ReadInput } from "./ai.js";
import { takeAi } from "./budget.js";
import { mitKiKontext } from "./ki-kosten.js";
import { freieBriefe, freiLesenSql, pearlWachSql } from "./plan.js";
import { notifyLetter, type PushSender } from "./push.js";
import { adressePruefen, findeAntwortAdresse, findeBezug, zahlungAus } from "./handeln.js";

const MAX_ATTEMPTS = 3;
const READABLE = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

/** Lädt und entschlüsselt eine Datei für die KI. null, wenn das Format nicht lesbar ist oder die Datei fehlt. */
export function loadFile(filesDir: string, userId: string, storageKey: string, mime: string): ReadInput["file"] {
  if (!READABLE.has(mime)) return null;
  try {
    return { mime: mime as NonNullable<ReadInput["file"]>["mime"], data: decryptFile(fs.readFileSync(path.join(filesDir, storageKey)), userId) };
  } catch {
    return null;
  }
}

/** imLimit: über dem Tageslimit, wartet bis morgen. Das ist kein Fehler und zählt keinen Versuch. */
/**
 * Alte Post (z. B. beim ersten Mail-Import) wird still abgelegt: Pearl meldet sich nur zu dem, was heute noch zählt.
 * FRISCH_TAGE: nur so junge Post löst eine Mitteilung aus. ALT_TAGE: ab diesem Alter entstehen nur noch Aufgaben mit Frist ab heute.
 */
export const FRISCH_TAGE = 3;
export const ALT_TAGE = 14;
const TAG_MS = 86_400_000;

/** Alter eines Dokuments in Tagen, gemessen am Eingang (Mail-Datum, Upload). */
export function alterInTagen(empfangen: Date, now: Date): number {
  return Math.max(0, (now.getTime() - empfangen.getTime()) / TAG_MS);
}

/** Bei alter Post zählen nur Aufgaben, deren Frist heute oder später ist. Der Rest steht weiter in der Zusammenfassung. */
export function nochRelevant<T extends { due: string | null }>(tasks: T[], empfangen: Date, now: Date): T[] {
  if (alterInTagen(empfangen, now) < ALT_TAGE) return tasks;
  const heute = berlinTag(now);
  return tasks.filter((t) => !!t.due && t.due >= heute);
}

/**
 * Grund fürs Durchsehen bei alter Post: dringend eingestuft, aber ohne offene Frist (alt_dringend),
 * oder eine Aufgabe ohne Frist (alt_ohne_frist). Abgelaufene Fristen sind eindeutig vorbei und brauchen keinen Grund.
 */
export function pruefGrund(r: Pick<DocReading, "urgency" | "tasks">, offen: unknown[], alt: boolean, werbung: boolean): string | null {
  if (!alt || werbung || offen.length) return null;
  if (r.urgency === "rot") return "alt_dringend";
  if (r.tasks.some((t) => !t.due)) return "alt_ohne_frist";
  return null;
}

function berlinTag(now: Date): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(now);
}

export interface ReadResult { gelesen: number; fehler: number; imLimit: number }

/**
 * Liest wartende Dokumente aller Nutzer, bei denen Pearl wach ist. Ohne KI-Schlüssel oder im Free-Tarif warten die Dokumente weiter.
 * Läuft pro Nutzer mit dessen Rechten (RLS), die KI sieht immer nur ein Dokument eines Nutzers.
 */
export async function readPending(
  pool: pg.Pool, ai: AiProvider, filesDir: string,
  opts: { perUser?: number; log?: (m: string) => void; now?: Date; push?: PushSender } = {},
): Promise<ReadResult> {
  const result: ReadResult = { gelesen: 0, fehler: 0, imLimit: 0 };
  if (ai.name === "platzhalter") return result;
  const log = opts.log ?? (() => {});
  const users = (await pool.query(`SELECT id, display_name, ${pearlWachSql()} AS wach FROM users WHERE ${pearlWachSql()} OR ${freiLesenSql()}`)).rows;
  for (const u of users) {
    // Free: nur so viele, wie diesen Monat noch frei sind
    let max = opts.perUser ?? 10;
    if (!u.wach) {
      const f = await freieBriefe(pool, u.id, opts.now);
      if (!f || f.rest <= 0) continue;
      max = Math.min(max, f.rest);
    }
    const docs = await asUser(pool, u.id, async (c) =>
      (await c.query(
        `SELECT d.id, d.title, d.storage_key, d.mime_type, d.text_content, d.received_at, d.original_name, d.read_attempts
           FROM documents d WHERE d.status = 'wartet_auf_ki' ORDER BY d.received_at DESC LIMIT $1`, [max],
      )).rows,
    );
    for (const d of docs) {
      // Eigener Zählkontext je Brief: Tokens landen bei genau dieser Person, auch im Hintergrund
      const r = await mitKiKontext(() => readOne(pool, ai, filesDir, u, d, opts.now ?? new Date(), log, opts.push));
      if (r === "limit") { result.imLimit++; break; } // Tageslimit erreicht: Rest dieser Person wartet bis morgen
      if (r === "gelesen") result.gelesen++; else result.fehler++;
    }
  }
  if (result.gelesen || result.fehler) log(`Post gelesen: ${result.gelesen}, Fehler: ${result.fehler}`);
  if (result.imLimit) log(`Post wartet: Tageslimit fürs Lesen erreicht bei ${result.imLimit} Person(en), weiter ab morgen`);
  return result;
}

async function fail(pool: pg.Pool, userId: string, docId: string, attempts: number, msg: string, final = false) {
  const give = final || attempts + 1 >= MAX_ATTEMPTS;
  await asUser(pool, userId, (c) =>
    c.query("UPDATE documents SET read_attempts = read_attempts + 1, read_error = $2, status = CASE WHEN $3 THEN 'fehler' ELSE status END WHERE id = $1",
      [docId, msg.slice(0, 300), give]),
  );
}

async function readOne(
  pool: pg.Pool, ai: AiProvider, filesDir: string,
  u: { id: string; display_name: string | null }, d: any, now: Date, log: (m: string) => void, push?: PushSender,
): Promise<"gelesen" | "fehler" | "limit"> {
  let file: ReadInput["file"] = null;
  if (d.storage_key) {
    if (!READABLE.has(d.mime_type)) {
      await fail(pool, u.id, d.id, d.read_attempts, "Dieses Format kann ich noch nicht lesen. Ein Foto als JPG oder ein PDF klappt.", true);
      return "fehler";
    }
    file = loadFile(filesDir, u.id, d.storage_key, d.mime_type);
    if (!file) {
      await fail(pool, u.id, d.id, d.read_attempts, "Die Datei ließ sich nicht öffnen.", true);
      return "fehler";
    }
  } else if (!d.text_content?.trim()) {
    await fail(pool, u.id, d.id, d.read_attempts, "Das Dokument ist leer.", true);
    return "fehler";
  }

  // Kostenbremse: über dem Tageslimit wartet das Dokument einfach bis morgen
  if (!(await takeAi(pool, u.id, "lesen", now))) return "limit";

  const known = await asUser(pool, u.id, async (c) => ({
    areas: (await c.query("SELECT name FROM life_areas WHERE state IN ('aktiv','vorgeschlagen') ORDER BY name")).rows.map((r) => r.name as string),
    actors: (await c.query("SELECT name FROM actors ORDER BY created_at DESC LIMIT 60")).rows.map((r) => r.name as string),
  }));

  let reading: DocReading | null;
  try {
    reading = await ai.read({
      today: now.toISOString().slice(0, 10),
      displayName: u.display_name,
      title: d.title,
      from: d.original_name && !d.storage_key ? d.original_name : null,
      receivedAt: new Date(d.received_at).toISOString().slice(0, 10),
      file,
      text: file ? null : d.text_content,
      areas: known.areas,
      actors: known.actors,
    });
  } catch (err) {
    log(`Dokument ${d.id}: ${(err as Error).message}`);
    await fail(pool, u.id, d.id, d.read_attempts, "Beim Lesen ist etwas schiefgelaufen. Ich versuche es nochmal.");
    return "fehler";
  }
  if (!reading) return "fehler";
  const empfangen = new Date(d.received_at);
  const saved = await saveReading(pool, u.id, d.id, reading, { empfangen, now });
  // Nachgelesene alte Post meldet sich nicht, sie liegt still im Archiv und ist durchsuchbar
  if (push && !saved.werbung && alterInTagen(empfangen, now) < FRISCH_TAGE) {
    await notifyLetter(pool, push, u.id, { id: d.id, title: reading.title, from: reading.sender?.name ?? null, urgency: reading.urgency }, saved.tasks, now)
      .then((gesendet) => { if (gesendet) log(`Mitteilung zu neuer Post gesendet, Eingang vor ${Math.floor(alterInTagen(empfangen, now))} Tagen`); })
      .catch((err) => log(`Mitteilung zu ${d.id}: ${(err as Error).message}`));
  }
  return "gelesen";
}

/** Speichert, was gelesen wurde: Titel, Erklärung, Absender, Bereich und die Aufgaben daraus. Exportiert für Tests. */
export async function saveReading(
  pool: pg.Pool, userId: string, docId: string, r: DocReading,
  opts: { empfangen?: Date; now?: Date } = {},
): Promise<{ werbung: boolean; tasks: { title: string; due: string | null }[] }> {
  return asUser(pool, userId, async (c) => {
    let areaId: string | null = null;
    if (r.area) {
      areaId = (await c.query("SELECT id FROM life_areas WHERE lower(name) = lower($1) LIMIT 1", [r.area])).rows[0]?.id ?? null;
      if (!areaId) areaId = (await c.query("INSERT INTO life_areas (user_id, name, created_by) VALUES ($1, $2, 'jarvis') RETURNING id", [userId, r.area])).rows[0].id;
    }
    let senderId: string | null = null;
    if (r.sender) {
      senderId = (await c.query("SELECT id FROM actors WHERE lower(name) = lower($1) LIMIT 1", [r.sender.name])).rows[0]?.id ?? null;
      if (!senderId) {
        senderId = (await c.query("INSERT INTO actors (user_id, kind, name, life_area_id) VALUES ($1, $2, $3, $4) RETURNING id",
          [userId, r.sender.kind, r.sender.name, areaId])).rows[0].id;
      }
    }
    // Hat der Nutzer den Absender ausdrücklich als Post markiert, bleibt es Post
    const rule = (await c.query(
      `SELECT r.verdict FROM documents d JOIN sender_rules r
          ON r.sender_address = d.sender_address OR (r.sender_address LIKE '@%' AND d.sender_address LIKE '%' || r.sender_address)
        WHERE d.id = $1 ORDER BY (r.sender_address = d.sender_address) DESC LIMIT 1`, [docId],
    )).rows[0]?.verdict;
    // Wer die Mail beim Durchsehen behalten hat, dem sortiert Pearl sie nicht nachträglich aus
    const behalten = (await c.query("SELECT wisch FROM documents WHERE id = $1", [docId])).rows[0]?.wisch === "behalten";
    const werbung = r.werbung && r.tasks.length === 0 && rule !== "post" && !behalten;
    // Alte Post: abgelaufene oder fristlose Aufgaben entstehen nicht mehr, und ohne offene Aufgabe ist sie nicht dringend
    const now = opts.now ?? new Date();
    const tasks = opts.empfangen ? nochRelevant(r.tasks, opts.empfangen, now) : r.tasks;
    const alt = !!opts.empfangen && alterInTagen(opts.empfangen, now) >= ALT_TAGE;
    const urgency = alt && !tasks.length ? "gruen" : r.urgency;
    // Was Pearl bei alter Post nicht sicher einordnen kann, legt sie mit Grund in den Stapel zum Durchsehen, statt sich zu melden
    const pruefenGrund = pruefGrund(r, tasks, alt, werbung);
    // Für Handlungen aus der App: Bezug und Antwortadresse aus dem Gelesenen, sonst aus dem Text (ohne KI)
    const roh = (await c.query("SELECT text_content FROM documents WHERE id = $1", [docId])).rows[0]?.text_content as string | null;
    const bezug = r.bezug || findeBezug(roh);
    const antwortAn = adressePruefen(r.antwortAn) ?? adressePruefen(findeAntwortAdresse(roh));
    await c.query(
      `UPDATE documents SET title = $2, summary = $3, urgency = $4, life_area_id = $5, sender_id = $6, status = 'verarbeitet',
              read_at = now(), read_error = NULL, embedding = NULL, embedding_modell = NULL, category = CASE WHEN $7 THEN 'newsletter' ELSE COALESCE(category, 'post') END,
              pruefen_grund = $8, bezug = $9, antwort_an = $10
        WHERE id = $1`,
      [docId, r.title, r.summary, urgency, areaId, senderId, werbung, pruefenGrund, bezug, antwortAn],
    );
    const added: { title: string; due: string | null }[] = [];
    for (const t of werbung ? [] : tasks) {
      const dup = await c.query("SELECT 1 FROM obligations WHERE source_document_id = $1 AND lower(title) = lower($2)", [docId, t.title]);
      if (dup.rowCount) continue;
      await c.query(
        `INSERT INTO obligations (user_id, kind, title, due_at, amount_cents, counterparty, source_document_id, source_excerpt, life_area_id, zahlung)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [userId, t.kind, t.title, t.due, t.amountCents, senderId, docId, t.excerpt || null, areaId,
          t.kind === "zahlung" ? zahlungAus(t.zahlung ?? null, null, { empfaenger: r.sender?.name, zweck: bezug }) : null],
      );
      added.push({ title: t.title, due: t.due });
    }
    await c.query("INSERT INTO action_log (user_id, action_kind, detail, result) VALUES ($1, 'dokument_gelesen', $2, 'ok')",
      [userId, { id: docId, title: r.title, aufgaben: added.length }]);
    return { werbung, tasks: added };
  });
}

/** Sorgt dafür, dass nie zwei Leseläufe gleichzeitig laufen. kick() startet einen Lauf, wenn gerade keiner läuft. */
export class Leser {
  private running = false;
  private again = false;
  constructor(private pool: pg.Pool, private ai: AiProvider, private filesDir: string, private log: (m: string) => void = () => {}, private push?: PushSender) {}
  kick(): Promise<void> {
    if (this.running) { this.again = true; return Promise.resolve(); }
    this.running = true;
    return (async () => {
      try {
        do {
          this.again = false;
          await readPending(this.pool, this.ai, this.filesDir, { log: this.log, push: this.push });
        } while (this.again);
      } catch (err) {
        this.log(`Leselauf: ${(err as Error).message}`);
      } finally {
        this.running = false;
      }
    })();
  }
}
