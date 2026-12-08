/**
 * Verträge: Laufzeit und Kündigungsfrist ausrechnen, Fixkosten normieren, Kündigung formulieren.
 * Alles feste Regeln, keine KI. Daten sind Kalendertage (YYYY-MM-DD), gerechnet wird in UTC.
 */

export const KATEGORIEN = {
  mobilfunk: "Handy",
  internet: "Internet",
  strom: "Strom",
  gas: "Gas & Wärme",
  versicherung: "Versicherung",
  streaming: "Streaming",
  fitness: "Fitness",
  zeitung: "Zeitung & Magazine",
  software: "Apps & Software",
  miete: "Miete",
  kredit: "Kredit & Leasing",
  sonstiges: "Sonstiges",
} as const;
export type Kategorie = keyof typeof KATEGORIEN;

export type Billing = "monat" | "quartal" | "halbjahr" | "jahr";
export type NoticeUnit = "tage" | "wochen" | "monate";
export const BILLING_MONTHS: Record<Billing, number> = { monat: 1, quartal: 3, halbjahr: 6, jahr: 12 };

export interface VertragDaten {
  status: "aktiv" | "gekuendigt" | "beendet";
  amountCents: number | null;
  billing: Billing;
  startDate: string | null;
  minTermMonths: number | null;
  renewalMonths: number | null;
  noticeValue: number | null;
  noticeUnit: NoticeUnit | null;
  termEnd: string | null;
}

export interface Frist {
  /** Ende der laufenden Vertragsperiode, zu dem gekündigt werden kann */
  laufzeitEnde: string;
  /** Letzter Tag, an dem die Kündigung beim Anbieter ankommen muss */
  kuendigenBis: string;
  /** Tage von heute bis kuendigenBis (0 = heute) */
  tage: number;
  /** true, wenn Lotse Lücken mit den gesetzlichen Regeln für neue Verträge gefüllt hat */
  annahme: boolean;
}

const DAY = 86_400_000;
export const toDate = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00Z`);
export const iso = (d: Date) => d.toISOString().slice(0, 10);

export function addMonths(d: Date, n: number): Date {
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last)));
}
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

function minusNotice(end: Date, value: number, unit: NoticeUnit): Date {
  if (unit === "monate") return addMonths(end, -value);
  return addDays(end, -(unit === "wochen" ? value * 7 : value));
}

/** Heute in Berlin als Kalendertag. */
export function heute(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(now);
}

/**
 * Nächster Kündigungstermin. Fehlt etwas, gilt das Gesetz für Verträge seit März 2022:
 * nach der Mindestlaufzeit verlängert sich der Vertrag monatlich, Kündigungsfrist ein Monat.
 * Ohne Beginn und ohne Laufzeitende lässt sich nichts sagen (null).
 */
export function naechsteFrist(v: VertragDaten, today = heute()): Frist | null {
  if (v.status !== "aktiv") return null;
  let annahme = false;
  const renewal = v.renewalMonths ?? (annahme = true, 1);
  const noticeValue = v.noticeValue ?? (annahme = true, 1);
  const noticeUnit = v.noticeUnit ?? "monate";
  const t = toDate(today);
  let end: Date;
  if (v.termEnd) end = toDate(v.termEnd);
  else if (v.startDate) end = addMonths(toDate(v.startDate), v.minTermMonths && v.minTermMonths > 0 ? v.minTermMonths : renewal);
  else return null;
  // Vertragsende ist der Tag vor dem Jahrestag des Beginns (Beginn 1.3. + 24 Monate = Ende 28.2.)
  if (!v.termEnd) end = addDays(end, -1);
  for (let i = 0; i < 1200 && minusNotice(end, noticeValue, noticeUnit) < t; i++) {
    end = addDays(addMonths(addDays(end, 1), renewal), -1);
  }
  const bis = minusNotice(end, noticeValue, noticeUnit);
  return { laufzeitEnde: iso(end), kuendigenBis: iso(bis), tage: Math.round((bis.getTime() - t.getTime()) / DAY), annahme };
}

/** Kosten pro Monat in Cent (gerundet). */
export function proMonat(v: Pick<VertragDaten, "amountCents" | "billing" | "status">): number {
  if (v.status === "beendet" || !v.amountCents) return 0;
  return Math.round(v.amountCents / BILLING_MONTHS[v.billing]);
}

export const datumDe = (s: string) => toDate(s).toLocaleDateString("de-DE", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });

/** Fertige Kündigung zum Abschicken. Ohne bekanntes Ende: zum nächstmöglichen Zeitpunkt. */
export function kuendigungsText(o: { name: string; provider: string | null; customerNumber: string | null; laufzeitEnde: string | null; absender: string | null }): { betreff: string; text: string } {
  const was = o.provider && !o.name.toLowerCase().includes(o.provider.toLowerCase()) ? `${o.name} bei ${o.provider}` : o.name;
  const nr = o.customerNumber ? ` (Kunden- bzw. Vertragsnummer ${o.customerNumber})` : "";
  const zum = o.laufzeitEnde ? `fristgerecht zum ${datumDe(o.laufzeitEnde)}, hilfsweise zum nächstmöglichen Zeitpunkt` : "fristgerecht zum nächstmöglichen Zeitpunkt";
  const text = [
    "Sehr geehrte Damen und Herren,",
    "",
    `hiermit kündige ich meinen Vertrag ${was}${nr} ${zum}.`,
    "",
    "Bitte bestätigen Sie mir die Kündigung und das genaue Vertragsende schriftlich. Einer weiteren Nutzung meiner Daten zu Werbezwecken widerspreche ich.",
    "",
    "Mit freundlichen Grüßen",
    o.absender?.trim() || "",
  ].join("\n").trimEnd();
  return { betreff: `Kündigung ${was}${o.customerNumber ? `, Nr. ${o.customerNumber}` : ""}`, text };
}
