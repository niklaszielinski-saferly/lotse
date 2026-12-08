/** Gemeinsamer Haushalt: Anteile an Fixkosten, wer wem was ausgleicht, Aufgaben reihum. */

export type Takt = "monat" | "quartal" | "halbjahr" | "jahr";
export const TAKTE: Takt[] = ["monat", "quartal", "halbjahr", "jahr"];
const TEILER: Record<Takt, number> = { monat: 1, quartal: 3, halbjahr: 6, jahr: 12 };
export const proMonat = (cents: number, takt: Takt) => Math.round(cents / TEILER[takt]);

export interface Posten { betragCents: number; takt: Takt; bezahltVon: string | null }
export interface Anteil { userId: string; anteilCents: number; zahltCents: number; saldoCents: number }

/** Jede Person trägt den gleichen Teil. Saldo > 0: hat mehr bezahlt als ihr Anteil. Rundungscent gehen reihum. */
export function anteile(mitglieder: string[], posten: Posten[]): Anteil[] {
  const out = new Map(mitglieder.map((m) => [m, { userId: m, anteilCents: 0, zahltCents: 0, saldoCents: 0 }]));
  const n = mitglieder.length;
  if (!n) return [];
  let rest = 0;
  for (const p of posten) {
    const monat = proMonat(p.betragCents, p.takt);
    const teil = Math.floor(monat / n);
    for (const m of mitglieder) out.get(m)!.anteilCents += teil;
    for (let i = 0; i < monat - teil * n; i++) out.get(mitglieder[(rest + i) % n])!.anteilCents += 1;
    rest = (rest + monat - teil * n) % n;
    if (p.bezahltVon && out.has(p.bezahltVon)) out.get(p.bezahltVon)!.zahltCents += monat;
  }
  for (const a of out.values()) a.saldoCents = a.zahltCents - a.anteilCents;
  return [...out.values()];
}

/** Wenige Überweisungen, damit jeder bei seinem Anteil landet (pro Monat). Bezahlt wird nie über Lotse. */
export function ausgleich(a: Anteil[]): { von: string; an: string; cents: number }[] {
  const plus = a.filter((x) => x.saldoCents > 0).map((x) => ({ id: x.userId, c: x.saldoCents })).sort((x, y) => y.c - x.c);
  const minus = a.filter((x) => x.saldoCents < 0).map((x) => ({ id: x.userId, c: -x.saldoCents })).sort((x, y) => y.c - x.c);
  const out: { von: string; an: string; cents: number }[] = [];
  let i = 0, j = 0;
  while (i < plus.length && j < minus.length) {
    const c = Math.min(plus[i].c, minus[j].c);
    if (c > 0) out.push({ von: minus[j].id, an: plus[i].id, cents: c });
    plus[i].c -= c; minus[j].c -= c;
    if (!plus[i].c) i++;
    if (!minus[j].c) j++;
  }
  return out;
}

export type Wiederholung = "woche" | "zwei_wochen" | "monat";
export const WIEDERHOLUNGEN: Wiederholung[] = ["woche", "zwei_wochen", "monat"];

/** Nächster Termin nach dem Erledigen. Ausgangspunkt ist der alte Termin, aber nie vor heute. */
export function naechsterTermin(faellig: string | null, w: Wiederholung, heute: string): string {
  const base = new Date(`${faellig && faellig > heute ? faellig : heute}T00:00:00Z`);
  if (w === "monat") base.setUTCMonth(base.getUTCMonth() + 1);
  else base.setUTCDate(base.getUTCDate() + (w === "woche" ? 7 : 14));
  return base.toISOString().slice(0, 10);
}

/** Reihum: die Person nach der aktuellen (in Beitrittsreihenfolge). */
export function naechsteDran(mitglieder: string[], aktuell: string | null): string | null {
  if (!mitglieder.length) return null;
  const i = aktuell ? mitglieder.indexOf(aktuell) : -1;
  return mitglieder[(i + 1) % mitglieder.length];
}
