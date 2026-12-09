/**
 * Pearl handelt: Aus Erklären wird Erledigen. Pearl bereitet Kündigung, Widerspruch, Antrag oder Antwort fertig vor,
 * der Nutzer sieht genau das, was rausgeht, und gibt mit einem Tipp frei. Ohne Ja geht nichts raus.
 * Hier stehen nur feste Regeln: welche Wege erlaubt sind, Vorlagen ohne KI und die Prüfung der Freigabe.
 */
import crypto from "node:crypto";
import { istMailadresse } from "./versand.js";

export const ARTEN = ["kuendigung", "widerspruch", "antrag", "antwort"] as const;
export type Art = (typeof ARTEN)[number];
export const istArt = (s: unknown): s is Art => typeof s === "string" && (ARTEN as readonly string[]).includes(s);

export const KANAELE = ["mail", "brief", "selbst"] as const;
export type Kanal = (typeof KANAELE)[number];

export const ART_NAME: Record<Art, string> = { kuendigung: "Kündigung", widerspruch: "Widerspruch", antrag: "Antrag", antwort: "Antwort" };

/** Alles, was eine vorbereitete Aktion ausmacht. Steht 1:1 im payload der Freigabe. */
export interface Aktion {
  art: Art;
  /** Empfohlener bzw. gewählter Weg */
  kanal: Kanal;
  /** Welche Wege für diese Art und diesen Empfänger rechtlich taugen */
  kanaele: Kanal[];
  /** Name des Empfängers, z. B. „Vodafone“ oder „Jobcenter Köln“ */
  empfaenger: string;
  behoerde: boolean;
  /** Mailadresse, falls bekannt */
  an: string | null;
  /** Postanschrift, mehrzeilig, falls bekannt */
  anschrift: string | null;
  betreff: string;
  text: string;
  /** Was vor dem Absenden zu prüfen ist */
  hinweis: string | null;
  /** Welche Form verlangt ist, in einem Satz */
  form: string;
  warum: string[];
  quelle: string | null;
  /** Bis wann es ankommen muss (YYYY-MM-DD) */
  frist: string | null;
  bezug: { vertragId?: string; dokumentId?: string; fundId?: string };
  /** Text kommt von der KI (true) oder aus einer festen Vorlage */
  ki: boolean;
  /** Brief als Einschreiben (nur Kanal brief) */
  einschreiben?: boolean;
}

/**
 * Welche Wege taugen. Grundlage:
 * - Kündigung von Verbraucherverträgen: Textform genügt (§ 309 Nr. 13 BGB), also Mail oder Brief.
 * - Widerspruch gegen einen Bescheid: schriftlich mit Unterschrift oder über einen sicheren elektronischen Weg.
 *   Eine einfache Mail reicht nicht. Pearl bietet hier nur Brief und Selbst-Abschicken an.
 * - Anträge bei Ämtern: formlos möglich, aber der Brief ist der sichere Nachweis. Mail nur als Zusatz.
 * - Antworten an Firmen: alles erlaubt.
 */
export function wege(art: Art, behoerde: boolean): { kanaele: Kanal[]; form: string } {
  if (art === "widerspruch" && behoerde) return {
    kanaele: ["brief", "selbst"],
    form: "Ein Widerspruch gegen einen Bescheid braucht deine Unterschrift. Eine einfache Mail reicht dafür nicht, deshalb geht er als Brief raus.",
  };
  if (art === "kuendigung") return {
    kanaele: ["mail", "brief", "selbst"],
    form: "Für eine Kündigung reicht eine Mail. Wichtig ist nur, dass sie rechtzeitig ankommt und du eine Bestätigung bekommst.",
  };
  if (art === "antrag" && behoerde) return {
    kanaele: ["brief", "mail", "selbst"],
    form: "Ein formloser Antrag sichert dir den Monat, ab dem du ihn gestellt hast. Am sichersten ist ein Brief, Formulare reichst du danach nach.",
  };
  return { kanaele: ["mail", "brief", "selbst"], form: "Mail oder Brief, beides geht." };
}

/** Bevorzugter Weg: Mail, wenn erlaubt, eine Adresse da ist und Senden aus dem Postfach geht, sonst Brief, sonst selbst. */
export function empfohlenerKanal(kanaele: Kanal[], o: { an: string | null; mailBereit: boolean; briefBereit: boolean }): Kanal {
  if (kanaele.includes("mail") && o.an && o.mailBereit && kanaele[0] !== "brief") return "mail";
  if (kanaele.includes("brief") && o.briefBereit) return "brief";
  if (kanaele.includes("mail") && o.an && o.mailBereit) return "mail";
  return "selbst";
}

