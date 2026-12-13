import type pg from "pg";
import { asUser } from "./db.js";
import { dueLabel, urgencyFor } from "./ampel.js";
import { berlin } from "./push.js";
import { einreihen } from "./warteschlange.js";
import { handlungsLabel } from "./handeln.js";

/**
 * Tägliche Runde: einmal am Tag stellt Pearl zusammen, was heute dran ist, egal aus welchem Bereich.
 * Reihenfolge: was ein Ja braucht, was bald fällig ist, was neu angekommen ist. Höchstens sechs Punkte,
 * damit die Runde in ein paar Minuten zu schaffen ist. Nichts davon geht nach außen, ohne dass die Person Ja sagt.
 */
export type PunktArt = "freigabe" | "frist" | "post";
export type PunktStatus = "offen" | "erledigt" | "spaeter";
export interface Punkt {
  art: PunktArt;
  id: string;
  titel: string;
  zusatz: string | null;
  bereich: string | null;
  dringend: boolean;
  dokumentId: string | null;
  status: PunktStatus;
  /** Worum es geht, aus dem Gelesenen: damit man ohne den Brief zu öffnen entscheiden kann. */
  warum?: string | null;
  /** Von wem und von wann die Quelle ist. */
  von?: string | null;
  seit?: string | null;
  /** Aus einer alten Mail, die erst beim ersten Einlesen gefunden wurde: Pearl fragt, ob das noch aktuell ist. */
  pruefen?: boolean;
  /** Beschriftung des Knopfs zum Handeln aus der App (Bezahlen, Antworten, Kündigen …). */
  handeln?: string | null;
}
export interface Runde { tag: string; punkte: Punkt[]; abgeschlossen: boolean; offen: number }

export const MAX_PUNKTE = 6;
/** Mail war beim Anlegen der Aufgabe schon so viele Tage alt: dann fragt Pearl, ob das noch aktuell ist. */
export const ALT_TAGE = 10;
const kurz = (s: string | null | undefined, n = 140) => (s ? (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s) : null);

/** Sammelt die Punkte für heute. Läuft immer im Namen genau einer Person (RLS). */
export async function stelleZusammen(c: pg.PoolClient, now = new Date()): Promise<Punkt[]> {
  const freigaben = (await c.query(
    "SELECT id, title, reason FROM proposals WHERE status IN ('offen', 'geaendert') ORDER BY created_at LIMIT 2",
  )).rows.map((p): Punkt => ({ art: "freigabe", id: p.id, titel: p.title, zusatz: kurz(p.reason), bereich: null, dringend: false, dokumentId: null, status: "offen" }));

  const fristen = (await c.query(
    `SELECT o.id, o.title, o.due_at, o.source_document_id, a.name AS bereich
       FROM obligations o LEFT JOIN life_areas a ON a.id = o.life_area_id
      WHERE o.status = 'offen' AND o.due_at IS NOT NULL AND o.due_at <= $1::timestamptz + interval '7 days'
        -- Schon beim Anlegen abgelaufen (aus nachgelesener alter Post): kommt nicht in die Runde
        AND NOT (o.source_document_id IS NOT NULL AND o.created_at > o.due_at + interval '1 day')
      ORDER BY o.due_at LIMIT 3`, [now],
  )).rows.map((o): Punkt => {
    const due = new Date(o.due_at);
    return { art: "frist", id: o.id, titel: o.title, zusatz: dueLabel(due, now), bereich: o.bereich ?? null, dringend: urgencyFor(due, now) === "rot", dokumentId: o.source_document_id ?? null, status: "offen" };
  });

  // Neue Post seit gestern, ohne Newsletter und ohne nachgelesene alte Mails (Eingang höchstens 3 Tage her). Was schon als Frist dabei ist, kommt nicht doppelt.
  const schonDa = new Set(fristen.map((f) => f.dokumentId).filter(Boolean));
  const post = (await c.query(
    `SELECT d.id, COALESCE(d.title, d.original_name, 'Neues Dokument') AS title, d.summary, x.name AS von, a.name AS bereich, d.urgency
       FROM documents d LEFT JOIN actors x ON x.id = d.sender_id LEFT JOIN life_areas a ON a.id = d.life_area_id
      WHERE d.created_at >= $1::timestamptz - interval '1 day' AND d.received_at >= $1::timestamptz - interval '3 days'
        AND d.category IS DISTINCT FROM 'newsletter'
      ORDER BY d.received_at DESC LIMIT 4`, [now],
  )).rows.filter((d) => !schonDa.has(d.id)).slice(0, 2).map((d): Punkt => ({
    art: "post", id: d.id, titel: d.title, zusatz: d.von ? `Von ${d.von}` : null, warum: kurz(d.summary, 260), bereich: d.bereich ?? null, dringend: d.urgency === "rot", dokumentId: d.id, status: "offen",
  }));

  return [...freigaben, ...fristen.filter((f) => f.dringend), ...post, ...fristen.filter((f) => !f.dringend)].slice(0, MAX_PUNKTE);
}

