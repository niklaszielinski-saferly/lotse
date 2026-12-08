/**
 * Gemeinsame Vorhaben: Vorlagen für die geteilten Schritte und Pearls private Hinweise.
 * Die Hinweise entstehen nur aus den eigenen Daten der Person (Verträge, Tresor) und bleiben privat.
 */

export type Typ = "umzug" | "urlaub" | "sonstiges";
export const TYPEN: Record<Typ, string> = { umzug: "Umzug", urlaub: "Urlaub", sonstiges: "Vorhaben" };
export const isTyp = (x: unknown): x is Typ => typeof x === "string" && Object.hasOwn(TYPEN, x);

const DAY = 86_400_000;
const plus = (iso: string, tage: number) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + tage * DAY).toISOString().slice(0, 10);
const nichtVor = (iso: string, heute: string) => (iso < heute ? heute : iso);

/** Geteilte Schritte: Tage relativ zum Start. Ohne Startdatum ohne Datum. */
const VORLAGEN: Record<Typ, { titel: string; tage: number }[]> = {
  umzug: [
    { titel: "Helfer fragen", tage: -28 },
    { titel: "Umzugswagen reservieren", tage: -21 },
    { titel: "Halteverbot beantragen, falls nötig", tage: -21 },
    { titel: "Kartons besorgen", tage: -14 },
    { titel: "Übergabe der alten Wohnung mit Protokoll", tage: 0 },
    { titel: "Einweihung planen", tage: 21 },
  ],
  urlaub: [
    { titel: "Unterkunft buchen", tage: -60 },
    { titel: "Anreise buchen", tage: -60 },
    { titel: "Bis wann kann man kostenlos stornieren?", tage: -45 },
    { titel: "Packliste", tage: -3 },
    { titel: "Kosten ausgleichen", tage: 3 },
  ],
  sonstiges: [],
};

export function vorlage(typ: Typ, start: string | null, ende: string | null, heute: string): { titel: string; faellig: string | null }[] {
  return VORLAGEN[typ].map((s) => {
    if (!start) return { titel: s.titel, faellig: null };
    const basis = s.tage > 0 && ende ? ende : start;
    return { titel: s.titel, faellig: nichtVor(plus(basis, s.tage), heute) };
  });
}

export interface EigeneDaten {
  vertraege: { name: string; provider: string | null; category: string }[];
  tresor: { art: string; titel: string; fuer: string | null; ablauf: string | null }[];
}
export interface Hinweis { kind: "frist" | "kuendigung" | "sonstiges"; titel: string; faellig: string; text: string }

/** Was nur Unnoise weiß: Pflichten und Fristen aus den eigenen Daten. Allgemeine Regeln, keine Rechtsberatung. */
export function hinweise(typ: Typ, start: string | null, ende: string | null, eigen: EigeneDaten, heute: string): Hinweis[] {
  if (!start) return [];
  const out: Hinweis[] = [];
  const h = (kind: Hinweis["kind"], titel: string, tage: number, text: string, basis = start) => out.push({ kind, titel, faellig: nichtVor(plus(basis, tage), heute), text });
  if (typ === "umzug") {
    h("frist", "Ummelden beim Bürgeramt", 14, "Nach dem Einzug hast du zwei Wochen Zeit, dich anzumelden. Dafür brauchst du die Wohnungsgeberbestätigung vom Vermieter.");
    h("sonstiges", "Nachsendeauftrag einrichten", -7, "Damit Post an die alte Adresse dich weiter erreicht, zum Beispiel bei der Deutschen Post.");
    h("sonstiges", "Neue Adresse beim Rundfunkbeitrag melden", 14, "Geht online beim Beitragsservice.");
    for (const v of eigen.vertraege) {
      const wer = v.provider ? `${v.name} (${v.provider})` : v.name;
      if (v.category === "strom" || v.category === "gas")
        h("kuendigung", `Umzug melden: ${wer}`, -42, "Bei Strom und Gas kannst du wegen Umzug mit sechs Wochen Frist kündigen, wenn du nicht mitnehmen willst. Sonst die neue Adresse und den Zählerstand durchgeben.");
      else if (v.category === "internet")
        h("kuendigung", `Umzug melden: ${wer}`, -35, "Kann der Anbieter am neuen Ort nicht liefern, darfst du mit einem Monat Frist kündigen. Sonst rechtzeitig umziehen lassen.");
      else if (v.category === "miete")
        h("kuendigung", `Alte Wohnung kündigen: ${wer}`, -95, "Für Mieter gilt meist eine Kündigungsfrist von drei Monaten. Schau in deinen Mietvertrag. Danach: Kaution zurückfordern.");
      else if (v.category === "versicherung" && /hausrat|haftpflicht/i.test(`${v.name} ${v.provider ?? ""}`))
        h("sonstiges", `Neue Adresse melden: ${wer}`, 0, "Versicherungen brauchen die neue Adresse, bei Hausrat auch die neue Wohnfläche.");
    }
    if (eigen.tresor.some((t) => t.art === "fahrzeugschein")) h("frist", "Adresse im Fahrzeugschein ändern", 14, "Bei der Zulassungsstelle am neuen Wohnort.");
    if (eigen.vertraege.some((v) => v.category === "miete")) h("sonstiges", "Kaution der alten Wohnung zurückfordern", 30, "Der Vermieter darf sich etwas Zeit für die Abrechnung nehmen. Frag nach, wenn nichts kommt.");
  }
  if (typ === "urlaub") {
    const ausweise = eigen.tresor.filter((t) => (t.art === "personalausweis" || t.art === "reisepass") && !t.fuer);
    const bis = ende ?? start;
    const knapp = ausweise.filter((t) => t.ablauf && t.ablauf <= bis);
    for (const t of knapp) h("frist", `${t.titel} läuft vor Reiseende ab`, -56, `Gültig bis ${t.ablauf}. Rechtzeitig neu beantragen, die Herstellung dauert einige Wochen.`);
    if (!ausweise.length) h("sonstiges", "Ausweis oder Pass prüfen: bis nach der Reise gültig?", -56, "Für viele Länder muss er bis nach der Rückreise gelten, ein neuer dauert einige Wochen.");
  }
  return out;
}

export const neuerLinkCode = (bytes: Buffer) => bytes.toString("base64url").replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
