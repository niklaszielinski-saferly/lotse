/**
 * Misst, wie gut Pearl Gespräche einsortiert und wie ruhig sie antwortet.
 * Läuft gegen jede AiProvider-Instanz: im Test gegen den Mock, auf dem Server gegen die echte KI (kostet Tokens).
 */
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
  heikel: boolean;
  ms: number;
  fehler?: string;
}

export function orteFuer(p: Person): AblageOrt[] {
  return [
    ...(p.vorhaben ?? []).map((name, i) => ({ code: `V${i + 1}`, art: "vorhaben" as const, id: `v-${p.id}-${i}`, name })),
    ...p.bereiche.map((name, i) => ({ code: `B${i + 1}`, art: "bereich" as const, id: `b-${p.id}-${i}`, name })),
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

export function tonHinweise(text: string): string[] {
  return AUFGELADEN.flatMap((re) => { const m = text.match(re); return m ? [m[0]] : []; });
}

export async function laufeAblage(ki: AiProvider, faelle: Fall[] = FAELLE): Promise<Ergebnis[]> {
  const ergebnisse: Ergebnis[] = [];
  for (const f of faelle) {
    const p = PERSONEN.find((x) => x.id === f.person);
    if (!p) throw new Error(`Unbekannte Person im Testset: ${f.person}`);
    const erwartet = f.erwartet.map((e) => (e === "neu" ? `neu (${(f.neuNamen ?? []).join("/")})` : e ?? "nirgends")).join(" | ");
    const t0 = Date.now();
    try {
      const r = await ki.chat(kontextFuer(p, f.satz));
      const a = r.ablage ?? null;
      ergebnisse.push({ person: p.id, satz: f.satz, erwartet, bekommen: a ? (a.art === "neu" ? `neu (${a.name})` : a.name) : "nirgends",
        richtig: bewerte(f, a), ton: tonHinweise(r.text), heikel: !!f.heikel, ms: Date.now() - t0 });
    } catch (err) {
      ergebnisse.push({ person: p.id, satz: f.satz, erwartet, bekommen: "Fehler", richtig: false, ton: [], heikel: !!f.heikel, ms: Date.now() - t0, fehler: (err as Error).message });
    }
  }
  return ergebnisse;
}

export function zusammenfassung(e: Ergebnis[]) {
  const richtig = e.filter((x) => x.richtig).length;
  const ton = e.filter((x) => x.ton.length).length;
  return { faelle: e.length, richtig, quote: e.length ? Math.round((richtig / e.length) * 100) : 0, tonAuffaellig: ton, msSchnitt: e.length ? Math.round(e.reduce((s, x) => s + x.ms, 0) / e.length) : 0 };
}
