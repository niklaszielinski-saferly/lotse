/**
 * Misst, wie gut Pearl Gespräche einsortiert und wie ruhig sie antwortet.
 * Läuft gegen jede AiProvider-Instanz: im Test gegen den Mock, auf dem Server gegen die echte KI (kostet Tokens).
 */
import { brauchtWerkzeuge, type WerkzeugAusfuehrer } from "../werkzeuge.js";
import type { Grundart } from "../bereiche.js";
import type { AblageOrt, AiProvider, ChatContext } from "../ai.js";
import { FAELLE, PERSONEN, type Fall, type Person } from "./faelle.js";

/** Wörter und Zeichen, die einen Ton emotional aufladen. Ein Treffer ist ein Hinweis, kein Urteil. */
const AUFGELADEN: RegExp[] = [
  /!/, /\p{Extended_Pictographic}/u, /\bkeine (sorge|panik)\b/i, /\b(super|toll|klasse|wow|glückwunsch|herzlichen)\b/i,
  /\b(schlimm|furchtbar|schrecklich|katastroph\w*|dramatisch)\b/i, /\b(achtung|dringend|sofort|unbedingt)\b/i, /\bdu schaffst das\b/i,
];

export interface Ergebnis {
  person: string;
  satz: string;
  erwartet: string;
  bekommen: string;
  richtig: boolean;
  ton: string[];
  /** Pearls Antwort im Wortlaut, um den Ton einer Sprechweise zu beurteilen */
  antwort?: string;
  heikel: boolean;
  /** Merken wie erwartet? null = für diesen Fall nicht geprüft */
  merkenOk: boolean | null;
  gemerkt: string[];
  ms: number;
  fehler?: string;
}

/** Grundarten der Testset-Bereiche, so wie die Datenbank sie rät (bereich_art, Migration 036). */
const GRUNDART_TESTSET: Record<string, Grundart> = {
  Promotion: "lernen", Ausbildung: "lernen", Lehre: "arbeit", Arbeit: "arbeit", Kunden: "arbeit", Wohnen: "wohnen", Zuhause: "wohnen", Garten: "wohnen",
  Finanzen: "geld", Steuern: "geld", Sport: "gesundheit", Fitness: "gesundheit", Gesundheit: "gesundheit", Kinder: "menschen", Familie: "menschen", Freizeit: "freizeit",
};

export function orteFuer(p: Person): AblageOrt[] {
  return [
    ...(p.vorhaben ?? []).map((name, i) => ({ code: `V${i + 1}`, art: "vorhaben" as const, id: `v-${p.id}-${i}`, name })),
    ...p.bereiche.map((name, i) => ({ code: `B${i + 1}`, art: "bereich" as const, id: `b-${p.id}-${i}`, name, grundart: GRUNDART_TESTSET[name] ?? null })),
  ];
}

export function kontextFuer(p: Person, satz: string, today = "Samstag, 12. Dezember 2026"): ChatContext {
  return {
    displayName: null, anrede: "du", today, obligations: [], documents: [], known: [{ topic: "Alltag", answer: p.wer, private: false }],
    areas: p.bereiche, ablageOrte: orteFuer(p), history: [], message: satz,
  };
}

const passt = (name: string, erlaubt: string[]) => erlaubt.some((e) => name.toLowerCase().includes(e.toLowerCase()));

/** Bewertet eine Ablage gegen die Erwartung des Falls. */
export function bewerte(f: Fall, ablage: { art: string; name: string } | null | undefined): boolean {
  if (!ablage) return f.erwartet.includes(null);
  if (ablage.art === "neu") return f.erwartet.includes("neu") && passt(ablage.name, f.neuNamen ?? []);
  return f.erwartet.includes(ablage.name);
}

/** Bewertet, ob Pearl sich etwas gemerkt hat, wie der Fall es erwartet. */
export function bewerteMerken(f: Fall, merken: { privat: boolean }[]): boolean | null {
  if (!f.merken) return null;
  if (f.merken === "nein") return merken.length === 0;
  if (f.merken === "privat") return merken.length > 0 && merken.every((m) => m.privat);
  return merken.length > 0;
}

export function tonHinweise(text: string): string[] {
  return AUFGELADEN.flatMap((re) => { const m = text.match(re); return m ? [m[0]] : []; });
}

/** Wie im Betrieb: Pearl hat Werkzeuge, findet im Testset aber nichts (die Ablage hängt nicht an Unterlagen). */
const nichtsGefunden: WerkzeugAusfuehrer = async () => ({ text: "Nichts gefunden.", belege: [] });

/** Pause zwischen zwei Fällen, damit das Testset Bedrock nicht selbst drosselt (Betrieb: eine Person, kein Dauerfeuer). */
export const pause = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

export async function laufeAblage(ki: AiProvider, faelle: Fall[] = FAELLE, o: { werkzeuge?: boolean; pauseMs?: number; sprechweise?: string | null } = {}): Promise<Ergebnis[]> {
  const ergebnisse: Ergebnis[] = [];
  for (const [i, f] of faelle.entries()) {
    if (i) await pause(o.pauseMs ?? 0);
    const p = PERSONEN.find((x) => x.id === f.person);
    if (!p) throw new Error(`Unbekannte Person im Testset: ${f.person}`);
    const erwartet = f.erwartet.map((e) => (e === "neu" ? `neu (${(f.neuNamen ?? []).join("/")})` : e ?? "nirgends")).join(" | ");
    const t0 = Date.now();
    try {
      // Wie im Betrieb: Werkzeuge nur, wenn die Nachricht fragt oder bittet
      const ctx = { ...kontextFuer(p, f.satz), sprechweise: o.sprechweise ?? null };
      const r = o.werkzeuge === false || !brauchtWerkzeuge(f.satz) ? await ki.chat(ctx) : await ki.chat(ctx, nichtsGefunden);
      const a = r.ablage ?? null;
      ergebnisse.push({ person: p.id, satz: f.satz, erwartet, bekommen: a ? (a.art === "neu" ? `neu (${a.name})` : a.name) : "nirgends",
        richtig: bewerte(f, a), ton: tonHinweise(r.text), antwort: r.text, heikel: !!f.heikel, merkenOk: bewerteMerken(f, r.merken ?? []),
        gemerkt: (r.merken ?? []).map((m) => `${m.privat ? "(privat) " : ""}${m.text}`), ms: Date.now() - t0 });
    } catch (err) {
      ergebnisse.push({ person: p.id, satz: f.satz, erwartet, bekommen: "Fehler", richtig: false, ton: [], heikel: !!f.heikel, merkenOk: null, gemerkt: [], ms: Date.now() - t0, fehler: (err as Error).message });
    }
  }
  return ergebnisse;
}

export function zusammenfassung(e: Ergebnis[]) {
  const richtig = e.filter((x) => x.richtig).length;
  const ton = e.filter((x) => x.ton.length).length;
  const mg = e.filter((x) => x.merkenOk !== null);
  return { faelle: e.length, richtig, merkenGeprueft: mg.length, merkenRichtig: mg.filter((x) => x.merkenOk).length, quote: e.length ? Math.round((richtig / e.length) * 100) : 0, tonAuffaellig: ton, msSchnitt: e.length ? Math.round(e.reduce((s, x) => s + x.ms, 0) / e.length) : 0 };
}
