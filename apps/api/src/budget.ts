import type pg from "pg";
import { asUser } from "./db.js";
import { freieBriefe, freieGespraeche, gibFreienBriefZurueck, gibFreiesGespraechZurueck, nimmFreienBrief, nimmFreiesGespraech, pearlWach } from "./plan.js";
import { budgets, kostenMikroEur, merkeBuchung } from "./ki-kosten.js";

/** festigen: Gespräche im Hintergrund ordnen (eigenes Limit, damit es nie das Budget fürs Gespräch frisst). */
/** tagesfrage: die Antwort auf „Gibt's was Neues?“, eine am Tag, frisst weder Tages- noch Kennenlern-Gespräche. */
export type AiKind = "gespraech" | "kennenlernen" | "lesen" | "entwurf" | "aufraeumen" | "festigen" | "tagesfrage";

/** Tageslimits pro Person. Über .env anpassbar, z. B. AI_LIMIT_GESPRAECH=80. */
/** aufraeumen: ein Durchlauf oder ein Anpassen des Plans ist je ein Aufruf. */
const DEFAULTS: Record<AiKind, number> = { gespraech: 60, kennenlernen: 60, lesen: 80, entwurf: 20, aufraeumen: 3, festigen: 12, tagesfrage: 1 };

/**
 * Sparmodus: Hat ein Konto im Monat mehr KI verbraucht als KI_BUDGET_KONTO_MONAT_EUR (0 oder leer = aus),
 * gelten bis Monatsende kleinere Tagesgrenzen (AI_SPAR_GESPRAECH usw.). Pearl hört nicht auf, sie antwortet sparsamer.
 */
const SPAR: Record<AiKind, number> = { gespraech: 5, kennenlernen: 10, lesen: 20, entwurf: 2, aufraeumen: 1, festigen: 2, tagesfrage: 1 };

export function sparLimitFor(kind: AiKind): number {
  const roh = process.env[`AI_SPAR_${kind.toUpperCase()}`]?.trim();
  const v = roh ? Number(roh) : NaN;
  return Number.isFinite(v) && v >= 0 ? v : SPAR[kind];
}

export function limitFor(kind: AiKind): number {
  const roh = process.env[`AI_LIMIT_${kind.toUpperCase()}`]?.trim();
  // Leer (z. B. aus Compose ohne Wert) heißt Standard, nicht 0
  const v = roh ? Number(roh) : NaN;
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
  const limit = await tagesLimit(pool, userId, kind, now);
  if (limit === 0) return false;
  // Im Free-Tarif nur Briefe lesen, höchstens 5 im Monat. Sonst kein KI-Aufruf, auch wenn eine Stelle vergisst zu prüfen.
  const frei = !(await pearlWach(pool, userId));
  // Dazu ein kleines Gesprächs-Kontingent im Monat, damit Pearl nicht verstummt
  const freiArt = !frei ? null : kind === "lesen" ? "brief" : kind === "gespraech" ? "gespraech" : null;
  if (frei) {
    if (!freiArt) return false;
    const f = freiArt === "brief" ? await freieBriefe(pool, userId, now) : await freieGespraeche(pool, userId, now);
    if (!f || f.rest <= 0) return false;
  }
  // Kennenlernen: feste Gesamtgrenzen je Art und ein Kostendeckel. Ist der Deckel erreicht, endet das Kennenlernen.
  const k = await kennenlernenStand(pool, userId);
  if (k.aktiv) {
    if (k.kostenVoll) { await beendeKennenlernen(pool, userId); return false; }
    if (k.genutzt[kind] >= k.grenzen[kind]) return false;
  }
  // Alte Testphase: höchstens PROBE_LESEN Dokumente insgesamt (Standard 300), der Rest wartet bis zur Buchung. Betreiber nie.
  else if (kind === "lesen" && (await altProbeLesenVoll(pool, userId))) return false;
  // Gesamtbudget über alle Personen (Tag, Monat, Free und Probe zusammen)
  if (!(await imBudget(pool, userId, now))) return false;
  const day = berlinDay(now);
  const r = await asUser(pool, userId, (c) =>
    c.query(
      `INSERT INTO ai_usage (user_id, day, kind, calls) VALUES ($1, $2::date, $3, 1)
       ON CONFLICT (user_id, day, kind) DO UPDATE SET calls = ai_usage.calls + 1 WHERE ai_usage.calls < $4
       RETURNING calls`,
      [userId, day, kind, limit],
    ),
  );
  let ok = (r.rowCount ?? 0) > 0;
  // Free: den Brief erst jetzt vom Monatskontingent nehmen. Ist es inzwischen leer, den Aufruf zurückgeben.
  if (ok && freiArt && !(await (freiArt === "brief" ? nimmFreienBrief : nimmFreiesGespraech)(pool, userId, now))) { await aiZurueck(pool, userId, kind, now); ok = false; }
  // Die Tokens dieses Aufrufs landen in derselben Zeile, sobald die KI geantwortet hat
  if (ok) merkeBuchung({
    verbuchen: async (v, modell) => {
      await asUser(pool, userId, (c) => c.query(
        `UPDATE ai_usage SET input_tokens = input_tokens + $4, output_tokens = output_tokens + $5,
                cache_read_tokens = cache_read_tokens + $6, cache_write_tokens = cache_write_tokens + $7, kosten_mikroeur = kosten_mikroeur + $8
          WHERE user_id = $1 AND day = $2::date AND kind = $3`,
        [userId, day, kind, v.input_tokens ?? 0, v.output_tokens ?? 0, v.cache_read_input_tokens ?? 0, v.cache_creation_input_tokens ?? 0, kostenMikroEur(v, modell)],
      ));
    },
  });
  return ok;
}

