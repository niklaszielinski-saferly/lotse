import type pg from "pg";
import { asUser } from "./db.js";
import { DIMENSIONEN, MAX_ZEICHEN, MIN_NAEHE, vektor, type Einbetter } from "./einbetten.js";
import type { AiProvider, ChatContext } from "./ai.js";

/**
 * Gedächtnis nach dem Vorbild des Gehirns (nur von der Funktionsweise her):
 * - Gespräche sind Erlebnisse (Episoden): zusammenhängende Nachrichten, getrennt durch eine Pause.
 * - Festigen: Abgeschlossene Episoden werden einmal gelesen. Bleibendes wandert ins Gedächtnis (Doppeltes wird
 *   zusammengeführt, Veraltetes als „früher“ abgelegt), die Episode behält Thema und Essenz. Der Wortlaut bleibt gespeichert.
 * - Erinnern nach Bedeutung: Pearl holt die Erinnerungen, die zur Frage passen, statt nur die neuesten 80.
 * Alles hinter einem Schalter (ERINNERN=bedeutung oder preferences.erinnern = "bedeutung"). Ohne Schalter bleibt es wie bisher;
 * nur die Episoden werden schon gebildet (reine Zuordnung, keine KI).
 */

export const PAUSE_MINUTEN = 45;
/** Erst festigen, wenn eine Episode so lange ruht (sie könnte sonst noch weitergehen). */
export const RUHE_STUNDEN = 2;
export const GEDAECHTNIS_MAX = 80;
const kuerze = (t: string) => (t.length > MAX_ZEICHEN ? t.slice(0, MAX_ZEICHEN) : t);

export function erinnernNachBedeutung(prefs: Record<string, unknown> | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  if (prefs?.erinnern === "neueste") return false;
  return env.ERINNERN === "bedeutung" || prefs?.erinnern === "bedeutung";
}

/** Episode für eine neue Nachricht: die laufende, wenn die letzte Nachricht weniger als PAUSE_MINUTEN her ist, sonst eine neue. */
export async function episodeFuer(c: pg.PoolClient, userId: string, jetzt = new Date()): Promise<string> {
  const letzte = (await c.query(
    "SELECT m.episode_id, m.created_at FROM chat_messages m WHERE m.episode_id IS NOT NULL ORDER BY m.id DESC LIMIT 1")).rows[0];
  if (letzte && jetzt.getTime() - new Date(letzte.created_at).getTime() < PAUSE_MINUTEN * 60_000) {
    const r = await c.query("UPDATE episoden SET ende = $2 WHERE id = $1 AND gefestigt_am IS NULL RETURNING id", [letzte.episode_id, jetzt]);
    if (r.rowCount) return letzte.episode_id as string;
  }
  return (await c.query("INSERT INTO episoden (user_id, beginn, ende) VALUES ($1, $2, $2) RETURNING id", [userId, jetzt])).rows[0].id as string;
}

export interface Erinnerung { id: string; text: string; privat: boolean; created_at: Date }
export interface FruehereEpisode { am: string; thema: string; essenz: string }

