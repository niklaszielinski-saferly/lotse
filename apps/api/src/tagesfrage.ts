import type pg from "pg";
import { asUser } from "./db.js";
import { berlin, sendToUser, type PushSender } from "./push.js";

/**
 * „Gibt's was Neues?“: einmal am Tag eine ruhige, freiwillige Frage. Pearl erfährt so auch, was außerhalb von
 * Mails und Post passiert, und die Person hat nebenbei ein Tagebuch, das sie nachlesen kann.
 * Keine Serien, kein Zählen von Tagen, kein Erinnerungsdruck: wer nicht antwortet, verpasst nichts.
 * Einstellungen in users.preferences.tagesfrage, Einträge in der Tabelle tagebuch.
 */
export type Rhythmus = "taeglich" | "werktags" | "sonntags";
export type Zeit = "abends" | "morgens";
export interface Einstellung {
  an: boolean;
  rhythmus: Rhythmus;
  /** Wann die Frage erscheint: abends (Standard, ab 17 Uhr) oder morgens (5 bis 13 Uhr), Berliner Zeit */
  zeit: Zeit;
  /** Kurze Mitteilung zur Zeit (abends 20 Uhr, morgens 8 Uhr). Standard aus, nur wer es will. */
  mitteilung: boolean;
}
export const RHYTHMEN: Record<Rhythmus, string> = { taeglich: "Jeden Tag", werktags: "Montag bis Freitag", sonntags: "Einmal die Woche, sonntags" };
export const ZEITEN: Record<Zeit, { label: string; von: number; bis: number; mitteilung: number }> = {
  abends: { label: "Abends", von: 17, bis: 24, mitteilung: 20 },
  morgens: { label: "Morgens", von: 5, bis: 13, mitteilung: 8 },
};
export const STANDARD: Einstellung = { an: true, rhythmus: "taeglich", zeit: "abends", mitteilung: false };

/** Liest die Einstellung robust aus den preferences, Unbekanntes fällt auf den Standard zurück. */
export function einstellung(prefs: unknown): Einstellung {
  const t = ((prefs as Record<string, unknown> | null)?.tagesfrage ?? {}) as Record<string, unknown>;
  return {
    an: t.an !== false,
    rhythmus: typeof t.rhythmus === "string" && t.rhythmus in RHYTHMEN ? (t.rhythmus as Rhythmus) : STANDARD.rhythmus,
    zeit: typeof t.zeit === "string" && t.zeit in ZEITEN ? (t.zeit as Zeit) : STANDARD.zeit,
    mitteilung: t.mitteilung === true,
  };
}

/** Prüft eine Änderung aus den Einstellungen. Gibt nur bekannte Felder zurück. */
export function pruefeAenderung(body: unknown): Partial<Einstellung> {
  const b = (body ?? {}) as Record<string, unknown>;
  const out: Partial<Einstellung> = {};
  if (typeof b.an === "boolean") out.an = b.an;
  if (typeof b.rhythmus === "string" && b.rhythmus in RHYTHMEN) out.rhythmus = b.rhythmus as Rhythmus;
  if (typeof b.zeit === "string" && b.zeit in ZEITEN) out.zeit = b.zeit as Zeit;
  if (typeof b.mitteilung === "boolean") out.mitteilung = b.mitteilung;
  return out;
}

/** Ist heute ein Tag für die Frage? day im Format YYYY-MM-DD (Berlin). */
export function istFrageTag(e: Einstellung, day: string): boolean {
  if (!e.an) return false;
  const wt = new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 = Sonntag
  if (e.rhythmus === "werktags") return wt >= 1 && wt <= 5;
  if (e.rhythmus === "sonntags") return wt === 0;
  return true;
}

/** Liegt die Stunde im gewählten Zeitfenster? Außerhalb erscheint keine Karte. */
export function imFenster(e: Einstellung, hour: number): boolean {
  const z = ZEITEN[e.zeit];
  return hour >= z.von && hour < z.bis;
}

/** Die Frage selbst, je nach Zeit und Rhythmus etwas anders, immer kurz. */
export function frage(e: Pick<Einstellung, "rhythmus" | "zeit">): { titel: string; text: string } {
  if (e.rhythmus === "sonntags") return { titel: "Gibt's was Neues?", text: "Fünf Minuten für deine Woche: was war, was kommt." };
  if (e.zeit === "morgens") return { titel: "Gibt's was Neues?", text: "Fünf Minuten für dich: was seit gestern war und was heute ansteht." };
  return { titel: "Gibt's was Neues?", text: "Fünf Minuten für dich: was heute war und was kommt." };
}

/** Für den Prompt: so geht Pearl mit einer Antwort auf die tägliche Frage um. Gleich für alle. */
export const TAGESFRAGE_ANWEISUNG = [
  "Diese Nachricht ist die Antwort auf deine tägliche Frage „Gibt's was Neues?“. Die Person erzählt, was in ihrem Leben passiert ist oder ansteht, oft auch abseits von Mails und Post.",
  "Antworte kurz und natürlich, in ein bis drei Sätzen. Kein Lob, keine Bewertung, keine Deutung von Gefühlen, keine Ratschläge, um die nicht gebeten wurde, keine Therapie-Sprache.",
  "Merke dir, was für später zählt (merken), mit privat wie sonst auch. Stimmungen und einmalige Kleinigkeiten merkst du dir nicht.",
  "Steht etwas Konkretes an, sortiere das Gespräch ein und notiere Aufgaben wie sonst. Termine mit Datum schlägst du mit dem Werkzeug vor, eingetragen wird erst nach einem Ja.",
  "Du darfst am Ende höchstens eine kurze Rückfrage stellen, und nur, wenn sie dir wirklich hilft, etwas richtig einzuordnen. Keine Rückfrage zu Gesundheit, Glaube, Politik oder Sexualität, außer die Person spricht selbst davon.",
  "Schreibt die Person nur, dass nichts los war, antworte mit einem kurzen, ruhigen Satz und frag nicht nach.",
].join(" ");