/** Ausgaben über alle Personen in Mikro-Euro: heute, diesen Monat, diesen Monat für Free und Probe (Berliner Zeit). */
/**
 * Gibt einen vorher mit takeAi gebuchten Aufruf zurück, wenn die KI gar nicht geantwortet hat (Drosselung, Netzfehler).
 * Sonst frisst eine Drosselung das Kontingent, ohne dass etwas gelesen wurde.
 */
export async function aiZurueck(pool: pg.Pool, userId: string, kind: AiKind, now = new Date()): Promise<void> {
  const day = berlinDay(now);
  if ((kind === "lesen" || kind === "gespraech") && !(await pearlWach(pool, userId))) {
    if (kind === "lesen") await gibFreienBriefZurueck(pool, userId, now); else await gibFreiesGespraechZurueck(pool, userId, now);
  }
  await asUser(pool, userId, (c) => c.query(
    "UPDATE ai_usage SET calls = calls - 1 WHERE user_id = $1 AND day = $2::date AND kind = $3 AND calls > 0", [userId, day, kind]));
}

export async function ausgaben(pool: pg.Pool, now = new Date()): Promise<{ tag: number; monat: number; free: number }> {
  const r = (await pool.query(
    `SELECT coalesce(sum(a.kosten_mikroeur) FILTER (WHERE a.day = $1::date), 0)::bigint AS tag,
            coalesce(sum(a.kosten_mikroeur), 0)::bigint AS monat,
            coalesce(sum(a.kosten_mikroeur) FILTER (WHERE u.plan = 'free' AND NOT u.is_admin), 0)::bigint AS free
       FROM ai_usage a JOIN users u ON u.id = a.user_id
      WHERE a.day >= date_trunc('month', $1::date)`, [berlinDay(now)])).rows[0];
  return { tag: Number(r.tag), monat: Number(r.monat), free: Number(r.free) };
}

/** false = ein Gesamtbudget ist aufgebraucht. Free und Probe haben zusätzlich ein eigenes, kleineres Budget. */
async function imBudget(pool: pg.Pool, userId: string, now: Date): Promise<boolean> {
  const b = budgets();
  const a = await ausgaben(pool, now);
  if (a.tag >= b.tag * 1e6 || a.monat >= b.monat * 1e6) return false;
  if (a.free < b.free * 1e6) return true;
  const u = (await pool.query("SELECT plan, is_admin FROM users WHERE id = $1", [userId])).rows[0];
  return !!u && (u.plan !== "free" || u.is_admin);
}

/**
 * Startschwung: In den ersten START_STUNDEN (Standard 48) nach der Anmeldung liest Pearl bis zu START_LESEN Dokumente am Tag
 * (Standard 200, damit von den 300 der Testphase etwas für neue Post bleibt), damit sie ein Leben in Stunden kennenlernt statt in einer Woche. Die Gesamtgrenze der Testphase bleibt.
 */
export function startLesen(): { stunden: number; grenze: number } {
  const zahl = (roh: string | undefined, std: number) => { const v = roh?.trim() ? Number(roh) : NaN; return Number.isFinite(v) && v >= 0 ? Math.floor(v) : std; };
  return { stunden: zahl(process.env.START_STUNDEN, 48), grenze: zahl(process.env.START_LESEN, 200) };
}
async function imStartschwung(pool: pg.Pool, userId: string, now: Date): Promise<boolean> {
  const { stunden } = startLesen();
  if (!stunden) return false;
  const r = (await pool.query("SELECT created_at FROM users WHERE id = $1", [userId])).rows[0];
  return !!r && now.getTime() - new Date(r.created_at).getTime() < stunden * 3600_000;
}
/** Tagesgrenze für eine Art, mit Sparmodus und Startschwung. */
export async function tagesLimit(pool: pg.Pool, userId: string, kind: AiKind, now = new Date()): Promise<number> {
  const spar = await imSparmodus(pool, userId, now);
  const basis = spar ? Math.min(limitFor(kind), sparLimitFor(kind)) : limitFor(kind);
  if (kind === "lesen" && !spar && basis > 0 && (await imStartschwung(pool, userId, now))) return Math.max(basis, startLesen().grenze);
  return basis;
}

