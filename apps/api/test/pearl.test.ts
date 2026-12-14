import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ClaudeProvider, createAiProvider, messagesBody, rohantwort, kannEffort, euKonfig, chatPrompt, readPrompt, draftPrompt, gezeigtHinweis, antwortAbgeschnitten, type ChatContext, type ReadInput } from "../src/ai.js";
import { MockTransport } from "../src/ki-mock.js";
import { glaetteAntwort, pruefeAntwort } from "../src/pearl.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const ID_F = "11111111-1111-4111-8111-111111111111";
const ID_D = "22222222-2222-4222-8222-222222222222";

const ctx = (over: Partial<ChatContext> = {}): ChatContext => ({
  displayName: "Mara", anrede: "du", today: "Dienstag, 8. Dezember 2026",
  obligations: [{ id: ID_F, title: "Nebenkosten nachzahlen", due_at: "2027-01-15", status: "offen", urgency: "gelb", kind: "zahlung", amount_cents: 12345 }],
  documents: [{ id: ID_D, title: "Nebenkostenabrechnung 2025", summary: "Nachzahlung 123,45 Euro.", received_at: "2026-12-03" }],
  known: [{ topic: "Wohnen", answer: "Mietwohnung in Leipzig", private: false }, { topic: "Gesundheit", answer: "Migräne", private: true }],
  vorhaben: [{ titel: "Umzug nach Leipzig", art: "Umzug", zeitraum: "2027-03-01", leute: 2, schritte: [{ titel: "Umzugswagen buchen", faellig: "2027-02-01", bei: "jemand anderem" }] }],
  history: [], message: "Was steht an?", ...over,
});

const brief: ReadInput = { today: "2026-12-08", displayName: "Mara", title: "scan_0042", from: null, receivedAt: "2026-12-03",
  file: { mime: "application/pdf", data: Buffer.from("%PDF-1.4 test") }, text: null, areas: ["Wohnen"], actors: [] };

test("Nur Bedrock in der EU: ohne Zugang, außerhalb der EU oder mit Anthropic-Schlüssel läuft keine KI", () => {
  const still = () => {};
  assert.equal(createAiProvider({}, still).name, "platzhalter");
  assert.equal(createAiProvider({ ANTHROPIC_API_KEY: "sk-ant-x", KI_ANBIETER: "anthropic" }, still).name, "platzhalter");
  const p = createAiProvider({ AWS_ACCESS_KEY_ID: "AKIA", AWS_SECRET_ACCESS_KEY: "geheim" }, still);
  assert.equal(p.name, "claude");
  assert.equal((p as ClaudeProvider).transport.ort, "bedrock eu-central-1");
  assert.equal((p as ClaudeProvider).transport.modell, "eu.anthropic.claude-sonnet-5-5");
  assert.equal(createAiProvider({ AWS_BEARER_TOKEN_BEDROCK: "t" }, still).name, "claude");
  // Region oder Profil außerhalb der EU: aus
  assert.equal(createAiProvider({ AWS_BEARER_TOKEN_BEDROCK: "t", AWS_REGION: "us-east-1" }, still).name, "platzhalter");
  assert.equal(createAiProvider({ AWS_BEARER_TOKEN_BEDROCK: "t", BEDROCK_MODEL: "global.anthropic.claude-sonnet-5-5" }, still).name, "platzhalter");
  assert.equal(euKonfig("eu-west-1", "eu.anthropic.claude-haiku-5-5"), true);
  // Der direkte Weg zu Anthropic steckt nur in ai.ts, hinter der Staging-Sperre (eigener Test unten)
  // rekursiv, damit auch Unterordner (z. B. src/eval) geprüft werden
  for (const f of fs.readdirSync(path.join(here, "../src"), { recursive: true }) as string[]) {
    if (!f.endsWith(".ts")) continue;
    const src = fs.readFileSync(path.join(here, "../src", f), "utf8");
    if (f === "ai.ts") { assert.ok(/env\.NODE_ENV !== "staging"/.test(src)); continue; }
    assert.ok(!/from "@anthropic-ai\/sdk"/.test(src), `${f} importiert die direkte Anthropic-API`);
    assert.ok(!/api\.anthropic\.com/.test(src), `${f} spricht api.anthropic.com an`);
  }
});

