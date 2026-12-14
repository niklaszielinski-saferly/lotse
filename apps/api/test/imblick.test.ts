import { test } from "node:test";
import assert from "node:assert/strict";
import { blickZeilen, naechsteMeldung, wannDe, seitDe, MAX_ZEILEN, type BlickDaten } from "../src/imblick.js";

// Montag, 14.12.2026, 11:00 Berlin
const jetzt = new Date("2026-12-14T10:00:00Z");
const tag = (n: number, h = 11) => new Date(Date.UTC(2026, 11, 14 + n, h - 1));
const leer = (): BlickDaten => ({ postfaecher: [], offen: [], sendungen: [], syncMinuten: 10 });

test("Wann und seit, in Berlin gerechnet", () => {
  assert.equal(wannDe(tag(0), jetzt), "heute");
  assert.equal(wannDe(tag(1), jetzt), "morgen");
  assert.equal(wannDe(tag(4), jetzt), "Freitag");
  assert.equal(wannDe(tag(9), jetzt), "am 23. Dezember");
  assert.equal(wannDe(tag(-3), jetzt), "seit 3 Tagen überfällig");
  assert.equal(seitDe(new Date(jetzt.getTime() - 4 * 60_000), jetzt), "vor 4 Minuten");
});

test("Nichts da: keine Zeilen, Meldung für morgen früh", () => {
  assert.deepEqual(blickZeilen(leer(), jetzt), []);
  assert.match(naechsteMeldung(leer(), jetzt), /Morgen früh/);
});

test("Fristen, Termine, Antworten und Postfach in ruhiger Reihenfolge", () => {
  const d = leer();
  d.postfaecher = [{ email: "a@b.de", last_sync_at: new Date(jetzt.getTime() - 4 * 60_000), last_error: null }];
  d.offen = [
    { id: "f1", kind: "zahlung", title: "Stromabschlag Dezember", due_at: tag(4), handlung: null, gegenueber: "Stadtwerke" },
    { id: "f2", kind: "frist", title: "Rückmeldung Semester", due_at: tag(12), handlung: null, gegenueber: null },
    { id: "f3", kind: "frist", title: "Weit weg", due_at: tag(40), handlung: null, gegenueber: null },
    { id: "t1", kind: "termin", title: "Zahnarzt", due_at: new Date("2026-12-16T09:30:00Z"), handlung: null, gegenueber: null },
    { id: "r1", kind: "zahlung", title: "Inkasso", due_at: tag(2), handlung: { art: "raten", bis: "2027-01-01" }, gegenueber: "PayPal" },
  ];
  const z = blickZeilen(d, jetzt);
  assert.deepEqual(z.map((x) => x.art), ["fristen", "termine", "antworten", "postfach"]);
  assert.equal(z[0].titel, "2 Fristen");
  assert.match(z[0].zusatz, /Als Nächstes Stromabschlag Dezember, Freitag\./);
  assert.match(z[1].zusatz, /Zahnarzt, Mittwoch, 10:30 Uhr/);
  assert.equal(z[2].titel, "Antwort von PayPal");
  assert.match(z[2].zusatz, /um Raten gebeten, erste Rate am 1. Januar/);
  assert.equal(z[2].ziel, "handeln/r1");
  assert.match(z[3].zusatz, /vor 4 Minuten nachgesehen\. Ich schaue alle 10 Minuten/);
  // Eine Frist mit erbetener Zeit zählt nicht doppelt als Frist
  assert.ok(!z[0].zusatz.includes("Inkasso"));
});

test("Morgen fällig: Pearl sagt, dass sie heute Abend erinnert", () => {
  const d = leer();
  d.offen = [{ id: "f1", kind: "frist", title: "Antrag abgeben", due_at: tag(1), handlung: null, gegenueber: null }];
  assert.match(naechsteMeldung(d, jetzt), /Heute Abend erinnere ich dich an Antrag abgeben, das morgen fällig ist/);
});

test("Höchstens fünf Zeilen, mehrere Antworten gebündelt", () => {
  const d = leer();
  d.postfaecher = [{ email: "a@b.de", last_sync_at: null, last_error: null }];
  d.offen = [{ id: "f1", kind: "frist", title: "A", due_at: tag(3), handlung: null, gegenueber: null },
    { id: "t1", kind: "termin", title: "B", due_at: tag(2), handlung: null, gegenueber: null }];
  d.sendungen = [1, 2, 3].map((i) => ({ id: `s${i}`, an: `x${i}@y.de`, betreff: "Re", gesendet_at: new Date(jetzt.getTime() - i * 86_400_000), nachfassen_am: null, gegenueber: null }));
  d.routinen = [{ id: "r1", text: "Miete prüfen", naechste_am: tag(17, 9) }, { id: "r2", text: "Pflanzen gießen", naechste_am: tag(2, 18) }];
  const z = blickZeilen(d, jetzt);
  assert.equal(z.length, MAX_ZEILEN);
  assert.equal(z.filter((x) => x.art === "antworten").length, 1);
  assert.match(z.find((x) => x.art === "antworten")!.titel, /^3 Antworten/);
});