/**
 * Kennenlernen (ersetzt seit 13.12.2026 die 14 Tage Testphase): Jedes neue Konto bekommt einmal KI, damit Pearl die Person
 * kennenlernt. Grenzen gelten insgesamt, nicht je Tag, und sind über .env anpassbar (KENNENLERNEN_LESEN usw.).
 * Rechnung auf Haiku 4.5: 100 Dokumente ≈ 45 ct, 10 Gespräche ≈ 18 ct, Fragen beim Ankommen ≈ 15 ct, Aufräumen ≈ 8 ct.
 * Der Kostendeckel (KENNENLERNEN_EUR, Standard 1 €) beendet das Kennenlernen in jedem Fall.
 */
// lesen 150: in echten Postfächern sind nach der Ablage ohne KI oft über 100 Mails wichtig, die sollen alle drankommen.
// Der Kostendeckel bleibt die harte Grenze.
const KENNENLERNEN: Record<AiKind, number> = { gespraech: 10, kennenlernen: 20, lesen: 150, entwurf: 2, aufraeumen: 2, festigen: 6, tagesfrage: 3 };
export function kennenlernenGrenze(kind: AiKind): number {
  const roh = process.env[`KENNENLERNEN_${kind.toUpperCase()}`]?.trim();
  const v = roh ? Number(roh) : NaN;
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : KENNENLERNEN[kind];
}
export function kennenlernenEur(): number {
  const roh = process.env.KENNENLERNEN_EUR?.trim();
  const v = roh ? Number(roh) : NaN;
  return Number.isFinite(v) && v >= 0 ? v : 1;
}

export interface KennenlernenStand {
  /** Konto ist gerade im Kennenlernen (Free, nicht Betreiber, Fenster offen). */
  aktiv: boolean;
  genutzt: Record<AiKind, number>;
  grenzen: Record<AiKind, number>;
  kostenMikroEur: number;
  kostenVoll: boolean;
  /** Kein Dokument wird im Kennenlernen mehr gelesen (Lese-Grenze oder Kostendeckel erreicht). */
  lesenVoll: boolean;
}
export async function kennenlernenStand(pool: pg.Pool, userId: string): Promise<KennenlernenStand> {
  const r = (await pool.query(
    `SELECT u.plan = 'free' AND NOT u.is_admin AND u.kennenlernen AND u.probe_bis > now() AS aktiv,
            coalesce((SELECT json_object_agg(x.kind, x.n) FROM (SELECT a.kind, sum(a.calls)::int AS n FROM ai_usage a WHERE a.user_id = u.id GROUP BY a.kind) x), '{}'::json) AS genutzt,
            coalesce((SELECT sum(a.kosten_mikroeur) FROM ai_usage a WHERE a.user_id = u.id), 0)::bigint AS kosten
       FROM users u WHERE u.id = $1`, [userId])).rows[0];
  const arten = Object.keys(DEFAULTS) as AiKind[];
  const genutzt = Object.fromEntries(arten.map((a) => [a, Number(r?.genutzt?.[a] ?? 0)])) as Record<AiKind, number>;
  const grenzen = Object.fromEntries(arten.map((a) => [a, kennenlernenGrenze(a)])) as Record<AiKind, number>;
  const kosten = Number(r?.kosten ?? 0);
  const kostenVoll = kosten >= kennenlernenEur() * 1e6;
  return { aktiv: !!r?.aktiv, genutzt, grenzen, kostenMikroEur: kosten, kostenVoll, lesenVoll: !!r?.aktiv && (kostenVoll || genutzt.lesen >= grenzen.lesen) };
}
/** Für lesen.ts: ist dieses Konto gerade im Kennenlernen? (statt created_at innerhalb von START_STUNDEN) */
export async function kennenlernenAktiv(pool: pg.Pool, userId: string): Promise<boolean> {
  return (await kennenlernenStand(pool, userId)).aktiv;
}
/** Beendet das Kennenlernen sofort (Kostendeckel erreicht). Danach ist das Konto Free ohne KI, alles Gelernte bleibt. */
async function beendeKennenlernen(pool: pg.Pool, userId: string): Promise<void> {
  await pool.query("UPDATE users SET probe_bis = now() WHERE id = $1 AND kennenlernen AND plan = 'free' AND probe_bis > now()", [userId]);
}

