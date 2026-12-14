/**
 * Free und Pearl. Free ist kostenlos und ohne KI: ablegen, Fristen, Kalender, Listen, Vorhaben, Durchsehen.
 * Pearl (mit KI) liest, erkennt, antwortet und schreibt Entwürfe. Neue Konten bekommen einmal ein Kennenlernen mit KI
 * (Grenzen in budget.ts: KENNENLERNEN_*), ohne Zahlungsdaten. Die 14 Tage Testphase gibt es seit dem 13.12.2026 nicht mehr,
 * bestehende Testphasen laufen unverändert aus. Namen und Preise stehen nur hier (19 € im Monat, Studium 12 €, kein Jahresabo).
 */
import type pg from "pg";

export type PlanId = "free" | "pearl";
/** Höchstens so lange läuft das Kennenlernen (Tage). Über .env: KENNENLERNEN_TAGE. Beta-Codes setzen ihre eigene Dauer. */
export function kennenlernenTage(): number {
  const roh = process.env.KENNENLERNEN_TAGE?.trim();
  const v = roh ? Number(roh) : NaN;
  return Number.isFinite(v) && v >= 0 ? v : 3;
}

/** Abrechnung. Zum Start gibt es nur den Monatspreis; "jahr" bleibt als Typ, falls das Jahresabo zurückkommt. */
export type Intervall = "monat" | "jahr";
export const INTERVALLE: Intervall[] = ["monat"];
export const isIntervall = (v: unknown): v is Intervall => INTERVALLE.includes(v as Intervall);

/** Preise in Euro inklusive MwSt. */
const PREISE: Record<PlanId, Record<Intervall, number>> = {
  free: { monat: 0, jahr: 0 },
  pearl: { monat: 19, jahr: 0 },
};

const PLAN_TEXTE: { id: PlanId; name: string; pearl: boolean; text: string }[] = [
  { id: "free", name: "Free", pearl: false, text: "Kostenlos, ohne KI: Post und Mails sicher ablegen, durchsehen, Fristen und Termine mit Erinnerung, Kalender-Abo, Listen, Dokumente und gemeinsame Vorhaben. Was Pearl beim Kennenlernen erkannt hat, bleibt. Keine Werbung, kein Verkauf von Daten." },
  { id: "pearl", name: "Pearl", pearl: true, text: "Mit KI: Pearl liest deine Post und dein Postfach, findet Fristen, beantwortet deine Fragen, schreibt Entwürfe, räumt mit dir auf und lernt dich immer besser kennen." },
];

export const preis = (plan: PlanId, intervall: Intervall = "monat") => PREISE[plan][intervall];

export function plaene() {
  return PLAN_TEXTE.map((p) => ({ ...p, preis: PREISE[p.id].monat, jahrespreis: INTERVALLE.includes("jahr") && PREISE[p.id].jahr ? PREISE[p.id].jahr : null }));
}
export const PLAENE = plaene();

/** Studienpreis: Pearl für 12 € statt 19 € (fester Nachlass von 7 €), nicht kombinierbar mit dem Creator-Code. Nachweis später über einen Prüfdienst (etwa UNiDAYS). */
export const STUDI_PREIS = 12;
export const STUDI_NACHLASS_CENT = (PREISE.pearl.monat - STUDI_PREIS) * 100;
export const STUDI_PLAENE: PlanId[] = ["pearl"];
/** Freie Plätze: einer auf je 10 zahlende Konten, dazu ein Startkontingent (FREIE_PLAETZE_START, Standard 0). */
export const ZAHLENDE_JE_FREIER_PLATZ = 10;
export const FREIER_PLATZ_PLAN: PlanId = "pearl";

export function studiAngebot() {
  return { bald: true, plaene: STUDI_PLAENE.map((id) => ({ id, preis: STUDI_PREIS })) };
}

export interface Kontingent { zahlende: number; start: number; gesamt: number; vergeben: number; frei: number }
export async function freiePlaetze(pool: pg.Pool): Promise<Kontingent> {
  const r = (await pool.query(`SELECT
      count(*) FILTER (WHERE plan <> 'free' AND abo_id IS NOT NULL AND abo_status IN ('active','past_due')) AS zahlende,
      count(*) FILTER (WHERE freier_platz_partner IS NOT NULL) AS vergeben FROM users`)).rows[0];
  const start = Math.max(0, Math.floor(Number(process.env.FREIE_PLAETZE_START ?? 0)) || 0);
  const zahlende = Number(r.zahlende), vergeben = Number(r.vergeben);
  const gesamt = start + Math.floor(zahlende / ZAHLENDE_JE_FREIER_PLATZ);
  return { zahlende, start, gesamt, vergeben, frei: Math.max(0, gesamt - vergeben) };
}

