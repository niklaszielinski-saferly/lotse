/**
 * Dokumenten-Tresor: Ausweis, Pass, Führerschein & Co. mit Ablaufdatum.
 * Lotse erinnert so rechtzeitig, dass ein Termin beim Amt noch drin ist.
 */

export const ARTEN = {
  personalausweis: { name: "Personalausweis", vorlaufTage: 56, tipp: "Termin beim Bürgeramt buchen. Die Herstellung dauert meist 2 bis 4 Wochen.", basis: true },
  reisepass: { name: "Reisepass", vorlaufTage: 56, tipp: "Termin beim Bürgeramt buchen. Vor Reisen außerhalb der EU an die Restlaufzeit denken.", basis: false },
  fuehrerschein: { name: "Führerschein", vorlaufTage: 56, tipp: "Neuen Kartenführerschein bei der Führerscheinstelle beantragen.", basis: false },
  aufenthaltstitel: { name: "Aufenthaltstitel", vorlaufTage: 84, tipp: "Verlängerung früh bei der Ausländerbehörde beantragen, Termine sind dort oft knapp.", basis: false },
  gesundheitskarte: { name: "Gesundheitskarte", vorlaufTage: 28, tipp: "Die Krankenkasse schickt meist von selbst eine neue. Kommt nichts, kurz nachfragen.", basis: true },
  geburtsurkunde: { name: "Geburtsurkunde", vorlaufTage: 0, tipp: "", basis: false },
  zeugnis: { name: "Zeugnis", vorlaufTage: 0, tipp: "", basis: false },
  versicherung: { name: "Versicherungsschein", vorlaufTage: 28, tipp: "", basis: false },
  fahrzeugschein: { name: "Fahrzeugschein", vorlaufTage: 28, tipp: "", basis: false },
  sonstiges: { name: "Dokument", vorlaufTage: 28, tipp: "", basis: false },
} as const;
export type Art = keyof typeof ARTEN;
export const isArt = (x: unknown): x is Art => typeof x === "string" && Object.hasOwn(ARTEN, x);

const DAY = 86_400_000;
const toDay = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const datumDe = (s: string) => toDay(s).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export type Zustand = "abgelaufen" | "bald" | "ok" | "ohne";

/** Wie steht es um das Dokument? „bald“ heißt: innerhalb des Vorlaufs (mindestens 30 Tage). */
export function zustand(art: Art, ablauf: string | null, heute: string): { zustand: Zustand; tage: number | null } {
  if (!ablauf) return { zustand: "ohne", tage: null };
  const tage = Math.round((toDay(ablauf).getTime() - toDay(heute).getTime()) / DAY);
  if (tage < 0) return { zustand: "abgelaufen", tage };
  if (tage <= Math.max(30, ARTEN[art].vorlaufTage)) return { zustand: "bald", tage };
  return { zustand: "ok", tage };
}

/** Die Erinnerung: Vorlauf vor dem Ablauf, aber nie in der Vergangenheit. Ohne Vorlauf oder Datum keine. */
export function erinnerung(art: Art, titel: string, fuer: string | null, ablauf: string | null, heute: string): { title: string; due: string; excerpt: string } | null {
  const a = ARTEN[art];
  if (!ablauf || !a.vorlaufTage) return null;
  if (toDay(ablauf).getTime() < toDay(heute).getTime() - 365 * DAY) return null; // längst abgelaufen: keine Dauererinnerung
  const due = iso(new Date(Math.max(toDay(ablauf).getTime() - a.vorlaufTage * DAY, toDay(heute).getTime())));
  const wer = fuer ? ` (${fuer})` : "";
  const abgelaufen = toDay(ablauf).getTime() < toDay(heute).getTime();
  return {
    title: abgelaufen ? `${titel}${wer} ist abgelaufen: neu beantragen` : `${titel}${wer} läuft ab: neu beantragen`,
    due,
    excerpt: `${abgelaufen ? "Abgelaufen am" : "Gültig bis"} ${datumDe(ablauf)}.${a.tipp ? ` ${a.tipp}` : ""}`,
  };
}

/** Was im Tresor noch fehlt: die Basis-Dokumente, die fast jeder hat. */
export function fehlt(vorhanden: Art[]): Art[] {
  return (Object.keys(ARTEN) as Art[]).filter((k) => ARTEN[k].basis && !vorhanden.includes(k));
}
