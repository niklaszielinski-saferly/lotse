/**
 * Routinen aus dem Gespräch: „Erinnere mich jeden Monatsanfang an die Miete“ wird ein wiederkehrender Auftrag.
 *
 * - Anlegen nur über Pearls Werkzeug routine_anlegen, wenn die Person ausdrücklich etwas Wiederkehrendes möchte.
 * - Zur Zeit schreibt Pearl den Satz, den sie beim Anlegen formuliert hat, ins Gespräch und schickt eine Mitteilung.
 *   Beim Auslösen läuft keine KI, und nichts geht nach außen.
 * - Alle Zeiten gelten in Berlin. Monatlich am 31. heißt in kürzeren Monaten: am letzten Tag.
 * - Sichtbar und pausierbar auf „Deine Routinen“, auf der Pearl-Seite unter „Pearl behält im Blick“.
 */
import type pg from "pg";
import { asUser } from "./db.js";
import { sendToUser, type PushSender } from "./push.js";

export type Rhythmus = "taeglich" | "woechentlich" | "monatlich";
export interface RoutineRegel { rhythmus: Rhythmus; tag: number | null; uhrzeit: string }

export const MAX_ROUTINEN = 20;
/** Liegt ein Auslösen länger zurück (Server war aus), wird es nicht nachgeholt, sondern still übersprungen. */
export const NACHHOLEN_STUNDEN = 6;
const TZ = "Europe/Berlin";
export const WOCHENTAGE = ["montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag", "sonntag"] as const;

/** Teile einer Zeit in Berlin. */
function teile(d: Date): { y: number; m: number; t: number; h: number; min: number; wt: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", weekday: "short", hourCycle: "h23" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  const wt = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday) + 1;
  return { y: Number(p.year), m: Number(p.month), t: Number(p.day), h: Number(p.hour), min: Number(p.minute), wt };
}

/** Berliner Ortszeit als Date (UTC). Sommer- und Winterzeit über den Versatz zu genau dieser Zeit. */
export function berlinZeit(y: number, m: number, t: number, h: number, min: number): Date {
  const roh = Date.UTC(y, m - 1, t, h, min);
  let d = new Date(roh);
  for (let i = 0; i < 2; i++) {
    const x = teile(d);
    const versatz = Date.UTC(x.y, x.m - 1, x.t, x.h, x.min) - d.getTime();
    d = new Date(roh - versatz);
  }
  return d;
}

const tageImMonat = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Der nächste Zeitpunkt strikt nach `nach`. */
export function naechsterZeitpunkt(r: RoutineRegel, nach: Date): Date {
  const [h, min] = r.uhrzeit.split(":").map(Number);
  const jetzt = teile(nach);
  for (let i = 0; i < 400; i++) {
    // Kalendertag i Tage nach heute (Berlin), Mittag als Anker gegen Zeitumstellungen
    const tag = new Date(Date.UTC(jetzt.y, jetzt.m - 1, jetzt.t + i, 12));
    const y = tag.getUTCFullYear(), m = tag.getUTCMonth() + 1, t = tag.getUTCDate();
    const wt = ((tag.getUTCDay() + 6) % 7) + 1;
    const passt = r.rhythmus === "taeglich"
      || (r.rhythmus === "woechentlich" && wt === r.tag)
      || (r.rhythmus === "monatlich" && t === Math.min(r.tag ?? 1, tageImMonat(y, m)));
    if (!passt) continue;
    const kandidat = berlinZeit(y, m, t, h, min);
    if (kandidat.getTime() > nach.getTime()) return kandidat;
  }
  throw new Error("Kein nächster Zeitpunkt gefunden");
}

/** Wie die Regel klingt: „jeden Tag um 8:00“, „jeden Montag um 9:00“, „jeden Monat am 1. um 9:00“. */
export function regelText(r: RoutineRegel): string {
  const uhr = `um ${r.uhrzeit.replace(/^0/, "")} Uhr`;
  if (r.rhythmus === "taeglich") return `Jeden Tag ${uhr}`;
  if (r.rhythmus === "woechentlich") { const n = WOCHENTAGE[(r.tag ?? 1) - 1]; return `Jeden ${n.charAt(0).toUpperCase()}${n.slice(1)} ${uhr}`; }
  return `Jeden Monat am ${r.tag === 31 ? "letzten Tag" : `${r.tag}.`} ${uhr}`;
}