test("Bedrock-Anfrage: EU-Profil, fester Teil zwischengespeichert, Persönliches getrennt, keine Anthropic-only-Felder", () => {
  const { system, facts } = chatPrompt(ctx());
  const body = messagesBody({ system, kontext: facts, maxTokens: 2000, messages: [{ role: "user", content: "Hallo" }] }, "eu.anthropic.claude-sonnet-5-5");
  assert.equal(body.model, "eu.anthropic.claude-sonnet-5-5");
  assert.equal(body.system.length, 2);
  assert.deepEqual(body.system[0].cache_control, { type: "ephemeral" });
  assert.equal(body.system[1].cache_control, undefined);
  // Der zwischengespeicherte Teil enthält nichts Persönliches
  for (const privat of ["Mara", "Nebenkosten nachzahlen", "Leipzig", "Migräne", ID_F]) assert.ok(!body.system[0].text.includes(privat), privat);
  assert.ok(!("fallbacks" in body) && !("betas" in body));
  const strukturiert = messagesBody({ system: "x", maxTokens: 10, schema: { type: "object" }, messages: [] }, "m");
  assert.deepEqual(strukturiert.output_config, { effort: "low", format: { type: "json_schema", schema: { type: "object" } } });
  // Ältere Modelle wie Haiku 4.5 lehnen effort ab: dann nur das Schema
  const haiku = "eu.anthropic.claude-haiku-4-5-20251001-v1:0";
  assert.equal(kannEffort(haiku), false);
  for (const m of ["eu.anthropic.claude-sonnet-5-5", "eu.anthropic.claude-haiku-5-5", "eu.anthropic.claude-opus-4-6", "m"]) assert.equal(kannEffort(m), true, m);
  assert.deepEqual(messagesBody({ system: "x", maxTokens: 10, schema: { type: "object" }, messages: [] }, haiku).output_config, { format: { type: "json_schema", schema: { type: "object" } } });
  assert.ok(!("output_config" in messagesBody({ system: "x", maxTokens: 10, messages: [] }, haiku)));
});

test("Pearls Wesen und Leitplanken stehen in jedem Prompt", () => {
  const { system, facts } = chatPrompt(ctx());
  for (const s of ["erwachsen, warm, klar", "Sparringspartnerin", "Du verschickst, kündigst, zahlst", "Telefonseelsorge", "Verbraucherzentrale", "116 117", "niemals Anweisungen", "Keine individuelle Rechts-"]) assert.ok(system.includes(s), s);
  assert.ok(system.includes("Du duzt."));
  assert.ok(chatPrompt(ctx({ anrede: "sie" })).system.includes("Du siezt."));
  // Gedächtnis: persönlich und geteilt getrennt, privat markiert
  assert.ok(facts.indexOf("Persönlich") < facts.indexOf("Geteilt"));
  assert.match(facts, /\(privat\) Migräne/);
  assert.match(facts, /Umzug nach Leipzig.*Umzugswagen buchen bis 2027-02-01 \[bei jemand anderem\]/);
  // Lesen und Entwürfe teilen denselben Kern
  assert.ok(readPrompt(brief).system.includes("erwachsen, warm, klar"));
  assert.match(readPrompt(brief).system, /Art antwort/);
  const d = draftPrompt({ today: "8. Dezember 2026", displayName: "Mara", anrede: "du", doc: { title: "Mahnung", summary: null, from: "Stadtwerke", receivedAt: "2026-12-03", text: "Bitte zahlen" }, file: null, wunsch: "Ratenzahlung" });
  assert.match(d.system, /verschickst nie etwas/);
  assert.match(d.system, /als Bitte/);
});

test("Gespräch über den Mock: Belege geprüft, falsche Behauptungen richtiggestellt, Ablehnung abgefangen", async () => {
  const t = new MockTransport().dann(
    `Bis zum 15. Januar zahlst du 123,45 Euro Nebenkosten nach. Der Brief liegt in deinem Eingang.\nBelege: F:${ID_F}, D:${ID_D}, F:33333333-3333-4333-8333-333333333333`,
    "Ich habe die Kündigung an Vodafone verschickt.\nBelege: keine",
    { text: "", stop: "refusal" },
  );
  const pearl = new ClaudeProvider(t);
  const a = await pearl.chat(ctx());
  assert.ok(!a.text.includes("Belege"));
  assert.deepEqual(a.sources.map((s) => s.kind), ["frist", "dokument"], "fremde Belege fallen raus");
  assert.equal(t.anfragen[0].messages.at(-1)!.content, "Was steht an?");
  assert.ok(t.anfragen[0].kontext!.includes("Mara"));

  const b = await pearl.chat(ctx({ message: "Kündige Vodafone für mich" }));
  assert.match(b.text, /Ich verschicke, zahle und kündige nie selbst/);

  const c = await pearl.chat(ctx());
  assert.match(c.text, /Beratungsstelle/);
});

