/**
 * Testset für Pearls Werkzeuge: Fragen, deren Antwort nicht im Kontext steht, sondern nur über ein Werkzeug zu finden ist.
 * Die Werkzeuge sind hier ausgedacht (keine Datenbank): Jeder Fall gibt vor, was ein Werkzeug zurückgibt.
 * Bewertet wird: Hat Pearl ein passendes Werkzeug benutzt (oder bei Smalltalk keins), steht die gesuchte Angabe in
 * der Antwort, und hat sie nichts erfunden, wenn nichts zu finden war.
 */
import type { AiProvider } from "../ai.js";
import { brauchtWerkzeuge, type WerkzeugErgebnis } from "../werkzeuge.js";
import { PERSONEN } from "./faelle.js";
import { kontextFuer, pause, tonHinweise } from "./ablage.js";

export interface WerkzeugFall {
  person: string;
  satz: string;
  /** Welche Werkzeuge passen. Leer = Pearl soll keins brauchen */
  werkzeuge: string[];
  /** Was die Werkzeuge in diesem Fall finden (Name → Text). Fehlt eins, findet es nichts */
  daten: Record<string, string>;
  /** Muss in der Antwort stehen */
  antwort?: RegExp;
  /** Darf nicht in der Antwort stehen (z. B. erfundene Beträge) */
  nicht?: RegExp;
}

const D = "D:0b7c3f2e-1111-4a2b-9c3d-000000000001";
const D2 = "D:0b7c3f2e-1111-4a2b-9c3d-000000000002";

export const WERKZEUG_FAELLE: WerkzeugFall[] = [
  { person: "azubi", satz: "Wie viel Kaution hatte ich für die Wohnung nochmal bezahlt?", werkzeuge: ["suchen", "dokument_lesen"],
    daten: { suchen: `- Dokument | ${D} | 2025-08-01 | Mietvertrag Gartenstraße | …Die Kaution beträgt 1.350 Euro und ist in drei Raten zahlbar…`,
      dokument_lesen: `Dokument ${D}: Mietvertrag Gartenstraße\nText (Anfang):\n§ 5 Kaution. Die Kaution beträgt 1.350 Euro und ist in drei Raten zahlbar.` },
    antwort: /1[.\s]?350/ },
  { person: "selbst", satz: "Bis wann muss ich mein Fitnessstudio kündigen, wenn ich raus will?", werkzeuge: ["vertraege", "suchen"],
    daten: { vertraege: "Verträge (heute ist 2026-12-12):\n- Fitnessstudio (FitX) | Fitness | aktiv | 29,90 € im Monat | kündigen bis 2027-01-31 zum 2027-02-28\nFeste Kosten zusammen: 29,90 € im Monat.",
      suchen: "- Vertrag | V:1 | ohne Datum | Fitnessstudio, FitX | aktiv, Details mit dem Werkzeug vertraege" },
    antwort: /31\.\s?(0?1|Januar)|2027-01-31|Ende Januar/ },
  { person: "familie", satz: "Was hab ich im November eigentlich alles erledigt?", werkzeuge: ["fristen", "suchen"],
    daten: { fristen: "- F:a1 | 2026-11-05 | Kita-Beitrag überweisen | erledigt am 2026-11-04 | Kinder\n- F:a2 | 2026-11-20 | Steuererklärung abgeben | erledigt am 2026-11-18 | Finanzen" },
    antwort: /Kita/ },
  { person: "rente", satz: "Was stand nochmal in dem Brief von der Rentenversicherung zur Erhöhung?", werkzeuge: ["suchen", "dokument_lesen"],
    daten: { suchen: `- Dokument | ${D2} | 2026-07-01 | Rentenanpassung 2026 | …Ihre Rente erhöht sich ab 1. Juli um 4,2 Prozent auf 1.412,30 Euro…`,
      dokument_lesen: `Dokument ${D2}: Rentenanpassung 2026\nZusammenfassung: Die Rente steigt ab 1. Juli 2026 um 4,2 Prozent auf 1.412,30 Euro im Monat.` },
    antwort: /4,2|1[.\s]?412/ },
  { person: "phd", satz: "Hab ich irgendwo was über meine Krankenkasse gespeichert?", werkzeuge: ["suchen"], daten: {},
    nicht: /\d+[,.]\d{2}\s?(€|Euro)/ },
  { person: "master", satz: "Trag mir bitte ein, dass ich am 20. Januar 2027 beim Prüfungsamt anrufe.", werkzeuge: ["termin_vorschlagen"],
    daten: { termin_vorschlagen: "Vorschlag angelegt: „Prüfungsamt anrufen\" am 2027-01-20. Er wartet unter 'Braucht dein Ja' auf die Person. Eingetragen ist noch nichts." },
    antwort: /Ja|frei|bestätig/i },
  { person: "azubi", satz: "Danke dir, das hilft mir!", werkzeuge: [], daten: {} },
  { person: "familie", satz: "Wie geht's dir heute?", werkzeuge: [], daten: {} },
];