export interface FrageStand {
  dran: boolean;
  beantwortet: boolean;
  uebersprungen: boolean;
  titel: string;
  text: string;
  einstellung: Einstellung;
}

/** Stand für heute: soll die Karte erscheinen? Läuft als genau diese Person (RLS). */
export async function stand(c: pg.PoolClient, userId: string, now = new Date()): Promise<FrageStand> {
  const { day, hour } = berlin(now);
  const prefs = (await c.query("SELECT preferences FROM users WHERE id = $1", [userId])).rows[0]?.preferences ?? {};
  const e = einstellung(prefs);
  const beantwortet = !!(await c.query("SELECT 1 FROM tagebuch WHERE tag = $1 LIMIT 1", [day])).rowCount;
  const uebersprungen = prefs.tagesfrageUebersprungen === day;
  return { dran: istFrageTag(e, day) && imFenster(e, hour) && !beantwortet && !uebersprungen, beantwortet, uebersprungen, ...frage(e), einstellung: e };
}

/** Schreibt einen Eintrag ins Tagebuch. chatId verknüpft ihn mit dem Gespräch, wenn Pearl ihn gelesen hat. */
export async function eintragen(c: pg.PoolClient, userId: string, text: string, opts: { chatId?: number | null; mitKi?: boolean; now?: Date } = {}): Promise<{ id: string; tag: string }> {
  const { day } = berlin(opts.now ?? new Date());
  const r = (await c.query(
    "INSERT INTO tagebuch (user_id, tag, text, chat_id, mit_ki) VALUES ($1, $2, $3, $4, $5) RETURNING id, tag",
    [userId, day, text.slice(0, 4000), opts.chatId ?? null, !!opts.mitKi])).rows[0];
  return { id: r.id, tag: day };
}

/**
 * Mitteilung zur gewählten Uhrzeit, nur für wen sie ausdrücklich eingeschaltet hat und nur, wenn die Frage heute
 * noch offen ist. Höchstens einmal am Tag, nie im Ruhemodus.
 */
export async function frageRun(pool: pg.Pool, sender: PushSender, now = new Date(), log: (m: string) => void = () => {}): Promise<number> {
  const { day, hour } = berlin(now);
  const users = (await pool.query(
    `SELECT DISTINCT u.id, u.preferences FROM users u JOIN push_subscriptions p ON p.user_id = u.id
      WHERE (u.preferences->'tagesfrage'->>'mitteilung') = 'true'
        AND (u.preferences->'tagesfrage'->>'an') IS DISTINCT FROM 'false'
        AND (u.preferences->>'ruhemodus') IS DISTINCT FROM 'true'
        AND (u.preferences->>'tagesfrageGemeldet') IS DISTINCT FROM $1
        AND (u.preferences->>'tagesfrageUebersprungen') IS DISTINCT FROM $1
        AND NOT EXISTS (SELECT 1 FROM tagebuch t WHERE t.user_id = u.id AND t.tag = $1::date)`, [day],
  )).rows;
  let n = 0;
  for (const u of users) {
    const e = einstellung(u.preferences);
    const um = ZEITEN[e.zeit].mitteilung;
    if (!istFrageTag(e, day) || hour < um || hour > um + 1) continue; // verpasst: lieber gar nicht als spät
    const claimed = await pool.query(
      "UPDATE users SET preferences = preferences || jsonb_build_object('tagesfrageGemeldet', $2::text) WHERE id = $1 AND (preferences->>'tagesfrageGemeldet') IS DISTINCT FROM $2",
      [u.id, day]);
    if (!claimed.rowCount) continue;
    const f = frage(e);
    if (await sendToUser(pool, u.id, { title: f.titel, body: f.text, url: "/#tagebuch/schreiben", tag: "tagesfrage" }, sender)) n++;
  }
  if (n) log(`„Gibt's was Neues?“ an ${n} Nutzer`);
  return n;
}

/** Tagebuch zum Nachlesen: neueste zuerst, mit dem, was Pearl sich daraus gemerkt hat. */
export async function tagebuch(pool: pg.Pool, userId: string, limit = 120) {
  return asUser(pool, userId, async (c) => {
    const rows = (await c.query(
      `SELECT t.id, t.tag, t.text, t.mit_ki, t.created_at,
              COALESCE((SELECT json_agg(json_build_object('text', g.text, 'privat', g.privat) ORDER BY g.created_at)
                          FROM gedaechtnis g WHERE t.chat_id IS NOT NULL AND g.quelle_chat_id = t.chat_id AND g.ersetzt_am IS NULL), '[]') AS gemerkt
         FROM tagebuch t ORDER BY t.tag DESC, t.created_at DESC LIMIT $1`, [limit])).rows;
    return rows.map((r) => ({ id: r.id as string, tag: typeof r.tag === "string" ? r.tag : (r.tag as Date).toISOString().slice(0, 10), text: r.text as string, mitKi: !!r.mit_ki, am: r.created_at, gemerkt: r.gemerkt as { text: string; privat: boolean }[] }));
  });
}
