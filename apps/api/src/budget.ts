import type pg from "pg";
import { asUser } from "./db.js";
import { freieBriefe, pearlWach } from "./plan.js";

export type AiKind = "gespraech" | "kennenlernen" | "lesen" | "entwurf";

/** Tageslimits pro Person. Über .env anpassbar, z. B. AI_LIMIT_GESPRAECH=80. */
const DEFAULTS: Record<AiKind, number> = { gespraech: 60, kennenlernen: 60, lesen: 80, entwurf: 20 };

export function limitFor(kind: AiKind): number {
  const v = Number(process.env[`AI_LIMIT_${kind.toUpperCase()}`]);
  return Number.isFinite(v) && v >= 0 ? v : DEFAULTS[kind];
}

function berlinDay(now: Date): string {
  return now.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
}

/**
 * Bucht einen KI-Aufruf. false = Tageslimit erreicht oder Pearl schläft (Free), dann bitte keine KI rufen.
 * Zählen und Prüfen passieren in einer Anweisung, damit parallele Anfragen das Limit nicht überholen.
 */
export async function takeAi(pool: pg.Pool, userId: string, kind: AiKind, now = new Date()): Promise<boolean> {
  const limit = limitFor(kind);
  if (limit === 0) return false;
  // Im Free-Tarif nur Briefe lesen, höchstens 5 im Monat. Sonst kein KI-Aufruf, auch wenn eine Stelle vergisst zu prüfen.
  if (!(await pearlWach(pool, userId))) {
    if (kind !== "lesen") return false;
    const f = await freieBriefe(pool, userId, now);
    if (!f || f.rest <= 0) return false;
  }
  const r = await asUser(pool, userId, (c) =>
    c.query(
      `INSERT INTO ai_usage (user_id, day, kind, calls) VALUES ($1, $2::date, $3, 1)
       ON CONFLICT (user_id, day, kind) DO UPDATE SET calls = ai_usage.calls + 1 WHERE ai_usage.calls < $4
       RETURNING calls`,
      [userId, berlinDay(now), kind, limit],
    ),
  );
  return (r.rowCount ?? 0) > 0;
}

export async function usageToday(pool: pg.Pool, userId: string, now = new Date()): Promise<Record<AiKind, { used: number; limit: number }>> {
  const rows = await asUser(pool, userId, async (c) =>
    (await c.query("SELECT kind, calls FROM ai_usage WHERE day = $1::date", [berlinDay(now)])).rows,
  );
  const out = {} as Record<AiKind, { used: number; limit: number }>;
  for (const k of Object.keys(DEFAULTS) as AiKind[]) {
    out[k] = { used: rows.find((r) => r.kind === k)?.calls ?? 0, limit: limitFor(k) };
  }
  return out;
}
