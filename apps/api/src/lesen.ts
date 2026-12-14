import { fristBelegt } from "./frist.js";
import fs from "node:fs";
import path from "node:path";
import type pg from "pg";
import { asUser } from "./db.js";
import { decryptFile } from "./security.js";
import type { AiProvider, DocReading, ReadInput } from "./ai.js";
import { aiZurueck, startLesen, takeAi } from "./budget.js";
import { mitKiKontext } from "./ki-kosten.js";
import { freieBriefe, freiLesenSql, pearlWachSql } from "./plan.js";
import { letterNotice, sendLetters, sendToUser, type PushMessage, type PushSender } from "./push.js";
import { adressePruefen, findeAntwortAdresse, findeBezug, zahlungAus } from "./handeln.js";

const MAX_ATTEMPTS = 3;
const READABLE = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

/** Lädt und entschlüsselt eine Datei für die KI. null, wenn das Format nicht lesbar ist oder die Datei fehlt. */
export function loadFile(filesDir: string, userId: string, storageKey: string, mime: string): ReadInput["file"] {
  if (!READABLE.has(mime)) return null;
  try {
    return { mime: mime as NonNullable<ReadInput["file"]>["mime"], data: decryptFile(fs.readFileSync(path.join(filesDir, storageKey)), userId) };
  } catch {
    return null;
  }
}

/** imLimit: über dem Tageslimit, wartet bis morgen. Das ist kein Fehler und zählt keinen Versuch. */
/**
 * Alte Post (z. B. beim ersten Mail-Import) wird still abgelegt: Pearl meldet sich nur zu dem, was heute noch zählt.
 * FRISCH_TAGE: nur so junge Post löst eine Mitteilung aus. ALT_TAGE: ab diesem Alter entstehen nur noch Aufgaben mit Frist ab heute.
 */
export const FRISCH_TAGE = 3;
export const ALT_TAGE = 14;
const TAG_MS = 86_400_000;

/** Alter eines Dokuments in Tagen, gemessen am Eingang (Mail-Datum, Upload). */
export function alterInTagen(empfangen: Date, now: Date): number {
  return Math.max(0, (now.getTime() - empfangen.getTime()) / TAG_MS);
}

/**
 * Was aus älterer Post noch zählt. Ab FRISCH_TAGE: keine Aufgabe mit abgelaufener Frist (die ist vorbei, die Mail liegt still im Archiv).
 * Ab ALT_TAGE: nur noch Aufgaben mit Frist ab heute. Der Rest steht weiter in der Zusammenfassung.
 */
export function nochRelevant<T extends { due: string | null }>(tasks: T[], empfangen: Date, now: Date): T[] {
  const alter = alterInTagen(empfangen, now);
  if (alter < FRISCH_TAGE) return tasks;
  const heute = berlinTag(now);
  if (alter < ALT_TAGE) return tasks.filter((t) => !t.due || t.due >= heute);
  return tasks.filter((t) => !!t.due && t.due >= heute);
}

/** Fristen nur, wenn sie im Schreiben stehen. Geschätzte Daten werden zu einer Aufgabe ohne Datum. */
export function nurBelegteFristen<T extends { due: string | null; excerpt?: string | null }>(tasks: T[], text: string | null, brief: Date): T[] {
  return tasks.map((t) => (t.due && !fristBelegt(t.due, [text, t.excerpt], brief) ? { ...t, due: null } : t));
}

/**
 * Grund fürs Durchsehen bei alter Post: dringend eingestuft, aber ohne offene Frist (alt_dringend),
 * oder eine Aufgabe ohne Frist (alt_ohne_frist). Abgelaufene Fristen sind eindeutig vorbei und brauchen keinen Grund.
 */
export function pruefGrund(r: Pick<DocReading, "urgency" | "tasks">, offen: unknown[], alt: boolean, werbung: boolean): string | null {
  if (!alt || werbung || offen.length) return null;
  if (r.urgency === "rot") return "alt_dringend";
  if (r.tasks.some((t) => !t.due)) return "alt_ohne_frist";
  return null;
}

function berlinTag(now: Date): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(now);
}

export interface ReadResult { gelesen: number; fehler: number; imLimit: number; /** davon vorübergehend (Drosselung, Netz) */ voruebergehend?: number }

/**
 * Liest wartende Dokumente aller Nutzer, bei denen Pearl wach ist. Ohne KI-Schlüssel oder im Free-Tarif warten die Dokumente weiter.
 * Läuft pro Nutzer mit dessen Rechten (RLS), die KI sieht immer nur ein Dokument eines Nutzers.
 */
