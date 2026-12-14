import type pg from "pg";
import { berlin } from "./push.js";

/**
 * „Pearl behält im Blick“: eine ruhige Liste auf der Pearl-Seite, was Pearl gerade beobachtet und wann sie sich wieder meldet.
 * Nutzer von Dauer-Agenten vermissen genau das: man sieht nicht, ob der Agent arbeitet, wartet oder ruht.
 * Alles aus festen Regeln über vorhandene Daten, ohne KI. Höchstens fünf Zeilen, keine Wertung, keine Dringlichkeits-Farben.
 */
export type BlickArt = "postfach" | "fristen" | "termine" | "antworten" | "routine" | "meldung";
export interface BlickZeile {
  art: BlickArt;
  titel: string;
  zusatz: string;
  /** Wohin Antippen führt (Route der App), oder null. */
  ziel: string | null;
}

export const MAX_ZEILEN = 5;
const TAG = 86_400_000;
const TZ = "Europe/Berlin";

const tagDe = (d: Date) => d.toLocaleDateString("de-DE", { timeZone: TZ, day: "numeric", month: "long" });
const wochentagDe = (d: Date) => d.toLocaleDateString("de-DE", { timeZone: TZ, weekday: "long" });
const uhrDe = (d: Date) => d.toLocaleTimeString("de-DE", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const kurz = (s: string, n = 48) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Kalendertage zwischen heute und d, in Berlin gerechnet. */
function tageBis(d: Date, jetzt: Date): number {
  const a = Date.parse(`${berlin(jetzt).day}T00:00:00Z`), b = Date.parse(`${berlin(d).day}T00:00:00Z`);
  return Math.round((b - a) / TAG);
}

/** „heute“, „morgen“, „Freitag“ (innerhalb einer Woche) oder „21. Dezember“. */
export function wannDe(d: Date, jetzt: Date): string {
  const t = tageBis(d, jetzt);
  if (t < 0) return t === -1 ? "seit gestern überfällig" : `seit ${-t} Tagen überfällig`;
  if (t === 0) return "heute";
  if (t === 1) return "morgen";
  if (t < 7) return wochentagDe(d);
  return `am ${tagDe(d)}`;
}

/** „vor 4 Minuten“, „vor 2 Stunden“, „gestern“ … */
export function seitDe(d: Date, jetzt: Date): string {
  const min = Math.max(0, Math.round((jetzt.getTime() - d.getTime()) / 60_000));
  if (min < 2) return "gerade eben";
  if (min < 60) return `vor ${min} Minuten`;
  const std = Math.round(min / 60);
  if (std < 24) return std === 1 ? "vor einer Stunde" : `vor ${std} Stunden`;
  const t = tageBis(jetzt, d) * -1;
  return t <= 1 ? "gestern" : `vor ${t} Tagen`;
}

export interface BlickDaten {
  postfaecher: { email: string; last_sync_at: Date | null; last_error: string | null }[];
  offen: { id: string; kind: string; title: string; due_at: Date | null; handlung: { art?: string; bis?: string } | null; gegenueber: string | null }[];
  sendungen: { id: string; an: string; betreff: string; gesendet_at: Date | null; nachfassen_am: string | Date | null; gegenueber: string | null }[];
  routinen?: { id: string; text: string; naechste_am: Date }[];
  syncMinuten: number;
}

/** Baut die Zeilen. Reine Funktion, damit sie ohne Datenbank testbar ist. */
export function blickZeilen(d: BlickDaten, jetzt = new Date()): BlickZeile[] {
  const zeilen: BlickZeile[] = [];

  // Antworten, auf die gewartet wird: gesendete Mails und Bitten (Raten, Aufschub, mehr Zeit) mit „erbeten bis“
  const warten: { wer: string; zusatz: string; ziel: string | null; am: number }[] = [];
  for (const s of d.sendungen) {
    const seit = s.gesendet_at ? seitDe(new Date(s.gesendet_at), jetzt) : null;
    const nf = s.nachfassen_am ? new Date(typeof s.nachfassen_am === "string" ? `${s.nachfassen_am.slice(0, 10)}T09:00:00Z` : s.nachfassen_am) : null;
    warten.push({
      wer: s.gegenueber ?? s.an,
      zusatz: [seit ? `Gesendet ${seit}` : "Gesendet", nf && tageBis(nf, jetzt) >= 0 ? `${wannDe(nf, jetzt) === "heute" ? "Heute" : wannDe(nf, jetzt).replace(/^am /, "Am ")} frage ich, ob ich einmal nachfassen soll` : null].filter(Boolean).join(". ") + ".",
      ziel: null, am: s.gesendet_at ? new Date(s.gesendet_at).getTime() : 0,
    });
  }
  for (const o of d.offen) {
    if (!o.handlung?.bis) continue;
    const bis = new Date(`${o.handlung.bis.slice(0, 10)}T12:00:00Z`);
    if (Number.isNaN(bis.getTime())) continue;
    warten.push({ wer: o.gegenueber ?? o.title, zusatz: `${o.handlung.art === "raten" ? `Du hast um Raten gebeten, erste Rate am ${tagDe(bis)}` : `Du hast um Zeit bis ${tagDe(bis)} gebeten`}. Ich achte auf die Antwort.`, ziel: `handeln/${o.id}`, am: 0 });
  }

  // Fristen und Termine der nächsten Zeit (Überfälliges zählt mit)
  const mitDatum = d.offen.filter((o) => o.due_at && !o.handlung?.bis).map((o) => ({ ...o, due: new Date(o.due_at!) }));
  const fristen = mitDatum.filter((o) => o.kind !== "termin" && tageBis(o.due, jetzt) <= 14).sort((a, b) => +a.due - +b.due);
  const termine = mitDatum.filter((o) => o.kind === "termin" && tageBis(o.due, jetzt) >= 0 && tageBis(o.due, jetzt) < 7).sort((a, b) => +a.due - +b.due);

  if (fristen.length) {
    const n = fristen[0];
    const ueber = fristen.filter((o) => tageBis(o.due, jetzt) < 0).length;
    zeilen.push({
      art: "fristen",
      titel: fristen.length === 1 ? "Eine Frist" : `${fristen.length} Fristen`,
      zusatz: `In den nächsten zwei Wochen. Als Nächstes ${kurz(n.title)}, ${wannDe(n.due, jetzt)}.${ueber && fristen.length > 1 ? ` ${ueber === 1 ? "Eine ist" : `${ueber} sind`} schon vorbei.` : ""}`,
      ziel: fristen.length === 1 ? `handeln/${n.id}` : "zeit",
    });
  }
  if (termine.length) {
    const n = termine[0];
    const zeit = uhrDe(n.due) === "00:00" ? "" : `, ${uhrDe(n.due)} Uhr`;
    zeilen.push({
      art: "termine",
      titel: termine.length === 1 ? "Ein Termin in den nächsten Tagen" : `${termine.length} Termine in den nächsten Tagen`,
      zusatz: `Als Nächstes ${kurz(n.title)}, ${wannDe(n.due, jetzt)}${zeit}.`,
      ziel: "zeit",
    });
  }
  if (warten.length === 1) {
    zeilen.push({ art: "antworten", titel: `Antwort von ${kurz(warten[0].wer, 40)}`, zusatz: warten[0].zusatz, ziel: warten[0].ziel });
  } else if (warten.length > 1) {
    const namen = warten.sort((a, b) => b.am - a.am).map((w) => kurz(w.wer, 28));
    zeilen.push({ art: "antworten", titel: `${warten.length} Antworten, auf die ich achte`, zusatz: `${namen.slice(0, 2).join(", ")}${namen.length > 2 ? ` und ${namen.length - 2} weitere` : ""}. Kommt etwas, sage ich es dir.`, ziel: null });
  }
  for (const r of (d.routinen ?? []).slice(0, 2)) {
    zeilen.push({ art: "routine", titel: kurz(r.text, 60), zusatz: `Nächstes Mal ${wannDe(new Date(r.naechste_am), jetzt)}, ${uhrDe(new Date(r.naechste_am))} Uhr.`, ziel: "routinen" });
  }

  // Postfach zuletzt, es ist der ruhigste Punkt
  if (d.postfaecher.length) {
    const fehler = d.postfaecher.find((p) => p.last_error);
    const letzte = d.postfaecher.map((p) => (p.last_sync_at ? new Date(p.last_sync_at).getTime() : 0)).reduce((a, b) => Math.max(a, b), 0);
    zeilen.push({
      art: "postfach",
      titel: d.postfaecher.length === 1 ? "Dein Postfach" : `Deine ${d.postfaecher.length} Postfächer`,
      zusatz: fehler && !letzte ? "Ich komme gerade nicht hinein und versuche es weiter."
        : letzte ? `Zuletzt ${seitDe(new Date(letzte), jetzt)} nachgesehen. Ich schaue alle ${d.syncMinuten} Minuten.`
        : "Ich sehe gleich zum ersten Mal hinein.",
      ziel: null,
    });
  }

  return zeilen.slice(0, MAX_ZEILEN);
}

/** Ein Satz, wann Pearl sich wieder meldet. */
export function naechsteMeldung(d: BlickDaten, jetzt = new Date()): string {
  const { hour } = berlin(jetzt);
  const morgen = d.offen.filter((o) => o.due_at && tageBis(new Date(o.due_at), jetzt) === 1 && !o.handlung?.bis);
  if (morgen.length && hour < 18) return `Heute Abend erinnere ich dich an ${morgen.length === 1 ? kurz(morgen[0].title, 40) : `${morgen.length} Dinge`}, ${morgen.length === 1 ? "das" : "die"} morgen fällig ${morgen.length === 1 ? "ist" : "sind"}.`;
  const r = (d.routinen ?? [])[0];
  if (r && tageBis(new Date(r.naechste_am), jetzt) === 0) return `Heute um ${uhrDe(new Date(r.naechste_am))} Uhr melde ich mich wegen „${kurz(r.text, 40)}“.`;
  if (hour < 5) return "Heute früh sage ich dir im Gespräch, was dran ist.";
  return "Morgen früh sage ich dir im Gespräch, was dran ist. Kommt vorher etwas Wichtiges, melde ich mich gleich.";
}

/** Liest alles für eine Person. Läuft in deren Transaktion (asUser), sieht also nur eigene Zeilen. */
export async function blickDaten(c: pg.PoolClient, syncMinuten: number): Promise<BlickDaten> {
  const postfaecher = (await c.query("SELECT email, last_sync_at, last_error FROM mail_accounts ORDER BY created_at")).rows;
  const offen = (await c.query(
    `SELECT o.id, o.kind, o.title, o.due_at, o.handlung,
            COALESCE((SELECT x.name FROM actors x WHERE x.id = o.counterparty),
                     (SELECT x.name FROM documents dd JOIN actors x ON x.id = dd.sender_id WHERE dd.id = o.source_document_id)) AS gegenueber
       FROM obligations o
      WHERE o.status = 'offen' AND (o.due_at IS NOT NULL OR o.handlung->>'bis' IS NOT NULL)
      ORDER BY o.due_at NULLS LAST LIMIT 200`)).rows;
  const sendungen = (await c.query(
    `SELECT s.id, s.an, s.betreff, s.gesendet_at, s.nachfassen_am,
            (SELECT x.name FROM obligations o JOIN actors x ON x.id = o.counterparty WHERE o.id = s.obligation_id) AS gegenueber
       FROM sendungen s WHERE s.status = 'gesendet' AND s.antwort_at IS NULL ORDER BY s.gesendet_at DESC LIMIT 20`)).rows;
  const routinen = (await c.query("SELECT id, titel AS text, naechste_am FROM routinen WHERE aktiv ORDER BY naechste_am LIMIT 5")).rows;
  return { postfaecher, offen, sendungen, routinen, syncMinuten };
}
