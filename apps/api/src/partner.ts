/**
 * Creator-Partnerprogramm. Keine Fixgage, keine bezahlten Platzierungen.
 * Wer mit einem Creator-Code kommt, zahlt in den ersten 12 Monaten 10 % weniger.
 * Der Creator bekommt 10 % von dem, was diese Person in ihren ersten 12 bezahlten Monaten netto (ohne MwSt.) zahlt.
 * Fällig wird eine Provision 30 Tage nach der Zahlung, damit Widerruf und Rückbuchungen nicht doppelt laufen.
 *
 * In der Beta kann ein Code außerdem eine feste Zahl Beta-Plätze öffnen. Provision gibt es dann ab der ersten echten Zahlung.
 */
import crypto from "node:crypto";
import type pg from "pg";
import { sha256 } from "./security.js";

export const PARTNER_RABATT = 10;
export const PARTNER_PROVISION = 10;
export const PARTNER_MONATE = 12;
export const PROVISION_WARTETAGE = 30;
/** Ohne Gründerpreis: ein Prozent-Coupon für alle Tarife */
export const PARTNER_COUPON = `unnoise_partner_${PARTNER_RABATT}`;
/** Mit Gründerpreis: der Gründer-Coupon in einer Variante, die die 10 % schon enthält (Stripe Checkout nimmt nur einen Rabatt) */
export const PARTNER_SUFFIX = `_p${PARTNER_RABATT}`;

/** Groß, ohne Leerzeichen und Sonderzeichen: „lena_k“ → „LENAK“ */
export const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const istPartnerCode = (c: string) => /^[A-Z0-9]{3,20}$/.test(normCode(c)) && !normCode(c).startsWith("BETA");

/** Rabatt in Cent für den Gründer-Coupon mit Partnercode: Gründerrabatt plus 10 % vom Gründerpreis */
export function gruenderPartnerRabattCent(preis: number, gruenderpreis: number): number {
  return Math.round((preis - gruenderpreis) * 100 + gruenderpreis * 100 * (PARTNER_RABATT / 100));
}

/** Netto-Anteil einer Zahlung: bezahlter Betrag ohne Steuer (anteilig, falls Guthaben verrechnet wurde) */
export function nettoCent(inv: { amount_paid?: number; total?: number; total_excluding_tax?: number | null }): number {
  const bezahlt = Number(inv.amount_paid ?? 0), total = Number(inv.total ?? 0);
  if (bezahlt <= 0) return 0;
  const ohne = inv.total_excluding_tax;
  if (ohne === null || ohne === undefined || total <= 0) return Math.round(bezahlt / 1.19);
  return Math.round((bezahlt * Number(ohne)) / total);
}
export const provisionCent = (netto: number) => Math.floor((netto * PARTNER_PROVISION) / 100);

export const neuerEinblick = () => crypto.randomBytes(18).toString("base64url");
export const einblickHash = (t: string) => sha256(`partner-einblick:${t}`);

export interface PartnerKurz { id: string; code: string; name: string }

/** Aktiven Partner zu einem Code finden (pausierte nehmen niemanden Neues an) */
export async function partnerZuCode(q: pg.Pool | pg.PoolClient, code: string): Promise<(PartnerKurz & { beta_plaetze: number; beta_welle: number | null }) | null> {
  if (!istPartnerCode(code)) return null;
  return (await q.query("SELECT id, code, name, beta_plaetze, beta_welle FROM partner WHERE code = $1 AND pausiert_at IS NULL", [normCode(code)])).rows[0] ?? null;
}

/** Freie Beta-Plätze eines Partners */
export async function freieBetaPlaetze(q: pg.Pool | pg.PoolClient, partnerId: string): Promise<number> {
  const r = (await q.query("SELECT p.beta_plaetze - (SELECT count(*) FROM users u WHERE u.partner_id = p.id AND u.beta_welle IS NOT NULL)::int AS frei FROM partner p WHERE p.id = $1", [partnerId])).rows[0];
  return Math.max(0, Number(r?.frei ?? 0));
}

/**
 * Bezahlte Rechnung: Provision buchen, wenn die Person über einen Creator kam und noch in ihren ersten 12 bezahlten Monaten ist.
 * Idempotent über die Rechnungs-ID.
 */
