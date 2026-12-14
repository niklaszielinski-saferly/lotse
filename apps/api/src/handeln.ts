// Aus der App heraus handeln: Zu jeder Aufgabe steht neben „Erledigt“ die passende Handlung.
// Alles hier kommt ohne KI aus: Vorlagen, Überweisungsdaten aus dem Gelesenen, Adressen für die eigene Mail-App.
// Pearl verschickt nichts und bewegt kein Geld. Die Person liest, ändert, sendet und überweist selbst.

export type Art = "zahlung" | "antwort" | "frist" | "kuendigung" | "termin" | "sonstiges";

/** Was man mit einer Vorlage tun kann. nichtZahlen_* sind die Wege, wenn eine Zahlung gerade nicht geht. */
export const VORLAGEN = ["raten", "stundung", "zahlfrist", "antwort", "mehr_zeit", "kuendigung", "termin_verschieben", "termin_zusagen", "termin_absagen"] as const;
export type Vorlage = (typeof VORLAGEN)[number];

export interface Zahlung { empfaenger: string | null; iban: string; bic: string | null; verwendungszweck: string | null }

// ---------- IBAN ----------

/** Länge je Land für die häufigsten IBANs im SEPA-Raum. Unbekannte Länder: 15 bis 34 Zeichen. */
const IBAN_LAENGE: Record<string, number> = {
  DE: 22, AT: 20, CH: 21, LI: 21, NL: 18, BE: 16, LU: 20, FR: 27, IT: 27, ES: 24, PT: 25, IE: 22, GB: 22, DK: 18, SE: 24,
  NO: 15, FI: 18, PL: 28, CZ: 24, SK: 24, HU: 28, SI: 19, HR: 21, RO: 24, BG: 22, GR: 27, CY: 28, MT: 31, EE: 20, LV: 21, LT: 20, IS: 26,
};

/** Prüft eine IBAN mit Länge und Prüfziffer (Modulo 97). Gibt sie ohne Leerzeichen und groß zurück, sonst null. */
export function ibanPruefen(roh: string | null | undefined): string | null {
  if (!roh) return null;
  const iban = roh.replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return null;
  const soll = IBAN_LAENGE[iban.slice(0, 2)];
  if (soll ? iban.length !== soll : iban.length < 15 || iban.length > 34) return null;
  const umgestellt = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const ch of umgestellt) {
    const wert = ch >= "A" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const z of wert) rest = (rest * 10 + Number(z)) % 97;
  }
  return rest === 1 ? iban : null;
}

/** IBAN in Vierergruppen, so wie sie auf Rechnungen steht. */
export function ibanSchoen(iban: string): string {
  return iban.replace(/(.{4})/g, "$1 ").trim();
}

/** Sucht im Text nach der ersten gültigen IBAN. Prüfziffer muss stimmen, sonst wird nichts angeboten. */
export function findeIban(text: string | null | undefined): string | null {
  if (!text) return null;
  const kandidaten = text.toUpperCase().match(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{2,4}){3,8}\b/g) ?? [];
  for (const k of kandidaten) {
    // Längste Variante zuerst, dann kürzer werdend, falls hinter der IBAN noch Zeichen kleben
    const ohne = k.replace(/\s/g, "");
    for (let n = Math.min(34, ohne.length); n >= 15; n--) {
      const ok = ibanPruefen(ohne.slice(0, n));
      if (ok) return ok;
    }
  }
  return null;
}

const zeile = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** Verwendungszweck aus dem Text, wenn er ausdrücklich so genannt wird. */
export function findeVerwendungszweck(text: string | null | undefined): string | null {
  if (!text) return null;
  const m = text.match(/Verwendungszweck\s*[:：]?\s*([^\n]{3,140})/i);
  return m ? zeile(m[1], 140) || null : null;
}

/** Rechnungs-, Kunden-, Vertragsnummer oder Aktenzeichen, wie sie im Text stehen (höchstens drei). */
export function findeBezug(text: string | null | undefined): string | null {
  if (!text) return null;
  const muster: [RegExp, string][] = [
    [/Rechnungs(?:-?nummer|-?nr\.?)\s*[:：.]?\s*([A-Z0-9][A-Z0-9\-/.]{2,30})/i, "Rechnungsnummer"],
    [/Kunden(?:-?nummer|-?nr\.?)\s*[:：.]?\s*([A-Z0-9][A-Z0-9\-/.]{2,30})/i, "Kundennummer"],
    [/Vertrags(?:-?nummer|-?nr\.?)\s*[:：.]?\s*([A-Z0-9][A-Z0-9\-/.]{2,30})/i, "Vertragsnummer"],
    [/(?:Aktenzeichen|Az\.)\s*[:：]?\s*([A-Z0-9][A-Z0-9\-/. ]{2,30}?)(?=\s{2}|\n|,|;|$)/i, "Aktenzeichen"],
    [/Steuernummer\s*[:：]?\s*(\d[\d/ ]{6,20}\d)/i, "Steuernummer"],
  ];
  const teile: string[] = [];
  for (const [re, name] of muster) {
    const m = text.match(re);
    if (m) teile.push(`${name} ${m[1].replace(/[.\s]+$/, "")}`);
    if (teile.length >= 3) break;
  }
  return teile.length ? teile.join(", ").slice(0, 200) : null;
}

