/**
 * Legt in Stripe an, was Pearl braucht, und lässt Vorhandenes in Ruhe (beliebig oft ausführbar):
 * 1 Produkt (Pearl), 3 Preise (12 € im Monat, 120 € im Jahr, 10 € im Monat nach dem ersten Jahr, inkl. MwSt.), den Creator-Coupon (10 %, 12 Monate),
 * den Studien-Coupon (30 %, dauerhaft) und eine Kundenportal-Konfiguration (Wechsel Monat/Jahr, Kündigen, Rechnungen).
 * Den Studien-Coupon gibt die App noch nicht aus: erst, wenn ein Prüfdienst den Nachweis übernimmt.
 * Alte Produkte (Lite, Standard, Suite) und Gründer-Coupons werden nicht angefasst; archivieren geht im Stripe-Dashboard.
 *
 *   STRIPE_SECRET_KEY=sk_test_... npm run stripe:einrichten -w @lotse/api
 *
 * Mit einem Live-Schlüssel läuft es nur mit STRIPE_LIVE_OK=1.
 */
import { StripeZahlung, BEZAHLPLAENE, produktId, preisKey, folgeKey, STUDI_COUPON, PORTAL_KENNUNG, type BezahlPlan } from "./stripe.js";
import { INTERVALLE, plaene, preis, STUDI_PLAENE, STUDI_RABATT_PROZENT } from "./plan.js";
import { PARTNER_COUPON, PARTNER_MONATE, PARTNER_RABATT } from "./partner.js";

const key = process.env.STRIPE_SECRET_KEY?.trim();
if (!key) { console.error("STRIPE_SECRET_KEY fehlt."); process.exit(1); }
const s = new StripeZahlung(key, "unbenutzt");
if (!s.testmodus && process.env.STRIPE_LIVE_OK !== "1") { console.error("Das ist ein Live-Schlüssel. Zum Bestätigen STRIPE_LIVE_OK=1 setzen."); process.exit(1); }

const preisIds: Record<string, string> = {};

for (const plan of BEZAHLPLAENE) {
  const id = produktId(plan);
  const name = `Unnoise ${plaene().find((p) => p.id === plan)!.name}`;
  try { await s.call("GET", `/v1/products/${id}`); console.log(`Produkt ${id} da`); }
  catch {
    await s.call("POST", "/v1/products", { id, name, tax_code: "txcd_10103000", metadata: { app: "unnoise", plan } });
    console.log(`Produkt ${id} angelegt`);
  }
  for (const intervall of INTERVALLE) {
    const lk = preisKey(plan, intervall);
    const betrag = preis(plan, intervall) * 100;
    const da = (await s.call("GET", "/v1/prices", { "lookup_keys[]": lk, active: true })).data?.[0];
    if (da && da.unit_amount === betrag) { preisIds[lk] = da.id; console.log(`Preis ${lk} da`); continue; }
    // Neuer Betrag: neuer Preis übernimmt den Lookup-Key, bestehende Abos behalten ihren alten Preis
    const neu = await s.call("POST", "/v1/prices", { product: id, currency: "eur", unit_amount: betrag, recurring: { interval: intervall === "jahr" ? "year" : "month" }, tax_behavior: "inclusive", lookup_key: lk, transfer_lookup_key: !!da, nickname: `${name}, ${intervall === "jahr" ? "jährlich" : "monatlich"}`, metadata: { app: "unnoise", plan, intervall } });
    preisIds[lk] = neu.id; console.log(`Preis ${lk} angelegt`);
  }
  // Folgepreis fürs Jahresabo nach dem ersten Jahr: ein Zwölftel des Jahrespreises, monatlich
  const fk = folgeKey(plan);
  const fBetrag = Math.round((preis(plan, "jahr") * 100) / 12);
  const fDa = (await s.call("GET", "/v1/prices", { "lookup_keys[]": fk, active: true })).data?.[0];
  if (fDa && fDa.unit_amount === fBetrag) console.log(`Preis ${fk} da`);
  else {
    await s.call("POST", "/v1/prices", { product: id, currency: "eur", unit_amount: fBetrag, recurring: { interval: "month" }, tax_behavior: "inclusive", lookup_key: fk, transfer_lookup_key: !!fDa, nickname: `${name}, monatlich nach dem ersten Jahr`, metadata: { app: "unnoise", plan, intervall: "jahr_folge" } });
    console.log(`Preis ${fk} angelegt`);
  }
}

// Studienrabatt: prozentual, solange das Abo läuft
try { await s.call("GET", `/v1/coupons/${STUDI_COUPON}`); console.log(`Coupon ${STUDI_COUPON} da`); }
catch {
  await s.call("POST", "/v1/coupons", { id: STUDI_COUPON, name: "Studium und Schule", percent_off: STUDI_RABATT_PROZENT, duration: "forever", applies_to: { products: STUDI_PLAENE.map((p) => produktId(p as BezahlPlan)) }, metadata: { app: "unnoise", rabatt: "studi" } });
  console.log(`Coupon ${STUDI_COUPON} angelegt`);
}

// Creator-Code: 10 % für 12 Monate
try { await s.call("GET", `/v1/coupons/${PARTNER_COUPON}`); console.log(`Coupon ${PARTNER_COUPON} da`); }
catch {
  await s.call("POST", "/v1/coupons", { id: PARTNER_COUPON, name: "Creator-Code", percent_off: PARTNER_RABATT, duration: "repeating", duration_in_months: PARTNER_MONATE, applies_to: { products: BEZAHLPLAENE.map(produktId) }, metadata: { app: "unnoise", partner: "1" } });
  console.log(`Coupon ${PARTNER_COUPON} angelegt`);
}

const portale = (await s.call("GET", "/v1/billing_portal/configurations", { active: true, limit: 100 })).data ?? [];
if (portale.some((x: any) => x.metadata?.app === "unnoise" && x.metadata?.tarif === PORTAL_KENNUNG)) console.log("Portal da");
else {
  await s.call("POST", "/v1/billing_portal/configurations", {
    name: "Unnoise Pearl", metadata: { app: "unnoise", tarif: PORTAL_KENNUNG },
    business_profile: { headline: "Unnoise: Abo, Zahlungsart und Rechnungen" },
    features: {
      customer_update: { enabled: true, allowed_updates: ["address", "email", "name", "tax_id"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end", cancellation_reason: { enabled: true, options: ["too_expensive", "missing_features", "unused", "too_complex", "switched_service", "other"] } },
      // Wechsel zwischen monatlich und jährlich
      subscription_update: { enabled: true, default_allowed_updates: ["price"], proration_behavior: "create_prorations",
        products: BEZAHLPLAENE.map((plan) => ({ product: produktId(plan), prices: INTERVALLE.map((i) => preisIds[preisKey(plan, i)]) })) },
    },
  });
  console.log("Portal angelegt");
}
console.log("Fertig. Jetzt noch den Webhook auf <PUBLIC_BASE_URL>/api/stripe/webhook einrichten, mit invoice.paid für Creator-Provisionen (siehe README).");
