import { test } from "node:test";
import assert from "node:assert/strict";
import { ibanPruefen, findeIban, findeBezug, findeAntwortAdresse, adressePruefen, zahlungAus, vorlageSchreiben, neueFrist, handlungsLabel, beratungZeigen, handlungText, vorlagenFuer } from "../src/handeln.js";
import { parseReading } from "../src/ai.js";

test("Handeln: IBAN nur mit stimmender Prüfziffer und Länge", () => {
  assert.equal(ibanPruefen("DE02 1203 0000 0000 2020 51"), "DE02120300000000202051");
  assert.equal(ibanPruefen("DE03 1203 0000 0000 2020 51"), null, "falsche Prüfziffer");
  assert.equal(ibanPruefen("DE02 1203 0000 0000 2020 5"), null, "zu kurz");
  assert.equal(ibanPruefen("AT61 1904 3002 3457 3201"), "AT611904300234573201");
  assert.equal(ibanPruefen(""), null);
  assert.equal(findeIban("Bitte überweisen Sie auf IBAN: DE02 1203 0000 0000 2020 51 BIC BYLADEM1001"), "DE02120300000000202051");
  assert.equal(findeIban("Kundennummer DE12345678 und sonst nichts"), null);
});

test("Handeln: Bezug, Antwortadresse und Überweisungsdaten aus dem Text", () => {
  const text = "Rechnungsnummer: 2026-114\nKundennummer 55120\nFragen an service@stadtwerke.example oder noreply@x.de\nVerwendungszweck: RE 2026-114";
  assert.equal(findeBezug(text), "Rechnungsnummer 2026-114, Kundennummer 55120");
  assert.equal(findeAntwortAdresse("Bitte nicht antworten: no-reply@shop.de. Kontakt: hilfe@shop.de"), "hilfe@shop.de");
  assert.equal(adressePruefen("noreply@bank.de"), null);
  assert.equal(adressePruefen("Kasse@Stadt.de "), "kasse@stadt.de");
  const z = zahlungAus({ iban: "DE02120300000000202051", empfaenger: "Stadtwerke", verwendungszweck: "" }, text, { empfaenger: "x" });
  assert.deepEqual(z, { empfaenger: "Stadtwerke", iban: "DE02120300000000202051", bic: null, verwendungszweck: "RE 2026-114" });
  assert.equal(zahlungAus({ iban: "DE03120300000000202051" }, null), null, "ungültige IBAN wird nie angeboten");
});

test("Handeln: Vorlagen ohne KI, Fehlendes in Klammern, neue Frist", () => {
  const raten = vorlageSchreiben({ vorlage: "raten", titel: "Rechnung zahlen", betragCents: 45000, bezug: "Rechnungsnummer 7", von: "Firma", name: "Alex", rateCents: 15000, ab: "2027-01-01" });
  assert.match(raten.betreff, /Rechnungsnummer 7: Bitte um Ratenzahlung/);
  assert.match(raten.text, /450,00\s€/);
  assert.match(raten.text, /150,00\s€ zu ermöglichen, beginnend am 1\.1\.2027/);
  assert.match(raten.text, /Alex$/);
  const ohne = vorlageSchreiben({ vorlage: "stundung", titel: "Beitrag", betragCents: null, bezug: null, von: null, name: null, bis: null });
  assert.match(ohne.text, /\[Betrag\]/);
  assert.match(ohne.text, /\[Datum\]/);
  assert.match(ohne.text, /\[dein Name\]$/);
  assert.equal(neueFrist("raten", { ab: "2027-01-01", bis: "2027-02-01" }), "2027-01-01");
  assert.equal(neueFrist("stundung", { bis: "2027-02-01" }), "2027-02-01");
  assert.equal(neueFrist("antwort", { bis: "2027-02-01" }), null);
  assert.deepEqual(vorlagenFuer("zahlung"), ["raten", "stundung", "zahlfrist"]);
});

test("Handeln: Knopf je Aufgabenart, Beratung nur wenn es um mehr geht", () => {
  assert.equal(handlungsLabel({ kind: "zahlung" }), "Bezahlen");
  assert.equal(handlungsLabel({ kind: "frist", source_document_id: "x" }), "Antworten");
  assert.equal(handlungsLabel({ kind: "frist" }), "Um Zeit bitten");
  assert.equal(handlungsLabel({ kind: "sonstiges" }), null);
  assert.equal(beratungZeigen({ offeneZahlungen: 1, text: "Rechnung März" }), false);
  assert.equal(beratungZeigen({ offeneZahlungen: 2, text: "" }), true);
  assert.equal(beratungZeigen({ offeneZahlungen: 1, text: "Inkasso-Schreiben" }), true);
  assert.equal(handlungText({ art: "raten", am: "2026-12-13T10:00:00Z", bis: "2027-01-01" }), "Um Raten gebeten am 13.12.2026, erbeten bis 1.1.2027");
  assert.equal(handlungText({ art: "zahlfrist", am: "2026-12-13T10:00:00Z", bis: "2027-01-02", gesendet: true }), "Um mehr Zeit gebeten am 13.12.2026 (Pearl hat gesendet), erbeten bis 2.1.2027");
});

test("Handeln: Lesen übernimmt IBAN, Bezug und Antwortadresse", () => {
  const r = parseReading({
    title: "Rechnung", summary: "Eine Rechnung.", sender_name: "", sender_kind: "", area: "", urgency: "gruen", werbung: false,
    bezug: "Rechnungsnummer 7", antwort_an: "hilfe@firma.de",
    tasks: [{ kind: "zahlung", title: "Rechnung zahlen", due: "2027-01-15", amount_cents: 4500, excerpt: "zahlbar", iban: "DE02 1203 0000 0000 2020 51", empfaenger: "Firma", verwendungszweck: "RE 7" }],
  });
  assert.equal(r?.bezug, "Rechnungsnummer 7");
  assert.equal(r?.antwortAn, "hilfe@firma.de");
  assert.deepEqual(r?.tasks[0].zahlung, { iban: "DE02 1203 0000 0000 2020 51", empfaenger: "Firma", verwendungszweck: "RE 7" });
});

test("Handeln: Termin zusagen, absagen oder verschieben, als fertiger Entwurf", () => {
  assert.deepEqual(vorlagenFuer("termin"), ["termin_zusagen", "termin_verschieben", "termin_absagen"]);
  const e = { titel: "Videogespräch mit der Beispiel GmbH", betragCents: null, bezug: null, von: "Beispiel GmbH", name: "Alex", terminAm: "2026-12-15" };
  const zu = vorlageSchreiben({ ...e, vorlage: "termin_zusagen" });
  assert.match(zu.text, /am 15\.12\.2026 passt mir gut/);
  assert.ok(!/\[/.test(zu.text), "keine offenen Stellen, damit man direkt senden kann");
  assert.match(vorlageSchreiben({ ...e, vorlage: "termin_absagen" }).text, /muss ich leider absagen/);
  assert.deepEqual(vorlagenFuer("antwort", "Max wegen Verschiebung antworten"), ["termin_zusagen", "termin_verschieben", "termin_absagen", "antwort"]);
  assert.deepEqual(vorlagenFuer("antwort", "Sabine wegen Ablesung antworten"), ["antwort", "mehr_zeit"]);
  assert.match(vorlageSchreiben({ ...e, terminAm: null, vorlage: "termin_zusagen" }).text, /Der vorgeschlagene Termin passt mir gut/);
  assert.equal(handlungText({ art: "termin_zusagen", am: "2026-12-14T08:00:00Z" }), "Zugesagt am 14.12.2026");
});