/** Erste Mail-Adresse im Text, die nicht nach „bitte nicht antworten“ aussieht. */
export function findeAntwortAdresse(text: string | null | undefined): string | null {
  if (!text) return null;
  for (const m of text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)) {
    const a = m[0].toLowerCase();
    if (!/no-?reply|do-?not-?reply|nicht-?antworten|mailer-daemon|bounce/.test(a)) return a.slice(0, 200);
  }
  return null;
}

/** Saubere Antwortadresse oder null. no-reply-Adressen taugen nicht als Ziel. */
export function adressePruefen(a: string | null | undefined): string | null {
  const x = zeile(a, 200).toLowerCase();
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/.test(x)) return null;
  if (/no-?reply|do-?not-?reply|nicht-?antworten|mailer-daemon|bounce/.test(x)) return null;
  return x;
}

/** Überweisungsdaten aus dem, was die KI gelesen hat, mit Rückfall auf den Text. Nur mit gültiger IBAN. */
export function zahlungAus(gelesen: { iban?: string | null; empfaenger?: string | null; bic?: string | null; verwendungszweck?: string | null } | null, text?: string | null, ersatz?: { empfaenger?: string | null; zweck?: string | null }): Zahlung | null {
  const iban = ibanPruefen(gelesen?.iban) ?? findeIban(text);
  if (!iban) return null;
  const bic = zeile(gelesen?.bic, 11).toUpperCase().replace(/\s/g, "");
  return {
    empfaenger: zeile(gelesen?.empfaenger, 70) || zeile(ersatz?.empfaenger, 70) || null,
    iban,
    bic: /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic) ? bic : null,
    verwendungszweck: zeile(gelesen?.verwendungszweck, 140) || findeVerwendungszweck(text) || zeile(ersatz?.zweck, 140) || null,
  };
}

// ---------- Welche Handlung passt ----------

/** Beschriftung für den Knopf an der Aufgabe. Ohne Datenbank, damit sie in jeder Liste mitkommen kann. */
export function handlungsLabel(o: { kind: string; source_document_id?: string | null }): string | null {
  switch (o.kind) {
    case "zahlung": return "Bezahlen";
    case "antwort": return "Antworten";
    case "kuendigung": return "Kündigen";
    case "termin": return "Eintragen";
    case "frist": return o.source_document_id ? "Antworten" : "Um Zeit bitten";
    default: return o.source_document_id ? "Antworten" : null;
  }
}

/** Ob die Person eher Hilfe von außen brauchen könnte: mehrere offene Zahlungen oder Inkasso und Vollstreckung im Spiel. */
export function beratungZeigen(p: { offeneZahlungen: number; text: string }): boolean {
  return p.offeneZahlungen >= 2 || /inkasso|vollstreck|gerichtsvollzieh|mahnbescheid|pfändung/i.test(p.text);
}

// ---------- Vorlagen ----------

export interface VorlagenEingabe {
  vorlage: Vorlage;
  titel: string;
  betragCents: number | null;
  bezug: string | null;
  von: string | null;
  name: string | null;
  /** Bis wann (YYYY-MM-DD): Stundung, neue Zahlfrist, mehr Zeit */
  bis?: string | null;
  /** Monatsrate in Cent und erste Rate (YYYY-MM-DD) */
  rateCents?: number | null;
  ab?: string | null;
  /** Wann der Termin ist (für Verschieben) */
  terminAm?: string | null;
}

