/**
 * Bezahlen mit Stripe: Checkout zum Buchen, Kundenportal zum Wechseln, Kündigen und für Rechnungen,
 * Webhooks setzen den Tarif. Stripe ist die Quelle für bezahlte Tarife, users.plan bleibt das, was die App prüft.
 *
 * Ohne STRIPE_SECRET_KEY ist Bezahlen aus, dann setzt weiter nur der Betreiber Tarife unter „Mehr“.
 * Produkt, Preise (Monat, Jahr), Coupons und Portal-Konfiguration legt `npm run stripe:einrichten -w @lotse/api` an.
 * Sie werden über feste Namen gefunden (Lookup-Keys, Coupon-IDs, Metadaten), nicht über IDs in der Konfiguration.
 */
import crypto from "node:crypto";
import type pg from "pg";
import { type Intervall, type PlanId } from "./plan.js";
import { PARTNER_COUPON, provisionBuchen } from "./partner.js";

export type BezahlPlan = Exclude<PlanId, "free">;
export const BEZAHLPLAENE: BezahlPlan[] = ["pearl"];
export const isBezahlPlan = (v: unknown): v is BezahlPlan => BEZAHLPLAENE.includes(v as BezahlPlan);

/** Feste Namen in Stripe. Gleich in Test und Live, damit nichts umkonfiguriert werden muss. */
export const produktId = (p: BezahlPlan) => `unnoise_${p}`;
export const preisKey = (p: BezahlPlan, i: Intervall) => `unnoise_${p}_${i}`;
/**
 * Folgepreis fürs Jahresabo (§ 309 Nr. 9 BGB): Nach dem ersten Jahr verlängert sich nichts um ein weiteres Jahr,
 * sondern das Abo läuft monatlich zu einem Zwölftel des Jahrespreises weiter und ist monatlich kündbar.
 */
export const folgeKey = (p: BezahlPlan) => `unnoise_${p}_jahr_folge`;
/** Studienrabatt (30 % auf Pearl). Wird erst ausgegeben, wenn ein Prüfdienst den Nachweis übernimmt. */
export const STUDI_COUPON = "unnoise_pearl_studi_30";
/** Kennzeichen der Portal-Konfiguration in Stripe */
export const PORTAL_KENNUNG = "pearl";

export interface CheckoutAuftrag {
  userId: string;
  customerId: string;
  plan: BezahlPlan;
  intervall: Intervall;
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
    button: "Mit Klick auf „Abonnieren“ buchst du zahlungspflichtig. Kündbar zum Ende der bezahlten Zeit, jederzeit in der App unter Einstellungen → „Verträge hier kündigen“.",
    fusszeile: `AGB: ${links.agb} · Widerrufsbelehrung: ${links.widerruf} · Kündigen jederzeit in der App unter Einstellungen → Verträge hier kündigen.`,
  };
}

export interface Zahlung {
  readonly name: string;
  kunde(o: { userId: string; email: string; name?: string | null }): Promise<string>;
  checkout(o: CheckoutAuftrag): Promise<{ url: string }>;
  portal(o: { customerId: string; returnUrl: string }): Promise<{ url: string }>;
  /** Kündigen zum Ende der bezahlten Zeit (Kündigungsbutton). Gibt das Ende zurück. */
  kuendigen(aboId: string, zum?: Date | null): Promise<{ bis: Date | null }>;
  /** Jahresabo: nach dem ersten Jahr automatisch auf den monatlichen Folgepreis umstellen */
  jahrFolgeplan?(abo: any): Promise<{ angelegt: boolean; grund?: string }>;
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
  private portalCache: { id: string | null; at: number } | null = null;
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

  private async preisId(plan: BezahlPlan, i: Intervall): Promise<string> {
    return this.preisZuKey(preisKey(plan, i));
  }

  private async preisZuKey(key: string): Promise<string> {
    const c = this.preise.get(key);
    if (c && Date.now() - c.at < 3600_000) return c.id;
    const r = await this.call("GET", "/v1/prices", { "lookup_keys[]": key, active: true, limit: 1 });
    const id = r.data?.[0]?.id;
    if (!id) throw new Error(`Preis ${key} fehlt in Stripe. Bitte npm run stripe:einrichten ausführen.`);
    this.preise.set(key, { id, at: Date.now() });
    return id;
  }