/** Gleicht die gespeicherten Punkte mit dem Stand jetzt ab: was inzwischen woanders erledigt wurde, zählt als erledigt. */
export async function aktualisiere(c: pg.PoolClient, punkte: Punkt[]): Promise<Punkt[]> {
  const ids = (art: PunktArt) => punkte.filter((p) => p.art === art && p.status !== "erledigt").map((p) => p.id);
  const fertig = new Set<string>();
  const f = ids("frist");
  if (f.length) for (const r of (await c.query("SELECT id FROM obligations WHERE id = ANY($1::uuid[]) AND status <> 'offen'", [f])).rows) fertig.add(r.id);
  const v = ids("freigabe");
  if (v.length) for (const r of (await c.query("SELECT id FROM proposals WHERE id = ANY($1::uuid[]) AND status NOT IN ('offen', 'geaendert')", [v])).rows) fertig.add(r.id);
  // Gelöschte Dinge fallen still heraus
  const da = new Set<string>();
  const alle = (art: PunktArt) => punkte.filter((p) => p.art === art).map((p) => p.id);
  for (const [art, tabelle] of [["frist", "obligations"], ["freigabe", "proposals"], ["post", "documents"]] as const) {
    const x = alle(art);
    if (x.length) for (const r of (await c.query(`SELECT id FROM ${tabelle} WHERE id = ANY($1::uuid[])`, [x])).rows) da.add(r.id);
  }
  return punkte.filter((p) => da.has(p.id)).map((p) => (fertig.has(p.id) ? { ...p, status: "erledigt" as const } : p));
}

/**
 * Holt zu den Fristen der Runde frisch, worum es geht (Zusammenfassung, Absender, Datum der Mail), ob Pearl nachfragen soll
 * und welcher Knopf zum Handeln passt. Frisch beim Lesen, damit auch eine schon gespeicherte Runde das zeigt und
 * „Steht noch an“ sofort wirkt.
 */
export async function anreichern(c: pg.PoolClient, punkte: Punkt[]): Promise<Punkt[]> {
  const f = punkte.filter((p) => p.art === "frist").map((p) => p.id);
  if (!f.length) return punkte;
  const info = new Map((await c.query(
    `SELECT o.id, o.kind, o.source_document_id, d.summary, d.received_at, x.name AS von,
            (d.received_at IS NOT NULL AND d.received_at < o.created_at - make_interval(days => ${ALT_TAGE}) AND o.aktuell_bestaetigt_am IS NULL) AS pruefen
       FROM obligations o LEFT JOIN documents d ON d.id = o.source_document_id LEFT JOIN actors x ON x.id = COALESCE(o.counterparty, d.sender_id)
      WHERE o.id = ANY($1::uuid[])`, [f])).rows.map((r) => [r.id as string, r]));
  return punkte.map((p) => {
    const o = p.art === "frist" ? info.get(p.id) : null;
    if (!o) return p;
    return {
      ...p, warum: kurz(o.summary, 260), von: o.von ?? null, seit: o.received_at ? new Date(o.received_at).toISOString().slice(0, 10) : null,
      pruefen: !!o.pruefen, handeln: handlungsLabel({ kind: o.kind, source_document_id: o.source_document_id }),
    };
  });
}

const alsRunde = (tag: string, punkte: Punkt[], abgeschlossen: boolean): Runde =>
  ({ tag, punkte, abgeschlossen, offen: punkte.filter((p) => p.status === "offen").length });