export const isPlan = (v: unknown): v is PlanId => PLAENE.some((p) => p.id === v);

/** SQL-Bedingung (für Tabelle users): Pearl ist wach. Betreiber haben Pearl immer. */
const WACH_NORMAL = "(plan <> 'free' OR is_admin OR probe_bis > now())";
let nurBetreiber = false;
/**
 * Testbetrieb (KI außerhalb der EU, nur Staging): Pearl ist ausschließlich für den Betreiber wach.
 * Wer sonst ein Konto hat, bekommt keine KI, egal welcher Tarif.
 */
export function setNurBetreiber(an: boolean) { nurBetreiber = an; }
export const pearlWachSql = () => (nurBetreiber ? "(is_admin)" : WACH_NORMAL);

/**
 * Free nach dem Kennenlernen: so viele wartende Schreiben liest Pearl im Kalendermonat mit KI, die wichtigsten zuerst
 * (Entscheidung vom 13.12.2026: „begrenzt statt kaputt“). Standard 5, über .env (FREE_BRIEFE) anpassbar, 0 = aus.
 */
export function freeBriefeMonat(): number {
  const roh = process.env.FREE_BRIEFE?.trim();
  const v = roh ? Number(roh) : NaN;
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 5;
}
/** SQL-Bedingung: darf im Free-Tarif Briefe lesen lassen (nie im Testbetrieb außerhalb der EU, nie bei 0 freien Briefen). */
export const freiLesenSql = () => (nurBetreiber || !freeBriefeMonat() ? "false" : "(plan = 'free')");

/**
 * Wie viele Briefe Pearl diesen Monat im Free-Tarif schon erklärt hat. null = gilt nicht (Pearl wach, bezahlt oder Testbetrieb).
 * Gezählt wird in preferences.frei_lesen { monat, n }, Monat nach Berliner Zeit. Getrennt von ai_usage, damit die Briefe
 * aus dem Kennenlernen im selben Monat nicht mitzählen.
 */
export const freiMonat = (now: Date) => now.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }).slice(0, 7);
export async function freieBriefe(pool: pg.Pool, userId: string, now = new Date()): Promise<{ genutzt: number; limit: number; rest: number } | null> {
  const r = (await pool.query(
    `SELECT ${freiLesenSql()} AND NOT ${pearlWachSql()} AS frei, preferences->'frei_lesen' AS fl FROM users u WHERE u.id = $1`, [userId])).rows[0];
  if (!r?.frei) return null;
  const limit = freeBriefeMonat();
  const genutzt = Math.min(r.fl?.monat === freiMonat(now) ? Number(r.fl.n) || 0 : 0, limit);
  return { genutzt, limit, rest: limit - genutzt };
}

/** Einen freien Brief nehmen (atomar): false, wenn diesen Monat keiner mehr frei ist. */
export async function nimmFreienBrief(pool: pg.Pool, userId: string, now = new Date()): Promise<boolean> {
  const m = freiMonat(now), limit = freeBriefeMonat();
  const r = await pool.query(
    `UPDATE users SET preferences = jsonb_set(coalesce(preferences, '{}'::jsonb), '{frei_lesen}',
        jsonb_build_object('monat', $2::text, 'n', CASE WHEN preferences->'frei_lesen'->>'monat' = $2 THEN (preferences->'frei_lesen'->>'n')::int + 1 ELSE 1 END))
      WHERE id = $1 AND (preferences->'frei_lesen'->>'monat' IS DISTINCT FROM $2 OR (preferences->'frei_lesen'->>'n')::int < $3)`, [userId, m, limit]);
  return (r.rowCount ?? 0) > 0;
}

/** Einen freien Brief zurückgeben, wenn das Lesen nicht geklappt hat. */
export async function gibFreienBriefZurueck(pool: pg.Pool, userId: string, now = new Date()): Promise<void> {
  await pool.query(
    `UPDATE users SET preferences = jsonb_set(preferences, '{frei_lesen,n}', to_jsonb(GREATEST((preferences->'frei_lesen'->>'n')::int - 1, 0)))
      WHERE id = $1 AND preferences->'frei_lesen'->>'monat' = $2`, [userId, freiMonat(now)]);
}

