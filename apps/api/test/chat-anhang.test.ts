import test from "node:test";
import assert from "node:assert/strict";
import { leseChatAnhang } from "../src/app.js";
import { chatPrompt, leseAnhangAblegen } from "../src/ai.js";

test("Chat-Anhang: Bilder und PDFs gehen, alles andere nicht", () => {
  assert.equal(leseChatAnhang(undefined), null);
  const a = leseChatAnhang({ mime: "image/jpeg", daten: Buffer.from("abc").toString("base64") });
  assert.equal(a?.mime, "image/jpeg");
  assert.throws(() => leseChatAnhang({ mime: "text/html", daten: "YWJj" }));
  assert.throws(() => leseChatAnhang({ mime: "application/pdf", daten: "" }));
});

test("Chat-Anhang: abgelegt wird nur, wenn Pearl es ausdrücklich als Post erkennt", () => {
  assert.equal(leseAnhangAblegen(JSON.stringify({ antwort: "x", anhang_ablegen: true })), true);
  assert.equal(leseAnhangAblegen(JSON.stringify({ antwort: "x", anhang_ablegen: false })), false);
  assert.equal(leseAnhangAblegen("kein json"), false);
});

test("Pearl ist thematisch offen und bekommt Anhang-Regeln nur mit Anhang", () => {
  const basis = { displayName: null, today: "Sonntag", obligations: [], documents: [], history: [], message: "Hi" };
  const ohne = chatPrompt(basis).system;
  assert.match(ohne, /alles, was eine gute allgemeine KI kann/);
  assert.match(ohne, /Hausaufgaben/);
  assert.doesNotMatch(ohne, /angehängt/);
  const mit = chatPrompt({ ...basis, anhang: { mime: "image/jpeg", data: Buffer.from("x") } }).system;
  assert.match(mit, /anhang_ablegen ist nur true/);
});