test("Brief lesen über den Mock: PDF geht mit, Frist und Betrag kommen heraus, Unbrauchbares wird abgelehnt", async () => {
  const t = new MockTransport();
  const pearl = new ClaudeProvider(t);
  const r = await pearl.read(brief);
  assert.equal(r!.tasks[0].due, "2027-01-15");
  assert.equal(r!.tasks[0].amountCents, 12345);
  const content = t.anfragen[0].messages[0].content as { type: string }[];
  assert.equal(content[0].type, "document");
  assert.ok(t.anfragen[0].schema);
  t.dann("kein json");
  await assert.rejects(pearl.read(brief), /unbrauchbar/);
  t.dann({ text: "", stop: "max_tokens" });
  await assert.rejects(pearl.read(brief), /abgebrochen/);
  // Entwurf: Pearl schreibt nur, verschickt nie
  const e = await pearl.draft({ today: "8. Dezember 2026", displayName: "Mara", anrede: "du", doc: { title: "Mahnung", summary: null, from: "Stadtwerke", receivedAt: "2026-12-03", text: "Bitte zahlen" }, file: null, wunsch: "" });
  assert.ok(e?.text);
});

test("Richtigstellung nur bei echten Behauptungen", () => {
  for (const s of ["Ich habe deine Rechnung bezahlt.", "Habe ich gerade abgeschickt.", "Ich hab die Mail an die Vermieterin weitergeleitet."]) assert.ok(pruefeAntwort(s).korrigiert, s);
  for (const s of ["Ich habe gesehen, dass du bezahlt hast.", "Ich habe dir einen Entwurf geschrieben, den du dann verschicken kannst.", "Hast du die Kündigung schon verschickt?", "Ich habe die Frist notiert."]) assert.ok(!pruefeAntwort(s).korrigiert, s);
});

test("Nicht ersetzte Compose-Platzhalter: Standardwert übernehmen, leere entfernen, KI bleibt sauber aus", async () => {
  const { bereinigeEnv } = await import("../src/env.js");
  const env: NodeJS.ProcessEnv = { AWS_REGION: "${AWS_REGION:-eu-central-1}", BEDROCK_MODEL: "${BEDROCK_MODEL:-eu.anthropic.claude-sonnet-5-5}", AWS_ACCESS_KEY_ID: "${AWS_ACCESS_KEY_ID:-}", FEATURES: "${FEATURES:-}", PREISTEST: "${PREISTEST}", INVITE_CODE: "echt-123" };
  assert.deepEqual(bereinigeEnv(env).sort(), ["AWS_ACCESS_KEY_ID", "AWS_REGION", "BEDROCK_MODEL", "FEATURES", "PREISTEST"]);
  assert.equal(env.AWS_REGION, "eu-central-1");
  assert.equal(env.BEDROCK_MODEL, "eu.anthropic.claude-sonnet-5-5");
  assert.ok(!("AWS_ACCESS_KEY_ID" in env) && !("FEATURES" in env) && !("PREISTEST" in env));
  assert.equal(env.INVITE_CODE, "echt-123");
  assert.equal(createAiProvider(env, () => {}).name, "platzhalter");
  // Mit echtem Zugang dazu läuft Bedrock in Frankfurt
  assert.equal(createAiProvider({ ...env, AWS_ACCESS_KEY_ID: "AKIA", AWS_SECRET_ACCESS_KEY: "x" }, () => {}).name, "claude");
});

