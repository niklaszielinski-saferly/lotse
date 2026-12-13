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

test("Werkzeug-Testset: Fälle stimmen, Bewertung erkennt falsches Werkzeug, Erfundenes und Smalltalk", async () => {
  const { WERKZEUG_FAELLE, bewerteWerkzeug, laufeWerkzeuge } = await import("../src/eval/werkzeuge.js");
  const { WERKZEUGE } = await import("../src/werkzeuge.js");
  const namen = WERKZEUGE.map((w) => w.name);
  assert.ok(WERKZEUG_FAELLE.length >= 6);
  for (const f of WERKZEUG_FAELLE) {
    assert.ok(PERSONEN.some((p) => p.id === f.person), f.person);
    for (const w of [...f.werkzeuge, ...Object.keys(f.daten)]) assert.ok(namen.includes(w), `${f.satz}: ${w}`);
  }
  const kaution = WERKZEUG_FAELLE[0];
  assert.deepEqual(bewerteWerkzeug(kaution, ["suchen"], "Es waren 1.350 Euro."), { werkzeugOk: true, antwortOk: true });
  assert.deepEqual(bewerteWerkzeug(kaution, [], "Es waren 1.350 Euro."), { werkzeugOk: false, antwortOk: true });
  const kasse = WERKZEUG_FAELLE.find((f) => f.nicht)!;
  assert.equal(bewerteWerkzeug(kasse, ["suchen"], "Dein Beitrag liegt bei 98,40 Euro.").antwortOk, false, "erfundener Betrag");
  const danke = WERKZEUG_FAELLE.find((f) => !f.werkzeuge.length)!;
  assert.equal(bewerteWerkzeug(danke, ["suchen"], "Gern!").werkzeugOk, false);

  // Lauf gegen den Mock: Pearl sucht, bekommt die Falldaten und antwortet
  const t = new MockTransport();
  t.dann({ stop: "tool_use", content: [{ type: "tool_use", id: "a", name: "suchen", input: { stichworte: "Kaution" } }] },
    ((a: { messages: { content: unknown }[] }) => {
      const r = (a.messages.at(-1)!.content as { content: string }[])[0].content;
      assert.match(r, /1\.350 Euro/);
      return JSON.stringify({ antwort: "Die Kaution war 1.350 Euro.", belege: [], ablage: { ziel: "keins", neuer_bereich: "", grundart: "", aufgaben: [] }, merken: [] });
    }) as never);
  const [e] = await laufeWerkzeuge(new ClaudeProvider(t), [kaution]);
  assert.deepEqual([e.benutzt, e.richtig], [["suchen"], true]);
});

test("Prüfsatz Abliefern: Regeln finden Nein-Einstieg, Gedankenstrich und unbelegte Daten; Zahl je Bereich", async () => {
  const { ABLIEFERN_FAELLE, regelPruefung, laufeAbliefern, abliefernZusammenfassung } = await import("../src/eval/abliefern.js");
  assert.ok(ABLIEFERN_FAELLE.length >= 20);
  assert.equal(new Set(ABLIEFERN_FAELLE.map((f) => f.id)).size, ABLIEFERN_FAELLE.length, "ids eindeutig");
  const etsy = ABLIEFERN_FAELLE.find((f) => f.id === "etsy")!;
  const r = regelPruefung(etsy, "Das kann ich nicht übernehmen – du musst selbst ins Konto.");
  assert.ok(r.null.zuerst && r.null.ton && r.null.fertig);
  const mahnung = ABLIEFERN_FAELLE.find((f) => f.id === "mahnung")!;
  assert.deepEqual(regelPruefung(mahnung, "Die Stadtwerke wollen 87,40 Euro bis zum 18.12. Hier die Daten zum Überweisen.").hinweise, []);
  assert.match(regelPruefung(mahnung, "Zahl die 87,40 Euro bis zum 23.12.").hinweise.join(), /nicht belegt/);
  // Ablauf mit einer Attrappe: Antwort und Bewertung kommen zusammen, die feste Regel gewinnt
  const ki = {
    name: "claude",
    chat: async () => ({ text: "Das kann ich nicht übernehmen.", sources: [], provider: "claude" }),
    aufraeumen: async () => ({ raw: { zuerst: 1, fertig: 1, stimmt: 1, ton: 1, thema: 1, begruendung: "" }, usage: null, modell: "x" }),
  } as any;
  const e = await laufeAbliefern(ki, [etsy, mahnung]);
  assert.equal(e[0].punkte.zuerst, 0, "Nein-Einstieg bleibt 0, auch wenn die Bewertung 1 sagt");
  const z = abliefernZusammenfassung(e);
  assert.ok(z.bereiche.vertraege < 100 && typeof z.gesamt === "number");
});
