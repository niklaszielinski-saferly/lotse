/**
 * Legt in Stripe an, was Unnoise braucht, und lässt Vorhandenes in Ruhe (beliebig oft ausführbar):
 * 3 Produkte, 6 Monatspreise (Preisgruppe a und b, inkl. MwSt.), 6 Gründer-Coupons (12 Monate) und
 * 2 Kundenportal-Konfigurationen (je Preisgruppe nur die eigenen Preise), dazu der Studien-Coupon (30 % auf Lite
 * und Standard). Den Studien-Coupon gibt die App noch nicht aus: erst, wenn ein Prüfdienst den Nachweis übernimmt.
 *
 *   STRIPE_SECRET_KEY=sk_test_... npm run stripe:einrichten -w @lotse/api
 *
 * Mit einem Live-Schlüssel läuft es nur mit STRIPE_LIVE_OK=1.
 */
import { StripeZahlung, BEZAHLPLAENE, produktId, preisKey, gruenderCoupon, STUDI_COUPON, type BezahlPlan } from "./stripe.js";
import { plaene, PREISGRUPPEN, STUDI_PLAENE, STUDI_RABATT_PROZENT } from "./plan.js";
import { PARTNER_COUPON, PARTNER_MONATE, PARTNER_RABATT, PARTNER_SUFFIX, gruenderPartnerRabattCent } from "./partner.js";

const key = process.env.STRIPE_SECRET_KEY?.trim();
if (!key) { console.error("STRIPE_SECRET_KEY fehlt."); process.exit(1); }
const s = new StripeZahlung(key, "unbenutzt");
if (!s.testmodus && process.env.STRIPE_LIVE_OK !== "1") { console.error("Das ist ein Live-Schlüssel. Zum Bestätigen STRIPE_LIVE_OK=1 setzen."); process.exit(1); }

const NAMEN: Record<BezahlPlan, string> = { lite: "Unnoise Lite", standard: "Unnoise Standard", suite: "Unnoise Suite" };
const preisIds: Record<string, string> = {};

for (const plan of BEZAHLPLAENE) {
  const id = produktId(plan);
  try { await s.call("GET", `/v1/products/${id}`); console.log(`Produkt ${id} da`); }
  catch {
    await s.call("POST", "/v1/products", { id, name: NAMEN[plan], tax_code: "txcd_10103000", metadata: { app: "unnoise", plan } });
    console.log(`Produkt ${id} angelegt`);
  }
}

for (const g of PREISGRUPPEN) {
  const liste = plaene(g);
  for (const plan of BEZAHLPLAENE) {
    const p = liste.find((x) => x.id === plan)!;
    const lk = preisKey(plan, g);
    const da = (await s.call("GET", "/v1/prices", { "lookup_keys[]": lk, active: true })).data?.[0];
    if (da && da.unit_amount === p.preis * 100) { preisIds[lk] = da.id; console.log(`Preis ${lk} da`); }
    else {
      // Neuer Betrag: neuer Preis übernimmt den Lookup-Key, bestehende Abos behalten ihren alten Preis
      const neu = await s.call("POST", "/v1/prices", { product: produktId(plan), currency: "eur", unit_amount: p.preis * 100, recurring: { interval: "month" }, tax_behavior: "inclusive", lookup_key: lk, transfer_lookup_key: !!da, nickname: `${p.name}, Preisgruppe ${g.toUpperCase()}`, metadata: { app: "unnoise", plan, preisgruppe: g } });
      preisIds[lk] = neu.id; console.log(`Preis ${lk} angelegt`);
    }
    const cid = gruenderCoupon(plan, g);
    const rabatt = (p.preis - (p.gruenderpreis ?? p.preis)) * 100;
    try { await s.call("GET", `/v1/coupons/${cid}`); console.log(`Coupon ${cid} da`); }
    catch {
      await s.call("POST", "/v1/coupons", { id: cid, name: "Gründerpreis", amount_off: rabatt, currency: "eur", duration: "repeating", duration_in_months: p.gruenderMonate ?? 12, applies_to: { products: [produktId(plan)] }, metadata: { app: "unnoise", plan, preisgruppe: g } });
      console.log(`Coupon ${cid} angelegt`);
    }
    // Gründerpreis mit Creator-Code: Gründerrabatt plus 10 % vom Gründerpreis, ebenfalls 12 Monate
    const pid = cid + PARTNER_SUFFIX;
    try { await s.call("GET", `/v1/coupons/${pid}`); console.log(`Coupon ${pid} da`); }
    catch {
      await s.call("POST", "/v1/coupons", { id: pid, name: "Gründerpreis mit Creator-Code", amount_off: gruenderPartnerRabattCent(p.preis, p.gruenderpreis ?? p.preis), currency: "eur", duration: "repeating", duration_in_months: p.gruenderMonate ?? 12, applies_to: { products: [produktId(plan)] }, metadata: { app: "unnoise", plan, preisgruppe: g, partner: "1" } });
      console.log(`Coupon ${pid} angelegt`);
    }
  }
}