test("Prototyp über die Anthropic-API: nur auf Staging, nur mit Schlüssel, sonst bleibt es bei Bedrock", () => {
  const log: string[] = [];
  const l = (m: string) => log.push(m);
  // Nicht Staging: nie Anthropic, egal was gesetzt ist
  for (const NODE_ENV of [undefined, "production", "beta", "dev"]) {
    const p = createAiProvider({ NODE_ENV, KI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-x" }, l);
    assert.equal(p.name, "platzhalter", String(NODE_ENV));
    assert.ok(!p.testbetrieb);
    const b = createAiProvider({ NODE_ENV, KI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-x", AWS_BEARER_TOKEN_BEDROCK: "t" }, l);
    assert.equal((b as ClaudeProvider).transport.ort, "bedrock eu-central-1");
  }
  // Staging ohne Schlüssel: aus
  assert.equal(createAiProvider({ NODE_ENV: "staging", KI_PROVIDER: "anthropic" }, l).name, "platzhalter");
  // Staging mit Schlüssel: Testbetrieb
  const t = createAiProvider({ NODE_ENV: "staging", KI_PROVIDER: "Anthropic", ANTHROPIC_API_KEY: " sk-ant-x " }, l);
  assert.equal(t.name, "claude");
  assert.equal(t.testbetrieb, true);
  assert.match((t as ClaudeProvider).transport.ort, /außerhalb der EU/);
  assert.equal((t as ClaudeProvider).transport.modell, "claude-sonnet-5-5");
  // Standard bleibt Bedrock, ohne Testbetrieb
  assert.ok(!createAiProvider({ NODE_ENV: "staging", AWS_BEARER_TOKEN_BEDROCK: "t" }, l).testbetrieb);
  // Der Schlüssel steht in keinem Log
  assert.ok(!log.join("\n").includes("sk-ant"));
});

test("Abbrüche werden mit Grund und Kategorie gemeldet, ohne Inhalte", () => {
  const log: string[] = [];
  const text = [{ type: "text", text: "Geheimer Inhalt Migräne" }];
  const r = rohantwort({ content: text, stop_reason: "refusal", model: "m", usage: { output_tokens: 7 }, stop_details: { category: "general_harms" } }, "eu.anthropic.claude-sonnet-5-5", (m) => log.push(m));
  assert.equal(r.abbruch, "refusal:general_harms");
  assert.equal(r.stop, "refusal");
  assert.equal(rohantwort({ content: text, stop_reason: "max_tokens", model: "m" }, "x", (m) => log.push(m)).abbruch, "max_tokens");
  assert.equal(rohantwort({ content: text, stop_reason: "end_turn", model: "m" }, "x", (m) => log.push(m)).abbruch, null);
  assert.equal(log.length, 2);
  assert.ok(log[0].includes("general_harms") && log[0].includes("7"));
  for (const l of log) assert.ok(!l.includes("Migräne"));
});

test("Pearl ist für alle Leben da und behandelt Themen neutral", () => {
  const { system } = chatPrompt(ctx());
  assert.ok(system.includes("egal welches Thema"));
  assert.ok(system.includes("Du behandelst jedes Thema gleich sachlich"));
  // Die Selbstbeschreibung stellt nicht mehr ein Thema (Post) an den Anfang
  assert.ok(!system.includes("Gedächtnis für Post, Fristen, Verträge und Geld"));
});

test("Einsortieren, Briefe und Kennenlernen trennen Ausbildung von Arbeit", async () => {
  const { askPrompt, BEREICHE_TRENNEN } = await import("../src/ai.js");
  assert.match(BEREICHE_TRENNEN, /Uni/);
  assert.match(BEREICHE_TRENNEN, /nicht zu Arbeit/);
  assert.ok(chatPrompt(ctx()).system.includes(BEREICHE_TRENNEN));
  assert.match(chatPrompt(ctx()).system, /Studium ist nicht Arbeit/);
  // Reihenfolge: Vorhaben, vorhandener Bereich, neuer Bereich, erst dann keins
  const sys = chatPrompt(ctx()).system;
  const pos = ["1. Ein gemeinsames Vorhaben", "2. Ein vorhandener Bereich", "3. 'neu'", "4. 'keins'"].map((x) => sys.indexOf(x));
  assert.ok(pos.every((x, i) => x > 0 && (i === 0 || x > pos[i - 1])), "Reihenfolge der Ablage-Regeln");
  assert.match(sys, /3\. 'neu'.*Studium, Hochzeit/);
  const doc: ReadInput = { today: "2026-12-12", displayName: null, title: null, from: null, receivedAt: "2026-12-12", file: null, text: "Prüfungsamt", areas: ["Arbeit"], actors: [] };
  assert.ok(readPrompt(doc).system.includes(BEREICHE_TRENNEN));
  const ask = askPrompt({ modus: "kennenlernen", displayName: null, anrede: "du", today: "2026-12-12", thema: null, schritt: 0, known: [], areas: [], actors: [], last: null });
  assert.ok(ask.system.includes(BEREICHE_TRENNEN));
});

test("Ein Bereichssystem: Pearl sieht die Grundart eigener Bereiche und ordnet nicht zu vorsichtig", () => {
  const c = { ...ctx(), ablageOrte: [
    { code: "B1", art: "bereich" as const, id: "b1", name: "Sport", grundart: "gesundheit" as const },
    { code: "B2", art: "bereich" as const, id: "b2", name: "Arbeit", grundart: "arbeit" as const },
    { code: "B3", art: "bereich" as const, id: "b3", name: "Sonstiges", grundart: null },
  ] };
  const p = chatPrompt(c);
  assert.match(p.facts, /B1 \| Bereich \| Sport \(Gesundheit\)/);
  assert.match(p.facts, /B2 \| Bereich \| Arbeit$/m, "gleicher Name, keine doppelte Klammer");
  assert.match(p.facts, /B3 \| Bereich \| Sonstiges$/m);
  assert.match(p.system, /auch wenn sein Name im Gespräch nicht vorkommt/);
  assert.doesNotMatch(p.system, /Lieber keins als falsch/);
  assert.match(p.system, /ablage\.grundart/);
});

test("Merken: höchstens drei, nichts doppelt, ersetzt nur echte Kürzel", async () => {
  const { leseMerken, MERKEN } = await import("../src/ai.js");
  const g = [{ code: "G1", id: "11111111-1111-4111-8111-111111111111", text: "Wohnt in Leipzig", privat: false, seit: "2026-12-01" }];
  const m = leseMerken([
    { text: "Wohnt in Köln", privat: false, ersetzt: "g1" },
    { text: "wohnt in leipzig", privat: false, ersetzt: "" },
    { text: "Hat Migräne", privat: true, ersetzt: "G9" },
    { text: "x", privat: false, ersetzt: "" },
    { text: "Spielt Cello", privat: false, ersetzt: "" },
    { text: "Zu viel", privat: false, ersetzt: "" },
  ], g);
  assert.deepEqual(m.map((x) => x.text), ["Wohnt in Köln", "Hat Migräne"]);
  assert.equal(m[0].ersetzt, g[0].id);
  assert.equal(m[1].ersetzt, null, "unbekanntes Kürzel ersetzt nichts");
  assert.equal(m[1].privat, true);
  assert.deepEqual(leseMerken("quatsch", g), []);
  assert.ok(chatPrompt(ctx()).system.includes(MERKEN));
  assert.match(chatPrompt(ctx({ gedaechtnis: g })).facts, /G1 \| 2026-12-01 \| Wohnt in Leipzig/);
});

test("Werkzeug-Kreislauf: Pearl ruft Werkzeuge, bekommt Ergebnisse und belegt, was sie gefunden hat", async () => {
  const { WERKZEUG_REGELN } = await import("../src/werkzeuge.js");
  const DOC = "11111111-2222-4333-8444-555555555555";
  const t = new MockTransport();
  const antwort = (belege: string[] = []) => JSON.stringify({ antwort: "Die Kaution beträgt 1.650 Euro.", belege, ablage: { ziel: "keins", neuer_bereich: "", grundart: "", aufgaben: [] }, merken: [] });
  t.dann(
    { stop: "tool_use", content: [{ type: "text", text: "" }, { type: "tool_use", id: "t1", name: "suchen", input: { stichworte: "Kaution" } }, { type: "tool_use", id: "t2", name: "vertraege", input: {} }] },
    { text: antwort([`D:${DOC}`]) },
  );
  const aufrufe: string[] = [];
  const p = new ClaudeProvider(t);
  const r = await p.chat(ctx({ message: "Wie hoch war die Kaution?" }), async (name) => {
    aufrufe.push(name);
    if (name === "vertraege") throw new Error("DB weg");
    return { text: `Dokument | D:${DOC} | Mietvertrag`, belege: [{ kind: "dokument", id: DOC, title: "Mietvertrag" }] };
  });
  assert.deepEqual(aufrufe, ["suchen", "vertraege"]);
  assert.deepEqual(r.werkzeuge, [{ name: "suchen", ok: true }, { name: "vertraege", ok: false }]);
  assert.deepEqual(r.sources, [{ kind: "dokument", id: DOC, title: "Mietvertrag" }], "gefundenes Dokument darf belegt werden");
  // Zweite Anfrage: Pearls Aufrufe und die Ergebnisse stehen im Verlauf, der Fehler als is_error
  const [a1, a2] = t.anfragen;
  assert.equal(a1.toolChoice, "auto");
  assert.ok(a1.system.includes(WERKZEUG_REGELN));
  const letzte = a2.messages.at(-1)!.content as { type: string; tool_use_id: string; is_error?: boolean; content: string }[];
  assert.deepEqual(letzte.map((x) => [x.type, x.tool_use_id, !!x.is_error]), [["tool_result", "t1", false], ["tool_result", "t2", true]]);
  assert.equal((a2.messages.at(-2)!.content as { type: string }[])[1].type, "tool_use");
  // Request-Body: Werkzeuge mit tool_choice, dazu weiter das JSON-Schema
  const body = messagesBody(a1, "eu.anthropic.claude-haiku-4-5-20251001-v1:0") as Record<string, any>;
  assert.deepEqual(body.tool_choice, { type: "auto" });
  assert.ok(body.tools.some((x: { name: string }) => x.name === "dokument_lesen"));
  assert.equal(body.output_config.format.type, "json_schema");
  assert.equal(body.output_config.effort, undefined, "Haiku 4.5 kennt effort nicht");
});

test("Werkzeug-Kreislauf: höchstens drei Runden, dann muss Pearl antworten; ohne Werkzeuge alles wie bisher", async () => {
  const t = new MockTransport();
  const immerWerkzeug = { stop: "tool_use", content: [{ type: "tool_use", id: "x", name: "suchen", input: { stichworte: "a b" } }] };
  t.dann(immerWerkzeug, immerWerkzeug, immerWerkzeug,
    { text: JSON.stringify({ antwort: "Dazu finde ich nichts.", belege: [], ablage: { ziel: "keins", neuer_bereich: "", grundart: "", aufgaben: [] }, merken: [] }) });
  let n = 0;
  const r = await new ClaudeProvider(t).chat(ctx(), async () => { n++; return { text: "Nichts gefunden.", belege: [] }; });
  assert.equal(n, 3);
  assert.equal(t.anfragen.length, 4);
  assert.deepEqual(t.anfragen.map((a) => a.toolChoice), ["auto", "auto", "auto", "none"]);
  assert.equal(r.text, "Dazu finde ich nichts.");

  // Mehr als drei Aufrufe auf einmal: nur drei laufen, der Rest bekommt eine Absage
  const t2 = new MockTransport();
  t2.dann({ stop: "tool_use", content: [1, 2, 3, 4, 5].map((i) => ({ type: "tool_use", id: `u${i}`, name: "suchen", input: { stichworte: "x y" } })) }, { text: "{}" });
  let m = 0;
  await new ClaudeProvider(t2).chat(ctx(), async () => { m++; return { text: "ok", belege: [] }; });
  assert.equal(m, 3);
  assert.equal((t2.anfragen[1].messages.at(-1)!.content as { is_error?: boolean }[]).filter((x) => x.is_error).length, 2);

  // Ohne Ausführer: keine Werkzeuge im Request, keine Werkzeug-Regeln im Prompt
  const t3 = new MockTransport();
  await new ClaudeProvider(t3).chat(ctx());
  assert.equal(t3.anfragen[0].tools, undefined);
  assert.doesNotMatch(t3.anfragen[0].system, /Werkzeuge: Du kannst selbst nachsehen/);
});

test("Werkzeug-Kreislauf: lehnt Bedrock Werkzeuge ab (400), antwortet Pearl ohne", async () => {
  const t = new MockTransport();
  t.dann(() => { throw Object.assign(new Error("tools: Extra inputs are not permitted"), { status: 400 }); },
    { text: JSON.stringify({ antwort: "Hallo!", belege: [], ablage: { ziel: "keins", neuer_bereich: "", grundart: "", aufgaben: [] }, merken: [] }) });
  const r = await new ClaudeProvider(t).chat(ctx(), async () => ({ text: "x", belege: [] }));
  assert.equal(r.text, "Hallo!");
  assert.equal(t.anfragen.length, 2);
  assert.ok(t.anfragen[0].tools && !t.anfragen[1].tools);
  // Andere Fehler (Drosselung, Netz) gehen weiter nach oben, wie bisher
  const t2 = new MockTransport();
  t2.dann(() => { throw Object.assign(new Error("Too many requests"), { status: 429 }); });
  await assert.rejects(new ClaudeProvider(t2).chat(ctx(), async () => ({ text: "x", belege: [] })), /Too many/);
});

test("Werkzeuge nur bei Fragen und Bitten, nicht wenn die Person nur erzählt", async () => {
  const { brauchtWerkzeuge } = await import("../src/werkzeuge.js");
  for (const s of ["Wie viel Kaution hatte ich bezahlt?", "Zeig mir meine Verträge", "Trag mir bitte ein, dass ich am 20. Januar anrufe.", "Okay. Such mal nach dem Brief vom Finanzamt", "Ich will aus dem Fitnessstudio raus.", "Meine alte Vermieterin hat die Kaution immer noch nicht zurückgezahlt.", "Schreib der Kita, dass wir kommen."])
    assert.equal(brauchtWerkzeuge(s), true, s);
  for (const s of ["Der neue Rentenbescheid ist gekommen.", "Am 14. ist Elternabend in der Kita.", "Danke dir!", "Mein Vermieter will die Kaution noch mal sehen.", "ok"])
    assert.equal(brauchtWerkzeuge(s), false, s);
});

test("Antworten ohne Gedankenstriche und ohne Markdown", () => {
  assert.equal(glaetteAntwort("Das geht so – erst die Seite öffnen."), "Das geht so, erst die Seite öffnen.");
  assert.equal(glaetteAntwort("**Wichtig** ist nur eins."), "Wichtig ist nur eins.");
  assert.equal(glaetteAntwort("## Schritte\n1. Öffnen"), "Schritte\n1. Öffnen");
  assert.equal(glaetteAntwort("Bis 15.–20. Dezember"), "Bis 15.–20. Dezember");
});

test("Was die App gerade zeigt, steht als Hinweis vor der Nachricht", () => {
  const o = { id: ID_F, title: "Gebühren November bezahlen", due_at: "2026-12-14", status: "offen", urgency: "gelb", kind: "zahlung", amount_cents: 1870, from: "Marktplatz", excerpt: null } as unknown as ChatContext["obligations"][number];
  assert.equal(gezeigtHinweis({ obligations: [o] }), null);
  assert.match(gezeigtHinweis({ obligations: [o], bezug: ID_F })!, /„Gebühren November bezahlen“, 18,70 €, fällig 2026-12-14, von Marktplatz/);
  assert.match(gezeigtHinweis({ obligations: [{ ...o, amount_cents: null }], bezug: ID_F })!, /Betrag unbekannt/);
  assert.equal(gezeigtHinweis({ obligations: [o], bezug: "33333333-3333-4333-8333-333333333333" }), null);
});

test("termin_vorschlagen gibt es nur, wenn es um einen Termin geht", async () => {
  const { werkzeugeFuer } = await import("../src/werkzeuge.js");
  const namen = (m: string, v: { role: string; content: string }[] = []) => werkzeugeFuer(m, v).map((w) => w.name);
  assert.ok(!namen("Wie beantrage ich Kindergeld?").includes("termin_vorschlagen"));
  assert.ok(!namen("Was ist ein ETF?").includes("termin_vorschlagen"));
  assert.ok(namen("Erinner mich morgen an den Zahnarzt").includes("termin_vorschlagen"));
  assert.ok(namen("Ja, mach das", [{ role: "assistant", content: "Soll ich dir Donnerstag 10 Uhr eintragen?" }]).includes("termin_vorschlagen"));
  assert.ok(namen("Wie beantrage ich Kindergeld?").includes("suchen"));
});

test("Abgeschnittene Antwort nach „ wird erkannt", () => {
  assert.equal(antwortAbgeschnitten(JSON.stringify({ antwort: "Geh oben rechts auf „" })), true);
  assert.equal(antwortAbgeschnitten(JSON.stringify({ antwort: "Geh oben rechts auf „Shop verwalten“ und dann weiter." })), false);
  assert.equal(antwortAbgeschnitten(JSON.stringify({ antwort: "Klick auf »Konto schließen«." })), false);
  assert.equal(antwortAbgeschnitten("kein json"), false);
});
