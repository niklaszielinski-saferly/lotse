import { test } from "node:test";
import assert from "node:assert/strict";
import { aktivitaet, aehnlich, ausduennen, fristWichtig, zusammen, QUER_JE_PUNKT } from "../src/gehirn.js";

const jetzt = new Date("2026-12-13T12:00:00Z");
const vor = (tage: number) => new Date(jetzt.getTime() - tage * 86_400_000);

test("Aktivität verblasst mit der Zeit, verschwindet aber nicht", () => {
  const a = aktivitaet([{ id: "neu", am: vor(0), gewicht: 1 }, { id: "alt", am: vor(90), gewicht: 1 }, { id: "uralt", am: vor(400), gewicht: 1 }], jetzt);
  assert.ok(a.get("neu")! > a.get("alt")!);
  assert.ok(a.get("alt")! > a.get("uralt")!);
  assert.ok(a.get("alt")! > 0);
});

test("Nutzung stärkt: mehr Spuren, mehr Aktivität, höchstens 1", () => {
  const viele = Array.from({ length: 20 }, () => ({ id: "x", am: vor(1), gewicht: 1 }));
  const a = aktivitaet([...viele, { id: "y", am: vor(1), gewicht: 1 }], jetzt);
  assert.ok(a.get("x")! > a.get("y")!);
  assert.ok(a.get("x")! <= 1);
});

test("Wichtigkeit hängt an der Art und der Nähe der Frist, nicht an Nutzung", () => {
  assert.equal(fristWichtig({ id: "1", kind: "kuendigung", urgency: "rot" }), 1);
  assert.ok(fristWichtig({ id: "1", kind: "frist", urgency: "gruen" }) > fristWichtig({ id: "2", kind: "sonstiges", urgency: "gruen" }));
});

test("Was in derselben Antwort vorkommt, verbindet sich; öfter heißt stärker", () => {
  const q = zusammen([{ ids: ["d:a", "d:b"], am: vor(1) }, { ids: ["d:b", "d:a"], am: vor(2) }, { ids: ["d:a", "o:c"], am: vor(1) }], jetzt);
  const ab = q.find((l) => l.a === "d:a" && l.b === "d:b")!, ac = q.find((l) => l.a === "d:a" && l.b === "o:c")!;
  assert.ok(ab.w > ac.w);
});

test("Ähnlichkeit erst ab der Suchschwelle", () => {
  const q = aehnlich([{ a: "x", b: "y", naehe: 0.5 }, { a: "x", b: "z", naehe: 0.3 }], 0.42);
  assert.deepEqual(q.map((l) => l.b), ["y"]);
});

test("Ausdünnen: keine Doppelten, nur vorhandene Punkte, höchstens drei je Punkt", () => {
  const da = new Set(["m", "a", "b", "c", "d", "e"]);
  const quer = ["a", "b", "c", "d", "e"].map((x, i) => ({ a: "m", b: x, w: 0.5 + i / 100, quer: "zusammen" as const }));
  quer.push({ a: "a", b: "weg", w: 1, quer: "zusammen" });
  const aus = ausduennen(quer, [{ a: "e", b: "m" }], da);
  assert.equal(aus.filter((l) => l.a === "m" || l.b === "m").length, QUER_JE_PUNKT);
  assert.ok(!aus.some((l) => l.b === "e"));
  assert.ok(!aus.some((l) => l.b === "weg"));
});