/**
 * Wichtiges zuerst: Reihenfolge beim Lesen nach dem, was ohne KI sichtbar ist. Selbst fotografierte Briefe vor allem anderen,
 * dann Mails mit Geld, Fristen, Verträgen oder Ämtern im Betreff, Antworten in einem Gespräch und Mails von Menschen.
 * Automatische Absender (noreply, Versand, Belege) zuletzt. Newsletter erreichen das Lesen gar nicht, sie sind schon aussortiert.
 */
export const WICHTIG_MUSTER = "(rechnung|mahnung|zahlungserinnerung|forderung|inkasso|frist|kündig|vertrag|termin|bescheid|zahlung|beitrag|steuer|finanzamt|versicherung|anpassung|nachzahlung|abrechnung|unterlagen|antrag|bafög|jobcenter|krankenkasse|rente|miete|vermiet|gericht|behörde|amt\\M|bewerbung|einladung|abschlag|preiserhöhung|preisänderung|mitgliedschaft|wichtige information|sonderkündigung)";
/** Betreffs von Belegen und Versandmails: schon bezahlt oder nur zur Info. Zählen weniger als ein Geld-Wort im Betreff. */
export const BELEG_MUSTER = "(beleg für|deine rechnung von|ihre rechnung von [a-z]+ (ist|liegt)|zahlungsbestätigung|zahlung (ist eingegangen|erhalten)|bestellbestätigung|ihre bestellung|deine bestellung|wurde versandt|ist unterwegs|zugestellt|kontoauszug|fahrt am|receipt|your order|order confirmation|payment received)";
export const WERT_SQL = `(CASE WHEN d.storage_key IS NOT NULL THEN 100 ELSE 0 END
  + CASE WHEN d.title ~* '${WICHTIG_MUSTER}' THEN 40 ELSE 0 END
  + CASE WHEN d.title ~* '^\\s*(re|aw|antw|wg|fw|fwd)\\s*:' THEN 25 ELSE 0 END
  + CASE WHEN d.sender_address ~* '@(gmail|googlemail|gmx|web|icloud|me|mac|t-online|outlook|hotmail|live|yahoo|posteo|mailbox|freenet|aol)\\.' THEN 30 ELSE 0 END
  - CASE WHEN d.title ~* '${BELEG_MUSTER}' THEN 60 ELSE 0 END
  - CASE WHEN d.sender_address ~* '(no[-_.]?reply|do[-_.]?not[-_.]?reply|notification|newsletter|marketing|versand|shipping|receipt|beleg|bestaetigung)' THEN 20 ELSE 0 END
  + CASE WHEN d.received_at > now() - interval '7 days' THEN 15 ELSE 0 END)`;

/** Automatische Benachrichtigungen ohne Anzeichen für eine Aufgabe ohne KI ablegen (läuft im Kontext der Person). */
const OHNE_KI_ABLEGEN = `UPDATE documents d SET status = 'verarbeitet', category = COALESCE(d.category, 'post'), read_at = now(),
        summary = 'Automatische Benachrichtigung ohne Aufgabe, ohne KI abgelegt.'
  WHERE d.status = 'wartet_auf_ki' AND d.source = 'mail' AND d.read_at IS NULL AND d.read_attempts = 0 AND ${WERT_SQL} < 0`;

const MONATE = /^(januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember|jan|feb|mär|apr|jun|jul|aug|sep|sept|okt|nov|dez|q[1-4])$/;
const BEIWOERTER = new Set(("der die das den dem des ein eine einen einem und oder zum zur beim bei für fuer von vom mit auf an am im in aus nach bis über ueber ggf bzw " +
  "entscheiden entscheidung prüfen pruefen überprüfen ueberpruefen klären klaeren erledigen machen kümmern kuemmern bitte noch neue neuen neu").split(" "));
/** Grobe Wortwurzel: Kleinbuchstaben, Endungen ab. */
const wurzel = (w: string) => w.length > 5 ? w.replace(/(ungen|ung|en|er|es|e|n|s)$/, "") : w;
export function titelWoerter(t: string): string[] {
  return [...new Set(t.toLowerCase().replace(/[^\p{L}\p{N} -]+/gu, " ").split(/[\s-]+/).filter((w) => w.length >= 2 && !BEIWOERTER.has(w)).map(wurzel))];
}
/**
 * Ist das dieselbe Aufgabe in anderen Worten? („Belege zum Finanzamt einreichen“ und „Belege beim Finanzamt einreichen“.)
 * Zahlen und Monate müssen übereinstimmen, sonst sind „Rechnung März“ und „Rechnung April“ zwei Sachen. Exportiert für Tests.
 */
/**
 * Merkmale, an denen ein Folgeschreiben zum selben Vorgang zu erkennen ist: Aktenzeichen, Rechnungs- oder Vorgangsnummer.
 * Kunden- und Vertragsnummern zählen nicht, die teilen sich auch ganz verschiedene Rechnungen. Exportiert für Tests.
 */
