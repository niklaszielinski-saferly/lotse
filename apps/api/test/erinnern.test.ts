import { test } from "node:test";
import assert from "node:assert/strict";

const jetzt = new Date("2026-12-13T12:00:00Z");
const vor = (tage: number) => new Date(jetzt.getTime() - tage * 86_400_000);
import { mische } from "../src/erinnern.js";
import { leseFestigung, festigText } from "../src/ai.js";

test("Erinnern: passende zuerst gewählt, neueste dazu, ohne Doppelte, höchstens 80, neueste zuerst", () => {
  const e = (id: string, tage: number) => ({ id, text: id, privat: false, created_at: vor(tage) });
  const neueste = Array.from({ length: 80 }, (_, i) => e(`n${i}`, i));
  const passend = [e("alt", 500), e("n3", 3)];
  const m = mische(passend, neueste);
  assert.equal(m.length, 80);
  assert.ok(m.some((x) => x.id === "alt"), "die passende alte Erinnerung ist dabei");
  assert.equal(new Set(m.map((x) => x.id)).size, 80);
  assert.equal(m[0].id, "n0");
  assert.equal(m.at(-1)!.id, "alt");
});

test("Festigen: Antwort wird geprüft, ersetzt nur mit gültigem Kürzel, Doppeltes fliegt raus", () => {
  const ged = [{ code: "G1", id: "g1", text: "Wohnt in Halle", privat: false, seit: "2026-01-01" }];
  const f = leseFestigung({ thema: "Umzug", essenz: "Zieht nach Leipzig.", merken: [{ text: "Wohnt in Leipzig", privat: false, ersetzt: "G1" }, { text: "Wohnt in Halle", privat: false, ersetzt: "" }, { text: "Neu", privat: false, ersetzt: "G9" }] }, ged)!;
  assert.equal(f.merken.length, 2);
  assert.equal(f.merken[0].ersetzt, "g1");
  assert.equal(f.merken[1].ersetzt, null);
  assert.equal(leseFestigung({ thema: "x", essenz: "", merken: [] }, ged), null);
  const zwei = [...ged, { code: "G2", id: "g2", text: "Lebt in Halle", privat: false, seit: "2026-02-01" }];
  const z = leseFestigung({ thema: "", essenz: "Bestätigt den Wohnort.", merken: [{ text: "Wohnt in Halle an der Saale", privat: false, ersetzt: "G1, G2" }] }, zwei)!;
  assert.equal(z.merken[0].ersetzt, "g1");
  assert.deepEqual(z.merken[0].auch, ["g2"]);
  assert.match(festigText({ nachrichten: [{ role: "user", content: "Hallo" }], gedaechtnis: ged }), /G1 \| 2026-01-01 \| Wohnt in Halle[\s\S]*Person: Hallo/);
});