/** Grenze für gelesene Dokumente in der alten Testphase. Über .env anpassbar (PROBE_LESEN, 0 = aus). */
export function probeLesenGrenze(): number {
  const roh = process.env.PROBE_LESEN?.trim();
  const v = roh ? Number(roh) : NaN;
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 300;
}

/** true = Konto ist in der Testphase oder im Kennenlernen (Free, nicht Betreiber) und hat die Lese-Grenze erreicht. */
export async function probeLesenVoll(pool: pg.Pool, userId: string): Promise<boolean> {
  return (await probeLesen(pool, userId)).voll;
}
/** Lese-Grenze dieses Kontos ohne Abo: Kennenlernen (Standard 100) oder alte Testphase (Standard 300). */
export async function probeLesen(pool: pg.Pool, userId: string): Promise<{ voll: boolean; grenze: number; kennenlernen: boolean }> {
  const k = await kennenlernenStand(pool, userId);
  if (k.aktiv) return { voll: k.lesenVoll, grenze: k.grenzen.lesen, kennenlernen: true };
  return { voll: await altProbeLesenVoll(pool, userId), grenze: probeLesenGrenze(), kennenlernen: false };
}
async function altProbeLesenVoll(pool: pg.Pool, userId: string): Promise<boolean> {
  const grenze = probeLesenGrenze();
  if (!grenze) return false;
  const r = (await pool.query(
    `SELECT u.plan = 'free' AND NOT u.is_admin AND NOT u.kennenlernen AND u.probe_bis > now() AS probe,
            coalesce((SELECT sum(a.calls) FROM ai_usage a WHERE a.user_id = u.id AND a.kind = 'lesen'), 0)::int AS gelesen
       FROM users u WHERE u.id = $1`, [userId])).rows[0];
  return !!r?.probe && r.gelesen >= grenze;
}

/** true = dieses Konto hat sein Monatsbudget verbraucht (Berliner Monat). Betreiber nie. */
export async function imSparmodus(pool: pg.Pool, userId: string, now = new Date()): Promise<boolean> {
  const deckel = budgets().konto;
  if (!deckel) return false;
  const r = (await pool.query(
    `SELECT u.is_admin, coalesce((SELECT sum(a.kosten_mikroeur) FROM ai_usage a WHERE a.user_id = u.id AND a.day >= date_trunc('month', $2::date)), 0)::bigint AS monat
       FROM users u WHERE u.id = $1`, [userId, berlinDay(now)])).rows[0];
  return !!r && !r.is_admin && Number(r.monat) >= deckel * 1e6;
}

export async function usageToday(pool: pg.Pool, userId: string, now = new Date()): Promise<Record<AiKind, { used: number; limit: number }>> {
  const lesenLimit = await tagesLimit(pool, userId, "lesen", now);
  const spar = await imSparmodus(pool, userId, now);
  const rows = await asUser(pool, userId, async (c) =>
    (await c.query("SELECT kind, calls FROM ai_usage WHERE day = $1::date", [berlinDay(now)])).rows,
  );
  const out = {} as Record<AiKind, { used: number; limit: number }>;
  for (const k of Object.keys(DEFAULTS) as AiKind[]) {
    out[k] = { used: rows.find((r) => r.kind === k)?.calls ?? 0, limit: k === "lesen" ? lesenLimit : spar ? Math.min(limitFor(k), sparLimitFor(k)) : limitFor(k) };
  }
  return out;
}

/**
 * Ginge ein KI-Aufruf dieser Art gerade noch, ohne ihn zu buchen? Für Anzeigen (z. B. die Tagesfrage),
 * damit die App ruhig auf „nur aufschreiben“ wechselt statt einen Grenz-Satz zu zeigen.
 */
export async function kannNoch(pool: pg.Pool, userId: string, kind: AiKind, now = new Date()): Promise<boolean> {
  if (!(await pearlWach(pool, userId))) return false;
  const k = await kennenlernenStand(pool, userId);
  if (k.aktiv && (k.kostenVoll || k.genutzt[kind] >= k.grenzen[kind])) return false;
  const limit = await tagesLimit(pool, userId, kind, now);
  const used = (await asUser(pool, userId, (c) => c.query("SELECT calls FROM ai_usage WHERE day = $1::date AND kind = $2", [berlinDay(now), kind]))).rows[0]?.calls ?? 0;
  return used < limit && (await imBudget(pool, userId, now));
}
