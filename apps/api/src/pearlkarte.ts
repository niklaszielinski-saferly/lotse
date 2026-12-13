/**
 * Pearl-Karte: das Profil als Fingerabdruck aus dem eigenen Netz, und das Verbinden zweier Pearls.
 * Auf die Karte kommen nur Bereiche mit Name, Grundart und Menge, nie Inhalte. Was Pearl als privat gemerkt hat, zählt nicht mit,
 * und Gesundheit bleibt immer draußen. Gezeichnet wird im Browser (public/pearlkarte.js).
 */
import crypto from "node:crypto";

export const FORMEN = ["linien", "bahn", "ringe"] as const;
export const LOOKS = ["still", "papier", "unnoise", "kontrast", "aurora", "magazin"] as const;
export type Form = (typeof FORMEN)[number];
export type Look = (typeof LOOKS)[number];

export interface Einstellungen { form: Form; look: Look; aus: string[]; namen: boolean; zeile: string }
export const STANDARD: Einstellungen = { form: "linien", look: "unnoise", aus: [], namen: true, zeile: "" };

/** Bereich, wie er gezählt wurde. privat: kommt nie auf die Karte. */
export interface Bereich { name: string; grundart: string | null; n: number; privat: boolean }
/** Bereich, wie andere ihn sehen: ohne Namen, wenn die Person Namen ausgeschaltet hat. */
export interface KartenBereich { name: string; grundart: string | null; n: number }
export interface Karte { titel: string; zeile: string; form: Form; look: Look; namen: boolean; bereiche: KartenBereich[] }

/** Grundarten, die nie auf die Karte kommen. */
const IMMER_PRIVAT = new Set(["gesundheit"]);
export const immerPrivat = (grundart: string | null) => !!grundart && IMMER_PRIVAT.has(grundart);

export function einstellungen(x: unknown): Einstellungen {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  return {
    form: FORMEN.includes(o.form as Form) ? (o.form as Form) : STANDARD.form,
    look: LOOKS.includes(o.look as Look) ? (o.look as Look) : STANDARD.look,
    aus: Array.isArray(o.aus) ? [...new Set(o.aus.filter((s): s is string => typeof s === "string").map((s) => s.trim().slice(0, 60)).filter(Boolean))].slice(0, 40) : [],
    namen: o.namen !== false,
    zeile: typeof o.zeile === "string" ? o.zeile.replace(/\s+/g, " ").trim().slice(0, 70) : "",
  };
}

/** Was andere von der Karte sehen. */
export function oeffentlich(titel: string, bereiche: Bereich[], e: Einstellungen): Karte {
  const aus = new Set(e.aus.map((s) => s.toLowerCase()));
  return {
    titel, zeile: e.zeile, form: e.form, look: e.look, namen: e.namen,
    bereiche: bereiche.filter((b) => !b.privat && b.n > 0 && !aus.has(b.name.toLowerCase())).slice(0, 16)
      .map((b) => ({ name: e.namen ? b.name : "", grundart: b.grundart, n: Math.min(b.n, 999) })),
  };
}

// ---------- Code zum Verbinden ----------
const ZEICHEN = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ohne 0/O und 1/I
export function neuerCode(bytes = crypto.randomBytes(6)): string {
  let s = "";
  for (const b of bytes) s += ZEICHEN[b % ZEICHEN.length];
  return `${s.slice(0, 3)} ${s.slice(3, 6)}`;
}
export const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const codeHash = (c: string) => crypto.createHash("sha256").update(`pearl:${normCode(c)}`).digest("hex");
export const istCode = (c: unknown): c is string => typeof c === "string" && /^[A-HJ-NP-Z2-9]{6}$/.test(normCode(c));
export const CODE_MINUTEN = 15;

// ---------- Termin finden: nur frei oder belegt ----------
const ZONE = "Europe/Berlin";
/** Versatz der Zone zu UTC in Minuten an diesem Zeitpunkt. */
function versatz(d: Date): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  const lokal = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((lokal - d.getTime()) / 60000);
}
/** Ortszeit (Berlin) eines Tages und einer Stunde als Zeitpunkt. */
function berlin(jahr: number, monat: number, tag: number, stunde: number): Date {
  const roh = new Date(Date.UTC(jahr, monat, tag, stunde));
  return new Date(roh.getTime() - versatz(roh) * 60000);
}

