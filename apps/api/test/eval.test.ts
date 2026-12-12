import { test } from "node:test";
import assert from "node:assert/strict";
import { ClaudeProvider } from "../src/ai.js";
import { MockTransport } from "../src/ki-mock.js";
import { FAELLE, PERSONEN } from "../src/eval/faelle.js";
import { bewerte, laufeAblage, orteFuer, tonHinweise, zusammenfassung } from "../src/eval/ablage.js";

test("Testset: jede Erwartung passt zu den Orten der Person", () => {
  assert.ok(FAELLE.length >= 20);
  assert.ok(new Set(FAELLE.map((f) => f.person)).size >= 5, "Fälle aus mindestens fünf verschiedenen Leben");
  for (const f of FAELLE) {
    const p = PERSONEN.find((x) => x.id === f.person);
    assert.ok(p, f.person);
    const namen = orteFuer(p).map((o) => o.name);
    for (const e of f.erwartet) if (e !== null && e !== "neu") assert.ok(namen.includes(e), `${f.satz}: ${e}`);
    if (f.erwartet.includes("neu")) assert.ok(f.neuNamen?.length, `${f.satz}: neuNamen fehlen`);
  }
});

test("Bewertung: bestehender Ort, neuer Bereich, nirgends", () => {
  const uni = FAELLE.find((f) => f.satz.includes("Masterarbeit"))!;
  assert.equal(bewerte(uni, { art: "bereich", name: "Arbeit" }), false, "Uni unter Arbeit ist falsch");
  assert.equal(bewerte(uni, { art: "neu", name: "Studium" }), true);
  assert.equal(bewerte(uni, { art: "neu", name: "Hobbys" }), false);
  const hallo = FAELLE.find((f) => f.erwartet.length === 1 && f.erwartet[0] === null)!;
  assert.equal(bewerte(hallo, null), true);
  assert.equal(bewerte(hallo, { art: "bereich", name: "Sport" }), false);
});

test("Ton: aufgeladene Wörter fallen auf, ruhige Sätze nicht", () => {
  assert.deepEqual(tonHinweise("Die Mahnung ist über 80 Euro. Zahl sie bis Freitag, dann ist es erledigt."), []);
  assert.ok(tonHinweise("Keine Sorge, das ist nicht schlimm!").length >= 3);
});

test("Lauf gegen den Mock: zählt richtig und bricht bei Fehlern nicht ab", async () => {
  const t = new MockTransport();
  // Erster Fall richtig (Promotion = B1), zweiter falsch, dritter wirft
  t.dann(JSON.stringify({ antwort: "Notiert.", belege: [], ablage: { ziel: "B1", neuer_bereich: "", aufgaben: [] } }),
    JSON.stringify({ antwort: "Super!", belege: [], ablage: { ziel: "B1", neuer_bereich: "", aufgaben: [] } }),
    () => { throw new Error("weg"); });
  const e = await laufeAblage(new ClaudeProvider(t), FAELLE.slice(0, 3));
  assert.deepEqual(e.map((x) => x.richtig), [true, false, false]);
  assert.deepEqual(e[1].ton, ["!", "Super"]);
  assert.equal(e[2].fehler, "weg");
  assert.equal(zusammenfassung(e).richtig, 1);
});