/** Prüft, was Pearl übergibt. Gibt die Regel zurück oder einen Satz, was fehlt. */
export function leseRegel(i: Record<string, unknown>): RoutineRegel | string {
  const rhythmus = String(i.rhythmus ?? "");
  if (!["taeglich", "woechentlich", "monatlich"].includes(rhythmus)) return "rhythmus muss taeglich, woechentlich oder monatlich sein. Für etwas Einmaliges nimm termin_vorschlagen.";
  const uhr = String(i.uhrzeit ?? "").trim() || "09:00";
  const m = /^(\d{1,2}):(\d{2})$/.exec(uhr);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return "uhrzeit bitte als HH:MM, z. B. 09:00.";
  const uhrzeit = `${m[1].padStart(2, "0")}:${m[2]}`;
  const roh = String(i.tag ?? "").trim().toLowerCase();
  if (rhythmus === "taeglich") return { rhythmus, tag: null, uhrzeit };
  if (rhythmus === "woechentlich") {
    const n = WOCHENTAGE.indexOf(roh as typeof WOCHENTAGE[number]) + 1;
    return n ? { rhythmus, tag: n, uhrzeit } : "tag bitte als Wochentag, z. B. montag.";
  }
  const t = roh === "letzter" ? 31 : Number(roh.replace(/\.$/, ""));
  return Number.isInteger(t) && t >= 1 && t <= 31 ? { rhythmus: "monatlich", tag: t, uhrzeit } : "tag bitte als Tag im Monat (1 bis 31) oder letzter.";
}

/** Legt eine Routine an. c läuft als diese Person (asUser). */
export async function routineAnlegen(c: pg.PoolClient, userId: string, o: { titel: string; nachricht: string; regel: RoutineRegel; quelleChatId?: number | null }, jetzt = new Date()) {
  const n = Number((await c.query("SELECT count(*) FROM routinen WHERE aktiv")).rows[0].count);
  if (n >= MAX_ROUTINEN) return { fehler: `Es gibt schon ${MAX_ROUTINEN} Routinen. Leg keine neue an und sag der Person, dass sie unter Deine Routinen erst eine löschen kann.` } as const;
  const doppelt = (await c.query("SELECT id FROM routinen WHERE aktiv AND lower(titel) = lower($1) AND rhythmus = $2 AND tag IS NOT DISTINCT FROM $3", [o.titel, o.regel.rhythmus, o.regel.tag])).rows[0];
  if (doppelt) return { fehler: "Genau diese Routine gibt es schon. Sag der Person, dass sie schon läuft." } as const;
  const naechste = naechsterZeitpunkt(o.regel, jetzt);
  const r = (await c.query(
    `INSERT INTO routinen (user_id, titel, nachricht, rhythmus, tag, uhrzeit, naechste_am, quelle_chat_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [userId, o.titel, o.nachricht, o.regel.rhythmus, o.regel.tag, o.regel.uhrzeit, naechste, o.quelleChatId ?? null])).rows[0];
  await c.query("INSERT INTO action_log (user_id, action_kind, detail, result) VALUES ($1, 'routine_angelegt', $2, 'ok')", [userId, { titel: o.titel, regel: regelText(o.regel) }]);
  return { id: r.id as string, naechste };
}

export interface RoutineZeile { id: string; titel: string; nachricht: string; rhythmus: Rhythmus; tag: number | null; uhrzeit: string; naechste_am: Date; letzte_am: Date | null; aktiv: boolean }
export const uhr = (t: string | null) => (t ?? "09:00").slice(0, 5);

/**
 * Takt: löst fällige Routinen aus. Jede Zeile wird gesperrt (SKIP LOCKED), weitergestellt und erst dann gemeldet:
 * lieber einmal verpassen als doppelt schreiben. Zu alte Zeitpunkte werden ohne Meldung übersprungen.
 */
export async function routinenAusloesen(server: pg.Pool, push: PushSender | null, jetzt = new Date(), log: (m: string) => void = () => {}): Promise<number> {
  const c = await server.connect();
  const faellig: { user_id: string; titel: string; nachricht: string; melden: boolean }[] = [];
  try {
    await c.query("BEGIN");
    const rows = (await c.query(
      "SELECT id, user_id, titel, nachricht, rhythmus, tag, uhrzeit::text AS uhrzeit, naechste_am FROM routinen WHERE aktiv AND naechste_am <= $1 ORDER BY naechste_am LIMIT 200 FOR UPDATE SKIP LOCKED", [jetzt])).rows;
    for (const r of rows) {
      const regel = { rhythmus: r.rhythmus, tag: r.tag, uhrzeit: uhr(r.uhrzeit) } as RoutineRegel;
      const melden = jetzt.getTime() - new Date(r.naechste_am).getTime() <= NACHHOLEN_STUNDEN * 3_600_000;
      await c.query("UPDATE routinen SET naechste_am = $2, letzte_am = CASE WHEN $3 THEN $4::timestamptz ELSE letzte_am END WHERE id = $1",
        [r.id, naechsterZeitpunkt(regel, jetzt), melden, jetzt]);
      faellig.push({ user_id: r.user_id, titel: r.titel, nachricht: r.nachricht, melden });
    }
    await c.query("COMMIT");
  } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }

  let n = 0;
  for (const f of faellig.filter((x) => x.melden)) {
    await asUser(server, f.user_id, (c2) => c2.query("INSERT INTO chat_messages (user_id, role, content) VALUES ($1, 'assistant', $2)", [f.user_id, f.nachricht]));
    if (push) await sendToUser(server, f.user_id, { title: f.titel, body: f.nachricht, url: "/#gespraech", tag: `routine-${f.titel}` }, push).catch(() => 0);
    n++;
  }
  if (n) log(`Routinen: ${n} ausgelöst`);
  return n;
}
