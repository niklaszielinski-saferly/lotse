// Suche über Briefe, Verträge und Aufgaben. Klein genug für ILIKE: jedes Wort muss irgendwo vorkommen.

export function begriffe(q: string): string[] {
  return [...new Set(q.toLowerCase().replace(/[^\p{L}\p{N}.,@\-/ ]+/gu, " ").split(/\s+/).map((w) => w.replace(/^[.,\-/]+|[.,\-/]+$/g, "")).filter((w) => w.length >= 2))].slice(0, 6);
}

/** ILIKE-Muster mit maskierten Platzhaltern. */
export function muster(w: string): string {
  return `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Ausschnitt rund um den ersten Treffer, mit «» markiert. */
export function ausschnitt(text: string | null | undefined, ws: string[], breite = 70): string | null {
  if (!text) return null;
  const t = text.replace(/\s+/g, " ").trim();
  const lower = t.toLowerCase();
  let pos = -1, len = 0;
  for (const w of ws) { const p = lower.indexOf(w); if (p >= 0 && (pos < 0 || p < pos)) { pos = p; len = w.length; } }
  if (pos < 0) return null;
  const start = Math.max(0, t.lastIndexOf(" ", Math.max(0, pos - breite)) + 1);
  let end = t.indexOf(" ", Math.min(t.length, pos + len + breite));
  if (end < 0) end = t.length;
  return `${start > 0 ? "… " : ""}${t.slice(start, end)}${end < t.length ? " …" : ""}`;
}

/** Wie gut passt ein Treffer? Titel zählt mehr als Fließtext. */
export function punkte(felder: { titel: string | null; rest: (string | null)[] }, ws: string[]): number {
  const titel = (felder.titel ?? "").toLowerCase();
  const rest = felder.rest.filter(Boolean).join(" ").toLowerCase();
  let p = 0;
  for (const w of ws) {
    if (titel.startsWith(w)) p += 5; else if (titel.includes(w)) p += 3;
    if (rest.includes(w)) p += 1;
  }
  return p;
}
