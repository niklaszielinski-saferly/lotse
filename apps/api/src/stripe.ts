/**
 * Bezahlen mit Stripe: Checkout zum Buchen, Kundenportal zum Wechseln, Kündigen und für Rechnungen,
 * Webhooks setzen den Tarif. Stripe ist die Quelle für bezahlte Tarife, users.plan bleibt das, was die App prüft.
 *
 * Ohne STRIPE_SECRET_KEY ist Bezahlen aus, dann setzt weiter nur der Betreiber Tarife unter „Mehr“.
 * Produkte, Preise, Gründer-Coupons und Portal-Konfigurationen legt `npm run stripe:einrichten -w @lotse/api` an.
 * Sie werden über feste Namen gefunden (Lookup-Keys, Coupon-IDs, Metadaten), nicht über IDs in der Konfiguration.
 */
import crypto from "node:crypto";
import type pg from "pg";
import { plaene, type PlanId, type Preisgruppe } from "./plan.js";
import { PARTNER_COUPON, PARTNER_SUFFIX, gruenderPartnerRabattCent, provisionBuchen } from "./partner.js";

export type BezahlPlan = Exclude<PlanId, "free">;
export const BEZAHLPLAENE: BezahlPlan[] = ["lite", "standard", "suite"];
export const isBezahlPlan = (v: unknown): v is BezahlPlan => BEZAHLPLAENE.includes(v as BezahlPlan);

/** Feste Namen in Stripe. Gleich in Test und Live, damit nichts umkonfiguriert werden muss. */
export const produktId = (p: BezahlPlan) => `unnoise_${p}`;
export const preisKey = (p: BezahlPlan, g: Preisgruppe) => `unnoise_${p}_${g}`;
export const gruenderCoupon = (p: BezahlPlan, g: Preisgruppe) => `unnoise_gruender_${p}_${g}`;
/** Studienrabatt (30 % auf Lite und Standard). Wird erst ausgegeben, wenn ein Prüfdienst den Nachweis übernimmt. */
export const STUDI_COUPON = "unnoise_studi_30";

export interface CheckoutAuftrag {
  userId: string;
  customerId: string;
  plan: BezahlPlan;
  gruppe: Preisgruppe;
  gruender: boolean;
  /** Creator-Code, über den die Person kam: 10 % Rabatt in den ersten 12 Monaten */
  partnerCode?: string | null;
  /** Restliche Testtage nicht doppelt bezahlen: erste Abbuchung erst, wenn die Probezeit endet */
  trialEnd: Date | null;
  successUrl: string;
  cancelUrl: string;
}

/** Rechtstexte auf der Website. Anpassbar, falls sie woanders liegen. */
export const rechtsLinks = (env = process.env) => ({
  agb: /^https:\/\//.test(env.AGB_URL?.trim() ?? "") ? env.AGB_URL!.trim() : "https://unnoise.app/agb",
  widerruf: /^https:\/\//.test(env.WIDERRUF_URL?.trim() ?? "") ? env.WIDERRUF_URL!.trim() : "https://unnoise.app/agb#widerruf",
});

/**
 * Texte im Checkout. Stripes Kauf-Button heißt bei Abos fest „Abonnieren“; der Hinweis darunter macht klar,
 * dass zahlungspflichtig gebucht wird. Das Häkchen deckt AGB und den sofortigen Start ab (Widerruf bei Dienstleistungen).
 */
export function checkoutTexte(links = rechtsLinks()) {
  return {
    haekchen: `Ich akzeptiere die [AGB](${links.agb}) und möchte, dass Unnoise sofort startet. Mir ist bekannt, dass ich bei einem Widerruf innerhalb von 14 Tagen für die Zeit bis dahin anteilig zahle und mein [Widerrufsrecht](${links.widerruf}) erlischt, sobald der Vertrag vollständig erfüllt ist.`,
    button: "Mit Klick auf „Abonnieren“ buchst du zahlungspflichtig. Monatlich kündbar, jederzeit in der App unter Einstellungen → „Verträge hier kündigen“.",
    fusszeile: `AGB: ${links.agb} · Widerrufsbelehrung: ${links.widerruf} · Kündigen jederzeit in der App unter Einstellungen → Verträge hier kündigen.`,
  };
}