/** Zusammenführen: passende zuerst gewählt, dann die neuesten, ohne Doppelte, höchstens max; Reihenfolge wie bisher (neueste zuerst). */
export function mische(passend: Erinnerung[], neueste: Erinnerung[], max = GEDAECHTNIS_MAX): Erinnerung[] {
  const da = new Map<string, Erinnerung>();
  for (const g of passend) if (da.size < Math.floor(max / 2)) da.set(g.id, g);
  for (const g of neueste) if (da.size < max && !da.has(g.id)) da.set(g.id, g);
  for (const g of passend) if (da.size < max && !da.has(g.id)) da.set(g.id, g);
  return [...da.values()].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

/**
 * Was Pearl für diese Frage wissen sollte: die passendsten Erinnerungen (nach Bedeutung) und die neuesten,
 * dazu bis zu drei frühere Gespräche, deren Essenz zur Frage passt. Ohne Einbetter oder bei Fehlern: wie bisher.
 */
export async function erinnern(c: pg.PoolClient, e: Einbetter | null | undefined, frage: string, aktuelleEpisode: string | null):
  Promise<{ gedaechtnis: Erinnerung[]; fruehere: FruehereEpisode[]; nachBedeutung: boolean }> {
  const neueste = (await c.query(
    `SELECT id, text, privat, created_at FROM gedaechtnis WHERE ersetzt_am IS NULL ORDER BY created_at DESC LIMIT ${GEDAECHTNIS_MAX}`)).rows as Erinnerung[];
  if (!e || frage.trim().length < 3) return { gedaechtnis: neueste, fruehere: [], nachBedeutung: false };
  let v: number[] | undefined;
  try { v = (await e.einbetten([kuerze(frage)], "suche"))[0]; } catch { v = undefined; }
  if (!v || v.length !== DIMENSIONEN) return { gedaechtnis: neueste, fruehere: [], nachBedeutung: false };
  const passend = (await c.query(
    `SELECT id, text, privat, created_at FROM gedaechtnis WHERE ersetzt_am IS NULL AND embedding IS NOT NULL AND embedding_modell = $2
      ORDER BY embedding <=> $1::vector LIMIT ${GEDAECHTNIS_MAX}`, [vektor(v), e.modell])).rows as Erinnerung[];
  const ep = (await c.query(
    `SELECT ende, thema, essenz, 1 - (embedding <=> $1::vector) AS naehe FROM episoden
      WHERE gefestigt_am IS NOT NULL AND essenz IS NOT NULL AND embedding IS NOT NULL AND embedding_modell = $2 AND id IS DISTINCT FROM $3
      ORDER BY embedding <=> $1::vector LIMIT 3`, [vektor(v), e.modell, aktuelleEpisode])).rows;
  return {
    gedaechtnis: mische(passend, neueste),
    fruehere: ep.filter((x) => Number(x.naehe) >= MIN_NAEHE - 0.07)
      .map((x) => ({ am: new Date(x.ende).toISOString().slice(0, 10), thema: String(x.thema ?? ""), essenz: String(x.essenz) })),
    nachBedeutung: true,
  };
}

/** Bedeutungs-Vektoren für neue Erinnerungen und gefestigte Episoden (Takt „einbetten“, ohne KI-Budget). */
export async function gedaechtnisEinbetten(server: pg.Pool, e: Einbetter, limit = 64): Promise<number> {
  let n = 0;
  const g = (await server.query(
    "SELECT id, text FROM gedaechtnis WHERE ersetzt_am IS NULL AND (embedding IS NULL OR embedding_modell IS DISTINCT FROM $2) ORDER BY created_at DESC LIMIT $1", [limit, e.modell])).rows;
  const ep = (await server.query(
    "SELECT id, coalesce(thema, '') || ': ' || essenz AS text FROM episoden WHERE essenz IS NOT NULL AND (embedding IS NULL OR embedding_modell IS DISTINCT FROM $2) ORDER BY ende DESC LIMIT $1", [Math.floor(limit / 2), e.modell])).rows;
  for (const [tabelle, rows] of [["gedaechtnis", g], ["episoden", ep]] as const) {
    if (!rows.length) continue;
    let vs: (number[] | null)[];
    try { vs = await e.einbetten(rows.map((r) => kuerze(String(r.text))), "dokument"); }
    catch { vs = []; for (const r of rows) vs.push(await e.einbetten([kuerze(String(r.text))], "dokument").then((x) => x[0] ?? null, () => null)); }
    for (let i = 0; i < rows.length; i++) {
      const v = vs[i]; if (!v || v.length !== DIMENSIONEN) continue;
      await server.query(`UPDATE ${tabelle} SET embedding = $2::vector, embedding_modell = $3 WHERE id = $1`, [rows[i].id, vektor(v), e.modell]);
      n++;
    }
  }
  return n;
}

/** Wer hat Episoden, die ruhen und noch nicht gefestigt sind (für den Takt). */
export async function zuFestigen(server: pg.Pool, jetzt = new Date()): Promise<string[]> {
  return (await server.query(
    "SELECT DISTINCT user_id FROM episoden WHERE gefestigt_am IS NULL AND ende < $1", [new Date(jetzt.getTime() - RUHE_STUNDEN * 3600_000)])).rows.map((r) => r.user_id as string);
}

/**
 * Festigt bis zu drei ruhende Episoden einer Person. Ein KI-Aufruf je Episode (eigenes Tageslimit „festigen“).
 * Nichts wird überschrieben: neue Erinnerungen kommen dazu, überholte bekommen ersetzt_am (wie im Gespräch).
 * Episoden ohne Antwort von Pearl oder ohne erlaubten KI-Aufruf werden ohne KI als gefestigt markiert bzw. warten.
 */
export async function festigeNutzer(pool: pg.Pool, ai: AiProvider, userId: string, darf: () => Promise<boolean>, jetzt = new Date()): Promise<number> {
  if (!ai.festige) return 0;
  const grenze = new Date(jetzt.getTime() - RUHE_STUNDEN * 3600_000);
  const eps = await asUser(pool, userId, async (c) => (await c.query(
    "SELECT id, beginn, ende FROM episoden WHERE gefestigt_am IS NULL AND ende < $1 ORDER BY ende LIMIT 3", [grenze])).rows);
  let n = 0;
  for (const ep of eps) {
    const { nachrichten, gedaechtnis } = await asUser(pool, userId, async (c) => ({
      nachrichten: (await c.query("SELECT role, content FROM chat_messages WHERE episode_id = $1 ORDER BY id LIMIT 60", [ep.id])).rows as { role: "user" | "assistant"; content: string }[],
      gedaechtnis: (await c.query(`SELECT id, text, privat, created_at FROM gedaechtnis WHERE ersetzt_am IS NULL ORDER BY created_at DESC LIMIT ${GEDAECHTNIS_MAX}`)).rows,
    }));
    const ged: NonNullable<ChatContext["gedaechtnis"]> = gedaechtnis.map((g, i) => ({ code: `G${i + 1}`, id: g.id, text: g.text, privat: !!g.privat, seit: new Date(g.created_at).toISOString().slice(0, 10) }));
    // Ein Gespräch ohne Worte der Person (z. B. nur ein Vorschlag von Pearl) hat nichts zu festigen
    if (!nachrichten.some((m) => m.role === "user" && m.content.trim().length > 2)) {
      await asUser(pool, userId, (c) => c.query("UPDATE episoden SET gefestigt_am = now() WHERE id = $1", [ep.id]));
      continue;
    }
    if (!(await darf())) break;
    const f = await ai.festige({ nachrichten, gedaechtnis: ged });
    if (!f) continue;
    await asUser(pool, userId, async (c) => {
      await c.query("UPDATE episoden SET thema = coalesce(thema, $2), essenz = $3, gefestigt_am = now(), embedding = NULL WHERE id = $1", [ep.id, f.thema.slice(0, 80) || null, f.essenz.slice(0, 600) || null]);
      for (const m of f.merken) {
        const id = (await c.query("INSERT INTO gedaechtnis (user_id, text, quelle, quelle_episode, privat) VALUES ($1, $2, 'festigen', $3, $4) RETURNING id",
          [userId, m.text, ep.id, m.privat])).rows[0].id;
        for (const alt of [m.ersetzt, ...(m.auch ?? [])].filter(Boolean)) await c.query("UPDATE gedaechtnis SET ersetzt_am = now(), ersetzt_durch = $2 WHERE id = $1 AND ersetzt_am IS NULL", [alt, id]);
      }
    });
    n++;
  }
  return n;
}