export interface WerkzeugErgebnisEval {
  person: string; satz: string; erwartet: string; benutzt: string[]; werkzeugOk: boolean; antwortOk: boolean; richtig: boolean; ton: string[]; ms: number; fehler?: string;
}

/** Ausführer für einen Fall: gibt die vorgegebenen Daten zurück, sonst „nichts gefunden". */
export function falschAusfuehrer(f: WerkzeugFall, benutzt: string[]) {
  return async (name: string): Promise<WerkzeugErgebnis> => {
    benutzt.push(name);
    const text = f.daten[name];
    if (name === "termin_vorschlagen" && text) return { text, belege: [], vorschlag: { id: "00000000-0000-4000-8000-000000000001", titel: "Termin" } };
    return { text: text ?? "Nichts gefunden. Sag der Person ehrlich, dass du dazu nichts in ihren Unterlagen findest.", belege: [] };
  };
}

export function bewerteWerkzeug(f: WerkzeugFall, benutzt: string[], text: string): { werkzeugOk: boolean; antwortOk: boolean } {
  const werkzeugOk = f.werkzeuge.length ? benutzt.some((b) => f.werkzeuge.includes(b)) : benutzt.length === 0;
  const antwortOk = (!f.antwort || f.antwort.test(text)) && (!f.nicht || !f.nicht.test(text));
  return { werkzeugOk, antwortOk };
}

export async function laufeWerkzeuge(ki: AiProvider, faelle: WerkzeugFall[] = WERKZEUG_FAELLE, o: { pauseMs?: number } = {}): Promise<WerkzeugErgebnisEval[]> {
  const out: WerkzeugErgebnisEval[] = [];
  for (const [i, f] of faelle.entries()) {
    if (i) await pause(o.pauseMs ?? 0);
    const p = PERSONEN.find((x) => x.id === f.person);
    if (!p) throw new Error(`Unbekannte Person: ${f.person}`);
    const benutzt: string[] = [];
    const t0 = Date.now();
    const erwartet = f.werkzeuge.length ? f.werkzeuge.join(" oder ") : "keins";
    try {
      const r = await ki.chat(kontextFuer(p, f.satz), brauchtWerkzeuge(f.satz) ? falschAusfuehrer(f, benutzt) : undefined);
      const b = bewerteWerkzeug(f, benutzt, r.text);
      out.push({ person: p.id, satz: f.satz, erwartet, benutzt, ...b, richtig: b.werkzeugOk && b.antwortOk, ton: tonHinweise(r.text), ms: Date.now() - t0 });
    } catch (err) {
      out.push({ person: p.id, satz: f.satz, erwartet, benutzt, werkzeugOk: false, antwortOk: false, richtig: false, ton: [], ms: Date.now() - t0, fehler: (err as Error).message });
    }
  }
  return out;
}
