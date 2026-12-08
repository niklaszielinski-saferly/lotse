/**
 * Kontoauszug (CSV) lesen und wiederkehrende Abbuchungen finden: Abos, Verträge, Fixkosten.
 * Der Auszug wird nur im Speicher ausgewertet und nie gespeichert.
 * Versteht die üblichen deutschen Bank-Exporte (Sparkasse, DKB, ING, comdirect, Volksbank, N26 …),
 * indem es die Spalten an ihren Überschriften erkennt.
 */
import type { Billing, Kategorie } from "./vertraege.js";

export interface Buchung { datum: string; name: string; zweck: string; cents: number }
export interface Vorschlag {
  key: string;
  name: string;
  provider: string;
  category: Kategorie;
  amountCents: number;
  billing: Billing;
  anzahl: number;
  zuletzt: string;
  bekannt: boolean;
}

/** Bytes zu Text: UTF-8, sonst Windows-1252 (viele Banken exportieren noch so). */
export function decodeCsv(buf: Buffer): string {
  const utf = new TextDecoder("utf-8").decode(buf);
  const text = utf.includes("�") ? new TextDecoder("windows-1252").decode(buf) : utf;
  return text.replace(/^﻿/, "");
}

function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9/ ]/g, " ").replace(/\s+/g, " ").trim();
const COLS = {
  datum: ["buchungstag", "buchungsdatum", "buchung", "datum", "date", "booking date"],
  name: ["beguenstigter/zahlungspflichtiger", "zahlungsempfanger in", "zahlungsempfanger", "auftraggeber/empfanger", "empfanger", "beguenstigter", "name", "payee", "partner name", "counterparty"],
  zweck: ["verwendungszweck", "payment reference", "vorgang/verwendungszweck", "buchungstext", "reference", "description"],
  betrag: ["betrag", "betrag eur", "betrag e", "umsatz in eur", "umsatz", "amount eur", "amount"],
};
function findCol(headers: string[], keys: string[]): number {
  const h = headers.map(norm);
  for (const k of keys) { const i = h.indexOf(k); if (i >= 0) return i; }
  for (const k of keys) { const i = h.findIndex((x) => x.startsWith(k)); if (i >= 0) return i; }
  return -1;
}

function parseDate(s: string): string | null {
  let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}
