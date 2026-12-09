/**
 * Free und Bezahlt. Im Free-Tarif schweigt Pearl: Es läuft kein einziger KI-Aufruf.
 * Ab Lite lebt Pearl. Neue Konten bekommen einmalig 14 Tage Pearl zum Testen.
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
  { id: "free", name: "Free", pearl: false, text: "Kalender, Listen, Dokumente ablegen und gemeinsame Vorhaben. Pearl schweigt." },
  { id: "lite", name: "Lite", pearl: true, text: "Pearl lebt: liest deine Briefe, findet Fristen, merkt sich, was dir wichtig ist, schreibt Entwürfe und denkt mit dir mit." },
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

/** Studienrabatt: halber Listenpreis auf Lite und Standard. Nachweis später über einen Prüfdienst (etwa UNiDAYS). */
export const STUDI_RABATT_PROZENT = 50;
export const STUDI_PLAENE: PlanId[] = ["lite", "standard"];
/** Freie Plätze: einer auf je 20 zahlende Konten, dazu ein Startkontingent (FREIE_PLAETZE_START, Standard 0). */
export const ZAHLENDE_JE_FREIER_PLATZ = 20;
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
