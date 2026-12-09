/**
 * Ziele: Fortschritt, Tempo und Wochen ausrechnen. Reine Funktionen, ohne Datenbank und ohne KI.
 * Ton: sachlich und ruhig, für alle gleich. Keine Serien, die reißen, kein Punktestand, kein Vergleich mit anderen.
 */

export type Art = "wunsch" | "sparen" | "gewohnheit" | "zahl" | "meilenstein";
export const ARTEN: Record<Art, { name: string; beispiel: string }> = {
  wunsch: { name: "Wunsch", beispiel: "z. B. mal nach Japan, eigene Wohnung, fitter werden" },
  sparen: { name: "Sparen", beispiel: "z. B. Notgroschen, neues Rad, Reise" },
  gewohnheit: { name: "Dranbleiben", beispiel: "z. B. 3x pro Woche Sport, jeden Tag lesen" },
  zahl: { name: "Eine Zahl erreichen", beispiel: "z. B. 500 km laufen, 12 Bücher lesen" },
  meilenstein: { name: "Etwas schaffen", beispiel: "z. B. Führerschein, Steuererklärung, Bewerbung" },
};
/** Lebensbereiche für Ziele. Körper (Fitness, Ernährung, Gesundheit) braucht die Einwilligung nach Art. 9 DSGVO. */
export type Bereich = "geld" | "koerper" | "karriere" | "lernen" | "zuhause" | "menschen" | "erleben";
export const BEREICHE: Record<Bereich, string> = {
  geld: "Geld", koerper: "Fitness & Gesundheit", karriere: "Arbeit & Karriere", lernen: "Lernen",
  zuhause: "Zuhause", menschen: "Menschen", erleben: "Reisen & Erleben",
};
export const isBereich = (x: unknown): x is Bereich => typeof x === "string" && Object.hasOwn(BEREICHE, x);
export const isArt = (x: unknown): x is Art => typeof x === "string" && Object.hasOwn(ARTEN, x);

const DAY = 86_400_000;
const tag = (iso: string) => new Date(`${iso}T00:00:00Z`).getTime();
export const tageZwischen = (von: string, bis: string) => Math.round((tag(bis) - tag(von)) / DAY);
const plus = (iso: string, n: number) => new Date(tag(iso) + n * DAY).toISOString().slice(0, 10);

/** Montag der Woche, in der der Tag liegt. */
export function wochenStart(iso: string): string {
  const wd = (new Date(tag(iso)).getUTCDay() + 6) % 7; // Mo = 0
  return plus(iso, -wd);
}

export interface Eintrag { wert: number; am: string }
export interface ZielDaten {
  art: Art;
  zielwert: number | null;
  bis: string | null;
  start: string; // Tag der Anlage
  erreicht: boolean;
}

export interface Stand {
  /** Summe aller Einträge (Sparen in Cent) */
  summe: number;
  /** 0..1, null wenn es keinen Zielwert gibt */
  anteil: number | null;
  rest: number | null;
  /** Gewohnheit: diese Woche und die letzten Wochen (älteste zuerst), je Anzahl Einträge */
  woche: { geschafft: number; soll: number; heute: boolean } | null;
  wochen: { start: string; anzahl: number }[] | null;
  /** Bei Ziel mit Datum: so viel pro Monat (Sparen) bzw. pro Woche (Zahl), um rechtzeitig da zu sein */
  tempo: { proMonat?: number; proWoche?: number } | null;
  tageBis: number | null;
  /** Sachlicher Satz zum Stand, ohne Wertung */
  satz: string;
  /** Nur der Teil nach den Zahlen (Tempo, Datum), für Ansichten, die die Zahlen schon groß zeigen */
  zusatz: string;
}

const eurText = (cents: number) => (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: cents % 100 ? 2 : 0 });
const zahlText = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 1 });