// Studienrabatt: ein Coupon für alle Preisgruppen, prozentual, solange das Abo läuft.
try { await s.call("GET", `/v1/coupons/${STUDI_COUPON}`); console.log(`Coupon ${STUDI_COUPON} da`); }
catch {
  await s.call("POST", "/v1/coupons", { id: STUDI_COUPON, name: "Studium und Schule", percent_off: STUDI_RABATT_PROZENT, duration: "forever", applies_to: { products: STUDI_PLAENE.map((p) => produktId(p as BezahlPlan)) }, metadata: { app: "unnoise", rabatt: "studi" } });
  console.log(`Coupon ${STUDI_COUPON} angelegt`);
}

// Creator-Code ohne Gründerpreis: 10 % auf alle Tarife, 12 Monate
try { await s.call("GET", `/v1/coupons/${PARTNER_COUPON}`); console.log(`Coupon ${PARTNER_COUPON} da`); }
catch {
  await s.call("POST", "/v1/coupons", { id: PARTNER_COUPON, name: "Creator-Code", percent_off: PARTNER_RABATT, duration: "repeating", duration_in_months: PARTNER_MONATE, applies_to: { products: BEZAHLPLAENE.map(produktId) }, metadata: { app: "unnoise", partner: "1" } });
  console.log(`Coupon ${PARTNER_COUPON} angelegt`);
}

const portale = (await s.call("GET", "/v1/billing_portal/configurations", { active: true, limit: 100 })).data ?? [];
for (const g of PREISGRUPPEN) {
  if (portale.some((x: any) => x.metadata?.app === "unnoise" && x.metadata?.preisgruppe === g)) { console.log(`Portal ${g} da`); continue; }
  await s.call("POST", "/v1/billing_portal/configurations", {
    name: `Unnoise Preisgruppe ${g.toUpperCase()}`, metadata: { app: "unnoise", preisgruppe: g },
    business_profile: { headline: "Unnoise: Tarif, Zahlungsart und Rechnungen" },
    features: {
      customer_update: { enabled: true, allowed_updates: ["address", "email", "name", "tax_id"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end", cancellation_reason: { enabled: true, options: ["too_expensive", "missing_features", "unused", "too_complex", "switched_service", "other"] } },
      subscription_update: { enabled: true, default_allowed_updates: ["price"], proration_behavior: "create_prorations", schedule_at_period_end: { conditions: [{ type: "decreasing_item_amount" }] },
        products: BEZAHLPLAENE.map((plan) => ({ product: produktId(plan), prices: [preisIds[preisKey(plan, g)]] })) },
    },
  });
  console.log(`Portal ${g} angelegt`);
}
console.log("Fertig. Jetzt noch den Webhook auf <PUBLIC_BASE_URL>/api/stripe/webhook einrichten, mit invoice.paid für Creator-Provisionen (siehe README).");