/** Erkennt Ämter, Kassen und Gerichte am Namen, falls die KI es nicht schon wusste. */
export function istBehoerde(name: string | null | undefined, kind?: string | null): boolean {
  if (kind === "behoerde") return true;
  return /amt\b|ämter|behörde|jobcenter|agentur für arbeit|familienkasse|rentenversicherung|krankenkasse|\baok\b|\btk\b|barmer|\bdak\b|stadt |landkreis|kreisverwaltung|bezirk|gericht|beitragsservice|bafög|studierendenwerk|studentenwerk|ministerium|regierungspräsidium|landratsamt|bürgeramt|ordnungsamt|wohngeldstelle|sozialamt|zoll/i.test(name ?? "");
}

const datumDe = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });

/** Was Pearl der KI als Ziel mitgibt, je nach Art. Der Wunsch des Nutzers kommt dazu. */
export function kiWunsch(art: Art, wunsch: string): string {
  const eigen = wunsch.trim() ? ` Was mir wichtig ist: ${wunsch.trim()}` : "";
  if (art === "widerspruch") return `Ich möchte gegen dieses Schreiben Widerspruch einlegen. Nenne Datum und Aktenzeichen des Schreibens, sag klar, dass ich widerspreche, und bitte um Überprüfung. Eine ausführliche Begründung reiche ich bei Bedarf nach; schreib das dazu, wenn ich keinen Grund nenne.${eigen}`;
  if (art === "antrag") return `Ich möchte hiermit formlos einen Antrag stellen, der sich auf dieses Schreiben bezieht. Bitte um Zusendung der nötigen Formulare und Liste der Nachweise.${eigen}`;
  if (art === "kuendigung") return `Ich möchte den Vertrag, um den es hier geht, fristgerecht zum nächstmöglichen Zeitpunkt kündigen und um eine schriftliche Bestätigung mit Vertragsende bitten.${eigen}`;
  return wunsch.trim() || "Eine passende, freundliche Antwort.";
}

/** Widerspruch ohne KI: eine solide Vorlage mit [Lücken], die der Nutzer füllt. */
export function widerspruchVorlage(o: { empfaenger: string; titel: string | null; datum: string | null; eingang?: string | null; absender: string | null; grund: string }): { betreff: string; text: string } {
  const vom = o.datum ? ` vom ${datumDe(o.datum)}` : o.eingang ? `, bei mir eingegangen am ${datumDe(o.eingang)},` : " vom [Datum des Schreibens]";
  const was = o.titel ? `„${o.titel}“` : "Ihr Schreiben";
  return {
    betreff: `Widerspruch gegen ${o.titel ?? "Ihr Schreiben"}${o.datum ? ` vom ${datumDe(o.datum)}` : ""}, Aktenzeichen [Aktenzeichen]`,
    text: [
      "Sehr geehrte Damen und Herren,",
      "",
      `hiermit lege ich Widerspruch gegen ${was}${vom} ein (Aktenzeichen bzw. Kundennummer: [Aktenzeichen]).`,
      "",
      o.grund.trim() ? `Begründung: ${o.grund.trim()}` : "Die Begründung reiche ich nach. Bitte prüfen Sie die Entscheidung bis dahin erneut.",
      "",
      "Bitte bestätigen Sie mir den Eingang dieses Widerspruchs.",
      "",
      "Mit freundlichen Grüßen",
      o.absender ?? "",
    ].join("\n").trimEnd(),
  };
}

/** Leistungen aus dem Anspruchs-Check, für die ein formloser Antrag Sinn ergibt. */
export const ANTRAEGE: Record<string, { leistung: string; stelle: string; hinweis: string }> = {
  wohngeld: { leistung: "Wohngeld", stelle: "Wohngeldstelle deiner Stadt oder Gemeinde", hinweis: "Wohngeld gibt es ab dem Monat, in dem der Antrag eingeht. Danach schickt dir die Wohngeldstelle die Formulare." },
  bafoeg: { leistung: "Ausbildungsförderung nach dem BAföG", stelle: "BAföG-Amt deines Studierendenwerks", hinweis: "BAföG gibt es frühestens ab dem Monat, in dem der Antrag eingeht. Der formlose Antrag sichert dir den Monat, die Formulare reichst du nach." },
  kiz: { leistung: "Kinderzuschlag", stelle: "Familienkasse der Bundesagentur für Arbeit", hinweis: "Schneller geht der Antrag online im Familienportal. Der Brief sichert dir den Monat, falls du dafür gerade keine Zeit hast." },
  rundfunk: { leistung: "Befreiung von der Rundfunkbeitragspflicht", stelle: "ARD ZDF Deutschlandradio Beitragsservice, 50656 Köln", hinweis: "Leg den BAföG-Bescheid bei oder schick ihn nach, sobald du ihn hast. Ohne Nachweis wird die Befreiung nicht bewilligt." },
};
export const ANTRAG_ANSCHRIFT: Record<string, string | null> = { rundfunk: "ARD ZDF Deutschlandradio Beitragsservice\n50656 Köln" };

