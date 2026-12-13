/**
 * Free und Bezahlt. Im Free-Tarif erklärt Pearl bis zu 5 Briefe im Monat kurz und hält die Fristen daraus im Blick.
 * Gespräch, Entwürfe und unbegrenztes Lesen gibt es ab Lite. Neue Konten bekommen einmalig 14 Tage Pearl zum Testen.
 * Namen und Preise kommen aus der Launch-Strategie und stehen nur hier.
 */
import type pg from "pg";

export type PlanId = "free" | "lite" | "standard" | "suite";
export const PROBE_TAGE = 14;

export type Preisgruppe = "a" | "b";
export const PREISGRUPPEN: Preisgruppe[] = ["a", "b"];

/** Listenpreise je Preisgruppe (Preistest in Beta 2). Gründerpreise gelten 12 Monate und sind für alle gleich. */
const PREISE: Record<Preisgruppe, Record<PlanId, number>> = {
  a: { free: 0, lite: 15, standard: 39, suite: 99 },
  b: { free: 0, lite: 19, standard: 49, suite: 129 },
};
const GRUENDERPREIS: Record<PlanId, number | null> = { free: null, lite: 12, standard: 29, suite: 79 };

const PLAN_TEXTE: { id: PlanId; name: string; pearl: boolean; text: string }[] = [
  { id: "free", name: "Free", pearl: false, text: "Dauerhaft ohne Abo: Briefe verstehen (5 im Monat, kurz erklärt), Fristen im Blick mit Erinnerung, Kalender-Abo, Listen, Dokumente und gemeinsame Vorhaben. Keine Werbung, kein Verkauf von Daten." },
  { id: "lite", name: "Lite", pearl: true, text: "Pearl lebt: liest deine Briefe und dein Postfach, findet Fristen, merkt sich, was dir wichtig ist, schreibt Entwürfe und denkt mit dir mit." },
  { id: "standard", name: "Standard", pearl: true, text: "Alles aus Lite, dazu Bank, Geld-Radar und fertige Briefe, sobald sie da sind." },
  { id: "suite", name: "Suite", pearl: true, text: "Alles aus Standard, dazu der Post-Service, sobald er da ist." },
];

export function plaene(gruppe: Preisgruppe = "a") {
  return PLAN_TEXTE.map((p) => ({ ...p, preis: PREISE[gruppe][p.id], gruenderpreis: GRUENDERPREIS[p.id], gruenderMonate: GRUENDERPREIS[p.id] ? 12 : null }));
}
export const PLAENE = plaene("a");
export const isPreisgruppe = (v: unknown): v is Preisgruppe => PREISGRUPPEN.includes(v as Preisgruppe);
/** Neue Konten: ohne Preistest alle in a, mit PREISTEST=1 je zur Hälfte a und b. */
export const neuePreisgruppe = (): Preisgruppe => (process.env.PREISTEST === "1" && Math.random() < 0.5 ? "b" : "a");

/** Studienrabatt: 30 % auf Lite und Standard. Nachweis später über einen Prüfdienst (etwa UNiDAYS). */
export const STUDI_RABATT_PROZENT = 30;
export const STUDI_PLAENE: PlanId[] = ["lite", "standard"];
/** Freie Plätze: einer auf je 10 zahlende Konten, dazu ein Startkontingent (FREIE_PLAETZE_START, Standard 0). */
export const ZAHLENDE_JE_FREIER_PLATZ = 10;
export const FREIER_PLATZ_PLAN: PlanId = "lite";