  private async portalId(): Promise<string | null> {
    const c = this.portalCache;
    if (c && Date.now() - c.at < 3600_000) return c.id;
    const r = await this.call("GET", "/v1/billing_portal/configurations", { active: true, limit: 100 });
    const id = (r.data ?? []).find((x: any) => x.metadata?.app === "unnoise" && x.metadata?.tarif === PORTAL_KENNUNG)?.id ?? null;
    this.portalCache = { id, at: Date.now() };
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
      line_items: [{ price: await this.preisId(o.plan, o.intervall), quantity: 1 }],
      // Ein Rabatt je Abo: Creator-Code (Studienrabatt kommt später und gilt dann statt, nicht zusätzlich)
      discounts: o.partnerCode ? [{ coupon: PARTNER_COUPON }] : undefined,
      subscription_data: { metadata: { user_id: o.userId, plan: o.plan, intervall: o.intervall, partner: o.partnerCode ?? undefined }, trial_end: trialEnd },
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

  async portal(o: { customerId: string; returnUrl: string }): Promise<{ url: string }> {
    const configuration = await this.portalId();
    const r = await this.call("POST", "/v1/billing_portal/sessions", { customer: o.customerId, return_url: o.returnUrl, locale: "de", configuration: configuration ?? undefined });
    return { url: r.url };
  }

  async kuendigen(aboId: string, zum?: Date | null): Promise<{ bis: Date | null }> {
    // Ein Jahresabo hängt an einem Zeitplan (Wechsel auf monatlich). Zum Kündigen erst lösen, sonst lehnt Stripe ab.
    const abo = await this.call("GET", `/v1/subscriptions/${encodeURIComponent(aboId)}`);
    const plan = typeof abo?.schedule === "string" ? abo.schedule : abo?.schedule?.id;
    if (plan) await this.call("POST", `/v1/subscription_schedules/${encodeURIComponent(plan)}/release`, {}, `loesen-${plan}`);
    // Wunschtermin nach dem Periodenende: genau dann enden, ohne anteilige Gutschrift; sonst zum Periodenende
    const params = zum ? { cancel_at: Math.floor(zum.getTime() / 1000), proration_behavior: "none" } : { cancel_at_period_end: true };
    const r = await this.call("POST", `/v1/subscriptions/${encodeURIComponent(aboId)}`, params, `kuendigen-${aboId}-${zum ? zum.getTime() : "ende"}`);
    if (zum) return { bis: zum };
    const sek = r.items?.data?.[0]?.current_period_end ?? r.current_period_end ?? r.cancel_at ?? null;
    return { bis: sek ? new Date(sek * 1000) : null };
  }

  async jahrFolgeplan(abo: any): Promise<{ angelegt: boolean; grund?: string }> {
    const item = abo?.items?.data?.[0];
    const price = item?.price;
    if (price?.recurring?.interval !== "year") return { angelegt: false, grund: "kein Jahresabo" };
    if (abo.schedule) return { angelegt: false, grund: "hat schon einen Zeitplan" };
    if (abo.cancel_at_period_end || abo.cancel_at || !AKTIV.has(abo.status)) return { angelegt: false, grund: "endet oder nicht aktiv" };
    const plan = planAusAbo(abo);
    if (!plan) return { angelegt: false, grund: "Tarif unbekannt" };
    const folge = await this.preisZuKey(folgeKey(plan));
    const zp = await this.call("POST", "/v1/subscription_schedules", { from_subscription: abo.id }, `folgeplan-${abo.id}`);
    const p0 = zp.phases?.[0];
    if (!p0) throw new Error("Zeitplan ohne Phase");
    const rabatte = (p0.discounts ?? []).map((d: any) => (d.discount ? { discount: typeof d.discount === "string" ? d.discount : d.discount.id } : { coupon: typeof d.coupon === "string" ? d.coupon : d.coupon?.id })).filter((d: any) => d.discount || d.coupon);
    // Der Studienrabatt gilt dauerhaft und läuft mit; der Creator-Rabatt war auf die erste Jahresrechnung begrenzt
    const studi = (p0.discounts ?? []).some((d: any) => (typeof d.coupon === "string" ? d.coupon : d.coupon?.id) === STUDI_COUPON) || abo.discounts?.some?.((d: any) => d?.coupon?.id === STUDI_COUPON);
    const jahrPos = { price: price.id, quantity: item.quantity ?? 1 };
    const rab = rabatte.length ? rabatte : undefined;
    const imTest = abo.status === "trialing" && !!abo.trial_end && Number(p0.end_date) <= Number(abo.trial_end);
    await this.call("POST", `/v1/subscription_schedules/${encodeURIComponent(zp.id)}`, {
      end_behavior: "release",
      default_settings: this.o.steuer ? { automatic_tax: { enabled: true } } : undefined,
      phases: [
        // Läuft noch die Testphase, ist die erste Phase nur die Testzeit; dann kommt das bezahlte Jahr
        ...(imTest
          ? [
              { items: [jahrPos], start_date: p0.start_date, end_date: p0.end_date, trial: true, discounts: rab, proration_behavior: "none" },
              { items: [jahrPos], iterations: 1, discounts: rab, proration_behavior: "none" },
            ]
          : [{ items: [jahrPos], start_date: p0.start_date, end_date: p0.end_date, discounts: rab, proration_behavior: "none" }]),
        { items: [{ price: folge, quantity: item.quantity ?? 1 }], iterations: 1, discounts: studi ? [{ coupon: STUDI_COUPON }] : undefined, proration_behavior: "none" },
      ],
      metadata: { app: "unnoise", zweck: "jahr_folge" },
    }, `folgeplan-phasen-${zp.id}`);
    return { angelegt: true };
  }

  async beenden(aboId: string): Promise<void> {
    await this.call("DELETE", `/v1/subscriptions/${encodeURIComponent(aboId)}`);
  }

  ereignis(raw: Buffer, signatur: string | undefined): StripeEvent {
    return pruefeSignatur(raw, signatur, this.webhookSecret);
  }
}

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
    "SELECT id, plan, abo_id, abo_status, abo_stand FROM users WHERE id::text = $1 OR stripe_customer_id = $2 ORDER BY (id::text = $1) DESC LIMIT 1",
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

  // Neues Jahresabo: Wechsel auf monatlich nach dem ersten Jahr einplanen. Fehler hier sollen den Tarif nicht aufhalten.
  if (ev.type === "customer.subscription.created" && zahlung?.jahrFolgeplan && o.items?.data?.[0]?.price?.recurring?.interval === "year") {
    try {
      const r = await zahlung.jahrFolgeplan(o);
      await log(u.id, "jahr_folgeplan", { abo: o.id, angelegt: r.angelegt, grund: r.grund ?? null });
    } catch (e) {
      await log(u.id, "jahr_folgeplan", { abo: o.id, angelegt: false, fehler: String((e as Error)?.message ?? e) });
    }
  }

  return { verarbeitet: true, userId: u.id, plan };
}
