/**
 * Ein Bereichssystem: Jede Person hat eigene Lebensbereiche mit freien Namen (Promotion, Kunden, Garten …).
 * Darunter liegt eine von acht Grundarten. Sie bestimmt Farbe und Regeln (z. B. die Einwilligung bei Gesundheit),
 * die Person sieht aber immer ihren eigenen Namen. Die Datenbank rät die Grundart aus dem Namen (bereich_art, Migration 036).
 */
export const GRUNDARTEN = {
  arbeit: "Arbeit", lernen: "Lernen", geld: "Geld", wohnen: "Wohnen",
  gesundheit: "Gesundheit", menschen: "Menschen", freizeit: "Freizeit", unterwegs: "Unterwegs",
} as const;
export type Grundart = keyof typeof GRUNDARTEN;
export const isGrundart = (x: unknown): x is Grundart => typeof x === "string" && Object.hasOwn(GRUNDARTEN, x);
