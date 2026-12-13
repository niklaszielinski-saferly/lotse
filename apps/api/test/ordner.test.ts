import { test } from "node:test";
import assert from "node:assert/strict";
import { ordne, schluessel, ueberholt, type OAufgabe, type OSchreiben } from "../src/ordner.js";

const tag = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const a = (id: string, kind: string, gegenueber: string | null, o: Partial<OAufgabe> = {}): OAufgabe =>
  ({ id, kind, title: id, due_at: null, amount_cents: null, status: "offen", created_at: tag(0), gegenueber, gegenueber_art: "organisation", ...o });
const d = (id: string, gegenueber: string | null, am: number, offen = 0): OSchreiben =>
  ({ id, title: id, summary: null, received_at: tag(am), source: "mail", gegenueber, gegenueber_art: "organisation", offen, bezug: null });

test("Schlüssel: Rechtsform, Klammern und Domain machen keinen neuen Absender", () => {
  assert.equal(schluessel("Nordpay (Europe) GmbH"), schluessel("Nordpay"));
  assert.equal(schluessel("Stadtwerke Beispielstadt GmbH & Co. KG"), "stadtwerke beispielstadt");
  assert.equal(schluessel(null), "");
});

test("Ordner: Rechnung, Erinnerung und Mahnung sind ein Vorgang, das neueste Schreiben gilt", () => {
  const r = ordne([
    a("rechnung", "zahlung", "Nordpay", { amount_cents: 6490, quelle_am: tag(-20), created_at: tag(0) }),
    a("mahnung", "zahlung", "Nordpay (Europe) GmbH", { amount_cents: 7490, due_at: tag(8), quelle_am: tag(-2), created_at: tag(-1) }),
    a("erinnerung", "zahlung", "Nordpay", { amount_cents: 6990, quelle_am: tag(-9), created_at: tag(0) }),
    a("abo", "kuendigung", "Streamly", { due_at: tag(16) }),
    a("frage", "antwort", "Lukas Meyer", { gegenueber_art: "person", due_at: tag(3) }),
    a("lose", "frist", null),
  ], [d("auszug1", "Stadtsparkasse", -5), d("auszug2", "Stadtsparkasse", -35), d("m1", "Nordpay", -2, 1)], []);
  assert.deepEqual(r.gruppen.map((g) => g.art), ["zahlen", "vertraege", "menschen", "nachlesen"]);
  const nordpay = r.gruppen[0].ordner[0];
  assert.equal(nordpay.name, "Nordpay");
  assert.equal(nordpay.vorgaenge.length, 1);
  assert.equal(nordpay.vorgaenge[0].haupt.id, "mahnung");
  assert.deepEqual(nordpay.vorgaenge[0].frueher.map((x) => x.id), ["erinnerung", "rechnung"]);
  assert.equal(nordpay.offenCents, 7490);
  assert.equal(r.gruppen[3].ordner[0].schreiben.length, 2);
  assert.deepEqual(r.ohne.map((v) => v.haupt.id), ["lose"]);
});

test("Ordner: zwei Termine beim selben Gegenüber bleiben zwei", () => {
  const r = ordne([a("t1", "termin", "Praxis"), a("t2", "termin", "Praxis")], [], []);
  assert.equal(r.gruppen[0].ordner[0].vorgaenge.length, 2);
});

test("Überholt: ältere Schreiben zur selben Sache fallen aus der Übersicht, das neueste zählt sie mit", () => {
  const u = ueberholt([
    a("alt", "zahlung", "Nordpay", { quelle_am: tag(-9) }), a("neu", "zahlung", "Nordpay GmbH", { quelle_am: tag(-1) }),
    a("anders", "zahlung", "Inkasso Beispiel"), a("antwort1", "antwort", "Nordpay"), a("antwort2", "antwort", "Nordpay"),
  ]);
  assert.deepEqual([...u.weg], ["alt"]);
  assert.equal(u.zusammen.get("neu"), 2);
});