export function stand(z: ZielDaten, eintraege: Eintrag[], heute: string, einheit: string | null = null): Stand {
  const summe = eintraege.reduce((s, e) => s + Number(e.wert), 0);
  const tageBis = z.bis ? tageZwischen(heute, z.bis) : null;
  const mitWert = (z.art === "sparen" || z.art === "zahl") && z.zielwert;
  const anteil = mitWert ? Math.min(1, summe / z.zielwert!) : z.art === "meilenstein" ? (z.erreicht ? 1 : null) : null;
  const rest = mitWert ? Math.max(0, z.zielwert! - summe) : null;
  const fmt = (n: number) => (z.art === "sparen" ? eurText(Math.round(n)) : `${zahlText(n)}${einheit ? ` ${einheit}` : ""}`);

  let woche: Stand["woche"] = null, wochen: Stand["wochen"] = null;
  if (z.art === "gewohnheit") {
    const ws = wochenStart(heute);
    const soll = Math.max(1, Math.round(z.zielwert ?? 1));
    const geschafft = eintraege.filter((e) => e.am >= ws && e.am <= heute).length;
    woche = { geschafft, soll, heute: eintraege.some((e) => e.am === heute) };
    wochen = [];
    for (let k = 5; k >= 0; k--) {
      const s = plus(ws, -7 * k), e = plus(s, 6);
      wochen.push({ start: s, anzahl: eintraege.filter((x) => x.am >= s && x.am <= e).length });
    }
  }

  let tempo: Stand["tempo"] = null;
  if (rest && tageBis !== null && tageBis > 0) {
    if (z.art === "sparen") tempo = { proMonat: Math.ceil(rest / Math.max(1, tageBis / 30.44) / 100) * 100 }; // auf volle Euro
    else tempo = { proWoche: Math.ceil((rest / Math.max(1, tageBis / 7)) * 10) / 10 };
  }

  let satz: string, zusatz = "";
  if (z.erreicht) satz = "Erreicht.";
  else if (z.art === "wunsch") satz = "Noch ein Wunsch. Pearl kann einen Weg dahin vorschlagen.";
  else if (z.art === "gewohnheit") {
    const w = woche!;
    satz = w.geschafft >= w.soll ? `Diese Woche ${w.geschafft} von ${w.soll}. Alles, was jetzt kommt, ist Zugabe.`
      : `Diese Woche ${w.geschafft} von ${w.soll}.`;
  } else if (mitWert) {
    if (rest === 0) zusatz = "Ziel erreicht, du kannst es abschließen.";
    else if (tempo?.proMonat) zusatz = `Mit etwa ${eurText(tempo.proMonat)} im Monat bist du bis zum ${datumDe(z.bis!)} da.`;
    else if (tempo?.proWoche) zusatz = `Mit etwa ${fmt(tempo.proWoche)} pro Woche bist du bis zum ${datumDe(z.bis!)} da.`;
    else if (tageBis !== null && tageBis <= 0) zusatz = "Das Datum ist vorbei. Verschieb es einfach, wenn du weitermachen willst.";
    satz = `${fmt(summe)} von ${fmt(z.zielwert!)}.${zusatz ? ` ${zusatz}` : ""}`;
  } else if (z.art === "meilenstein") satz = tageBis !== null ? (tageBis > 0 ? `Noch ${tageBis} ${tageBis === 1 ? "Tag" : "Tage"} bis zum ${datumDe(z.bis!)}.` : tageBis === 0 ? "Heute ist der Tag." : "Das Datum ist vorbei. Verschieb es einfach, wenn du weitermachen willst.") : "Ohne festes Datum.";
  else satz = summe ? `Bisher ${fmt(summe)}.` : "Noch nichts eingetragen.";

  if (!zusatz && !(mitWert && !z.erreicht)) zusatz = satz;
  return { summe, anteil, rest, woche, wochen, tempo, tageBis, satz, zusatz };
}

export const datumDe = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });

/** Zielwert aus der Eingabe: Sparen in Cent (Eingabe in Euro), Gewohnheit 1–14 mal pro Woche. */
export function zielwertAus(art: Art, eingabe: unknown): number | null {
  if (art === "meilenstein" || art === "wunsch") return null;
  if (eingabe === null || eingabe === undefined || eingabe === "") {
    if (art === "gewohnheit") return 3;
    return null;
  }
  const n = typeof eingabe === "number" ? eingabe : Number(String(eingabe).replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) throw new Error("Der Zielwert passt nicht.");
  if (art === "sparen") { if (n > 10_000_000) throw new Error("Das ist mehr, als ich verwalten mag."); return Math.round(n * 100); }
  if (art === "gewohnheit") { if (n > 14) throw new Error("Höchstens 14 Mal pro Woche."); return Math.round(n); }
  if (n > 1e9) throw new Error("Die Zahl ist zu groß.");
  return n;
}

/** Kurzform für Pearl: was sie über Ziele und Wünsche weiß. Ohne ids, ohne einzelne Einträge. */
export function fuerPearl(z: { titel: string; art: Art; bereich: Bereich | null; warum: string | null; bis: string | null }, s: Stand, naechster: string | null): string {
  const teile = [`${z.titel} (${[ARTEN[z.art].name, z.bereich ? BEREICHE[z.bereich] : null, z.bis ? `bis ${z.bis}` : null].filter(Boolean).join(", ")})`, s.satz];
  if (z.warum) teile.push(`Warum: ${z.warum}`);
  if (naechster) teile.push(`Nächster Schritt: ${naechster}`);
  return teile.join(" · ");
}

// ---------- Pearl macht aus einem Wunsch einen Plan ----------

export interface PlanInput {
  today: string; // JJJJ-MM-TT
  anrede: "du" | "sie";
  wunsch: string;
  warum: string | null;
  /** Andere Ziele, damit der Plan nicht zu viel auf einmal will */
  andere: string[];
}
export interface ZielPlan {
  art: Exclude<Art, "wunsch">;
  titel: string;
  zielwert: number | null; // Sparen in Cent, Gewohnheit Mal pro Woche, Zahl Menge
  einheit: string | null;
  bis: string | null;
  schritte: { titel: string; faellig: string | null }[];
  satz: string;
}