const eur = (c: number) => (c / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
export function datumDe(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d}.${m}.${y}`;
}
const tagGueltig = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** Schreibt einen Brief aus einer festen Vorlage. Fehlendes steht in [eckigen Klammern]. Kein KI-Aufruf. */
export function vorlageSchreiben(e: VorlagenEingabe): { betreff: string; text: string } {
  const bezugSatz = e.bezug ? ` (${e.bezug})` : "";
  const betreffBezug = e.bezug ?? e.titel;
  const betrag = e.betragCents ? eur(e.betragCents) : "[Betrag]";
  const bis = tagGueltig(e.bis) ? datumDe(e.bis) : "[Datum]";
  const gruss = ["", "Mit freundlichen Grüßen", e.name?.trim() || "[dein Name]"];
  const anrede = ["Sehr geehrte Damen und Herren,", ""];
  const bestaetigen = "Bitte bestätigen Sie mir kurz, ob das für Sie in Ordnung ist.";
  switch (e.vorlage) {
    case "raten": {
      const rate = e.rateCents ? eur(e.rateCents) : "[Betrag]";
      const ab = tagGueltig(e.ab) ? datumDe(e.ab) : "[Datum]";
      return {
        betreff: `${betreffBezug}: Bitte um Ratenzahlung`,
        text: [...anrede,
          `vielen Dank für Ihr Schreiben${bezugSatz}. Den offenen Betrag von ${betrag} kann ich derzeit nicht in einer Summe zahlen.`,
          "",
          `Ich bitte Sie deshalb, mir eine Zahlung in monatlichen Raten von ${rate} zu ermöglichen, beginnend am ${ab}.`,
          "",
          `${bestaetigen} Bis zu Ihrer Antwort bitte ich darum, von weiteren Mahnschritten abzusehen.`,
          ...gruss].join("\n"),
      };
    }
    case "stundung":
      return {
        betreff: `${betreffBezug}: Bitte um Stundung`,
        text: [...anrede,
          `vielen Dank für Ihr Schreiben${bezugSatz}. Den Betrag von ${betrag} kann ich zum genannten Termin leider nicht zahlen.`,
          "",
          `Ich bitte Sie deshalb, die Zahlung bis zum ${bis} zu stunden. Bis dahin werde ich den vollen Betrag überweisen.`,
          "",
          `${bestaetigen} Bis zu Ihrer Antwort bitte ich darum, von weiteren Mahnschritten abzusehen.`,
          ...gruss].join("\n"),
      };
    case "zahlfrist":
      return {
        betreff: `${betreffBezug}: Bitte um längere Zahlungsfrist`,
        text: [...anrede,
          `vielen Dank für Ihr Schreiben${bezugSatz}. Ich bitte Sie, die Frist für die Zahlung von ${betrag} bis zum ${bis} zu verlängern.`,
          "",
          bestaetigen,
          ...gruss].join("\n"),
      };
    case "mehr_zeit":
      return {
        betreff: `${betreffBezug}: Bitte um Fristverlängerung`,
        text: [...anrede,
          `vielen Dank für Ihr Schreiben${bezugSatz}. Für „${e.titel}“ brauche ich etwas mehr Zeit und bitte Sie, die Frist bis zum ${bis} zu verlängern.`,
          "",
          `[Optional: kurzer Grund, z. B. dass noch Unterlagen fehlen.] ${bestaetigen}`,
          ...gruss].join("\n"),
      };
    case "kuendigung":
      return {
        betreff: `Kündigung${e.bezug ? `, ${e.bezug}` : e.von ? ` bei ${e.von}` : ""}`,
        text: [...anrede,
          `hiermit kündige ich ${e.bezug ? `den Vertrag (${e.bezug})` : "meinen Vertrag"} fristgerecht zum nächstmöglichen Zeitpunkt.`,
          "",
          "Bitte bestätigen Sie mir die Kündigung und das genaue Vertragsende schriftlich.",
          ...gruss].join("\n"),
      };
    case "termin_verschieben": {
      const am = tagGueltig(e.terminAm) ? ` am ${datumDe(e.terminAm)}` : "";
      return {
        betreff: `${betreffBezug}: Bitte um neuen Termin`,
        text: [...anrede,
          `vielen Dank für Ihr Schreiben${bezugSatz}. Den Termin${am} kann ich leider nicht wahrnehmen.`,
          "",
          "Bitte schlagen Sie mir einen neuen Termin vor. [Optional: wann es dir gut passt.]",
          ...gruss].join("\n"),
      };
    }
    case "termin_zusagen": {
      const am = tagGueltig(e.terminAm) ? ` am ${datumDe(e.terminAm)}` : "";
      return {
        betreff: `Re: ${betreffBezug}`,
        text: [...anrede,
          `vielen Dank für Ihre Nachricht${bezugSatz}. Der vorgeschlagene Termin${am} passt mir gut, ich bin dabei.`,
          "",
          "Ich freue mich auf das Gespräch.",
          ...gruss].join("\n"),
      };
    }
    case "termin_absagen": {
      const am = tagGueltig(e.terminAm) ? ` am ${datumDe(e.terminAm)}` : "";
      return {
        betreff: `Re: ${betreffBezug}`,
        text: [...anrede,
          `vielen Dank für Ihre Nachricht${bezugSatz}. Den Termin${am} muss ich leider absagen.`,
          "",
          "Vielen Dank für Ihr Verständnis.",
          ...gruss].join("\n"),
      };
    }
    case "antwort":
    default:
      return {
        betreff: `${betreffBezug}`,
        text: [...anrede,
          `vielen Dank für Ihr Schreiben${bezugSatz}.`,
          "",
          "[Deine Antwort]",
          ...gruss].join("\n"),
      };
  }
}

/** Welche Vorlagen zu einer Aufgabe passen, in der Reihenfolge, in der sie angeboten werden. */
/** Klingt nach Abo oder Mitgliedschaft: dann gehört „beenden“ zu den Wegen, nicht nur „bezahlen“. */
const ABO = /\b(abo|abonnement|mitgliedschaft|subscription|premium|plus|zahlungsmethode|zahlungsart|verlängerung|verlaengerung|monatlich|jährlich)\b/i;
/** Eine Antwort-Aufgabe zu einem vorgeschlagenen oder verschobenen Termin (seit dem Lesen mit Unterschied Vorschlag/Bestätigung). */
const TERMIN_ANFRAGE = /\b(termin\w*|verschieb\w*|verschoben|videogespräch|gespräch|treffen|meeting)\b/i;
export function vorlagenFuer(kind: string, text = ""): Vorlage[] {
  switch (kind) {
    case "zahlung": return ABO.test(text) ? ["kuendigung", "raten", "stundung", "zahlfrist"] : ["raten", "stundung", "zahlfrist"];
    case "antwort": return TERMIN_ANFRAGE.test(text) ? ["termin_zusagen", "termin_verschieben", "termin_absagen", "antwort"] : ["antwort", "mehr_zeit"];
    case "frist": return ["antwort", "mehr_zeit"];
    case "kuendigung": return ["kuendigung"];
    case "termin": return ["termin_zusagen", "termin_verschieben", "termin_absagen"];
    default: return ["antwort"];
  }
}

/** Was in der Mail-App als Wunsch für Pearl steht, wenn die Person den Text lieber von Pearl formulieren lässt. */
export function wunschFuer(v: Vorlage, p: { rateCents?: number | null; ab?: string | null; bis?: string | null }): string {
  const bis = tagGueltig(p.bis) ? ` bis zum ${datumDe(p.bis)}` : "";
  switch (v) {
    case "raten": return `Um Ratenzahlung bitten${p.rateCents ? `: ${eur(p.rateCents)} im Monat` : ""}${tagGueltig(p.ab) ? ` ab ${datumDe(p.ab)}` : ""}.`;
    case "stundung": return `Um Stundung der Zahlung${bis} bitten.`;
    case "zahlfrist": return `Um eine längere Zahlungsfrist${bis} bitten.`;
    case "mehr_zeit": return `Um mehr Zeit${bis} bitten.`;
    case "kuendigung": return "Fristgerecht zum nächstmöglichen Zeitpunkt kündigen und um Bestätigung bitten.";
    case "termin_verschieben": return "Den Termin absagen und um einen neuen bitten.";
    case "termin_zusagen": return "Den vorgeschlagenen Termin kurz und freundlich zusagen.";
    case "termin_absagen": return "Den Termin freundlich absagen, ohne einen neuen zu verlangen.";
    default: return "Eine passende, freundliche Antwort.";
  }
}

/** Welches Datum die Person erbeten hat (bei Raten die erste Rate). Nur zum Merken: die Fälligkeit ändert sich dadurch nicht. */
export function neueFrist(v: Vorlage, p: { bis?: string | null; ab?: string | null }): string | null {
  if (v === "raten") return tagGueltig(p.ab) ? p.ab : null;
  if (v === "stundung" || v === "zahlfrist" || v === "mehr_zeit") return tagGueltig(p.bis) ? p.bis : null;
  return null;
}

/** Kurzer, neutraler Satz, was zuletzt aus der App heraus passiert ist. */
export function handlungText(h: { art?: string; am?: string; bis?: string | null; gesendet?: boolean } | null | undefined): string | null {
  if (!h?.art || !tagGueltig(h.am?.slice(0, 10))) return null;
  const am = datumDe(h.am!);
  const bis = tagGueltig(h.bis) ? `, erbeten bis ${datumDe(h.bis)}` : "";
  const was: Record<string, string> = {
    raten: "Um Raten gebeten", stundung: "Um Stundung gebeten", zahlfrist: "Um mehr Zeit gebeten", mehr_zeit: "Um mehr Zeit gebeten",
    antwort: "Geantwortet", kuendigung: "Kündigung geschickt", termin_verschieben: "Um neuen Termin gebeten", termin_zusagen: "Zugesagt", termin_absagen: "Abgesagt",
  };
  return was[h.art] ? `${was[h.art]} am ${am}${h.gesendet ? " (Pearl hat gesendet)" : ""}${bis}` : null;
}