export interface Zahlung {
  readonly name: string;
  kunde(o: { userId: string; email: string; name?: string | null }): Promise<string>;
  checkout(o: CheckoutAuftrag): Promise<{ url: string }>;
  portal(o: { customerId: string; gruppe: Preisgruppe; returnUrl: string }): Promise<{ url: string }>;
  /**
   * Gründerpreis beim Tarifwechsel mitnehmen: Hat das Abo einen Gründer-Coupon für einen anderen Tarif,
   * kommt der passende für den neuen Tarif drauf, nur für die restlichen Monate der ursprünglichen 12.
   */
  gruenderMitnehmen(aboId: string, plan: BezahlPlan, gruppe: Preisgruppe): Promise<string | null>;
  /** Kündigen zum Ende der bezahlten Zeit (Kündigungsbutton). Gibt das Ende zurück. */
  kuendigen(aboId: string, zum?: Date | null): Promise<{ bis: Date | null }>;
  /** Sofort beenden, z. B. wenn jemand sein Konto löscht */
  beenden(aboId: string): Promise<void>;
  /** Prüft die Signatur und gibt das Ereignis zurück, sonst Fehler */
  ereignis(raw: Buffer, signatur: string | undefined): StripeEvent;
}

export interface StripeEvent { id: string; type: string; created: number; data: { object: any } }

/** Stripe-Signatur prüfen (HMAC-SHA256 über "t.payload"), Toleranz 5 Minuten. */
export function pruefeSignatur(raw: Buffer, header: string | undefined, secret: string, jetzt = Math.floor(Date.now() / 1000), toleranz = 300): StripeEvent {
  if (!header) throw new Error("Signatur fehlt");
  const teile = header.split(",").map((x) => x.split("=") as [string, string]);
  const t = Number(teile.find(([k]) => k === "t")?.[1]);
  const v1 = teile.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isFinite(t) || !v1.length) throw new Error("Signatur unvollständig");
  if (Math.abs(jetzt - t) > toleranz) throw new Error("Signatur zu alt");
  const soll = crypto.createHmac("sha256", secret).update(`${t}.`).update(raw).digest();
  const ok = v1.some((s) => { const b = Buffer.from(s, "hex"); return b.length === soll.length && crypto.timingSafeEqual(b, soll); });
  if (!ok) throw new Error("Signatur stimmt nicht");
  return JSON.parse(raw.toString("utf8"));
}

/** Für Tests: eine gültige Signatur erzeugen */
export function signiere(payload: string, secret: string, t = Math.floor(Date.now() / 1000)): string {
  return `t=${t},v1=${crypto.createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex")}`;
}