export const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["art", "titel", "zielwert", "einheit", "in_monaten", "schritte", "satz"],
  properties: {
    art: { type: "string", enum: ["sparen", "gewohnheit", "zahl", "meilenstein"] },
    titel: { type: "string" },
    zielwert: { type: "number" },
    einheit: { type: "string" },
    in_monaten: { type: "integer" },
    schritte: { type: "array", items: { type: "object", additionalProperties: false, required: ["titel", "in_tagen"], properties: { titel: { type: "string" }, in_tagen: { type: "integer" } } } },
    satz: { type: "string" },
  },
} as const;

export const PLAN_REGELN = [
  "Aufgabe: Aus einem Wunsch der Person machst du einen kleinen, machbaren Plan. Für alle Menschen gleich, egal ob jemand gerade wenig Kraft hat oder viel erreichen will. Kein Coaching-Sprech, kein Druck, keine Versprechen.",
  "art: sparen (es geht vor allem um Geld, das zusammenkommen muss), gewohnheit (regelmäßig etwas tun), zahl (eine Menge erreichen, z. B. Kilometer, Bücher), meilenstein (etwas einmal schaffen).",
  "titel: der Wunsch als klares Ziel, höchstens sechs Wörter, in den Worten der Person.",
  "zielwert: bei sparen ein grober Betrag in Euro, den man für so etwas üblicherweise braucht, eher vorsichtig gerundet. Bei gewohnheit wie oft pro Woche (1 bis 7, lieber weniger). Bei zahl die Menge. Bei meilenstein 0. einheit nur bei zahl, sonst leer.",
  "in_monaten: in wie vielen Monaten das realistisch ist, 0 wenn es kein sinnvolles Datum gibt (z. B. bei Gewohnheiten).",
  "schritte: zwei bis vier kleine, konkrete erste Schritte, als Tätigkeit formuliert. Der erste ist in 15 Minuten machbar. in_tagen: in wie vielen Tagen ab heute, -1 wenn kein Datum nötig.",
  "satz: ein bis zwei kurze Sätze, warum der Plan so aussieht. Nenne Beträge als grobe Schätzung.",
  "Fitness, Ernährung und Gesundheit: Du hilfst beim Planen und Erinnern (z. B. Trainingstage festlegen, Einkauf planen, Termin ausmachen), aber du gibst keine medizinischen oder Ernährungs-Ratschläge: keine Kalorien, keine Diäten, keine Trainingspläne mit Belastungswerten, keine Medikamente, keine Zielgewichte. Bei Beschwerden, Krankheit oder starkem Gewichtsziel ist ein Schritt, mit der Hausarztpraxis zu sprechen.",
  "Grenzen: keine Anlage-, Kredit- oder Rechtsberatung. Bei Wünschen, die anderen schaden, machst du keinen Plan, sondern einen Satz, warum nicht, und art meilenstein ohne Schritte.",
  "Antworte nur als JSON nach dem Schema.",
].join("\n");

export function planText(i: PlanInput): string {
  return [
    `Heute ist ${i.today}. Anrede: ${i.anrede === "sie" ? "Sie" : "du"}.`,
    `Wunsch: ${i.wunsch.slice(0, 300)}`,
    i.warum ? `Warum es der Person wichtig ist: ${i.warum.slice(0, 300)}` : "",
    i.andere.length ? `Schon laufende Ziele (nicht überladen): ${i.andere.slice(0, 5).join("; ")}` : "",
  ].filter(Boolean).join("\n");
}

const plusMonate = (iso: string, m: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + m);
  return d.toISOString().slice(0, 10);
};

/** Prüft die KI-Antwort hart: alles, was nicht passt, fällt weg oder wird begrenzt. */
export function parsePlan(raw: unknown, today: string): ZielPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const art = r.art;
  if (art !== "sparen" && art !== "gewohnheit" && art !== "zahl" && art !== "meilenstein") return null;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const titel = text(r.titel, 120);
  if (!titel) return null;
  const n = typeof r.zielwert === "number" && Number.isFinite(r.zielwert) && r.zielwert > 0 ? r.zielwert : null;
  let zielwert: number | null = null;
  if (art === "sparen" && n) zielwert = Math.round(Math.min(n, 10_000_000) * 100);
  if (art === "gewohnheit") zielwert = Math.max(1, Math.min(7, Math.round(n ?? 3)));
  if (art === "zahl" && n) zielwert = Math.min(n, 1e9);
  const m = typeof r.in_monaten === "number" && Number.isInteger(r.in_monaten) ? r.in_monaten : 0;
  const bis = art !== "gewohnheit" && m > 0 ? plusMonate(today, Math.min(m, 120)) : null;
  const schritte = (Array.isArray(r.schritte) ? r.schritte : []).slice(0, 4).flatMap((s) => {
    const t = text((s as Record<string, unknown>)?.titel, 160);
    if (!t) return [];
    const d = (s as Record<string, unknown>).in_tagen;
    const faellig = typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 366 ? plus(today, d) : null;
    return [{ titel: t, faellig }];
  });
  return { art, titel, zielwert, einheit: art === "zahl" ? text(r.einheit, 20) || null : null, bis, schritte, satz: text(r.satz, 400) };
}
