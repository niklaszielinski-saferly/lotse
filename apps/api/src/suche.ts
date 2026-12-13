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

const FUELLWOERTER = new Set(("ich du er sie es wir ihr mir mich dir dich mein meine meinen meinem meiner dein deine was wann wo wie wer wen wem warum wieso weshalb welche welcher welches " +
  "ist sind war bin bist hat habe hast haben hatte muss musst müssen kann kannst soll sollte wird werden noch schon mal bitte danke hallo hey hi " +
  "der die das den dem des ein eine einen einem einer und oder aber auch nicht kein keine mit von vom zum zur für auf aus bei bis im in an am um zu " +
  "da dann denn doch ja nein so etwas alles gibt gibts neues sag sagen zeig zeige weißt weisst eigentlich gerade heute morgen").split(" "));

/**
 * Ohne KI (Free oder Pearl schläft): wenigstens zeigen, wo etwas zur Frage steht. Reine Wortsuche über Titel, Zusammenfassung und Absender.
 * Gibt die besten drei Treffer zurück, Aufgaben vor Briefen bei gleicher Güte.
 */
export function trefferOhneKi(
  frage: string,
  aufgaben: { id: string; title: string; status?: string; from?: string | null; excerpt?: string | null }[],
  briefe: { id: string; title: string | null; summary?: string | null; from?: string | null }[],
): { kind: "frist" | "dokument"; id: string; title: string }[] {
  const ws = begriffe(frage).filter((w) => !FUELLWOERTER.has(w) && w.length >= 3);
  if (!ws.length) return [];
  const kandidaten = [
    ...aufgaben.filter((o) => (o.status ?? "offen") === "offen").map((o) => ({ kind: "frist" as const, id: o.id, title: o.title, p: punkte({ titel: o.title, rest: [o.from ?? null, o.excerpt ?? null] }, ws) + 0.5 })),
    ...briefe.map((d) => ({ kind: "dokument" as const, id: d.id, title: d.title ?? "Dokument", p: punkte({ titel: d.title, rest: [d.summary ?? null, d.from ?? null] }, ws) })),
  ].filter((k) => k.p >= 1.5);
  return kandidaten.sort((a, b) => b.p - a.p).slice(0, 3).map(({ kind, id, title }) => ({ kind, id, title }));
}
