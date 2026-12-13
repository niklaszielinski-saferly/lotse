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
  assert.match(b.body, /^Zwei Briefe brauchen dich: HUK: Beitrag steigt; Finanzamt: Belege fehlen\.$/);
  const c = letterBundle([a, b], 9)!;
  assert.match(c.body, /Den Rest \(9\) habe ich abgelegt\.$/);
});

test("Sekretär: Mahnung zu einer offenen Rechnung wird eingeordnet, eine bloße Kopie bleibt still", async () => {
  const { letterMessage } = await import("../src/push.js");
  const tag = new Date("2027-03-10T14:00:00Z");
  const m = letterMessage({ id: "x", title: "Zahlungserinnerung", from: "Nordpay", urgency: "gelb" }, [], tag, { zugehoerig: [{ title: "Rechnung Nordpay zahlen", due: "2027-03-20" }] })!;
  assert.equal(m.title, "Nachfrage zu offener Sache");
  assert.match(m.body, /^Nordpay hat nochmal geschrieben \(Zahlungserinnerung\)\. Das gehört zu „Rechnung Nordpay zahlen“/);
  assert.equal(letterMessage({ id: "y", title: "Ihre Rechnung als PDF", from: "Nordpay", urgency: "gruen" }, [], tag, { zugehoerig: [{ title: "Rechnung Nordpay zahlen", due: "2027-03-20" }] }), null);
});

test("Wert: Belege zählen weniger als ein Geld-Wort, echte Rechnungen bleiben wichtig", () => {
  const beleg = new RegExp(BELEG_MUSTER, "i"), wichtig = new RegExp(WICHTIG_MUSTER, "i");
  for (const t of ["Beleg für Ihre Zahlung an Uber", "Deine Rechnung von Apple", "Ihre Bestellung wurde versandt", "Dein Kontoauszug ist da"]) assert.ok(beleg.test(t), t);
  for (const t of ["Ihre Telekom Rechnung Dezember", "Beitragsanpassung Ihrer Kfz-Versicherung", "Neuer Abschlag ab Januar", "Wichtige Information zu deiner Mitgliedschaft"]) {
    assert.ok(!beleg.test(t), t); assert.ok(wichtig.test(t), t);
  }
});

test("Ohne KI: die Frage findet passende Aufgaben und Briefe, Füllwörter allein finden nichts", async () => {
  const { trefferOhneKi } = await import("../src/suche.js");
  const aufgaben = [
    { id: "a1", title: "Grundsteuer zahlen", status: "offen", from: "Stadt Musterstadt" },
    { id: "a2", title: "Zahnarzt Termin bestätigen", status: "offen", from: "Praxis Weiß" },
    { id: "a3", title: "Grundsteuer Widerspruch", status: "erledigt", from: "Stadt Musterstadt" },
  ];
  const briefe = [{ id: "d1", title: "Bescheid über Grundsteuer 2027", summary: "Neue Grundsteuer ab Januar", from: "Stadt Musterstadt" }];
  const t = trefferOhneKi("Wann muss ich die Grundsteuer zahlen?", aufgaben, briefe);
  assert.deepEqual(t.map((x) => x.id), ["a1", "d1"]);
  assert.deepEqual(trefferOhneKi("Was gibt's Neues bei mir?", aufgaben, briefe), []);
});

test("Absender ohne KI: Anzeigename, sonst Domain", async () => {
  const { absenderName } = await import("../src/lesen.js");
  assert.equal(absenderName('"PayPal" <service@paypal.de>', "service@paypal.de"), "PayPal");
  assert.equal(absenderName("noreply@mail.musterbank.de", "noreply@mail.musterbank.de"), "Musterbank");
  assert.equal(absenderName(null, "info@stadtwerke-musterstadt.de"), "Stadtwerke-musterstadt");
  assert.equal(absenderName(null, null), null);
});

test("Dieselbe Aufgabe in anderen Worten, aber Monate und Zahlen trennen", async () => {
  const { gleicheAufgabe } = await import("../src/lesen.js");
  assert.ok(gleicheAufgabe("Belege zum Finanzamt einreichen", "Belege beim Finanzamt einreichen"));
  assert.ok(gleicheAufgabe("Entscheiden: FitX kündigen oder behalten", "FitX-Mitgliedschaft überprüfen und ggf. kündigen"));
  assert.ok(!gleicheAufgabe("Rechnung März zahlen", "Rechnung April zahlen"));
  assert.ok(!gleicheAufgabe("Zahnarzttermin bestätigen", "Steuererklärung abgeben"));
  assert.ok(!gleicheAufgabe("Miete zahlen", "Strom zahlen"));
});