function parseAmount(s: string): number | null {
  let t = s.replace(/[€\sA-Za-z]/g, "");
  if (!t) return null;
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else t = t.replace(/,/g, "");
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** Alle Buchungen aus dem Auszug. Wirft, wenn keine Kopfzeile mit Datum und Betrag zu finden ist. */
export function parseKonto(text: string): Buchung[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  for (let h = 0; h < Math.min(lines.length, 40); h++) {
    const sep = [";", ",", "\t"].sort((a, b) => lines[h].split(b).length - lines[h].split(a).length)[0];
    const headers = splitLine(lines[h], sep);
    const di = findCol(headers, COLS.datum), bi = findCol(headers, COLS.betrag);
    if (di < 0 || bi < 0) continue;
    const ni = findCol(headers, COLS.name), zi = findCol(headers, COLS.zweck);
    const out: Buchung[] = [];
    for (const line of lines.slice(h + 1)) {
      const c = splitLine(line, sep);
      const datum = parseDate(c[di] ?? ""), cents = parseAmount(c[bi] ?? "");
      if (!datum || cents === null) continue;
      out.push({ datum, name: (ni >= 0 ? c[ni] : "") || "", zweck: (zi >= 0 ? c[zi] : "") || "", cents });
    }
    if (out.length) return out;
  }
  throw new Error("Das sieht nicht nach einem Kontoauszug aus. Exportier ihn in deinem Online-Banking als CSV.");
}

const RAUSCHEN = /\b(gmbh|co|kg|ag|se|ohg|mbh|eg|ev|e v|deutschland|germany|europe|sarl|s a r l|limited|ltd|inc|bv|b v|sagt danke|lastschrift|sepa|folgelastschrift|erstlastschrift|kartenzahlung|basislastschrift|dauerauftrag|gutschrift|www|com|de|empfanger|auftraggeber|kto|iban|bic|buchungstext|ref|mandat|glaeubiger id)\b/g;
export function payeeKey(name: string, zweck: string): string {
  const base = norm(name || zweck).replace(/\d+/g, " ").replace(RAUSCHEN, " ").replace(/[/]/g, " ").replace(/\s+/g, " ").trim();
  return base.split(" ").slice(0, 3).join(" ");
}
const pretty = (raw: string) => {
  const s = raw.replace(/\s+(GmbH.*|AG|SE|KG.*|Co\.?.*|Deutschland.*|Germany.*|sagt Danke.*)$/i, "").replace(/\s+\d[\d ]*$/, "").trim();
  if (!s) return raw;
  return s === s.toUpperCase() ? s.split(/(\s+|-)/).map((w) => /\./.test(w) || w.length < 2 ? w : w[0] + w.slice(1).toLowerCase()).join("") : s;
};

const KAT_WORTE: [Kategorie, RegExp][] = [
  ["streaming", /\b(?:netflix|spotify|disney|dazn|sky |wow |apple music|youtube|amazon prime|prime video|paramount|joyn|rtl\+|deezer|audible)/],
  ["mobilfunk", /\b(?:vodafone|telekom|o2|telefonica|congstar|aldi talk|1und1|1 1|freenet|mobilcom|blau\b|fraenk|winsim|klarmobil|lebara)/],
  ["internet", /\b(?:dsl\b|glasfaser|kabel|unitymedia|pyur|netcologne|m net|ewe tel)/],
  ["strom", /\b(?:strom|stadtwerke|eon\b|e on|vattenfall|enbw|rwe|lichtblick|naturstrom|tibber|octopus|yello|eprimo|polarstern|ostrom)/],
  ["gas", /\b(?:gas\b|waerme|fernwaerme)/],
  ["versicherung", /\b(?:versicherung|allianz|huk\b|axa\b|ergo\b|generali|debeka|signal iduna|devk|r v|zurich|gothaer|barmenia|hansemerkur|wgv\b|lvm\b|cosmos|getsafe|check24 versich)/],
  ["fitness", /\b(?:fitness|mcfit|clever fit|urban sports|john reed|fitx|gym|sportverein|kieser|eversports)/],
  ["zeitung", /\b(?:spiegel|zeit\b|faz|sueddeutsche|handelsblatt|bild\b|welt\b|taz\b|abo\b|abonnement|zeitung|magazin|readly)/],
  ["software", /\b(?:adobe|microsoft|google|icloud|apple com|dropbox|chatgpt|openai|notion|1password|github|canva)/],
  ["miete", /\b(?:miete|hausverwaltung|wohnungs|wohnbau|vonovia|leg |deutsche wohnen|vermieter)/],
  ["kredit", /\b(?:kredit|darlehen|leasing|santander|ratenzahlung|finanzierung|klarna)/],
];
export function guessCategory(text: string): Kategorie {
  const t = ` ${norm(text)} `;
  for (const [k, re] of KAT_WORTE) if (re.test(t)) return k;
  return "sonstiges";
}

const DAY = 86_400_000;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Wiederkehrende Abbuchungen: gleicher Empfänger, ähnlicher Betrag (±15 %), regelmäßiger Abstand.
 * Monatlich braucht zwei Abbuchungen im Abstand von 25 bis 35 Tagen, länger Laufendes entsprechend.
 */
export function findeWiederkehrende(buchungen: Buchung[], bekannt: string[] = []): Vorschlag[] {
  const groups = new Map<string, Buchung[]>();
  for (const b of buchungen) {
    if (b.cents >= 0) continue;
    const k = payeeKey(b.name, b.zweck);
    if (!k) continue;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(b);
  }
  const known = bekannt.map((x) => ` ${norm(x)} `);
  const out: Vorschlag[] = [];
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    // Häufigsten Betrag als Kern nehmen, Ausreißer (Einkäufe beim selben Händler) fallen raus
    const amounts = list.map((b) => -b.cents);
    const core = median(amounts);
    const same = list.filter((b) => Math.abs(-b.cents - core) <= core * 0.15).sort((a, b) => a.datum.localeCompare(b.datum));
    if (same.length < 2) continue;
    const gaps = same.slice(1).map((b, i) => (Date.parse(b.datum) - Date.parse(same[i].datum)) / DAY).filter((g) => g > 3);
    if (!gaps.length) continue;
    const g = median(gaps);
    const billing: Billing | null = g >= 25 && g <= 35 ? "monat" : g >= 80 && g <= 100 ? "quartal" : g >= 170 && g <= 195 ? "halbjahr" : g >= 350 && g <= 380 ? "jahr" : null;
    if (!billing) continue;
    // Monatliches mit vielen Ausreißern ist eher Einkaufen (Supermarkt), kein Vertrag
    if (billing === "monat" && list.length > same.length * 2 + 1) continue;
    const last = same[same.length - 1];
    const name = pretty(last.name || last.zweck.split(/\s{2,}|,/)[0]);
    out.push({
      key, name, provider: name, category: guessCategory(`${last.name} ${last.zweck}`), amountCents: -last.cents, billing,
      anzahl: same.length, zuletzt: last.datum, bekannt: known.some((k) => k.includes(` ${key} `) || k.includes(` ${key.split(" ")[0]} `)),
    });
  }
  return out.sort((a, b) => b.amountCents / { monat: 1, quartal: 3, halbjahr: 6, jahr: 12 }[b.billing] - a.amountCents / { monat: 1, quartal: 3, halbjahr: 6, jahr: 12 }[a.billing]);
}
