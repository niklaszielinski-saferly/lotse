/**
 * Beta 1: persönliche Einladungscodes, eine Frage in der App, Wochenzahlen für den Betreiber.
 * Plan und Zielwerte: Doc „Beta 1 Unnoise“. Es läuft kein KI-Aufruf und nichts verlässt das System.
 */
import crypto from "node:crypto";
import type pg from "pg";
import { sha256 } from "./security.js";

// ---------- Einladungscodes ----------
/** Ohne leicht verwechselbare Zeichen (0/O, 1/I/L). */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Code wie „BETA-K7QM-3XTP“: gut abzutippen, 40 Bit Zufall. */
export function neuerBetaCode(): string {
  const teil = () => Array.from(crypto.randomBytes(4), (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `BETA-${teil()}-${teil()}`;
}

/** Groß/klein, Leerzeichen und Bindestriche egal. */
export const normalisiereCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const betaCodeHash = (c: string) => sha256(`beta:${normalisiereCode(c)}`);
export const istBetaCode = (c: string) => normalisiereCode(c).startsWith("BETA") && normalisiereCode(c).length === 12;

// ---------- Erste Tester im offenen Start ----------
/** Die ersten Menschen, die sich ohne Code registrieren, laufen als Welle 0 mit: Fragekarte, Rückmeldung, Wochenzahlen. */
export const ERSTE_TESTER = 50;
export const ERSTE_WELLE = 0;

// ---------- Fragekarte ----------
export interface Option { value: string; label: string }
export interface Frage { id: string; text: string; art: "wahl" | "text"; optionen?: Option[]; bezug?: string | null; bezugTitel?: string | null }

const DAUMEN: Option[] = [{ value: "ja", label: "Ja" }, { value: "nein", label: "Nein" }];

/** Fragen nach Beta-Tag. Reihenfolge = Vorrang, wenn mehrere fällig sind. */
export const TAGESFRAGEN: { tag: number; frage: Frage }[] = [
  { tag: 21, frage: { id: "tag21-zahlen", text: "Wofür würdest du am ehesten zahlen?", art: "wahl", optionen: [
    { value: "briefe", label: "Briefe verstehen und beantworten" }, { value: "fristen", label: "Fristen im Blick" },
    { value: "sparring", label: "Mit Pearl sortieren" }, { value: "radar", label: "Geld-Radar" }, { value: "nichts", label: "Nichts davon" }] } },
  { tag: 14, frage: { id: "tag14-ohne", text: "Wie wäre es, wenn es Pearl morgen nicht mehr gäbe?", art: "wahl", optionen: [
    { value: "sehr", label: "Sehr enttäuschend" }, { value: "etwas", label: "Etwas enttäuschend" }, { value: "egal", label: "Egal" }] } },
  { tag: 7, frage: { id: "tag7-genervt", text: "Was hat dich diese Woche am meisten genervt?", art: "text" } },
];

export const FRAGE_IDS = new Set([...TAGESFRAGEN.map((t) => t.frage.id), "brief", "sparring-1", "sparring-2", "sparring-3", "sparring-4", "sparring-5"]);

/** Beta-Tag: 0 am Tag der Registrierung. */
export const betaTag = (seit: Date, now = new Date()) => Math.floor((now.getTime() - seit.getTime()) / 86400000);

/**
 * Die eine Frage, die jetzt dran ist, oder null. Nie mehr als eine Antwort in 20 Stunden.
 * Vorrang: Tagesfrage, dann der letzte von Pearl gelesene Brief, dann einmal pro Woche das Sparring.
 */
export async function naechsteFrage(c: pg.PoolClient, userId: string, now = new Date()): Promise<Frage | null> {
  const u = (await c.query("SELECT beta_welle, beta_seit FROM users WHERE id = $1", [userId])).rows[0];
  if (!u || u.beta_welle === null || !u.beta_seit) return null;
  const tag = betaTag(new Date(u.beta_seit), now);
  if (tag > 35) return null;
  const zuletzt = (await c.query("SELECT max(created_at) AS t FROM beta_antworten")).rows[0].t as Date | null;
  if (zuletzt && now.getTime() - new Date(zuletzt).getTime() < 20 * 3600_000) return null;
  const erledigt = new Set((await c.query("SELECT frage, bezug FROM beta_antworten")).rows.map((r) => `${r.frage}|${r.bezug ?? ""}`));

  for (const t of TAGESFRAGEN) if (tag >= t.tag && !erledigt.has(`${t.frage.id}|`)) return t.frage;

  const brief = (await c.query(
    // Nur Post, aus der eine Aufgabe wurde: Werbung und Belege ohne Aufgabe sind keine Frage wert, schon gar nicht am ersten Tag
    `SELECT d.id, d.title FROM documents d WHERE d.summary IS NOT NULL AND d.created_at > $1::timestamptz - interval '3 days'
       AND d.category IS DISTINCT FROM 'newsletter' AND EXISTS (SELECT 1 FROM obligations o WHERE o.source_document_id = d.id)
       AND NOT EXISTS (SELECT 1 FROM beta_antworten a WHERE a.frage = 'brief' AND a.bezug = d.id)
     ORDER BY d.created_at DESC LIMIT 1`, [now])).rows[0];
  if (brief) return { id: "brief", text: "Hat Pearl den Brief richtig verstanden?", art: "wahl", optionen: DAUMEN, bezug: brief.id, bezugTitel: brief.title };

  const woche = Math.min(5, Math.floor(tag / 7) + 1);
  const sid = `sparring-${woche}`;
  if (!erledigt.has(`${sid}|`)) {
    const n = Number((await c.query("SELECT count(*) FROM chat_messages WHERE role = 'user' AND created_at > $1::timestamptz - interval '2 days'", [now])).rows[0].count);
    if (n >= 3) return { id: sid, text: "Hat dir das Gespräch mit Pearl etwas gebracht?", art: "wahl", optionen: [
      { value: "ja", label: "Ja" }, { value: "bisschen", label: "Ein bisschen" }, { value: "nein", label: "Nein" }] };
  }
  return null;
}

/** Prüft eine Antwort gegen die Frage. „uebersprungen“ geht immer. */
export function pruefeAntwort(frageId: string, antwort: string): boolean {
  if (antwort === "uebersprungen") return true;
  if (frageId === "brief") return DAUMEN.some((o) => o.value === antwort);
  if (frageId.startsWith("sparring-")) return ["ja", "bisschen", "nein"].includes(antwort);
  const t = TAGESFRAGEN.find((x) => x.frage.id === frageId);
  if (!t) return false;
  return t.frage.art === "text" ? antwort.trim().length > 0 && antwort.length <= 2000 : !!t.frage.optionen?.some((o) => o.value === antwort);
}

// ---------- Wochenzahlen ----------
export interface Wochenzahlen {
  welle: number | null;
  tester: number;
  aktiv7: number;
  pearlVierTage: { basis: number; anteil: number | null };
  briefWoche1: { basis: number; anteil: number | null };
  fuenfDokumenteWoche1: { basis: number; anteil: number | null };
  briefRichtig: { basis: number; anteil: number | null };
  aktivNach4Wochen: { basis: number; anteil: number | null };
  sehrEnttaeuscht: { basis: number; anteil: number | null };
  reserviert: { basis: number; anteil: number | null; pearl: number };
  genervt: string[];
}

const quote = (n: number, basis: number) => ({ basis, anteil: basis ? Math.round((100 * n) / basis) : null });

/** Zahlen je Welle (oder alle, wenn welle null) aus Sitzungen, Gesprächen, Briefen und Antworten. Nur für den Betreiber. */
export async function wochenzahlen(pool: pg.Pool, welle: number | null, now = new Date()): Promise<Wochenzahlen> {
  const r = (await pool.query(
    `WITH t AS (SELECT id, beta_seit FROM users WHERE beta_welle IS NOT NULL AND ($1::int IS NULL OR beta_welle = $1)),
     a AS (SELECT t.id,
       t.beta_seit <= $2::timestamptz - interval '7 days' AS woche1_vorbei,
       t.beta_seit <= $2::timestamptz - interval '28 days' AS vier_wochen,
       EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = t.id AND s.last_seen > $2::timestamptz - interval '7 days') AS aktiv7,
       (SELECT count(DISTINCT date(c.created_at)) FROM chat_messages c WHERE c.user_id = t.id AND c.role = 'user' AND c.created_at > $2::timestamptz - interval '7 days') AS pearl_tage,
       (SELECT count(*) FROM documents d WHERE d.user_id = t.id AND d.created_at < t.beta_seit + interval '7 days') AS briefe_w1,
       (SELECT count(*) FROM contracts k WHERE k.user_id = t.id AND k.created_at < t.beta_seit + interval '7 days') AS vertraege_w1
       FROM t)
     SELECT count(*)::int AS tester,
       count(*) FILTER (WHERE aktiv7)::int AS aktiv7,
       count(*) FILTER (WHERE pearl_tage >= 4)::int AS pearl4,
       count(*) FILTER (WHERE woche1_vorbei)::int AS w1_basis,
       count(*) FILTER (WHERE woche1_vorbei AND briefe_w1 >= 1)::int AS brief_w1,
       count(*) FILTER (WHERE woche1_vorbei AND briefe_w1 + vertraege_w1 >= 5)::int AS fuenf_w1,
       count(*) FILTER (WHERE vier_wochen)::int AS w4_basis,
       count(*) FILTER (WHERE vier_wochen AND aktiv7)::int AS aktiv_w4
     FROM a`, [welle, now])).rows[0];
  const ant = (await pool.query(
    `SELECT a.frage, a.antwort, a.kommentar, a.created_at FROM beta_antworten a JOIN users u ON u.id = a.user_id
      WHERE u.beta_welle IS NOT NULL AND ($1::int IS NULL OR u.beta_welle = $1) AND a.antwort <> 'uebersprungen' ORDER BY a.created_at DESC`, [welle])).rows;
  const res = (await pool.query(
    `SELECT r.plan, count(*)::int AS n FROM beta_reservierungen r JOIN users u ON u.id = r.user_id
      WHERE u.beta_welle IS NOT NULL AND ($1::int IS NULL OR u.beta_welle = $1) GROUP BY r.plan`, [welle])).rows;
  const proPlan = (p: string) => res.find((x) => x.plan === p)?.n ?? 0;
  const briefe = ant.filter((a) => a.frage === "brief");
  const ohne = ant.filter((a) => a.frage === "tag14-ohne");
  const reserviert = proPlan("pearl");
  return {
    welle,
    tester: r.tester,
    aktiv7: r.aktiv7,
    pearlVierTage: quote(r.pearl4, r.tester),
    briefWoche1: quote(r.brief_w1, r.w1_basis),
    fuenfDokumenteWoche1: quote(r.fuenf_w1, r.w1_basis),
    briefRichtig: quote(briefe.filter((a) => a.antwort === "ja").length, briefe.length),
    aktivNach4Wochen: quote(r.aktiv_w4, r.w4_basis),
    sehrEnttaeuscht: quote(ohne.filter((a) => a.antwort === "sehr").length, ohne.length),
    reserviert: { ...quote(reserviert, r.tester), pearl: proPlan("pearl") },
    genervt: ant.filter((a) => a.frage === "tag7-genervt").slice(0, 20).map((a) => a.antwort as string),
  };
}