/**
 * Free nach dem Kennenlernen: so viele Antworten im Gespräch gibt Pearl im Kalendermonat mit KI, getrennt von den Briefen
 * (Entscheidung vom 14.12.2026: „kleines Gesprächs-Kontingent“). Standard 20, über .env (FREE_GESPRAECHE) anpassbar, 0 = aus.
 */
export function freeGespraecheMonat(): number {
  const roh = process.env.FREE_GESPRAECHE?.trim();
  const v = roh ? Number(roh) : NaN;
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 20;
}

/** Wie viele Gesprächsantworten Pearl diesen Monat im Free-Tarif schon gegeben hat. null = gilt nicht (wach, bezahlt, Testbetrieb, aus). */
export async function freieGespraeche(pool: pg.Pool, userId: string, now = new Date()): Promise<{ genutzt: number; limit: number; rest: number } | null> {
  const limit = freeGespraecheMonat();
  if (nurBetreiber || !limit) return null;
  const r = (await pool.query(
    `SELECT plan = 'free' AND NOT ${pearlWachSql()} AS frei, preferences->'frei_reden' AS fr FROM users WHERE id = $1`, [userId])).rows[0];
  if (!r?.frei) return null;
  const genutzt = Math.min(r.fr?.monat === freiMonat(now) ? Number(r.fr.n) || 0 : 0, limit);
  return { genutzt, limit, rest: limit - genutzt };
}

/** Eine freie Gesprächsantwort nehmen (atomar): false, wenn diesen Monat keine mehr frei ist. */
export async function nimmFreiesGespraech(pool: pg.Pool, userId: string, now = new Date()): Promise<boolean> {
  const m = freiMonat(now), limit = freeGespraecheMonat();
  const r = await pool.query(
    `UPDATE users SET preferences = jsonb_set(coalesce(preferences, '{}'::jsonb), '{frei_reden}',
        jsonb_build_object('monat', $2::text, 'n', CASE WHEN preferences->'frei_reden'->>'monat' = $2 THEN (preferences->'frei_reden'->>'n')::int + 1 ELSE 1 END))
      WHERE id = $1 AND (preferences->'frei_reden'->>'monat' IS DISTINCT FROM $2 OR (preferences->'frei_reden'->>'n')::int < $3)`, [userId, m, limit]);
  return (r.rowCount ?? 0) > 0;
}

/** Eine freie Gesprächsantwort zurückgeben, wenn die KI nicht geantwortet hat. */
export async function gibFreiesGespraechZurueck(pool: pg.Pool, userId: string, now = new Date()): Promise<void> {
  await pool.query(
    `UPDATE users SET preferences = jsonb_set(preferences, '{frei_reden,n}', to_jsonb(GREATEST((preferences->'frei_reden'->>'n')::int - 1, 0)))
      WHERE id = $1 AND preferences->'frei_reden'->>'monat' = $2`, [userId, freiMonat(now)]);
}

export interface AboStand { status: string; bis: string | null; kuendigt: boolean }
/**
 * probe: zeitlich begrenzte KI ohne Abo (altes 14-Tage-Modell, Beta-Codes oder Kennenlernen).
 * kennenlernen: diese Probe ist das einmalige Kennenlernen (mit Gesamtgrenzen). kennengelernt: das Kennenlernen ist vorbei, Free ohne KI.
 */
export interface PlanStand { id: PlanId; name: string; pearl: boolean; probe: boolean; probeBis: string | null; probeTage: number | null; kennenlernen: boolean; kennengelernt: boolean; abo: AboStand | null; freierPlatz: { partner: string; seit: string } | null; studiVorgemerkt: boolean }

export async function planStand(pool: pg.Pool, userId: string): Promise<PlanStand> {
  const r = (await pool.query(`SELECT plan, is_admin, probe_bis, kennenlernen, freier_platz_partner, freier_platz_seit, studi_vorgemerkt, abo_id, abo_status, abo_bis, abo_kuendigt, ${pearlWachSql()} AS wach FROM users WHERE id = $1`, [userId])).rows[0];
  if (!r) return { id: "free", name: "Free", pearl: false, probe: false, probeBis: null, probeTage: null, kennenlernen: false, kennengelernt: false, abo: null, freierPlatz: null, studiVorgemerkt: false };
  const p = PLAN_TEXTE.find((x) => x.id === r.plan) ?? PLAN_TEXTE[0];
  const probe = r.plan === "free" && !r.is_admin && r.wach;
  const bis: Date | null = r.probe_bis;
  return {
    id: p.id, name: p.name, pearl: !!r.wach, probe,
    probeBis: probe && bis ? bis.toISOString() : null,
    probeTage: probe && bis ? Math.max(1, Math.ceil((bis.getTime() - Date.now()) / 86400000)) : null,
    kennenlernen: probe && !!r.kennenlernen,
    kennengelernt: !r.wach && r.plan === "free" && !!r.kennenlernen && !!bis,
    freierPlatz: r.freier_platz_partner ? { partner: r.freier_platz_partner, seit: new Date(r.freier_platz_seit).toISOString() } : null,
    studiVorgemerkt: !!r.studi_vorgemerkt,
    abo: r.abo_id && r.abo_status !== "canceled" ? { status: r.abo_status, bis: r.abo_bis ? new Date(r.abo_bis).toISOString() : null, kuendigt: !!r.abo_kuendigt } : null,
  };
}