/** Die Runde von heute. Gibt es sie noch nicht, stellt Pearl sie jetzt zusammen (einmal je Tag). */
export async function holeRunde(pool: pg.Pool, userId: string, now = new Date()): Promise<Runde> {
  const { day } = berlin(now);
  return asUser(pool, userId, async (c) => {
    let r = (await c.query("SELECT punkte, abgeschlossen_am FROM tagesrunde WHERE tag = $1", [day])).rows[0];
    if (!r) {
      const punkte = await stelleZusammen(c, now);
      const neu = await c.query(
        "INSERT INTO tagesrunde (user_id, tag, punkte) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING punkte, abgeschlossen_am",
        [userId, day, JSON.stringify(punkte)],
      );
      if (neu.rowCount) {
        await c.query("INSERT INTO action_log (user_id, action_kind, detail, result) VALUES ($1, 'tagesrunde_erstellt', $2, 'ok')",
          [userId, { title: punkte.length ? `Runde für heute: ${punkte.length} ${punkte.length === 1 ? "Punkt" : "Punkte"}` : "Runde für heute: nichts offen", anzahl: punkte.length }]);
      }
      r = neu.rows[0] ?? (await c.query("SELECT punkte, abgeschlossen_am FROM tagesrunde WHERE tag = $1", [day])).rows[0];
    }
    const punkte = await anreichern(c, await aktualisiere(c, r.punkte as Punkt[]));
    return alsRunde(day, punkte, !!r.abgeschlossen_am);
  });
}

/** Markiert einen Punkt der heutigen Runde. Ist danach nichts mehr offen, gilt die Runde als geschafft. */
export async function markiere(pool: pg.Pool, userId: string, id: string, status: PunktStatus, now = new Date()): Promise<Runde | null> {
  const { day } = berlin(now);
  return asUser(pool, userId, async (c) => {
    const r = (await c.query("SELECT punkte, abgeschlossen_am FROM tagesrunde WHERE tag = $1 FOR UPDATE", [day])).rows[0];
    if (!r) return null;
    const vorher = r.punkte as Punkt[];
    if (!vorher.some((p) => p.id === id)) return null;
    const punkte = await aktualisiere(c, vorher.map((p) => (p.id === id ? { ...p, status } : p)));
    const fertig = !punkte.some((p) => p.status === "offen");
    await c.query("UPDATE tagesrunde SET punkte = $2, abgeschlossen_am = CASE WHEN $3 THEN COALESCE(abgeschlossen_am, now()) ELSE abgeschlossen_am END WHERE tag = $1",
      [day, JSON.stringify(punkte), fertig]);
    if (fertig && !r.abgeschlossen_am) {
      const erledigt = punkte.filter((p) => p.status === "erledigt").length;
      await c.query("INSERT INTO action_log (user_id, action_kind, detail, result) VALUES ($1, 'tagesrunde_geschafft', $2, 'ok')",
        [userId, { title: `Runde durch: ${erledigt} erledigt, ${punkte.length - erledigt} verschoben`, erledigt, anzahl: punkte.length }]);
    }
    return alsRunde(day, punkte, fertig || !!r.abgeschlossen_am);
  });
}

/** Takt: ab 5 Uhr (Berlin) bekommt jede Person, die noch keine Runde hat, einen Auftrag in der Warteschlange. */
export async function rundenEinreihen(server: pg.Pool, now = new Date()): Promise<number> {
  const { day, hour } = berlin(now);
  if (hour < 5) return 0;
  // Nur wer Unnoise in den letzten 30 Tagen benutzt hat; ruhende Konten bekommen keine Runde
  const users = (await server.query(
    `SELECT u.id FROM users u
      WHERE NOT EXISTS (SELECT 1 FROM tagesrunde t WHERE t.user_id = u.id AND t.tag = $1::date)
        AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id AND s.last_seen >= now() - interval '30 days')`, [day],
  )).rows;
  let n = 0;
  for (const u of users) if (await einreihen(server, "tagesrunde_nutzer", { userId: u.id, schluessel: `tagesrunde:${u.id}:${day}` })) n++;
  return n;
}