export function studiAngebot(gruppe: Preisgruppe = "a") {
  return { prozent: STUDI_RABATT_PROZENT, bald: true, plaene: STUDI_PLAENE.map((id) => ({ id, preis: PREISE[gruppe][id] * (100 - STUDI_RABATT_PROZENT) / 100 })) };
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

/** Free: so viele Briefe erklärt Pearl im Kalendermonat. */
export const FREE_BRIEFE_MONAT = 5;
/** SQL-Bedingung: darf im Free-Tarif Briefe lesen lassen (nie im Testbetrieb außerhalb der EU). */
export const freiLesenSql = () => (nurBetreiber ? "false" : "(plan = 'free')");

/**
 * Wie viele Briefe Pearl diesen Monat im Free-Tarif schon erklärt hat. null = gilt nicht (Pearl wach, bezahlt oder Testbetrieb).
 * Gezählt wird über ai_usage, Monat nach Berliner Zeit.
 */
export async function freieBriefe(pool: pg.Pool, userId: string, now = new Date()): Promise<{ genutzt: number; limit: number; rest: number } | null> {
  const tag = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const r = (await pool.query(
    `SELECT ${freiLesenSql()} AND NOT ${pearlWachSql()} AS frei,
            (SELECT coalesce(sum(calls), 0)::int FROM ai_usage a WHERE a.user_id = u.id AND a.kind = 'lesen' AND a.day >= date_trunc('month', $2::date)) AS genutzt
       FROM users u WHERE u.id = $1`, [userId, tag])).rows[0];
  if (!r?.frei) return null;
  const genutzt = Math.min(r.genutzt, FREE_BRIEFE_MONAT);
  return { genutzt, limit: FREE_BRIEFE_MONAT, rest: FREE_BRIEFE_MONAT - genutzt };
}

export interface AboStand { status: string; bis: string | null; kuendigt: boolean }
export interface PlanStand { id: PlanId; name: string; pearl: boolean; probe: boolean; probeBis: string | null; probeTage: number | null; preisgruppe: Preisgruppe; abo: AboStand | null; freierPlatz: { partner: string; seit: string } | null; studiVorgemerkt: boolean }

export async function planStand(pool: pg.Pool, userId: string): Promise<PlanStand> {
  const r = (await pool.query(`SELECT plan, is_admin, probe_bis, preisgruppe, freier_platz_partner, freier_platz_seit, studi_vorgemerkt, abo_id, abo_status, abo_bis, abo_kuendigt, ${pearlWachSql()} AS wach FROM users WHERE id = $1`, [userId])).rows[0];
  if (!r) return { id: "free", name: "Free", pearl: false, probe: false, probeBis: null, probeTage: null, preisgruppe: "a", abo: null, freierPlatz: null, studiVorgemerkt: false };
  const p = PLAN_TEXTE.find((x) => x.id === r.plan)!;
  const probe = r.plan === "free" && !r.is_admin && r.wach;
  const bis: Date | null = r.probe_bis;
  return {
    id: p.id, name: p.name, pearl: !!r.wach, probe, preisgruppe: r.preisgruppe,
    probeBis: probe && bis ? bis.toISOString() : null,
    probeTage: probe && bis ? Math.max(1, Math.ceil((bis.getTime() - Date.now()) / 86400000)) : null,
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
 * In der Testphase und für Betreiber ist alles offen. Free behält dauerhaft: Briefe per Foto, Fristen,
 * Kalender-Abo, Mitteilungen, Listen, Dokumente, Haushalt, Vorhaben, Ziele und Begleiten.
 */
export type Funktion = "postfach" | "bank" | "radar" | "postservice";
export const FREISCHALTUNG: Record<Funktion, { ab: PlanId; name: string }> = {
  postfach: { ab: "lite", name: "Postfach verbinden" },
  bank: { ab: "standard", name: "Bank verbinden" },
  radar: { ab: "standard", name: "Geld-Radar und Kontoauszug" },
  postservice: { ab: "suite", name: "Post-Service" },
};
export const TARIF_RANG: Record<PlanId, number> = { free: 0, lite: 1, standard: 2, suite: 3 };
const PLAN_NAME = (id: PlanId) => PLAN_TEXTE.find((p) => p.id === id)!.name;

/** SQL-Bedingung (Tabelle users, Alias a): der Tarif schaltet mindestens ab frei. */
export function abSql(ab: PlanId, a = "users"): string {
  const ok = (Object.keys(TARIF_RANG) as PlanId[]).filter((p) => TARIF_RANG[p] >= TARIF_RANG[ab]).map((p) => `'${p}'`).join(",");
  return `(${a}.is_admin OR ${a}.probe_bis > now() OR ${a}.plan IN (${ok}))`;
}

export interface Freigabe { rang: number; offen: boolean; frei: Funktion[]; gesperrt: { id: Funktion; name: string; ab: PlanId; abName: string }[] }

/** Freigeschaltete Funktionen aus Tarif, Testphase und Betreiber-Rolle. */
export function freigabe(r: { plan: PlanId; is_admin: boolean; probe_bis: Date | null }, now = new Date()): Freigabe {
  const offen = !!r.is_admin || (!!r.probe_bis && new Date(r.probe_bis) > now);
  const rang = offen ? TARIF_RANG.suite : TARIF_RANG[r.plan] ?? 0;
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
    super(`${FREISCHALTUNG[funktion].name} gibt es ab ${PLAN_NAME(FREISCHALTUNG[funktion].ab)}.`);
  }
  get ab() { return FREISCHALTUNG[this.funktion].ab; }
}