export function antragVorlage(key: string, o: { absender: string | null; monat: string }): { betreff: string; text: string } | null {
  const a = ANTRAEGE[key];
  if (!a) return null;
  return {
    betreff: `Antrag auf ${a.leistung}`,
    text: [
      "Sehr geehrte Damen und Herren,",
      "",
      `hiermit beantrage ich ${a.leistung} ab ${o.monat}.`,
      "",
      "Bitte senden Sie mir die nötigen Antragsformulare und eine Übersicht der Nachweise zu, die Sie von mir brauchen. Die vollständigen Unterlagen reiche ich umgehend nach. Bitte bestätigen Sie mir den Eingang dieses Antrags.",
      "",
      "Mit freundlichen Grüßen",
      o.absender ?? "",
    ].join("\n").trimEnd(),
  };
}

/** Der laufende Monat in Worten, z. B. „Dezember 2026“. */
export function monatText(now = new Date()): string {
  return now.toLocaleDateString("de-DE", { month: "long", year: "numeric", timeZone: "Europe/Berlin" });
}

export class FreigabeFehler extends Error {}

/**
 * Prüft, was der Nutzer beim Freigeben schickt, gegen das, was Pearl vorbereitet hat.
 * Art, Bezug und erlaubte Wege kann der Nutzer nicht ändern, nur Weg (innerhalb der erlaubten), Empfänger und Text.
 */
export function pruefeFreigabe(vorher: Aktion, b: Record<string, unknown>): Aktion {
  const kanal = (b.kanal ?? vorher.kanal) as Kanal;
  if (!vorher.kanaele.includes(kanal)) throw new FreigabeFehler(kanal === "mail" ? "Das geht so nicht per Mail. Nimm bitte den Brief." : "Diesen Weg gibt es hier nicht.");
  const text = typeof b.text === "string" ? b.text.replace(/\r/g, "").trim() : vorher.text;
  const betreff = typeof b.betreff === "string" ? b.betreff.replace(/\s+/g, " ").trim() : vorher.betreff;
  if (!text || text.length > 8000) throw new FreigabeFehler("Der Text fehlt oder ist zu lang.");
  if (!betreff || betreff.length > 300) throw new FreigabeFehler("Der Betreff fehlt oder ist zu lang.");
  const an = b.an === undefined ? vorher.an : typeof b.an === "string" && b.an.trim() ? b.an.trim() : null;
  const anschrift = b.anschrift === undefined ? vorher.anschrift : typeof b.anschrift === "string" && b.anschrift.trim() ? b.anschrift.trim().slice(0, 400) : null;
  if (kanal === "mail" && !istMailadresse(an)) throw new FreigabeFehler("Bitte eine gültige Mailadresse beim Empfänger eintragen.");
  if (an !== null && !istMailadresse(an)) throw new FreigabeFehler("Die Mailadresse sieht nicht richtig aus.");
  if (kanal === "brief" && (!anschrift || anschrift.split(/\n|,/).filter((x) => x.trim()).length < 2)) throw new FreigabeFehler("Für den Brief brauche ich die vollständige Anschrift des Empfängers.");
  if (kanal !== "selbst" && /\[[^\]\n]{2,60}\]/.test(`${betreff}\n${text}`)) throw new FreigabeFehler("Im Text stehen noch Lücken in [eckigen Klammern]. Füll sie bitte aus, bevor es rausgeht.");
  return { ...vorher, kanal, an, anschrift, betreff, text };
}

/** Prüfsumme genau dessen, was rausgeht. Steht im Protokoll, damit sich später zeigen lässt, was freigegeben wurde. */
export function pruefsumme(a: Pick<Aktion, "kanal" | "an" | "anschrift" | "betreff" | "text">): string {
  return crypto.createHash("sha256").update(JSON.stringify([a.kanal, a.an, a.anschrift, a.betreff, a.text])).digest("hex");
}

/** Wann Pearl nachhakt, ob eine Antwort da ist. */
export const NACHHAKEN_TAGE: Record<Art, number> = { kuendigung: 14, widerspruch: 28, antrag: 21, antwort: 14 };

/** Höchstens so viele Sendungen pro Tag und Person. Schützt vor Versehen und Missbrauch. */
export const MAX_PRO_TAG = 10;

export const titelFuer = (art: Art, empfaenger: string) =>
  art === "kuendigung" ? `${empfaenger} kündigen` : art === "widerspruch" ? `Widerspruch an ${empfaenger}` : art === "antrag" ? `Antrag an ${empfaenger}` : `Antwort an ${empfaenger}`;
