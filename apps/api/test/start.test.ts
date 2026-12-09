import { test } from "node:test";
import assert from "node:assert/strict";
import { pruefeUmgebung } from "../src/startpruefung.js";

const KEY = "a".repeat(64);

test("Startprüfung: Produktion bricht ohne Pflichtwerte ab, Staging warnt nur", () => {
  const leer = pruefeUmgebung({ NODE_ENV: "production" });
  assert.equal(leer.fehler.length, 2, leer.fehler.join(" | "));
  assert.ok(leer.fehler.some((f) => f.includes("FILES_KEY")));
  assert.ok(leer.fehler.some((f) => f.includes("DATABASE_URL")));

  const staging = pruefeUmgebung({ NODE_ENV: "staging" });
  assert.equal(staging.fehler.length, 0);
  assert.equal(staging.warnungen.length, 2);

  // Nicht ersetzter Compose-Platzhalter oder kaputter Schlüssel zählt als fehlend
  assert.equal(pruefeUmgebung({ NODE_ENV: "production", DATABASE_URL: "postgres://x", FILES_KEY: "abc" }).fehler.length, 1);

  const ok = pruefeUmgebung({ NODE_ENV: "production", DATABASE_URL: "postgres://x", FILES_KEY: KEY, PUBLIC_BASE_URL: "https://app.unnoise.app", AWS_BEARER_TOKEN_BEDROCK: "t" });
  assert.deepEqual(ok, { fehler: [], warnungen: [] });
});

test("Startprüfung: Anthropic-Prototyp und Testschlüssel in Produktion fallen auf", () => {
  const p = pruefeUmgebung({ NODE_ENV: "production", DATABASE_URL: "postgres://x", FILES_KEY: KEY, PUBLIC_BASE_URL: "https://a.de", KI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-x", STRIPE_SECRET_KEY: "sk_test_1" });
  assert.equal(p.fehler.length, 0);
  assert.ok(p.warnungen.some((w) => w.includes("KI_PROVIDER")));
  assert.ok(p.warnungen.some((w) => w.includes("ANTHROPIC_API_KEY")));
  assert.ok(p.warnungen.some((w) => w.includes("Bedrock")));
  assert.ok(p.warnungen.some((w) => w.includes("Testschlüssel")));
});