/** Verschachtelte Parameter in Stripes Formularformat: a[b][0][c]=x */
export function formular(obj: Record<string, unknown>, prefix = "", out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === "object" && x !== null ? formular(x as Record<string, unknown>, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(x))));
    else if (typeof v === "object") formular(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export class StripeZahlung implements Zahlung {
  readonly name = "stripe";
  private preise = new Map<string, { id: string; at: number }>();
  private portale = new Map<Preisgruppe, { id: string | null; at: number }>();
  constructor(
    private key: string,
    private webhookSecret: string,
    private o: { steuer: boolean } = { steuer: true },
    private base = "https://api.stripe.com",
    private fetcher: typeof fetch = fetch,
  ) {}

  static fromEnv(env = process.env): StripeZahlung | null {
    // Nicht ersetzte Platzhalter wie "${STRIPE_SECRET_KEY:-}" (manche podman-compose-Versionen) gelten als leer
    const wert = (v: string | undefined) => { const t = v?.trim(); return t && !t.startsWith("${") ? t : undefined; };
    const key = wert(env.STRIPE_SECRET_KEY);
    const wh = wert(env.STRIPE_WEBHOOK_SECRET);
    if (!key || !wh) return null;
    return new StripeZahlung(key, wh, { steuer: env.STRIPE_TAX !== "0" });
  }

  get testmodus() { return this.key.startsWith("sk_test_") || this.key.startsWith("rk_test_"); }

  async call(method: "GET" | "POST" | "DELETE", path: string, params?: Record<string, unknown>, idem?: string): Promise<any> {
    const q = params ? formular(params).toString() : "";
    const url = `${this.base}${path}${method === "GET" && q ? `?${q}` : ""}`;
    const headers: Record<string, string> = { authorization: `Bearer ${this.key}`, "stripe-version": "2025-03-31.basil" };
    if (method !== "GET") headers["content-type"] = "application/x-www-form-urlencoded";
    if (idem) headers["idempotency-key"] = idem;
    const r = await this.fetcher(url, { method, headers, body: method !== "GET" && q ? q : undefined });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Stripe ${r.status}: ${j?.error?.message ?? "unbekannter Fehler"}`);
    return j;
  }

  private async preisId(plan: BezahlPlan, g: Preisgruppe): Promise<string> {
    const key = preisKey(plan, g);
    const c = this.preise.get(key);
    if (c && Date.now() - c.at < 3600_000) return c.id;
    const r = await this.call("GET", "/v1/prices", { "lookup_keys[]": key, active: true, limit: 1 });
    const id = r.data?.[0]?.id;
    if (!id) throw new Error(`Preis ${key} fehlt in Stripe. Bitte npm run stripe:einrichten ausführen.`);
    this.preise.set(key, { id, at: Date.now() });
    return id;
  }

  private async portalId(g: Preisgruppe): Promise<string | null> {
    const c = this.portale.get(g);
    if (c && Date.now() - c.at < 3600_000) return c.id;
    const r = await this.call("GET", "/v1/billing_portal/configurations", { active: true, limit: 100 });
    const id = (r.data ?? []).find((x: any) => x.metadata?.app === "unnoise" && x.metadata?.preisgruppe === g)?.id ?? null;
    this.portale.set(g, { id, at: Date.now() });
    return id;
  }

  async kunde(o: { userId: string; email: string; name?: string | null }): Promise<string> {
    // Fußzeile erscheint auf jeder Rechnung und in den Rechnungsmails: AGB, Widerrufsbelehrung, Kündigen
    const r = await this.call("POST", "/v1/customers", { email: o.email, name: o.name || undefined, preferred_locales: ["de"], invoice_settings: { footer: checkoutTexte().fusszeile }, metadata: { user_id: o.userId } }, `kunde-${o.userId}`);
    return r.id;
  }

  async checkout(o: CheckoutAuftrag): Promise<{ url: string }> {
    const texte = checkoutTexte();
    const trialEnd = o.trialEnd && o.trialEnd.getTime() > Date.now() + 49 * 3600_000 ? Math.floor(o.trialEnd.getTime() / 1000) : undefined;
    const r = await this.call("POST", "/v1/checkout/sessions", {
      mode: "subscription",
      customer: o.customerId,
      client_reference_id: o.userId,
      locale: "de",
      line_items: [{ price: await this.preisId(o.plan, o.gruppe), quantity: 1 }],
      // Checkout nimmt nur einen Rabatt: mit Creator-Code die Gründer-Variante, die die 10 % schon enthält
      discounts: o.gruender ? [{ coupon: gruenderCoupon(o.plan, o.gruppe) + (o.partnerCode ? PARTNER_SUFFIX : "") }] : o.partnerCode ? [{ coupon: PARTNER_COUPON }] : undefined,
      subscription_data: { metadata: { user_id: o.userId, plan: o.plan, preisgruppe: o.gruppe, partner: o.partnerCode ?? undefined }, trial_end: trialEnd },
      metadata: { user_id: o.userId, plan: o.plan },
      // Rechnungen mit deutscher Umsatzsteuer: Stripe Tax rechnet aus der Rechnungsadresse
      automatic_tax: this.o.steuer ? { enabled: true } : undefined,
      billing_address_collection: "required",
      customer_update: { address: "auto", name: "auto" },
      tax_id_collection: { enabled: true },
      // Pflicht-Häkchen: AGB und sofortiger Start (die AGB-Adresse muss in Stripe unter Öffentliche Details stehen)
      consent_collection: { terms_of_service: "required" },
      custom_text: { terms_of_service_acceptance: { message: texte.haekchen }, submit: { message: texte.button } },
      success_url: o.successUrl,
      cancel_url: o.cancelUrl,
    });
    return { url: r.url };
  }

  async portal(o: { customerId: string; gruppe: Preisgruppe; returnUrl: string }): Promise<{ url: string }> {
    const configuration = await this.portalId(o.gruppe);
    const r = await this.call("POST", "/v1/billing_portal/sessions", { customer: o.customerId, return_url: o.returnUrl, locale: "de", configuration: configuration ?? undefined });
    return { url: r.url };
  }

  async gruenderMitnehmen(aboId: string, plan: BezahlPlan, gruppe: Preisgruppe): Promise<string | null> {
    const sub = await this.call("GET", `/v1/subscriptions/${encodeURIComponent(aboId)}`, { "expand[]": "discounts" });
    const alle: any[] = (sub.discounts ?? []).filter((d: any) => typeof d === "object");
    const d = alle.find((x) => String(x?.coupon?.id ?? x?.source?.coupon?.id ?? x?.source?.coupon ?? "").startsWith("unnoise_gruender_"));
    if (!d) return null;
    const alt = String(d.coupon?.id ?? d.source?.coupon?.id ?? d.source?.coupon);
    if (alt.startsWith(`unnoise_gruender_${plan}_`)) return null;
    const monate = restMonate(d.end ?? null);
    if (monate <= 0) return null;
    // Mit Creator-Code: die 10 % wandern mit
    const partner = alt.endsWith(PARTNER_SUFFIX);
    const id = gruenderCouponFuer(plan, gruppe, monate) + (partner ? PARTNER_SUFFIX : "");
    const p = plaene(gruppe).find((x) => x.id === plan)!;
    const rabatt = partner ? gruenderPartnerRabattCent(p.preis, p.gruenderpreis ?? p.preis) : (p.preis - (p.gruenderpreis ?? p.preis)) * 100;
    try { await this.call("GET", `/v1/coupons/${id}`); }
    catch {
      await this.call("POST", "/v1/coupons", { id, name: partner ? "Gründerpreis mit Creator-Code" : "Gründerpreis", amount_off: rabatt, currency: "eur", duration: "repeating", duration_in_months: monate, applies_to: { products: [produktId(plan)] }, metadata: { app: "unnoise", plan, preisgruppe: gruppe } }, `coupon-${id}`);
    }
    // Andere Rabatte bleiben, nur der Gründer-Coupon wird getauscht
    const rest = alle.filter((x) => x !== d).map((x) => ({ discount: x.id }));
    await this.call("POST", `/v1/subscriptions/${encodeURIComponent(aboId)}`, { discounts: [...rest, { coupon: id }] }, `gruender-${aboId}-${id}`);
    return id;
  }

  async kuendigen(aboId: string, zum?: Date | null): Promise<{ bis: Date | null }> {
    // Wunschtermin nach dem Periodenende: genau dann enden, ohne anteilige Gutschrift; sonst zum Periodenende
    const params = zum ? { cancel_at: Math.floor(zum.getTime() / 1000), proration_behavior: "none" } : { cancel_at_period_end: true };
    const r = await this.call("POST", `/v1/subscriptions/${encodeURIComponent(aboId)}`, params, `kuendigen-${aboId}-${zum ? zum.getTime() : "ende"}`);
    if (zum) return { bis: zum };
    const sek = r.items?.data?.[0]?.current_period_end ?? r.current_period_end ?? r.cancel_at ?? null;
    return { bis: sek ? new Date(sek * 1000) : null };
  }

  async beenden(aboId: string): Promise<void> {
    await this.call("DELETE", `/v1/subscriptions/${encodeURIComponent(aboId)}`);
  }

  ereignis(raw: Buffer, signatur: string | undefined): StripeEvent {
    return pruefeSignatur(raw, signatur, this.webhookSecret);
  }
}

/** Volle Monate, die vom Gründerpreis noch übrig sind (aufgerundet, angefangene zählen). Ohne Ende: unbegrenzt, also 12. */
export function restMonate(endeSek: number | null, jetzt = Date.now()): number {
  if (!endeSek) return 12;
  const tage = (endeSek * 1000 - jetzt) / 86400000;
  return tage <= 0 ? 0 : Math.min(12, Math.ceil(tage / 30.44));
}
/** Coupon für die Restlaufzeit; bei vollen 12 Monaten der normale */
export const gruenderCouponFuer = (p: BezahlPlan, g: Preisgruppe, monate: number) => (monate >= 12 ? gruenderCoupon(p, g) : `${gruenderCoupon(p, g)}_${monate}m`);

/** Status, bei denen der bezahlte Tarif gilt. past_due: Stripe versucht noch abzubuchen, Pearl bleibt so lange wach. */
const AKTIV = new Set(["active", "trialing", "past_due"]);
/** Status, bei denen es zurück auf Free geht. incomplete (erste Zahlung offen) ändert nichts. */
const ENDE = new Set(["canceled", "unpaid", "incomplete_expired", "paused"]);

/** Welcher Tarif steckt in einem Abo? Aus den Preis-Metadaten, sonst aus dem Lookup-Key, sonst aus der Produkt-ID. */
export function planAusAbo(sub: any): BezahlPlan | null {
  const price = sub?.items?.data?.[0]?.price;
  const kandidaten = [price?.metadata?.plan, String(price?.lookup_key ?? "").split("_")[1], String(typeof price?.product === "string" ? price.product : price?.product?.id ?? "").replace(/^unnoise_/, "")];
  return kandidaten.find(isBezahlPlan) ?? null;
}

export interface WebhookErgebnis { verarbeitet: boolean; userId?: string; plan?: PlanId; grund?: string }

/**
 * Ein Stripe-Ereignis auf die Datenbank anwenden. Idempotent: jedes Ereignis zählt nur einmal,
 * und ältere Abo-Ereignisse überschreiben keine neueren.
 */
export async function webhookAnwenden(pool: pg.Pool, ev: StripeEvent, log: (userId: string, typ: string, details: Record<string, unknown>) => Promise<void>, zahlung?: Zahlung | null): Promise<WebhookErgebnis> {
  const neu = await pool.query("INSERT INTO stripe_events (id, typ) VALUES ($1, $2) ON CONFLICT DO NOTHING", [ev.id, ev.type]);
  if (!neu.rowCount) return { verarbeitet: false, grund: "schon verarbeitet" };
  const o = ev.data?.object ?? {};

  if (ev.type === "checkout.session.completed") {
    const userId = o.client_reference_id ?? o.metadata?.user_id;
    if (!userId || !o.customer) return { verarbeitet: false, grund: "ohne Nutzer" };
    await pool.query("UPDATE users SET stripe_customer_id = coalesce(stripe_customer_id, $2) WHERE id = $1", [userId, o.customer]);
    return { verarbeitet: true, userId };
  }

  // Bezahlte Rechnung: Provision für den Creator, falls die Person über einen Code kam
  if (ev.type === "invoice.paid") {
    try {
      const r = await provisionBuchen(pool, o);
      return { verarbeitet: r.gebucht, grund: r.grund };
    } catch (e) {
      await pool.query("DELETE FROM stripe_events WHERE id = $1", [ev.id]);
      throw e;
    }
  }

  if (!ev.type.startsWith("customer.subscription.")) return { verarbeitet: false, grund: "nicht relevant" };

  const kunde = typeof o.customer === "string" ? o.customer : o.customer?.id;
  const u = (await pool.query(
    "SELECT id, plan, preisgruppe, abo_id, abo_status, abo_stand FROM users WHERE id::text = $1 OR stripe_customer_id = $2 ORDER BY (id::text = $1) DESC LIMIT 1",
    [String(o.metadata?.user_id ?? ""), kunde ?? ""],
  )).rows[0];
  if (!u) return { verarbeitet: false, grund: "Nutzer unbekannt" };

  // Ein altes, beendetes Abo darf ein neueres, laufendes nicht überschreiben
  if (u.abo_id && u.abo_id !== o.id && AKTIV.has(u.abo_status) && !AKTIV.has(o.status)) return { verarbeitet: false, userId: u.id, grund: "anderes Abo läuft" };
  // Reihenfolge: Stripe garantiert sie nicht
  if (u.abo_id === o.id && u.abo_stand && Number(u.abo_stand) > ev.created) return { verarbeitet: false, userId: u.id, grund: "veraltet" };

  const status: string = ev.type === "customer.subscription.deleted" ? "canceled" : o.status;
  const bezahlt = planAusAbo(o);
  let plan: PlanId = u.plan;
  if (AKTIV.has(status) && bezahlt) plan = bezahlt;
  else if (ENDE.has(status)) plan = "free";
  const bisSek = o.items?.data?.[0]?.current_period_end ?? o.current_period_end ?? null;
  const kuendigt = !!(o.cancel_at_period_end || o.cancel_at) && status !== "canceled";

  await pool.query(
    `UPDATE users SET plan = $2, abo_id = $3, abo_status = $4, abo_bis = $5, abo_kuendigt = $6, abo_stand = $7, stripe_customer_id = coalesce(stripe_customer_id, $8) WHERE id = $1`,
    [u.id, plan, o.id, status, bisSek ? new Date(bisSek * 1000) : null, kuendigt, ev.created, kunde ?? null],
  );
  if (plan !== u.plan) await log(u.id, "tarif_geaendert", { plan, von: u.plan, quelle: "stripe", status });

  // Wechsel zwischen bezahlten Tarifen: Gründerpreis mitnehmen. Klappt das nicht, soll Stripe das Ereignis noch einmal schicken.
  if (zahlung && ev.type === "customer.subscription.updated" && u.abo_id === o.id && isBezahlPlan(u.plan) && isBezahlPlan(plan) && plan !== u.plan) {
    try {
      const coupon = await zahlung.gruenderMitnehmen(o.id, plan, u.preisgruppe);
      if (coupon) await log(u.id, "gruenderpreis_mitgenommen", { plan, coupon });
    } catch (e) {
      await pool.query("UPDATE users SET plan = $2 WHERE id = $1", [u.id, u.plan]);
      await pool.query("DELETE FROM stripe_events WHERE id = $1", [ev.id]);
      throw e;
    }
  }
  return { verarbeitet: true, userId: u.id, plan };
}