export function vorgangsMerkmale(bezug: string | null | undefined): string[] {
  if (!bezug) return [];
  const out: string[] = [];
  for (const teil of bezug.split(/[,;]\s*/)) {
    const m = teil.match(/^\s*(?:Aktenzeichen|Az\.?|Gesch(?:ä|ae)ftszeichen|Rechnungs(?:-?nummer|-?nr\.?)|Vorgangs(?:-?nummer|-?nr\.?)|Forderungs(?:-?nummer|-?nr\.?))\s*[:：]?\s*(.+)$/i);
    if (!m) continue;
    const wert = m[1].replace(/\s+/g, "").replace(/[.]+$/, "").toLowerCase();
    if ((wert.match(/\d/g) ?? []).length >= 3) out.push(wert);
  }
  return out;
}

export function gleicheAufgabe(a: string, b: string, streng = false): boolean {
  if (a.trim().toLowerCase() === b.trim().toLowerCase()) return true;
  const wa = titelWoerter(a), wb = titelWoerter(b);
  const merk = (ws: string[]) => ws.filter((w) => /\d/.test(w) || MONATE.test(w)).sort().join(",");
  if (merk(wa) !== merk(wb)) return false;
  const gemeinsam = wa.filter((w) => wb.includes(w)).length;
  if (gemeinsam < 2) return false;
  const jaccard = gemeinsam / new Set([...wa, ...wb]).size;
  return jaccard >= (streng ? 0.6 : 0.5);
}