export async function provisionBuchen(pool: pg.Pool, inv: any): Promise<{ gebucht: boolean; grund?: string; provisionCent?: number }> {
  const kunde = typeof inv.customer === "string" ? inv.customer : inv.customer?.id;
  if (!inv.id || !kunde) return { gebucht: false, grund: "ohne Kunde" };
  const netto = nettoCent(inv);
  if (netto <= 0) return { gebucht: false, grund: "nichts bezahlt" };
  const u = (await pool.query("SELECT id, partner_id FROM users WHERE stripe_customer_id = $1", [kunde])).rows[0];
  if (!u?.partner_id) return { gebucht: false, grund: "ohne Partner" };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Pro Person nacheinander zählen, damit zwei gleichzeitige Rechnungen nicht dieselbe Monatsnummer bekommen
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`partner:${u.id}`]);
    if ((await client.query("SELECT 1 FROM partner_provisionen WHERE stripe_invoice = $1", [inv.id])).rowCount) { await client.query("ROLLBACK"); return { gebucht: false, grund: "schon gebucht" }; }
    const n = Number((await client.query("SELECT count(*) AS n FROM partner_provisionen WHERE user_id = $1 AND partner_id = $2 AND storniert_at IS NULL", [u.id, u.partner_id])).rows[0].n);
    if (n >= PARTNER_MONATE) { await client.query("ROLLBACK"); return { gebucht: false, grund: "12 Monate vorbei" }; }
    const bezahltSek = Number(inv.status_transitions?.paid_at ?? inv.created ?? Math.floor(Date.now() / 1000));
    const bezahlt = new Date(bezahltSek * 1000);
    const prov = provisionCent(netto);
    await client.query(
      `INSERT INTO partner_provisionen (partner_id, user_id, stripe_invoice, monat_nr, netto_cent, provision_cent, bezahlt_am, faellig_ab)
       VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $7::timestamptz + make_interval(days => $8::int))`,
      [u.partner_id, u.id, inv.id, n + 1, netto, prov, bezahlt, PROVISION_WARTETAGE],
    );
    await client.query("COMMIT");
    return { gebucht: true, provisionCent: prov };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Zahlen eines Partners, ohne personenbezogene Daten: für den Betreiber und für den Einblick-Link des Creators */
export async function partnerZahlen(pool: pg.Pool, partnerId: string) {
  const z = (await pool.query(
    `SELECT
       (SELECT count(*) FROM users WHERE partner_id = $1)::int AS anmeldungen,
       (SELECT count(*) FROM users WHERE partner_id = $1 AND beta_welle IS NOT NULL)::int AS beta,
       (SELECT count(DISTINCT user_id) FROM partner_provisionen WHERE partner_id = $1 AND storniert_at IS NULL)::int AS zahlend,
       coalesce((SELECT sum(provision_cent) FROM partner_provisionen WHERE partner_id = $1 AND storniert_at IS NULL AND ausgezahlt_at IS NULL AND faellig_ab > now()), 0)::int AS wartet,
       coalesce((SELECT sum(provision_cent) FROM partner_provisionen WHERE partner_id = $1 AND storniert_at IS NULL AND ausgezahlt_at IS NULL AND faellig_ab <= now()), 0)::int AS faellig,
       coalesce((SELECT sum(provision_cent) FROM partner_provisionen WHERE partner_id = $1 AND storniert_at IS NULL AND ausgezahlt_at IS NOT NULL), 0)::int AS ausgezahlt`,
    [partnerId])).rows[0];
  const monate = (await pool.query(
    `SELECT to_char(date_trunc('month', bezahlt_am), 'YYYY-MM') AS monat, count(*)::int AS zahlungen, sum(provision_cent)::int AS provision_cent
       FROM partner_provisionen WHERE partner_id = $1 AND storniert_at IS NULL GROUP BY 1 ORDER BY 1 DESC LIMIT 24`, [partnerId])).rows;
  return {
    anmeldungen: z.anmeldungen, beta: z.beta, zahlend: z.zahlend,
    provision: { wartetCent: z.wartet, faelligCent: z.faellig, ausgezahltCent: z.ausgezahlt },
    monate: monate.map((m) => ({ monat: m.monat, zahlungen: m.zahlungen, provisionCent: m.provision_cent })),
  };
}
