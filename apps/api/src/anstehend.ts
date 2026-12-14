/**
 * Anstehendes aus dem Gespräch: Erzählt die Person von etwas, das bald passiert (Prüfung, Vorstellungsgespräch,
 * Arzttermin, Date, Umzug), merkt Pearl es sich und fragt am Abend des Tages einmal von selbst nach, wie es war.
 * So wie eine Freundin. Ausgelöst ohne KI, nichts geht nach außen.
 */
import type pg from "pg";
import { asUser } from "./db.js";
import { sendToUser, type PushSender } from "./push.js";
import { berlinZeit } from "./routinen.js";

export interface Anstehend { was: string; am: string; frage: string; privat: boolean }

/** Wie weit voraus Pearl sich etwas merkt. Weiter weg ist eher ein Plan als ein Termin zum Nachfragen. */
export const VORAUS_TAGE = 30;
/** Um diese Uhrzeit (Berlin) am Tag des Ereignisses fragt Pearl nach. */
export const FRAGE_STUNDE = 19;
/** Was länger als so viele Stunden überfällig ist (Server lag still), wird übersprungen statt verspätet gefragt. */
const NACHHOLEN_STUNDEN = 18;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const plusTage = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Prüft, was Pearl in ihrer Antwort als anstehend erkannt hat. Höchstens zwei, nur von heute bis VORAUS_TAGE. */
export function leseAnstehend(raw: unknown, heute: string): Anstehend[] {
  if (!Array.isArray(raw)) return [];
  const out: Anstehend[] = [];
  for (const x of raw) {
    const was = typeof x?.was === "string" ? x.was.replace(/\s+/g, " ").trim() : "";
    const am = typeof x?.am === "string" ? x.am.trim() : "";
    const frage = typeof x?.frage === "string" ? x.frage.replace(/\s+/g, " ").trim() : "";
    if (was.length < 3 || was.length > 80 || !ISO.test(am) || Number.isNaN(Date.parse(am))) continue;
    if (am < heute || am > plusTage(heute, VORAUS_TAGE)) continue;
    if (frage.length < 5 || frage.length > 240 || !/\?$/.test(frage)) continue;
    if (out.some((o) => o.was.toLowerCase() === was.toLowerCase() && o.am === am)) continue;
    out.push({ was, am, frage, privat: x?.privat === true });
    if (out.length >= 2) break;
  }
  return out;
}

/** Wann Pearl nachfragt: am Tag selbst um FRAGE_STUNDE Uhr Berliner Zeit. */
export function fragezeit(am: string): Date {
  const [y, m, t] = am.split("-").map(Number);
  return berlinZeit(y, m, t, FRAGE_STUNDE, 0);
}

/** Speichert Anstehendes. Gibt es dieselbe Sache am selben Tag schon, bleibt es bei einer. */
export async function anstehendMerken(c: pg.PoolClient, userId: string, liste: Anstehend[], quelleChatId: number | null): Promise<number> {
  let n = 0;
  for (const a of liste) {
    const da = await c.query("SELECT 1 FROM anstehend WHERE am = $1 AND lower(was) = lower($2)", [a.am, a.was]);
    if (da.rowCount) continue;
    await c.query(
      "INSERT INTO anstehend (user_id, was, am, frage, privat, fragen_am, quelle_chat_id) VALUES ($1, $2, $3, $4, $5, $6, $7)",
      [userId, a.was, a.am, a.frage, a.privat, fragezeit(a.am), quelleChatId]);
    n++;
  }
  return n;
}

/** Für Pearls Kontext: was in den nächsten Tagen ansteht oder heute war und noch nicht erfragt ist. */
export async function anstehendFuerGespraech(c: pg.PoolClient, heute: string): Promise<{ was: string; am: string }[]> {
  return (await c.query(
    "SELECT was, to_char(am, 'YYYY-MM-DD') AS am FROM anstehend WHERE am >= $1::date - 1 AND NOT uebersprungen ORDER BY am LIMIT 8", [heute])).rows;
}

const woerter = (t: string) => t.toLowerCase().split(/[^a-zäöüß0-9]+/).filter((w) => w.length >= 5);

/**
 * Takt: fragt fällige Sachen nach. Jede Zeile wird gesperrt und erst markiert, dann gemeldet: lieber einmal verpassen
 * als doppelt fragen. Hat die Person seit dem Tag selbst davon erzählt, fragt Pearl nicht noch einmal.
 */
export async function anstehendNachfragen(server: pg.Pool, push: PushSender | null, jetzt = new Date(), log: (m: string) => void = () => {}): Promise<number> {
  const c = await server.connect();
  const faellig: { user_id: string; was: string; frage: string; privat: boolean; episode: string | null }[] = [];
  try {
    await c.query("BEGIN");
    const rows = (await c.query(
      `SELECT a.id, a.user_id, a.was, a.frage, a.privat, a.fragen_am, a.am,
              (SELECT q.episode_id FROM chat_messages q WHERE q.id = a.quelle_chat_id AND q.user_id = a.user_id) AS episode,
              (SELECT string_agg(m.content, ' ') FROM chat_messages m WHERE m.user_id = a.user_id AND m.role = 'user' AND m.created_at >= a.am::timestamptz) AS seitdem
         FROM anstehend a WHERE a.gefragt_am IS NULL AND NOT a.uebersprungen AND a.fragen_am <= $1
        ORDER BY a.fragen_am LIMIT 200 FOR UPDATE OF a SKIP LOCKED`, [jetzt])).rows;
    for (const r of rows) {
      const zuSpaet = jetzt.getTime() - new Date(r.fragen_am).getTime() > NACHHOLEN_STUNDEN * 3_600_000;
      const kern = woerter(r.was);
      const schonErzaehlt = !!r.seitdem && kern.some((w) => (r.seitdem as string).toLowerCase().includes(w));
      if (zuSpaet || schonErzaehlt) { await c.query("UPDATE anstehend SET uebersprungen = true WHERE id = $1", [r.id]); continue; }
      await c.query("UPDATE anstehend SET gefragt_am = $2 WHERE id = $1", [r.id, jetzt]);
      faellig.push({ user_id: r.user_id, was: r.was, frage: r.frage, privat: r.privat, episode: r.episode ?? null });
    }
    await c.query("COMMIT");
  } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }

  let n = 0;
  for (const f of faellig) {
    // Im selben Abschnitt wie das Gespräch, aus dem es stammt: So steht die Frage beim Öffnen offen da, mit dem Gespräch davor
    await asUser(server, f.user_id, (c2) => c2.query("INSERT INTO chat_messages (user_id, role, content, episode_id) VALUES ($1, 'assistant', $2, $3)", [f.user_id, f.frage, f.episode]));
    if (push) await sendToUser(server, f.user_id, { title: "Pearl", body: f.privat ? "Ich hab an dich gedacht." : f.frage, url: "/#gespraech", tag: `anstehend-${f.was}` }, push).catch(() => 0);
    n++;
  }
  if (n) log(`Anstehendes: ${n} nachgefragt`);
  return n;
}