/** Name eines Absenders ohne KI: der Anzeigename aus „Von“, sonst die Domain („service@paypal.de“ wird „Paypal“). Exportiert für Tests. */
export function absenderName(von: string | null, adresse: string | null): string | null {
  const anzeige = von?.replace(/<[^>]*>/g, "").replace(/["']/g, "").trim();
  if (anzeige && !anzeige.includes("@") && anzeige.length >= 2) return anzeige.slice(0, 120);
  const dom = (adresse ?? von ?? "").toLowerCase().match(/@([a-z0-9.-]+)/)?.[1];
  if (!dom) return null;
  const teile = dom.split(".").filter((t) => !["mail", "email", "e", "news", "info", "service", "noreply", "notification", "notifications", "mailing", "em", "go"].includes(t));
  const kern = teile.length >= 2 ? teile[teile.length - 2] : teile[0];
  return kern ? kern.charAt(0).toUpperCase() + kern.slice(1) : null;
}

/**
 * Ohne KI abgelegte Mails trotzdem zuordnen: Absender wie bei früheren Mails derselben Adresse, sonst neu aus Name oder Domain.
 * Bereich vom Absender; Belege (Zahlungen, Kontoauszüge, Bestellungen) ohne bekannten Bereich landen bei „Geld“, wenn es den gibt.
 */
async function ohneKiZuordnen(c: pg.PoolClient, userId: string): Promise<void> {
  const docs = (await c.query(
    `SELECT d.id, d.sender_address, d.original_name, d.title ~* '${BELEG_MUSTER}' AS beleg FROM documents d
      WHERE d.sender_id IS NULL AND d.summary = 'Automatische Benachrichtigung ohne Aufgabe, ohne KI abgelegt.' LIMIT 500`)).rows;
  if (!docs.length) return;
  const geld = (await c.query("SELECT id FROM life_areas WHERE lower(name) = 'geld' AND state <> 'ausgeblendet' LIMIT 1")).rows[0]?.id ?? null;
  const cache = new Map<string, { id: string; area: string | null }>();
  for (const d of docs) {
    const schluessel = (d.sender_address ?? d.original_name ?? "").toLowerCase();
    let a = cache.get(schluessel);
    if (!a && d.sender_address) {
      const r = (await c.query(
        `SELECT x.sender_id AS id, COALESCE(x.life_area_id, s.life_area_id) AS area FROM documents x JOIN actors s ON s.id = x.sender_id
          WHERE x.sender_address = $1 ORDER BY x.received_at DESC LIMIT 1`, [d.sender_address])).rows[0];
      if (r) a = { id: r.id, area: r.area };
    }
    if (!a) {
      const name = absenderName(d.original_name, d.sender_address);
      if (!name) continue;
      const da = (await c.query("SELECT id, life_area_id FROM actors WHERE lower(name) = lower($1) LIMIT 1", [name])).rows[0];
      a = da ? { id: da.id, area: da.life_area_id } : { id: (await c.query("INSERT INTO actors (user_id, kind, name) VALUES ($1, 'organisation', $2) RETURNING id", [userId, name])).rows[0].id, area: null };
    }
    cache.set(schluessel, a);
    await c.query("UPDATE documents SET sender_id = $2, life_area_id = COALESCE(life_area_id, $3) WHERE id = $1", [d.id, a.id, a.area ?? (d.beleg ? geld : null)]);
  }
}

/** Ablegen ohne KI und gleich zuordnen. */
async function ablegenOhneKi(pool: pg.Pool, userId: string, log: (m: string) => void = () => {}): Promise<void> {
  // Zwei kurze Transaktionen statt einer langen: läuft parallel ein zweiter Leser, kommen sie sich nicht in die Quere.
  // Scheitert das Zuordnen, ist das kein Grund, das Lesen anzuhalten.
  await asUser(pool, userId, (c) => c.query(OHNE_KI_ABLEGEN)).catch((e) => log(`Ablegen ${userId}: ${(e as Error).message}`));
  await asUser(pool, userId, (c) => ohneKiZuordnen(c, userId)).catch((e) => log(`Zuordnen ${userId}: ${(e as Error).message}`));
}

/**
 * Das erste Kennenlernen (nur mit verbundenem Postfach, sonst gibt es nichts nachzulesen) ist fertig,
 * wenn nichts mehr wartet oder die Tagesgrenze erreicht ist: einmal Bescheid sagen.
 * Gemerkt in preferences.kennengelernt, damit es genau einmal passiert.
 */
async function meldeKennengelernt(pool: pg.Pool, userId: string, limit: boolean, push?: PushSender): Promise<void> {
  const z = await asUser(pool, userId, async (c) => (await c.query(
    `SELECT count(*) FILTER (WHERE status = 'wartet_auf_ki')::int AS wartet, count(*) FILTER (WHERE status = 'verarbeitet' AND category IS DISTINCT FROM 'newsletter')::int AS gelesen,
            (SELECT count(*)::int FROM obligations WHERE status = 'offen') AS offen FROM documents`)).rows[0]);
  if (z.wartet > 0 && !limit) return;
  await pool.query("UPDATE users SET preferences = jsonb_set(coalesce(preferences, '{}'::jsonb), '{kennengelernt}', to_jsonb(now()::text)) WHERE id = $1", [userId]);
  if (!push) return;
  const offen = z.offen === 0 ? "Gerade braucht nichts dich." : z.offen === 1 ? "Eine Sache braucht dich." : `${z.offen} Sachen brauchen dich.`;
  await sendToUser(pool, userId, { title: "Ich kenne dich jetzt ein Stück", body: `${z.gelesen} Mails und Briefe durchgesehen und geordnet. ${offen}`, url: "/#jetzt", tag: "kennengelernt" }, push);
}

export async function readPending(
  pool: pg.Pool, ai: AiProvider, filesDir: string,
  opts: { perUser?: number; log?: (m: string) => void; now?: Date; push?: PushSender } = {},
): Promise<ReadResult> {
  const result: ReadResult = { gelesen: 0, fehler: 0, imLimit: 0 };
  if (ai.name === "platzhalter") return result;
  const log = opts.log ?? (() => {});
  const { stunden } = startLesen();
  const users = (await pool.query(`SELECT id, display_name, ${pearlWachSql()} AS wach, (created_at > now() - make_interval(hours => $1) OR (plan = 'free' AND NOT is_admin AND kennenlernen AND probe_bis > now())) AS neu,
      preferences->>'kennengelernt' IS NOT NULL OR NOT EXISTS (SELECT 1 FROM mail_accounts m WHERE m.user_id = users.id) AS gemeldet FROM users WHERE ${pearlWachSql()} OR ${freiLesenSql()}`, [stunden])).rows;
  // Konten ohne Pearl (Free nach dem Kennenlernen): Benachrichtigungen ohne Aufgabe trotzdem ohne KI ablegen,
  // damit der Eingang ruhig bleibt. Kostet nichts.
  const ruhend = (await pool.query(`SELECT id FROM users WHERE NOT ${pearlWachSql()} AND NOT ${freiLesenSql()} AND EXISTS (SELECT 1 FROM mail_accounts m WHERE m.user_id = users.id)`)).rows;
  for (const u of ruhend) await ablegenOhneKi(pool, u.id, log);
  for (const u of users) {
    // Free: nur so viele, wie diesen Monat noch frei sind
    let max = opts.perUser ?? 10;
    if (!u.wach) {
      const f = await freieBriefe(pool, u.id, opts.now);
      if (!f || f.rest <= 0) continue;
      max = Math.min(max, f.rest);
    }
    // Automatische Benachrichtigungen ohne Anzeichen für eine Aufgabe (Versand, Belege, noreply) legt Pearl ohne KI ab.
    // Das spart das Kontingent für das, was zählt. Mit „Neu lesen“ liest sie so eine Mail trotzdem.
    await ablegenOhneKi(pool, u.id, log);
    const docs = await asUser(pool, u.id, async (c) =>
      (await c.query(
        `SELECT d.id, d.title, d.storage_key, d.mime_type, d.text_content, d.received_at, d.original_name, d.read_attempts
           FROM documents d WHERE d.status = 'wartet_auf_ki' ORDER BY ${WERT_SQL} DESC, d.received_at DESC LIMIT $1`, [max],
      )).rows,
    );
    let gelesenHier = 0, limitHier = false;
    // Mitteilungen zu neuer Post sammeln und nach der Runde gebündelt schicken
    const meldungen: PushMessage[] | undefined = opts.push ? [] : undefined;
    for (const d of docs) {
      // Eigener Zählkontext je Brief: Tokens landen bei genau dieser Person, auch im Hintergrund.
      // Während Pearl jemanden neu kennenlernt, meldet sie nicht jeden Brief einzeln, sondern einmal am Ende.
      const r = await mitKiKontext(() => readOne(pool, ai, filesDir, u, d, opts.now ?? new Date(), log, u.neu && !u.gemeldet ? undefined : meldungen));
      if (r === "limit") { result.imLimit++; limitHier = true; break; } // Tageslimit erreicht: Rest dieser Person wartet bis morgen
      if (r === "gelesen") { result.gelesen++; gelesenHier++; } else { result.fehler++; if (r === "pause") result.voruebergehend = (result.voruebergehend ?? 0) + 1; }
    }
    if (opts.push && meldungen?.length) {
      await sendLetters(pool, opts.push, u.id, meldungen, opts.now ?? new Date(), Math.max(0, gelesenHier - meldungen.length))
        .then((ok) => { if (ok) log(`Mitteilung zu neuer Post gesendet (${meldungen.length} Brief${meldungen.length > 1 ? "e" : ""})`); })
        .catch((err) => log(`Mitteilung zu neuer Post: ${(err as Error).message}`));
    }
    if (u.neu && !u.gemeldet && gelesenHier > 0) await meldeKennengelernt(pool, u.id, limitHier, opts.push).catch((e) => log(`Kennengelernt ${u.id}: ${(e as Error).message}`));
  }
  if (result.gelesen || result.fehler) log(`Post gelesen: ${result.gelesen}, Fehler: ${result.fehler}`);
  if (result.imLimit) log(`Post wartet: Tageslimit fürs Lesen erreicht bei ${result.imLimit} Person(en), weiter ab morgen`);
  return result;
}

async function fail(pool: pg.Pool, userId: string, docId: string, attempts: number, msg: string, final = false) {
  const give = final || attempts + 1 >= MAX_ATTEMPTS;
  await asUser(pool, userId, (c) =>
    c.query("UPDATE documents SET read_attempts = read_attempts + 1, read_error = $2, status = CASE WHEN $3 THEN 'fehler' ELSE status END WHERE id = $1",
      [docId, msg.slice(0, 300), give]),
  );
}

async function readOne(
  pool: pg.Pool, ai: AiProvider, filesDir: string,
  u: { id: string; display_name: string | null }, d: any, now: Date, log: (m: string) => void, meldungen?: PushMessage[],
): Promise<"gelesen" | "fehler" | "limit" | "pause"> {
  let file: ReadInput["file"] = null;
  if (d.storage_key) {
    if (!READABLE.has(d.mime_type)) {
      await fail(pool, u.id, d.id, d.read_attempts, "Dieses Format kann ich noch nicht lesen. Ein Foto als JPG oder ein PDF klappt.", true);
      return "fehler";
    }
    file = loadFile(filesDir, u.id, d.storage_key, d.mime_type);
    if (!file) {
      await fail(pool, u.id, d.id, d.read_attempts, "Die Datei ließ sich nicht öffnen.", true);
      return "fehler";
    }
  } else if (!d.text_content?.trim()) {
    await fail(pool, u.id, d.id, d.read_attempts, "Das Dokument ist leer.", true);
    return "fehler";
  }

  // Kostenbremse: über dem Tageslimit wartet das Dokument einfach bis morgen
  if (!(await takeAi(pool, u.id, "lesen", now))) return "limit";

  const known = await asUser(pool, u.id, async (c) => ({
    areas: (await c.query("SELECT name FROM life_areas WHERE state IN ('aktiv','vorgeschlagen') ORDER BY name")).rows.map((r) => r.name as string),
    actors: (await c.query("SELECT name FROM actors ORDER BY created_at DESC LIMIT 60")).rows.map((r) => r.name as string),
  }));

  let reading: DocReading | null;
  try {
    reading = await ai.read({
      today: now.toISOString().slice(0, 10),
      displayName: u.display_name,
      title: d.title,
      from: d.original_name && !d.storage_key ? d.original_name : null,
      receivedAt: new Date(d.received_at).toISOString().slice(0, 10),
      file,
      text: file ? null : d.text_content,
      areas: known.areas,
      actors: known.actors,
    });
  } catch (err) {
    const e = err as { status?: number; message?: string; name?: string };
    // Drosselung, Zeitüberschreitung, Netz oder Störung beim Anbieter: kein Versuch verbraucht, das Dokument wartet einfach weiter
    const voruebergehend = e.status === undefined || e.status === 429 || e.status === 408 || e.status === 529 || e.status >= 500;
    log(`Dokument ${d.id}: ${voruebergehend ? "vorübergehend" : "Fehler"} ${e.status ?? e.name ?? ""} ${e.message ?? ""}`.trim());
    await aiZurueck(pool, u.id, "lesen", now).catch(() => {});
    if (voruebergehend) return "pause";
    await fail(pool, u.id, d.id, d.read_attempts, "Beim Lesen ist etwas schiefgelaufen. Ich versuche es nochmal.");
    return "fehler";
  }
  if (!reading) {
    // Antwort ohne brauchbares Ergebnis: als Versuch zählen, damit dasselbe Dokument nicht endlos (und kostenpflichtig) wiederholt wird
    await fail(pool, u.id, d.id, d.read_attempts, "Ich konnte das Dokument nicht sicher verstehen. Ich versuche es nochmal.");
    return "fehler";
  }
  const empfangen = new Date(d.received_at);
  const saved = await saveReading(pool, u.id, d.id, reading, { empfangen, now });
  // Nachgelesene alte Post meldet sich nicht, sie liegt still im Archiv und ist durchsuchbar
  if (meldungen && !saved.werbung && alterInTagen(empfangen, now) < FRISCH_TAGE) {
    await letterNotice(pool, u.id, { id: d.id, title: reading.title, from: reading.sender?.name ?? null, urgency: reading.urgency }, saved.tasks, now, saved.zugehoerig)
      .then((m) => { if (m) meldungen.push(m); })
      .catch((err) => log(`Mitteilung zu ${d.id}: ${(err as Error).message}`));
  }
  return "gelesen";
}

/** Speichert, was gelesen wurde: Titel, Erklärung, Absender, Bereich und die Aufgaben daraus. Exportiert für Tests. */
export async function saveReading(
  pool: pg.Pool, userId: string, docId: string, r: DocReading,
  opts: { empfangen?: Date; now?: Date } = {},
): Promise<{ werbung: boolean; tasks: { title: string; due: string | null }[]; zugehoerig: { title: string; due: string | null }[] }> {
  return asUser(pool, userId, async (c) => {
    let areaId: string | null = null;
    if (r.area) {
      areaId = (await c.query("SELECT id FROM life_areas WHERE lower(name) = lower($1) LIMIT 1", [r.area])).rows[0]?.id ?? null;
      if (!areaId) areaId = (await c.query("INSERT INTO life_areas (user_id, name, created_by) VALUES ($1, $2, 'jarvis') RETURNING id", [userId, r.area])).rows[0].id;
    }
    let senderId: string | null = null;
    if (r.sender) {
      senderId = (await c.query("SELECT id FROM actors WHERE lower(name) = lower($1) LIMIT 1", [r.sender.name])).rows[0]?.id ?? null;
      if (!senderId) {
        senderId = (await c.query("INSERT INTO actors (user_id, kind, name, life_area_id) VALUES ($1, $2, $3, $4) RETURNING id",
          [userId, r.sender.kind, r.sender.name, areaId])).rows[0].id;
      }
    }
    // Hat der Nutzer den Absender ausdrücklich als Post markiert, bleibt es Post
    const rule = (await c.query(
      `SELECT r.verdict FROM documents d JOIN sender_rules r
          ON r.sender_address = d.sender_address OR (r.sender_address LIKE '@%' AND d.sender_address LIKE '%' || r.sender_address)
        WHERE d.id = $1 ORDER BY (r.sender_address = d.sender_address) DESC LIMIT 1`, [docId],
    )).rows[0]?.verdict;
    // Wer die Mail beim Durchsehen behalten hat, dem sortiert Pearl sie nicht nachträglich aus
    const behalten = (await c.query("SELECT wisch FROM documents WHERE id = $1", [docId])).rows[0]?.wisch === "behalten";
    const werbung = r.werbung && r.tasks.length === 0 && rule !== "post" && !behalten;
    // Alte Post: abgelaufene oder fristlose Aufgaben entstehen nicht mehr, und ohne offene Aufgabe ist sie nicht dringend
    const now = opts.now ?? new Date();
    // Für Handlungen aus der App: Bezug und Antwortadresse aus dem Gelesenen, sonst aus dem Text (ohne KI)
    const roh = (await c.query("SELECT text_content FROM documents WHERE id = $1", [docId])).rows[0]?.text_content as string | null;
    // Eine Frist nur, wenn sie im Schreiben steht; geschätzte Daten fallen weg, die Aufgabe bleibt ohne Datum
    const belegt = nurBelegteFristen(r.tasks, roh, opts.empfangen ?? now);
    // Kennenlernen: Post, die schon älter war, als Pearl sie bekam (erstes Einlesen eines Postfachs), ist vor allem Wissen.
    // Daraus wird nur eine Aufgabe, wenn eine Frist ab heute im Schreiben steht. Alles andere merkt Pearl still vor und fragt
    // in der Enthüllung einmal gebündelt nach, statt den Chat mit alten Posten zu füllen.
    const eingang = (await c.query("SELECT received_at, created_at, source FROM documents WHERE id = $1", [docId])).rows[0];
    const ausKennenlernen = !!opts.empfangen && !!eingang && eingang.source === "mail" && alterInTagen(new Date(eingang.received_at), new Date(eingang.created_at)) >= FRISCH_TAGE;
    const heute = berlinTag(now);
    const tasks = ausKennenlernen ? belegt.filter((t) => !t.due || t.due >= heute) : opts.empfangen ? nochRelevant(belegt, opts.empfangen, now) : belegt;
    const echteFrist = (t: { due: string | null }) => !!t.due && t.due >= heute;
    const alt = !!opts.empfangen && alterInTagen(opts.empfangen, now) >= ALT_TAGE;
    // Ältere Post ohne offene Aufgabe ist nicht mehr dringend, auch wenn sie damals so klang
    const offenNachher = ausKennenlernen ? tasks.filter(echteFrist) : tasks;
    const urgency = !!opts.empfangen && alterInTagen(opts.empfangen, now) >= FRISCH_TAGE && !offenNachher.length ? "gruen" : r.urgency;
    // Was Pearl bei alter Post nicht sicher einordnen kann, legt sie mit Grund in den Stapel zum Durchsehen, statt sich zu melden
    const pruefenGrund = ausKennenlernen ? null : pruefGrund({ urgency: r.urgency, tasks: belegt }, tasks, alt, werbung);
    const bezug = r.bezug || findeBezug(roh);
    const antwortAn = adressePruefen(r.antwortAn) ?? adressePruefen(findeAntwortAdresse(roh));
    await c.query(
      `UPDATE documents SET title = $2, summary = $3, urgency = $4, life_area_id = $5, sender_id = $6, status = 'verarbeitet',
              read_at = now(), read_error = NULL, embedding = NULL, embedding_modell = NULL, category = CASE WHEN $7 THEN 'newsletter' ELSE COALESCE(category, 'post') END,
              pruefen_grund = $8, bezug = $9, antwort_an = $10
        WHERE id = $1`,
      [docId, r.title, r.summary, urgency, areaId, senderId, werbung, pruefenGrund, bezug, antwortAn],
    );
    const added: { title: string; due: string | null }[] = [];
    // Aufgaben, die es offen schon gibt (Erinnerung, Mahnung): nicht neu anlegen, aber für die Mitteilung einordnen
    const zugehoerig: { title: string; due: string | null }[] = [];
    const merkmale = vorgangsMerkmale(bezug);
    for (const t of werbung ? [] : tasks) {
      const dup = await c.query("SELECT 1 FROM obligations WHERE source_document_id = $1 AND lower(title) = lower($2)", [docId, t.title]);
      if (dup.rowCount) continue;
      // Folgeschreiben zum selben Vorgang (gleiches Aktenzeichen, etwa Restforderung nach Teilzahlung): die bestehende Zahlungsaufgabe
      // bekommt Betrag, Frist und Quelle des neueren Schreibens, statt dass eine zweite daneben entsteht. Ist das bestehende Schreiben
      // neuer als dieses, ist dieses überholt und legt nichts an.
      if (t.kind === "zahlung" && merkmale.length) {
        const vorher = (await c.query(
          `SELECT o.id, o.title, o.status, o.amount_cents, to_char(o.due_at AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS due, o.source_document_id, d.bezug, d.received_at >= $2 AS neuer
             FROM obligations o JOIN documents d ON d.id = o.source_document_id
            WHERE o.kind = 'zahlung' AND o.status IN ('offen', 'vorgemerkt') AND o.source_document_id <> $1
            ORDER BY d.received_at DESC LIMIT 200`, [docId, eingang?.received_at ?? now])).rows
          .find((o) => vorgangsMerkmale(o.bezug as string | null).some((x) => merkmale.includes(x)));
        if (vorher?.neuer) continue;
        if (vorher) {
          const status = vorher.status === "vorgemerkt" && (!ausKennenlernen || echteFrist(t)) ? "offen" : vorher.status;
          await c.query(
            `UPDATE obligations SET title = $2, due_at = $3, amount_cents = $4, source_document_id = $5, source_excerpt = $6, zahlung = $7, status = $8, counterparty = COALESCE($9, counterparty) WHERE id = $1`,
            [vorher.id, t.title, t.due, t.amountCents, docId, t.excerpt || null,
              zahlungAus(t.zahlung ?? null, null, { empfaenger: r.sender?.name, zweck: bezug }), status, senderId]);
          await c.query("INSERT INTO action_log (user_id, action_kind, detail, result) VALUES ($1, 'aufgabe_fortgeschrieben', $2, 'ok')",
            [userId, { id: vorher.id, dokument: docId, vorher: { titel: vorher.title, faellig: vorher.due, betrag: vorher.amount_cents, dokument: vorher.source_document_id } }]);
          if (status === "offen") zugehoerig.push({ title: t.title, due: t.due });
          continue;
        }
      }
      // Dieselbe Sache vom selben Absender (Erinnerung, zweite Mail): nicht noch einmal anlegen, solange sie offen ist,
      // kurz nachdem sie erledigt wurde, oder wenn die Person sie als „brauche ich nicht“ weggelegt hat
      // Auch in anderen Worten: vom selben Absender großzügiger, von anderen nur bei offenen Aufgaben und strenger
      const kandidaten = (await c.query(
        `SELECT title, counterparty = $1 AS gleich, status = 'offen' AS offen, to_char(due_at AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS due FROM obligations
          WHERE (counterparty = $1 AND (status = 'offen' OR (status = 'verworfen' AND created_at > now() - interval '90 days') OR (status = 'erledigt' AND done_at > now() - interval '14 days')
                   OR ($2 AND status = 'vorgemerkt')))
             OR (status = 'offen' AND created_at > now() - interval '60 days')
          LIMIT 300`, [senderId, ausKennenlernen])).rows as { title: string; gleich: boolean | null; offen: boolean; due: string | null }[];
      const gleich = kandidaten.find((k) => gleicheAufgabe(k.title, t.title, !k.gleich));
      if (gleich) { if (gleich.offen) zugehoerig.push({ title: gleich.title, due: gleich.due }); continue; }
      await c.query(
        `INSERT INTO obligations (user_id, kind, title, due_at, amount_cents, counterparty, source_document_id, source_excerpt, life_area_id, zahlung, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [userId, t.kind, t.title, t.due, t.amountCents, senderId, docId, t.excerpt || null, areaId,
          t.kind === "zahlung" ? zahlungAus(t.zahlung ?? null, null, { empfaenger: r.sender?.name, zweck: bezug }) : null,
          ausKennenlernen && !echteFrist(t) ? "vorgemerkt" : "offen"],
      );
      if (!ausKennenlernen || echteFrist(t)) added.push({ title: t.title, due: t.due });
    }
    await c.query("INSERT INTO action_log (user_id, action_kind, detail, result) VALUES ($1, 'dokument_gelesen', $2, 'ok')",
      [userId, { id: docId, title: r.title, aufgaben: added.length }]);
    return { werbung, tasks: added, zugehoerig };
  });
}

/** Sorgt dafür, dass nie zwei Leseläufe gleichzeitig laufen. kick() startet einen Lauf, wenn gerade keiner läuft. */
export class Leser {
  static WIEDERHOLUNGEN = 4;
  static PAUSE_MS = 15_000;
  private running = false;
  private again = false;
  constructor(private pool: pg.Pool, private ai: AiProvider, private filesDir: string, private log: (m: string) => void = () => {}, private push?: PushSender) {}
  kick(): Promise<void> {
    if (this.running) { this.again = true; return Promise.resolve(); }
    this.running = true;
    return (async () => {
      try {
        // Weiterlesen, solange etwas gelesen wurde: sonst schafft ein Anstoß nur 10 je Person und der Rest wartet auf den nächsten Takt.
        // Grenzen (Tageslimit, Testphase, Budget) beenden die Schleife von selbst, weil dann nichts mehr gelesen wird.
        // Schlägt eine ganze Runde fehl (meist Drosselung der KI), kurz warten und weiter, statt bis zum nächsten Takt (5 Minuten)
        // liegen zu bleiben. Höchstens ein paar Mal hintereinander, dann übernimmt wieder der Takt.
        let pannen = 0;
        for (;;) {
          this.again = false;
          const r: ReadResult = await readPending(this.pool, this.ai, this.filesDir, { log: this.log, push: this.push });
          if (r.gelesen > 0) { pannen = 0; continue; }
          if ((r.voruebergehend ?? 0) > 0 && ++pannen <= Leser.WIEDERHOLUNGEN) { await new Promise((ok) => setTimeout(ok, Leser.PAUSE_MS * pannen)); continue; }
          if (!this.again) break;
        }
      } catch (err) {
        this.log(`Leselauf: ${(err as Error).message}`);
      } finally {
        this.running = false;
      }
    })();
  }
}
