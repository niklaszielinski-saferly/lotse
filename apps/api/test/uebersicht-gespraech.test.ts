import { test } from "node:test";
import assert from "node:assert/strict";
import { chatPrompt } from "../src/ai.js";

test("Aus der Übersicht geschrieben: Pearl weiß, welche Sache gerade gezeigt wird", () => {
  const basis = { displayName: null, today: "Sonntag", obligations: [], documents: [], history: [], message: "Kann das warten?" };
  assert.doesNotMatch(chatPrompt(basis).facts, /schreibt aus der Übersicht/);
  const mit = chatPrompt({ ...basis, bezug: "11111111-2222-3333-4444-555555555555" }).facts;
  assert.match(mit, /schreibt aus der Übersicht/);
  assert.match(mit, /F:11111111-2222-3333-4444-555555555555/);
  // Der feste Teil bleibt gleich, damit er zwischengespeichert bleibt
  assert.equal(chatPrompt(basis).system, chatPrompt({ ...basis, bezug: "11111111-2222-3333-4444-555555555555" }).system);
});