const wer = (kind: string): "pearl" | "du" | "begleitung" =>
  kind.startsWith("begleitung_") ? "begleitung"
  : ["dokument_gelesen", "mails_abgeholt", "vorschlag_von_pearl", "tagesrunde_erstellt", "kennenlernen_aufgabe", "termin_eintragen", "entwurf_geschrieben", "brief_erklaert", "brief_nachgefragt", "bank_abgeglichen", "konto_ausgewertet", "aufraeumen", "aufraeumen_angepasst", "aufraeumen_freigabe"].includes(kind) ? "pearl"
  : "du";

const TEXTE: Record<string, (d: Record<string, unknown>) => string> = {
  dokument_eingegangen: (d) => `Dokument hochgeladen: ${d.title ?? "ohne Titel"}`,
  dokument_gelesen: (d) => `Gelesen und eingeordnet: ${d.title ?? "ein Dokument"}`,
  mails_abgeholt: (d) => String(d.title ?? "Neue Mails abgeholt"),
  vorschlag_von_pearl: (d) => `Vorschlag zur Freigabe: ${d.title ?? ""}`.trim(),
  freigabe_ja: (d) => `Freigegeben: ${d.title ?? ""}`.trim(),
  freigabe_nein: (d) => `Abgelehnt: ${d.title ?? ""}`.trim(),
  termin_eintragen: (d) => `Termin eingetragen: ${d.title ?? ""}`.trim(),
  tagesrunde_erstellt: (d) => String(d.title ?? "Runde für heute zusammengestellt"),
  tagesrunde_geschafft: (d) => String(d.title ?? "Runde geschafft"),
  frist_angelegt: (d) => `Frist angelegt: ${d.title ?? ""}`.trim(),
  frist_erledigt: (d) => `Erledigt: ${d.title ?? ""}`.trim(),
  frist_verworfen: (d) => `Verworfen: ${d.title ?? ""}`.trim(),
  entwurf_geschrieben: (d) => `Entwurf geschrieben: ${d.title ?? ""}`.trim(),
  brief_erklaert: (d) => `Erklärt: ${d.title ?? ""}`.trim(),
  brief_nachgefragt: (d) => `Rückfrage beantwortet: ${d.title ?? ""}`.trim(),
  vertrag_angelegt: (d) => `Vertrag angelegt: ${d.name ?? ""}`.trim(),
  vertrag_gekuendigt: (d) => `Als gekündigt markiert: ${d.name ?? ""}`.trim(),
  vertrag_geloescht: (d) => `Vertrag gelöscht: ${d.name ?? ""}`.trim(),
  kennenlernen_aufgabe: (d) => `Aus dem Kennenlernen notiert: ${d.title ?? ""}`.trim(),
  aufraeumen: (d) => String(d.title ?? "Großes Aufräumen"),
  aufraeumen_angepasst: () => "Aufräum-Plan mit deinen Antworten angepasst",
  aufraeumen_freigabe: (d) => `Nach deinem Ja aufgeräumt: ${d.title ?? ""}`.trim(),
  onboarding: () => "Pearl eingerichtet",
  daten_exportiert: () => "Daten exportiert",
  pearl_zurueckgesetzt: () => "Pearl zurückgesetzt",
  begleitung_angesehen: (d) => `${d.title ?? "Deine Begleitung"} hat reingeschaut`,
  begleitung_brief_geoeffnet: (d) => `${d.von ?? "Deine Begleitung"} hat geöffnet: ${d.title ?? ""}`.trim(),
  begleitung_kuemmert: (d) => `${d.von ?? "Deine Begleitung"} kümmert sich: ${d.title ?? ""}`.trim(),
};

/** Ein Eintrag im Protokoll als Satz für die Aktivitätsansicht. */
export function aktivitaetText(kind: string, detail: unknown): { text: string; wer: "pearl" | "du" | "begleitung" } {
  const d = (detail && typeof detail === "object" ? detail : {}) as Record<string, unknown>;
  const f = TEXTE[kind];
  const text = f ? f(d) : [kind.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase()), d.title ?? d.name].filter(Boolean).join(": ");
  return { text: kurz(text, 160)!, wer: wer(kind) };
}