/** Feste Fenster am Tag: vormittags, nachmittags, abends. Am Wochenende auch früher. */
const FENSTER: [number, number][] = [[10, 12], [14, 16], [18, 20]];
export interface Fenster { beginn: string; ende: string }

/**
 * Gemeinsam freie Fenster in den nächsten Tagen. belegt: Termine beider Personen (je eine Stunde, sofern kein Ende bekannt).
 * Es geht nur um Zeitpunkte, nie um Titel.
 */
export function freieFenster(belegt: { beginn: Date; ende?: Date | null }[], jetzt: Date, tage = 7, max = 8): Fenster[] {
  const raster = belegt.map((b) => ({ von: b.beginn.getTime() - 30 * 60000, bis: (b.ende ?? new Date(b.beginn.getTime() + 3600000)).getTime() + 30 * 60000 }));
  const heute = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(jetzt).split("-").map(Number);
  const out: Fenster[] = [];
  for (let t = 0; t < tage && out.length < max; t++) {
    for (const [a, e] of FENSTER) {
      const beginn = berlin(heute[0], heute[1] - 1, heute[2] + t, a), ende = berlin(heute[0], heute[1] - 1, heute[2] + t, e);
      if (beginn.getTime() < jetzt.getTime() + 2 * 3600000) continue;
      if (raster.some((r) => r.von < ende.getTime() && r.bis > beginn.getTime())) continue;
      out.push({ beginn: beginn.toISOString(), ende: ende.toISOString() });
      if (out.length >= max) break;
    }
  }
  return out;
}

export const vorname = (s: string | null | undefined) => (s ?? "").trim().split(/\s+/)[0] || "Jemand";

// ---------- Freigegebener Bereich ----------
/**
 * Was Verbundene in deiner Pearl sehen dürfen. Alles ist aus, bis du es einschaltest.
 * fuer: "alle" (alle Verbundenen) oder die Ids einzelner Verbindungen.
 */
export interface Freigabe {
  zeit: boolean;
  arbeit: { an: boolean; text: string };
  wuensche: boolean;
  empfehlungen: { an: boolean; liste: string[] };
  gut: { an: boolean; liste: string[] };
  frag: boolean;
  fuer: "alle" | string[];
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kurz = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const liste = (v: unknown) => (Array.isArray(v) ? v.map((x) => kurz(x, 60)).filter(Boolean).slice(0, 12) : []);
export function freigabe(x: unknown): Freigabe {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const teil = (k: string) => (o[k] && typeof o[k] === "object" ? o[k] : {}) as Record<string, unknown>;
  return {
    zeit: o.zeit === true,
    arbeit: { an: teil("arbeit").an === true, text: kurz(teil("arbeit").text, 80) },
    wuensche: o.wuensche === true,
    empfehlungen: { an: teil("empfehlungen").an === true, liste: liste(teil("empfehlungen").liste) },
    gut: { an: teil("gut").an === true, liste: liste(teil("gut").liste) },
    frag: o.frag === true,
    fuer: Array.isArray(o.fuer) ? o.fuer.filter((id): id is string => typeof id === "string" && UUID.test(id)).slice(0, 100) : "alle",
  };
}
export const darfSehen = (f: Freigabe, verbindung: string) => f.fuer === "alle" || f.fuer.includes(verbindung);

/** Anleitung für „Frag meine Pearl“: antwortet nur aus dem, was freigegeben ist. Exportiert für Tests. */
export function fragPrompt(name: string, teile: string[], frage: string): { system: string; text: string } {
  const system = [
    `Du bist die Pearl von ${name}. Jemand, mit dem ${name} verbunden ist, stellt dir eine Frage.`,
    `Du antwortest ausschließlich aus den freigegebenen Angaben unten. Weißt du etwas nicht daraus, sag freundlich, dass ${name} dazu nichts freigegeben hat, und nenne höchstens, was freigegeben ist und passen könnte.`,
    "Erfinde nichts, rate nicht, gib keine Einschätzungen über die Person ab. Keine Gesundheit, keine Geldsachen, nichts Privates.",
    "Antworte kurz, freundlich und natürlich auf Deutsch, in zwei bis drei Sätzen, ohne Emojis.",
  ].join("\n");
  const text = `Freigegeben von ${name}:\n${teile.length ? teile.map((t) => `- ${t}`).join("\n") : "- (nichts)"}\n\nFrage: ${frage}`;
  return { system, text };
}
