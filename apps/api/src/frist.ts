/**
 * Eine Frist gibt es nur, wenn sie im Schreiben steht: als Datum, als Wochentag kurz nach dem Brief,
 * als „Ende <Monat>“ oder als Dauer ab einem Datum, das ebenfalls im Schreiben steht.
 * Was die KI nur schätzt (zum Beispiel Eingang plus ein paar Tage), wird keine Frist.
 */
const MONATE = ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];
const MONAT_KURZ = ["jan", "feb", "mär", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"];
const WOCHENTAGE = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
const ZAHLWORT: Record<string, number> = { ein: 1, eine: 1, einem: 1, einer: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, vierzehn: 14, zwanzig: 20, dreißig: 30 };
const TAG = 86_400_000;

const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Alle Daten, die im Text stehen (TT.MM.JJJJ, TT.MM.JJ, JJJJ-MM-TT, „5. März 2027“). Ohne Jahr: das passende Jahr um den Bezug herum. */
export function datenImText(text: string, bezug: Date): string[] {
  const t = text.toLowerCase();
  const out = new Set<string>();
  const jahrZu = (j: string | undefined, m: number, d: number) => {
    if (j) return j.length === 2 ? 2000 + Number(j) : Number(j);
    // Ohne Jahr: das Datum, das dem Bezug am nächsten liegt (Briefe nennen meist das laufende oder nächste Jahr)
    const y = bezug.getUTCFullYear();
    const kand = [y - 1, y, y + 1].map((yy) => ({ yy, ab: Math.abs(Date.UTC(yy, m - 1, d) - bezug.getTime()) }));
    return kand.sort((a, b) => a.ab - b.ab)[0].yy;
  };
  const add = (y: number, m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return;
    const ms = Date.UTC(y, m - 1, d);
    if (new Date(ms).getUTCDate() === d) out.add(iso(ms));
  };
  for (const x of t.matchAll(/(?<!\d)(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(\d{4}|\d{2})(?!\d))?/g)) {
    const d = Number(x[1]), m = Number(x[2]);
    add(jahrZu(x[3], m, d), m, d);
  }
  for (const x of t.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) add(Number(x[1]), Number(x[2]), Number(x[3]));
  const monat = `(${MONATE.join("|")}|${MONAT_KURZ.join("|")})\\.?`;
  for (const x of t.matchAll(new RegExp(`(?<!\\d)(\\d{1,2})\\.?\\s+${monat}(?:\\s+(\\d{4}))?`, "g"))) {
    const mi = MONATE.indexOf(x[2]) >= 0 ? MONATE.indexOf(x[2]) : MONAT_KURZ.indexOf(x[2]);
    const d = Number(x[1]);
    add(jahrZu(x[3], mi + 1, d), mi + 1, d);
  }
  return [...out];
}

/** Dauern im Text in Tagen („innerhalb von 14 Tagen“, „binnen zwei Wochen“, „4 Wochen nach Zugang“, „eines Monats“). */
export function dauernImText(text: string): number[] {
  const t = text.toLowerCase();
  const out: number[] = [];
  for (const x of t.matchAll(/(\d{1,3}|[a-zäöüß]+)\s+(werktag(?:e|en)?|kalendertag(?:e|en)?|tag(?:e|en)?|woche(?:n)?|monat(?:e|en|s)?)\b/g)) {
    const n = /^\d+$/.test(x[1]) ? Number(x[1]) : ZAHLWORT[x[1]];
    if (!n) continue;
    const e = x[2];
    if (e.startsWith("woche")) out.push(n * 7);
    else if (e.startsWith("monat")) out.push(n * 30);
    else if (e.startsWith("werktag")) out.push(Math.ceil(n * 7 / 5));
    else out.push(n);
  }
  return out;
}

/**
 * Steht diese Frist so im Schreiben? brief: Briefdatum oder Eingang (Bezug für Wochentage und Daten ohne Jahr).
 * Ohne jeden Text (z. B. ein Foto, dessen Text nicht vorliegt) lässt sich nichts prüfen: dann gilt die Frist.
 */
export function fristBelegt(due: string, texte: (string | null | undefined)[], brief: Date): boolean {
  const text = texte.filter(Boolean).join("\n");
  if (!text.trim()) return true;
  const ziel = utc(due);
  if (Number.isNaN(ziel)) return false;
  const daten = datenImText(text, brief);
  if (daten.includes(due)) return true;
  const t = text.toLowerCase();
  const d = new Date(ziel);
  // „Ende Januar“, „bis Monatsende“, „zum Monatsende“: der letzte Tag des Monats
  const letzter = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate() === d.getUTCDate();
  if (letzter && (new RegExp(`ende\\s+(?:des\\s+monats\\s+)?${MONATE[d.getUTCMonth()]}`).test(t) || /monatsende|ende\s+des\s+monats|ende\s+dieses\s+monats/.test(t))) return true;
  // Wochentag („bis Freitag“, „am Mittwoch“): nur kurz nach dem Brief eindeutig
  const tage = (ziel - Date.UTC(brief.getUTCFullYear(), brief.getUTCMonth(), brief.getUTCDate())) / TAG;
  if (tage >= 0 && tage <= 8 && new RegExp(`\\b${WOCHENTAGE[d.getUTCDay()]}\\b`).test(t)) return true;
  if (tage >= 0 && tage <= 2 && /\b(heute|morgen|übermorgen)\b/.test(t)) return true;
  // Dauer ab einem Datum im Schreiben (oder ab dem Brief), mit etwas Spielraum für Postweg und Runden
  const dauern = dauernImText(t);
  if (dauern.length) {
    const starts = [...daten.map(utc), Date.UTC(brief.getUTCFullYear(), brief.getUTCMonth(), brief.getUTCDate())];
    for (const n of dauern) for (const s of starts) if (Math.abs(s + n * TAG - ziel) <= 4 * TAG) return true;
  }
  return false;
}
