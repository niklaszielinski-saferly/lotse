/**
 * KI-Kosten: zählt Tokens und Euro je KI-Aufruf und hält ein Gesamtbudget pro Tag und Monat über alle Nutzer.
 *
 * So hängt es zusammen: takeAi (budget.ts) bucht einen Aufruf und merkt sich im Kontext der Anfrage, für wen.
 * Der Transport (Bedrock) meldet nach jeder Antwort die Tokens; verbuche() schreibt sie dann in dieselbe ai_usage-Zeile.
 * Den Kontext öffnet die App pro HTTP-Anfrage, Hintergrundläufe (Post lesen) öffnen ihn selbst.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export interface KiVerbrauch {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

interface KiBuchung { verbuchen: (v: KiVerbrauch, modell: string) => Promise<void> }
const kontext = new AsyncLocalStorage<{ buchung?: KiBuchung }>();

/** Führt Arbeit in einem eigenen Zählkontext aus (pro Anfrage oder pro Hintergrund-Schritt). */
export function mitKiKontext<T>(work: () => T): T {
  return kontext.run({}, work);
}
/** Für Fastify: öffnet den Kontext für den Rest der Anfrage. */
export function kiKontextHook(_req: unknown, _reply: unknown, done: () => void) {
  kontext.run({}, done);
}

/** Merkt sich, wem die nächsten KI-Antworten gehören. false = kein Kontext offen (dann zählen nur die Aufrufe). */
export function merkeBuchung(b: KiBuchung): boolean {
  const s = kontext.getStore();
  if (!s) return false;
  s.buchung = b;
  return true;
}

let ohneKontextGemeldet = false;
/** Vom Transport nach jeder Antwort aufgerufen. Fehler beim Schreiben stoppen nie die Antwort an die Person. */
export async function verbuche(v: KiVerbrauch | null | undefined, modell: string): Promise<void> {
  if (!v) return;
  const b = kontext.getStore()?.buchung;
  if (!b) {
    if (!ohneKontextGemeldet) { ohneKontextGemeldet = true; console.warn("KI-Antwort ohne Buchung: Tokens dieses Aufrufs werden nicht gezählt."); }
    return;
  }
  try { await b.verbuchen(v, modell); } catch (err) { console.warn("KI-Kosten ließen sich nicht buchen:", (err as Error).message); }
}

/** Listenpreise in US-Dollar je Million Tokens: Eingabe, Ausgabe, Cache lesen, Cache schreiben (5 Minuten). */
type Preis = [number, number, number, number];
const PREISE: [RegExp, Preis][] = [
  [/haiku-5-5/, [0.1, 0.5, 0.01, 0.125]],
  [/haiku-4-5/, [1, 5, 0.1, 1.25]],
  [/sonnet-5-5/, [2, 10, 0.1, 2.5]],
  [/sonnet-5(?!-\d)/, [2, 10, 0.2, 2.5]],
  [/sonnet-4/, [3, 15, 0.3, 3.75]],
  [/opus-5-5/, [4, 20, 0.2, 5]],
  [/opus/, [5, 25, 0.5, 6.25]],
];
/** Unbekanntes Modell: lieber zu teuer rechnen als zu billig. */
const UNBEKANNT: Preis = [5, 25, 0.5, 6.25];

const zahl = (v: string | undefined, fallback: number) => {
  const n = Number(v?.replace(",", "."));
  return v !== undefined && v.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : fallback;
};

export interface Preisliste { modell: string; usd: Preis; aufschlag: number; usdEur: number }

/**
 * Preise für ein Modell. Über .env anpassbar, falls AWS andere Preise nimmt:
 * KI_PREIS_EIN / KI_PREIS_AUS / KI_PREIS_CACHE_LESEN / KI_PREIS_CACHE_SCHREIBEN (USD je Million Tokens),
 * KI_AUFSCHLAG (Faktor, Standard 1,1 für EU-Profile eu.*, sonst 1) und KI_USD_EUR (Kurs, Standard 0,86).
 */
export function preisliste(modell: string, env: NodeJS.ProcessEnv = process.env): Preisliste {
  const basis = PREISE.find(([re]) => re.test(modell))?.[1] ?? UNBEKANNT;
  const usd: Preis = [
    zahl(env.KI_PREIS_EIN, basis[0]), zahl(env.KI_PREIS_AUS, basis[1]),
    zahl(env.KI_PREIS_CACHE_LESEN, basis[2]), zahl(env.KI_PREIS_CACHE_SCHREIBEN, basis[3]),
  ];
  return { modell, usd, aufschlag: zahl(env.KI_AUFSCHLAG, /^eu\./.test(modell) ? 1.1 : 1), usdEur: zahl(env.KI_USD_EUR, 0.86) };
}

/** Kosten eines Aufrufs in Mikro-Euro (1 € = 1.000.000), aufgerundet. */
export function kostenMikroEur(v: KiVerbrauch, modell: string, env: NodeJS.ProcessEnv = process.env): number {
  const p = preisliste(modell, env);
  const t = (n: number | null | undefined) => Math.max(0, Math.floor(Number(n) || 0));
  const usd = (t(v.input_tokens) * p.usd[0] + t(v.output_tokens) * p.usd[1] + t(v.cache_read_input_tokens) * p.usd[2] + t(v.cache_creation_input_tokens) * p.usd[3]) / 1e6;
  // Erst auf tausendstel Mikro-Euro runden, damit Rundungsreste der Gleitkommazahl nicht aufrunden
  return Math.ceil(Math.round(usd * p.aufschlag * p.usdEur * 1e9) / 1e3);
}

/**
 * Gesamtbudgets in Euro, über alle Personen. Über .env anpassbar:
 * KI_BUDGET_TAG_EUR (Standard 10), KI_BUDGET_MONAT_EUR (150) und KI_BUDGET_FREE_MONAT_EUR (25) für Free und Probezeit zusammen.
 * KI_BUDGET_KONTO_MONAT_EUR (Standard 0 = aus): Monatsbudget je Konto, danach Sparmodus (siehe budget.ts).
 * Laut Finanzplan höchstens 5 % des Vormonatsumsatzes für Free und Probe: den Wert jeden Monat danach setzen.
 */
export function budgets(env: NodeJS.ProcessEnv = process.env) {
  return { tag: zahl(env.KI_BUDGET_TAG_EUR, 10), monat: zahl(env.KI_BUDGET_MONAT_EUR, 150), free: zahl(env.KI_BUDGET_FREE_MONAT_EUR, 25), konto: zahl(env.KI_BUDGET_KONTO_MONAT_EUR, 0) };
}

export const eurAusMikro = (m: number | string | null | undefined) => Math.round(Number(m ?? 0) / 100) / 10000;
