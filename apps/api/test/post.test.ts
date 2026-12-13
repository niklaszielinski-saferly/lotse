import { test } from "node:test";
import assert from "node:assert/strict";
import { letterBundle } from "../src/push.js";
import { BELEG_MUSTER, WICHTIG_MUSTER } from "../src/lesen.js";

test("Post-Mitteilungen: mehrere Briefe einer Runde werden eine Mitteilung", () => {
  assert.equal(letterBundle([]), null);
  const a = { title: "Neuer Brief braucht dich", body: "HUK: Beitrag steigt. Kündigung prüfen.", tag: "brief-1" };
  assert.deepEqual(letterBundle([a]), a);
  const b = letterBundle([a, { title: "Wichtiger Brief", body: "Finanzamt: Belege fehlen. Belege schicken.", tag: "brief-2" }])!;
  assert.equal(b.title, "Wichtige Post");
  assert.match(b.body, /^2 Briefe: HUK: Beitrag steigt; Finanzamt: Belege fehlen\.$/);
});

test("Wert: Belege zählen weniger als ein Geld-Wort, echte Rechnungen bleiben wichtig", () => {
  const beleg = new RegExp(BELEG_MUSTER, "i"), wichtig = new RegExp(WICHTIG_MUSTER, "i");
  for (const t of ["Beleg für Ihre Zahlung an Uber", "Deine Rechnung von Apple", "Ihre Bestellung wurde versandt", "Dein Kontoauszug ist da"]) assert.ok(beleg.test(t), t);
  for (const t of ["Ihre Telekom Rechnung Dezember", "Beitragsanpassung Ihrer Kfz-Versicherung", "Neuer Abschlag ab Januar", "Wichtige Information zu deiner Mitgliedschaft"]) {
    assert.ok(!beleg.test(t), t); assert.ok(wichtig.test(t), t);
  }
});