export async function pearlWach(pool: pg.Pool, userId: string): Promise<boolean> {
  return !!(await pool.query(`SELECT ${pearlWachSql()} AS wach FROM users WHERE id = $1`, [userId])).rows[0]?.wach;
}

/**
 * Was ein Tarif freischaltet: Funktion → Mindesttarif. Eine Stelle für Server und App.
 * In der Testphase, im Kennenlernen und für Betreiber ist alles offen. Free behält dauerhaft: Postfach (abholen und ablegen,
 * ohne Lesen), Briefe per Foto, Fristen, Kalender-Abo, Mitteilungen, Listen, Dokumente, Haushalt, Vorhaben, Ziele und Begleiten.
 */
export type Funktion = "postfach" | "bank" | "radar" | "postservice";
export const FREISCHALTUNG: Record<Funktion, { ab: PlanId; name: string }> = {
  postfach: { ab: "free", name: "Postfach verbinden" },
  bank: { ab: "pearl", name: "Bank verbinden" },
  radar: { ab: "pearl", name: "Geld-Radar und Kontoauszug" },
  postservice: { ab: "pearl", name: "Post-Service" },
};
export const TARIF_RANG: Record<PlanId, number> = { free: 0, pearl: 1 };
const PLAN_NAME = (id: PlanId) => PLAN_TEXTE.find((p) => p.id === id)?.name ?? id;

/** SQL-Bedingung (Tabelle users, Alias a): der Tarif schaltet mindestens ab frei. */
export function abSql(ab: PlanId, a = "users"): string {
  const ok = (Object.keys(TARIF_RANG) as PlanId[]).filter((p) => TARIF_RANG[p] >= TARIF_RANG[ab]).map((p) => `'${p}'`).join(",");
  return `(${a}.is_admin OR ${a}.probe_bis > now() OR ${a}.plan IN (${ok}))`;
}

export interface Freigabe { rang: number; offen: boolean; frei: Funktion[]; gesperrt: { id: Funktion; name: string; ab: PlanId; abName: string }[] }

/** Freigeschaltete Funktionen aus Tarif, Testphase und Betreiber-Rolle. */
export function freigabe(r: { plan: PlanId; is_admin: boolean; probe_bis: Date | null }, now = new Date()): Freigabe {
  const offen = !!r.is_admin || (!!r.probe_bis && new Date(r.probe_bis) > now);
  const rang = offen ? TARIF_RANG.pearl : TARIF_RANG[r.plan] ?? 0;
  const alle = Object.keys(FREISCHALTUNG) as Funktion[];
  const frei = alle.filter((f) => rang >= TARIF_RANG[FREISCHALTUNG[f].ab]);
  return { rang, offen, frei, gesperrt: alle.filter((f) => !frei.includes(f)).map((f) => ({ id: f, name: FREISCHALTUNG[f].name, ab: FREISCHALTUNG[f].ab, abName: PLAN_NAME(FREISCHALTUNG[f].ab) })) };
}

export async function freigabeFuer(pool: pg.Pool, userId: string): Promise<Freigabe> {
  const r = (await pool.query("SELECT plan, is_admin, probe_bis FROM users WHERE id = $1", [userId])).rows[0];
  return freigabe(r ?? { plan: "free", is_admin: false, probe_bis: null });
}

/** Eine Funktion ist im Tarif nicht drin: Der Server antwortet mit 402 und sagt, ab welchem Tarif. */
export class TarifSperre extends Error {
  constructor(public funktion: Funktion) {
    super(`${FREISCHALTUNG[funktion].name} gibt es mit ${PLAN_NAME(FREISCHALTUNG[funktion].ab)}.`);
  }
  get ab() { return FREISCHALTUNG[this.funktion].ab; }
}
