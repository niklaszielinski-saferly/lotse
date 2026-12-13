/**
 * Das Netz nach dem Vorbild des Gehirns, nur von der Funktionsweise her:
 * - Was zusammen vorkommt, verbindet sich (Querlinien aus Pearls Belegen und aus ähnlicher Bedeutung).
 * - Was genutzt wird, ist aktiv; was ruht, verblasst langsam (Halbwertszeit), verschwindet aber nie.
 * - Wichtigkeit ist eine eigene Größe: sie kommt aus der Art der Sache und verblasst nie.
 * Alles hier ist reine Rechnung über vorhandene Daten, ohne KI. Es ändert nur, wie präsent etwas im Netz ist:
 * Suche, Erinnerungen und die tägliche Runde lesen diese Werte nicht.
 */

export const HALBWERT_TAGE = 30;
/** Höchstens so viele Querlinien je Punkt, damit das Netz ruhig bleibt. */
export const QUER_JE_PUNKT = 3;

const TAG = 86_400_000;
const nachlass = (seit: number) => Math.pow(0.5, Math.max(0, seit) / (HALBWERT_TAGE * TAG));

/** Eine Spur: etwas ist passiert (angekommen, angelegt, in einer Antwort von Pearl verwendet). */
export interface Spur { id: string; am: Date; gewicht: number }

/** Aktivität je Punkt, 0 bis 1. Jede Spur zählt nach ihrem Alter weniger, eine frische Spur mit Gewicht 1 ergibt etwa 0.63. */
export function aktivitaet(spuren: Spur[], jetzt = new Date()): Map<string, number> {
  const summe = new Map<string, number>();
  for (const s of spuren) summe.set(s.id, (summe.get(s.id) ?? 0) + s.gewicht * nachlass(jetzt.getTime() - s.am.getTime()));
  const aus = new Map<string, number>();
  for (const [id, v] of summe) aus.set(id, Math.round((1 - Math.exp(-v)) * 100) / 100);
  return aus;
}

export interface Frist { id: string; kind: string; urgency: string | null }
/** Wichtigkeit einer offenen Frist: Fristen, Kündigungen und Zahlungen zählen, und je näher, desto wichtiger. */
export function fristWichtig(o: Frist): number {
  const art = ["frist", "kuendigung", "zahlung"].includes(o.kind) ? 0.7 : 0.4;
  return o.urgency === "rot" ? 1 : o.urgency === "gelb" ? Math.max(art, 0.85) : art;
}

export interface Querlinie { a: string; b: string; w: number; quer: "zusammen" | "aehnlich" }

/**
 * Querlinien aus Pearls Antworten: was in derselben Antwort als Beleg vorkommt, gehört zusammen.
 * Jede gemeinsame Antwort stärkt die Linie, ältere zählen weniger.
 */
export function zusammen(antworten: { ids: string[]; am: Date }[], jetzt = new Date()): Querlinie[] {
  const st = new Map<string, number>();
  for (const a of antworten) {
    const ids = [...new Set(a.ids)].sort();
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const k = `${ids[i]}|${ids[j]}`;
      st.set(k, (st.get(k) ?? 0) + nachlass(jetzt.getTime() - a.am.getTime()));
    }
  }
  return [...st].map(([k, v]) => { const [a, b] = k.split("|"); return { a, b, w: Math.round(Math.min(1, 0.35 + v * 0.3) * 100) / 100, quer: "zusammen" as const }; });
}

/** Querlinien aus ähnlicher Bedeutung (Vektoren, die für die Suche ohnehin da sind). Nähe ab der Suchschwelle. */
export function aehnlich(paare: { a: string; b: string; naehe: number }[], schwelle: number): Querlinie[] {
  return paare.filter((p) => p.naehe >= schwelle)
    .map((p) => ({ a: p.a, b: p.b, w: Math.round(Math.min(0.6, 0.2 + (p.naehe - schwelle) * 1.5) * 100) / 100, quer: "aehnlich" as const }));
}

/**
 * Querlinien ausdünnen: keine doppelt zu bestehenden Linien, die stärksten zuerst, höchstens QUER_JE_PUNKT je Punkt.
 * Bei gleicher Stärke gewinnt „zusammen“ (echte Nutzung) vor „aehnlich“.
 */
export function ausduennen(quer: Querlinie[], bestehend: { a: string; b: string }[], da: Set<string>): Querlinie[] {
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const schon = new Set(bestehend.map((l) => key(l.a, l.b)));
  const zahl = new Map<string, number>();
  const aus: Querlinie[] = [];
  const sortiert = [...quer].sort((x, y) => y.w - x.w || (x.quer === y.quer ? 0 : x.quer === "zusammen" ? -1 : 1));
  for (const q of sortiert) {
    if (q.a === q.b || !da.has(q.a) || !da.has(q.b)) continue;
    const k = key(q.a, q.b);
    if (schon.has(k)) continue;
    if ((zahl.get(q.a) ?? 0) >= QUER_JE_PUNKT || (zahl.get(q.b) ?? 0) >= QUER_JE_PUNKT) continue;
    schon.add(k); zahl.set(q.a, (zahl.get(q.a) ?? 0) + 1); zahl.set(q.b, (zahl.get(q.b) ?? 0) + 1);
    aus.push(q);
  }
  return aus;
}
