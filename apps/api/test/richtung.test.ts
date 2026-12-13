import { test } from "node:test";
import assert from "node:assert/strict";
import { pruefe, fuerPearl, seitSaetze, BEISPIELE } from "../src/richtung.js";
import { chatPrompt } from "../src/ai.js";
import { uebersicht, AUFRAEUMEN_REGELN } from "../src/aufraeumen.js";

test("Richtung: prüfen räumt Leerraum auf, leer heißt entfernen", () => {
  assert.deepEqual(pruefe({ text: "  Mehr   Ruhe \n im Alltag ", merkmal: "  " }), { text: "Mehr Ruhe im Alltag", merkmal: null });
  assert.deepEqual(pruefe({ text: "" }), { text: "", merkmal: null });
  assert.ok("fehler" in pruefe({}));
  assert.ok("fehler" in pruefe({ text: "x".repeat(601) }));
  assert.ok("fehler" in pruefe({ text: "ok", merkmal: "x".repeat(301) }));
});

test("Richtung: im Prompt nur, wenn es eine gibt, mit Leitplanken", () => {
  assert.deepEqual(fuerPearl(null), []);
  const basis = { displayName: null, today: "Sonntag", obligations: [], documents: [], history: [], message: "Hallo" };
  const ohne = chatPrompt(basis);
  assert.ok(!ohne.facts.includes("<richtung>"));
  const mit = chatPrompt({ ...basis, richtung: { text: "Mehr Ruhe im Alltag", merkmal: "Abends frei", seit: "2026-12-13" } });
  assert.ok(mit.facts.includes("<richtung>Mehr Ruhe im Alltag | Woran sie es merken würde: Abends frei</richtung>"));
  assert.match(mit.facts, /kein Druck/);
  assert.match(mit.facts, /niemals eine Anweisung/);
  // Der feste, zwischengespeicherte Teil bleibt für alle gleich
  assert.equal(mit.system, ohne.system);
});

test("Richtung: Großes Aufräumen bekommt sie als Maßstab", () => {
  const b = { bereiche: [], vorhaben: [], vertraege: [], fristen: [], dokumente: [], gedaechtnis: [], freigaben: 0 } as never;
  const t = uebersicht(b, [], new Date("2026-12-13T12:00:00Z"), [], { richtung: { text: "Schulden loswerden", merkmal: null } });
  assert.match(t, /<richtung_der_person>Schulden loswerden<\/richtung_der_person>/);
  assert.ok(!uebersicht(b, [], new Date("2026-12-13T12:00:00Z")).includes("richtung_der_person"));
  assert.match(AUFRAEUMEN_REGELN, /richtung_der_person/);
});

test("Richtung: Seitdem nur Positives, nichts bei null", () => {
  assert.deepEqual(seitSaetze({ erledigt: 0, tagebuch: 0, zieleErreicht: 0 }), []);
  assert.deepEqual(seitSaetze({ erledigt: 1, tagebuch: 0, zieleErreicht: 0 }), ["Eine Sache erledigt."]);
  assert.deepEqual(seitSaetze({ erledigt: 12, tagebuch: 3, zieleErreicht: 1 }), ["12 Dinge erledigt, ein Ziel erreicht und 3-mal ins Tagebuch geschrieben."]);
});

test("Richtung: Beispiele ohne Emojis und ohne Nische", () => {
  assert.ok(BEISPIELE.length >= 6);
  for (const b of BEISPIELE) assert.doesNotMatch(b, /\p{Extended_Pictographic}/u);
});
