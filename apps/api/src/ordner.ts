/**
 * Ordner im Bereich: alles zu einem Gegenüber (Absender, Anbieter, Mensch) liegt zusammen,
 * und mehrere Schreiben zur selben Sache werden ein Vorgang statt drei Zeilen.
 * Darüber eine Gliederung nach Art, die sich aus dem Inhalt ergibt und für jeden Bereich gleich funktioniert.
 * Reine Funktionen, keine KI: nur Zuordnen und Bündeln von dem, was schon gelesen ist.
 */

export interface OAufgabe { id: string; kind: string; title: string; due_at: Date | string | null; amount_cents: number | string | null; status: string; created_at: Date | string; gegenueber: string | null; gegenueber_art: string | null; [k: string]: unknown }
export interface OSchreiben { id: string; title: string | null; summary: string | null; received_at: Date | string | null; source: string; gegenueber: string | null; gegenueber_art: string | null; offen: number; bezug: string | null }
export interface OVertrag { id: string; name: string; provider: string | null; amount_cents: number | null; billing: string; status: string }

export type Art = "zahlen" | "fristen" | "vertraege" | "termine" | "menschen" | "nachlesen";
export const ARTEN: { art: Art; titel: string }[] = [
  { art: "zahlen", titel: "Zu bezahlen" },
  { art: "fristen", titel: "Fristen" },
  { art: "vertraege", titel: "Verträge und Abos" },
  { art: "termine", titel: "Termine" },
  { art: "menschen", titel: "Menschen" },
  { art: "nachlesen", titel: "Zum Nachlesen" },
];

export interface Vorgang<A> { haupt: A; frueher: A[] }
export interface Ordner<A> {
  key: string; name: string; art: Art; gegenueberArt: string | null;
  vorgaenge: Vorgang<A>[]; schreiben: OSchreiben[]; vertraege: OVertrag[];
  offenCents: number; naechste: string | null; zuletzt: string | null;
}

const RECHTSFORM = /\b(gmbh|mbh|ag|se|kg|ohg|gbr|ug|e\.?\s?v|e\.?\s?k|inc|ltd|llc|plc|s\.?\s?a\.?\s?r\.?\s?l|s\.?\s?a|b\.?\s?v|co|& co|holding|deutschland|germany|europe|europa|international|service|services|kundenservice|team|support|noreply|no-reply|info)\b\.?/g;

/** Aus „PayPal (Europe) S.à r.l. et Cie, S.C.A.“ und „PayPal“ wird derselbe Schlüssel. */
export function schluessel(name: string | null | undefined): string {
  if (!name) return "";
  let s = name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  s = s.replace(/<[^>]*>/g, " ").replace(/\([^)]*\)/g, " ").replace(/\b[a-z0-9-]+\.(de|com|net|org|eu|io|app)\b/g, (m) => m.split(".")[0]);
  s = s.replace(RECHTSFORM, " ").replace(/[^a-z0-9äöüß ]+/g, " ").replace(/\s+/g, " ").trim();
  return s;
}

const ms = (d: Date | string | null | undefined) => (d ? new Date(d).getTime() : NaN);
const cents = (x: number | string | null | undefined) => (x === null || x === undefined ? 0 : Number(x) || 0);

/** Art eines Ordners aus dem, was darin offen ist; in dieser Reihenfolge, weil Geld und Fristen drängen. */
function artVon(offen: OAufgabe[], vertraege: OVertrag[], gegenueberArt: string | null): Art {
  const k = new Set(offen.map((o) => o.kind));
  if (k.has("zahlung")) return "zahlen";
  if (k.has("frist")) return "fristen";
  if (k.has("kuendigung") || vertraege.length) return "vertraege";
  if (k.has("termin")) return "termine";
  if (k.has("antwort") || (gegenueberArt === "person" && offen.length)) return "menschen";
  if (offen.length) return gegenueberArt === "person" ? "menschen" : "fristen";
  return "nachlesen";
}

/**
 * Mehrere offene Aufgaben derselben Art beim selben Gegenüber sind meist ein Vorgang (Rechnung, Erinnerung, Mahnung).
 * Das neueste Schreiben gilt (aktueller Betrag, aktuelle Frist), die älteren hängen als „früher“ daran.
 * Termine und Antworten bleiben einzeln: zwei Termine sind zwei Termine.
 */
export function buendeln<A extends OAufgabe>(offen: A[]): Vorgang<A>[] {
  const einzeln = new Set(["termin", "antwort", "sonstiges"]);
  const nachArt = new Map<string, A[]>();
  const out: Vorgang<A>[] = [];
  for (const o of offen) {
    if (einzeln.has(o.kind)) { out.push({ haupt: o, frueher: [] }); continue; }
    nachArt.set(o.kind, [...(nachArt.get(o.kind) ?? []), o]);
  }
  for (const liste of nachArt.values()) {
    // Das neueste Schreiben zählt, nicht die Reihenfolge, in der Pearl gelesen hat
    const am = (o: A) => ms((o.quelle_am as string | Date | null | undefined) ?? o.created_at) || ms(o.created_at);
    const s = [...liste].sort((a, b) => am(b) - am(a));
    out.push({ haupt: s[0], frueher: s.slice(1) });
  }
  return out.sort((a, b) => (ms(a.haupt.due_at) || Infinity) - (ms(b.haupt.due_at) || Infinity));
}

/** Gegenüber zusammenführen, auch wenn einer „Stadtwerke“ und der andere „Stadtwerke Nürnberg“ heißt. */
function vereine(keys: string[]): Map<string, string> {
  const sortiert = [...new Set(keys.filter(Boolean))].sort((a, b) => a.length - b.length);
  const ziel = new Map<string, string>();
  for (const k of sortiert) {
    const kurz = sortiert.find((x) => x !== k && x.length >= 4 && (k.startsWith(`${x} `) || k === x));
    ziel.set(k, kurz ? ziel.get(kurz) ?? kurz : k);
  }
  return ziel;
}

export function ordne<A extends OAufgabe>(aufgaben: A[], schreiben: OSchreiben[], vertraege: OVertrag[]): { gruppen: { art: Art; titel: string; ordner: Ordner<A>[] }[]; ohne: Vorgang<A>[] } {
  const offen = aufgaben.filter((o) => o.status === "offen");
  const ziel = vereine([...offen.map((o) => schluessel(o.gegenueber)), ...schreiben.map((d) => schluessel(d.gegenueber)), ...vertraege.map((v) => schluessel(v.provider ?? v.name))]);
  const zu = (name: string | null) => ziel.get(schluessel(name)) ?? "";
  const roh = new Map<string, { namen: Map<string, number>; art: string | null; offen: A[]; schreiben: OSchreiben[]; vertraege: OVertrag[] }>();
  const hol = (k: string) => { let r = roh.get(k); if (!r) roh.set(k, (r = { namen: new Map(), art: null, offen: [], schreiben: [], vertraege: [] })); return r; };
  const ohne: A[] = [];
  for (const o of offen) {
    const k = zu(o.gegenueber);
    if (!k) { ohne.push(o); continue; }
    const r = hol(k); r.offen.push(o); r.art ??= o.gegenueber_art; r.namen.set(o.gegenueber!, (r.namen.get(o.gegenueber!) ?? 0) + 1);
  }
  for (const d of schreiben) {
    const k = zu(d.gegenueber);
    if (!k) continue;
    const r = hol(k); r.schreiben.push(d); r.art ??= d.gegenueber_art; r.namen.set(d.gegenueber!, (r.namen.get(d.gegenueber!) ?? 0) + 1);
  }
  for (const v of vertraege) {
    const n = v.provider ?? v.name; const k = zu(n);
    if (!k) continue;
    const r = hol(k); r.vertraege.push(v); r.namen.set(n, (r.namen.get(n) ?? 0) + 1);
  }
  const ordner: Ordner<A>[] = [...roh.entries()].map(([key, r]) => {
    // Der kürzeste häufige Name liest sich am ruhigsten („PayPal“ statt „PayPal (Europe) S.à r.l.“)
    const name = [...r.namen.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0].replace(/\s*\([^)]*\)\s*/g, " ").replace(/[\s,]+(GmbH|mbH|AG|SE|KG|OHG|e\.\s?V\.|Inc\.?|Ltd\.?|LLC|B\.V\.)(\s.*)?$/i, "").trim();
    const vorgaenge = buendeln(r.offen);
    const schreibenSortiert = [...r.schreiben].sort((a, b) => ms(b.received_at) - ms(a.received_at));
    const faellig = vorgaenge.map((v) => v.haupt.due_at).filter(Boolean).sort((a, b) => ms(a) - ms(b))[0];
    return {
      key, name, art: artVon(r.offen, r.vertraege, r.art), gegenueberArt: r.art,
      vorgaenge, schreiben: schreibenSortiert, vertraege: r.vertraege,
      offenCents: vorgaenge.filter((v) => v.haupt.kind === "zahlung").reduce((s, v) => s + cents(v.haupt.amount_cents), 0),
      naechste: faellig ? new Date(faellig).toISOString() : null,
      zuletzt: schreibenSortiert[0]?.received_at ? new Date(schreibenSortiert[0].received_at).toISOString() : null,
    };
  });
  const gruppen = ARTEN.map(({ art, titel }) => ({
    art, titel,
    ordner: ordner.filter((o) => o.art === art).sort((a, b) => art === "nachlesen"
      ? ms(b.zuletzt) - ms(a.zuletzt)
      : (ms(a.naechste) || Infinity) - (ms(b.naechste) || Infinity) || a.name.localeCompare(b.name, "de")),
  })).filter((g) => g.ordner.length);
  return { gruppen, ohne: buendeln(ohne) };
}

/** Für Übersicht und Gespräch: welche offenen Aufgaben von einer neueren zur selben Sache überholt sind. */
export function ueberholt(offen: OAufgabe[]): { weg: Set<string>; zusammen: Map<string, number> } {
  const weg = new Set<string>(), zusammen = new Map<string, number>();
  const ziel = vereine(offen.map((o) => schluessel(o.gegenueber)));
  const gruppen = new Map<string, OAufgabe[]>();
  for (const o of offen) {
    const k = ziel.get(schluessel(o.gegenueber));
    if (!k || ["termin", "antwort", "sonstiges"].includes(o.kind)) continue;
    gruppen.set(`${k}|${o.kind}`, [...(gruppen.get(`${k}|${o.kind}`) ?? []), o]);
  }
  for (const g of gruppen.values()) {
    if (g.length < 2) continue;
    const [haupt, ...rest] = buendeln(g)[0] ? [buendeln(g)[0].haupt, ...buendeln(g)[0].frueher] : g;
    zusammen.set(haupt.id, g.length);
    for (const r of rest) weg.add(r.id);
  }
  return { weg, zusammen };
}
