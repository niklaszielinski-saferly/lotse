/**
 * Pearl sendet selbst und hält nach.
 *
 * Die Person gibt genau eine Nachricht frei (Empfänger, Betreff und Text sieht sie vollständig), Pearl schickt sie aus
 * dem verbundenen Postfach ab und behält den Vorgang im Blick: Kommt eine Antwort, wird sie der Sendung zugeordnet.
 * Kommt keine, fragt Pearl nach ein bis zwei Wochen, ob sie einmal freundlich nachfassen soll. Auch das Nachfassen
 * geht erst nach einem eigenen Ja raus, und nur einmal.
 *
 * Grenzen: nur mit Schalter am Konto (users.selbst_senden), nur Mail (kein Brief, keine Unterschrift),
 * kein Text mit offenen [Lücken], keine no-reply-Adressen, höchstens SENDEN_PRO_TAG am Tag. Geld bewegt Pearl nie.
 * Alles hier außer dem SMTP-Versand ist ohne KI und ohne Netz testbar.
 */
import crypto from "node:crypto";
import type pg from "pg";
import { adressePruefen, datumDe } from "./handeln.js";

export const SENDEN_PRO_TAG = 10;
/** Höchstens so lange nach dem Senden gilt eine Mail derselben Adresse noch als Antwort. */
const ANTWORT_FENSTER_TAGE = 60;

export interface PostfachZugang { host: string; port: number; username: string; password: string }
export interface Ausgang {
  von: string;
  an: string;
  betreff: string;
  text: string;
  messageId: string;
  inReplyTo?: string | null;
  references?: string | null;
}
/** Versand aus dem Postfach der Person. Im Betrieb SMTP, in Tests eine Attrappe. */
export interface PostfachSender {
  senden(zugang: PostfachZugang, mail: Ausgang): Promise<void>;
}

// ---------- Postausgang zum Posteingang ----------

/** SMTP-Server passend zum IMAP-Server des Postfachs. Gleiche Zugangsdaten (bei iCloud das App-Passwort). */
export function smtpFuer(imapHost: string): { host: string; port: number } {
  const h = imapHost.toLowerCase().trim();
  const bekannt: Record<string, string> = {
    "imap.mail.me.com": "smtp.mail.me.com",
    "imap.gmail.com": "smtp.gmail.com",
    "imap.gmx.net": "mail.gmx.net",
    "imap.web.de": "smtp.web.de",
    "outlook.office365.com": "smtp.office365.com",
    "imap-mail.outlook.com": "smtp-mail.outlook.com",
    "imap.mail.yahoo.com": "smtp.mail.yahoo.com",
    "secureimap.t-online.de": "securesmtp.t-online.de",
    "imap.ionos.de": "smtp.ionos.de",
    "imap.posteo.de": "posteo.de",
    "imap.mailbox.org": "smtp.mailbox.org",
  };
  return { host: bekannt[h] ?? h.replace(/^imap\./, "smtp."), port: 587 };
}

/** Eindeutige Message-ID mit der Domain des Absenders, damit Antworten über In-Reply-To zurückfinden. */
export function neueMessageId(absender: string): string {
  const domain = absender.split("@")[1]?.replace(/[^a-z0-9.-]/gi, "") || "pearl.local";
  return `<pearl-${crypto.randomUUID()}@${domain}>`;
}

export const pruefsumme = (text: string) => crypto.createHash("sha256").update(text, "utf8").digest("hex");

// ---------- Was rausgehen darf ----------

/** Offene Stellen aus Vorlagen wie [Datum] oder [dein Name]. Solange eine drinsteht, geht nichts raus. */
export function luecken(text: string): string[] {
  return [...new Set((text.match(/\[[^\]\n]{1,60}\]/g) ?? []))];
}

/** Prüft eine Nachricht vor dem Senden. Gibt den ersten Grund zurück, warum sie nicht rausgehen kann, sonst null. */
export function pruefeAusgang(m: { an: string | null | undefined; betreff: string | null | undefined; text: string | null | undefined }): string | null {
  const an = adressePruefen(m.an);
  if (!an) return "Die Empfängeradresse sieht nicht richtig aus oder nimmt keine Antworten an.";
  const betreff = (m.betreff ?? "").trim();
  if (!betreff) return "Es fehlt noch ein Betreff.";
  if (/[\r\n]/.test(betreff) || betreff.length > 300) return "Der Betreff sieht nicht richtig aus.";
  const text = (m.text ?? "").trim();
  if (text.length < 20) return "Der Text ist noch zu kurz.";
  if (text.length > 20000) return "Der Text ist zu lang.";
  const offen = luecken(`${betreff}\n${text}`);
  if (offen.length) return `Im Text steht noch ${offen.length === 1 ? `eine offene Stelle: ${offen[0]}` : `${offen.length} offene Stellen, z. B. ${offen[0]}`}. Füll sie aus, dann sende ich.`;
  return null;
}

// ---------- Nachhalten ----------

/** Wann Pearl fragt, ob sie nachfassen soll: Kündigungen brauchen länger für die Bestätigung. Nie nach einer neuen Frist. */
export function nachfassenAm(gesendet: Date, art: string, frist?: string | null): string {
  const tage = art === "kuendigung" ? 14 : 7;
  const d = new Date(gesendet.getTime() + tage * 86_400_000);
  let tag = d.toISOString().slice(0, 10);
  // Mit einer erbetenen Frist (z. B. Stundung bis zum 15.) nicht erst danach nachfragen: zwei Tage vorher reicht
  if (frist && /^\d{4}-\d{2}-\d{2}$/.test(frist)) {
    const vorher = new Date(Date.parse(`${frist}T12:00:00Z`) - 2 * 86_400_000).toISOString().slice(0, 10);
    const morgen = new Date(gesendet.getTime() + 86_400_000).toISOString().slice(0, 10);
    if (vorher < tag) tag = vorher < morgen ? morgen : vorher;
  }
  return tag;
}

const adresseAus = (from: string | null | undefined) =>
  (/<([^>]+)>/.exec(from ?? "")?.[1] ?? /[^\s<>"]+@[^\s<>"]+/.exec(from ?? "")?.[0] ?? "").toLowerCase() || null;
const kern = (betreff: string | null | undefined) =>
  (betreff ?? "").toLowerCase().replace(/^(\s*(re|aw|antw|wg|fwd?|sv)\s*(\[\d+\])?\s*:\s*)+/i, "").replace(/\s+/g, " ").trim();

export interface OffeneSendung { id: string; an: string; betreff: string; message_id: string | null; nachfass_message_id?: string | null; gesendet_at: Date | string }
export interface Eingang { from: string | null; subject: string | null; date: Date; headers?: Record<string, string> }

/**
 * Ist diese Mail die Antwort auf eine von Pearl gesendete? Zuerst über die Kopfzeilen (In-Reply-To, References),
 * sonst über Absender und Betreff. Gleiche Adresse nach dem Senden reicht, gleiche Domain nur mit passendem Betreff.
 */
export function antwortAuf<S extends OffeneSendung>(mail: Eingang, offen: S[]): S | null {
  const h = mail.headers ?? {};
  const ids = `${h["in-reply-to"] ?? ""} ${h["references"] ?? ""}`;
  for (const s of offen) {
    if ((s.message_id && ids.includes(s.message_id)) || (s.nachfass_message_id && ids.includes(s.nachfass_message_id))) return s;
  }
  const von = adresseAus(mail.from);
  if (!von) return null;
  const domain = von.split("@")[1];
  const passend = offen.filter((s) => {
    const seit = new Date(s.gesendet_at).getTime();
    return mail.date.getTime() > seit && mail.date.getTime() - seit < ANTWORT_FENSTER_TAGE * 86_400_000;
  });
  const gleich = passend.filter((s) => s.an.toLowerCase() === von);
  if (gleich.length === 1) return gleich[0];
  const k = kern(mail.subject);
  const mitBetreff = (l: S[]) => l.find((s) => { const b = kern(s.betreff); return b.length >= 6 && (k.includes(b) || b.includes(k) && k.length >= 6); }) ?? null;
  if (gleich.length > 1) return mitBetreff(gleich) ?? gleich.sort((a, b) => new Date(b.gesendet_at).getTime() - new Date(a.gesendet_at).getTime())[0];
  const freemail = /^(gmail|googlemail|icloud|me|mac|gmx|web|outlook|hotmail|live|yahoo|t-online|posteo|mailbox|freenet|aol|proton|protonmail)\./;
  if (!domain || freemail.test(domain)) return null;
  return mitBetreff(passend.filter((s) => s.an.toLowerCase().split("@")[1] === domain));
}

/** Text fürs einmalige Nachfassen, ohne KI. Kurz, freundlich, mit Bezug auf die erste Mail. */
export function nachfassText(o: { betreff: string; gesendetAm: Date | string; name?: string | null }): { betreff: string; text: string } {
  const am = datumDe(new Date(o.gesendetAm).toISOString());
  const b = kern(o.betreff) ? o.betreff.replace(/^(\s*(re|aw|wg)\s*:\s*)+/i, "") : o.betreff;
  return {
    betreff: `Nachfrage: ${b}`.slice(0, 300),
    text: ["Sehr geehrte Damen und Herren,", "",
      `am ${am} habe ich Ihnen zu „${b}“ geschrieben (meine Nachricht steht unten). Bisher habe ich dazu noch keine Antwort erhalten.`, "",
      "Ich wäre Ihnen dankbar, wenn Sie mir kurz den Stand mitteilen könnten.", "",
      "Mit freundlichen Grüßen", o.name?.trim() || "[dein Name]"].join("\n"),
  };
}

// ---------- Was Pearl im Gespräch und in der Akte sagt ----------

export interface SendungStand {
  id: string; status: string; art: string; an: string; betreff: string; gegenueber: string | null;
  gesendet_at: Date | string | null; nachfassen_am: Date | string | null; nachgefasst_at: Date | string | null;
  antwort_at: Date | string | null; antwort_document_id: string | null; obligation_id: string | null; fehler: string | null;
  frist?: Date | string | null;
}

const tagIso = (d: Date | string | null | undefined) => d ? (typeof d === "string" ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`) : null;
const wer = (s: SendungStand) => s.gegenueber?.trim() || s.an;
const WAS: Record<string, string> = {
  raten: "die Bitte um Raten", stundung: "die Bitte um Stundung", zahlfrist: "die Bitte um mehr Zeit", mehr_zeit: "die Bitte um mehr Zeit",
  kuendigung: "die Kündigung", termin_verschieben: "die Bitte um einen neuen Termin", termin_zusagen: "deine Zusage", termin_absagen: "deine Absage", antwort: "deine Antwort", nachfassen: "die Nachfrage",
};
export const wasGesendet = (art: string) => WAS[art] ?? "deine Nachricht";

/** Wo der Vorgang steht, in einem Satz, für die Akte. */
export function standSatz(s: SendungStand, heute = new Date()): string {
  const am = s.gesendet_at ? datumDe(new Date(s.gesendet_at).toISOString()) : null;
  switch (s.status) {
    case "sendet": return "Wird gerade gesendet.";
    case "fehler": return `Nicht gesendet: ${s.fehler ?? "der Versand hat nicht geklappt"}. Du kannst es nochmal versuchen.`;
    case "beantwortet": return `Gesendet am ${am}. Die Antwort ist am ${datumDe(new Date(s.antwort_at!).toISOString())} gekommen.`;
    case "erledigt": return `Gesendet am ${am}. Erledigt.`;
    default: {
      const nf = s.nachgefasst_at ? ` Am ${datumDe(new Date(s.nachgefasst_at).toISOString())} einmal nachgefasst.` : "";
      const fallig = !s.nachgefasst_at && s.nachfassen_am && tagIso(s.nachfassen_am)! <= tagIso(heute)!;
      return `Gesendet am ${am} an ${s.an}. Ich warte auf Antwort.${nf}${fallig ? " Bisher kam nichts." : ""}`;
    }
  }
}

export type Meldung =
  | { art: "antwort"; sendung: SendungStand; satz: string }
  | { art: "nachfassen"; sendung: SendungStand; satz: string }
  | { art: "frist"; sendung: SendungStand; satz: string }
  | { art: "wartet"; anzahl: number; satz: string };

/**
 * Was Pearl im Gespräch zum Nachhalten sagt, wichtigstes zuerst: Antworten, die da sind, dann fälliges Nachfassen,
 * dann eine Frist, die ohne Antwort näher rückt, zuletzt ein Satz, worauf sie noch wartet. Höchstens drei Meldungen.
 */
export function meldungen(liste: SendungStand[], heute = new Date()): Meldung[] {
  const out: Meldung[] = [];
  const h = tagIso(heute)!;
  for (const s of liste.filter((x) => x.status === "beantwortet")) {
    out.push({ art: "antwort", sendung: s, satz: s.art === "antwort" ? `${wer(s)} hat dir zurückgeschrieben.` : `${wer(s)} hat auf ${wasGesendet(s.art)} geantwortet.` });
  }
  const wartend = liste.filter((x) => x.status === "gesendet");
  for (const s of wartend) {
    if (!s.nachgefasst_at && s.nachfassen_am && tagIso(s.nachfassen_am)! <= h) {
      const tage = s.gesendet_at ? Math.max(1, Math.round((heute.getTime() - new Date(s.gesendet_at).getTime()) / 86_400_000)) : null;
      out.push({ art: "nachfassen", sendung: s, satz: `Auf ${wasGesendet(s.art)} an ${wer(s)} kam ${tage ? `seit ${tage} Tagen` : "bisher"} keine Antwort. Soll ich einmal freundlich nachfragen?` });
    } else if (s.frist) {
      const f = tagIso(s.frist)!;
      const bis = Math.round((Date.parse(`${f}T12:00:00Z`) - Date.parse(`${h}T12:00:00Z`)) / 86_400_000);
      if (bis >= 0 && bis <= 3) out.push({ art: "frist", sendung: s, satz: `Von ${wer(s)} kam noch keine Antwort, und die Frist ist ${bis === 0 ? "heute" : bis === 1 ? "morgen" : `in ${bis} Tagen`}.` });
    }
  }
  const rest = wartend.filter((s) => !out.some((m) => "sendung" in m && m.sendung.id === s.id));
  const wichtig = out.slice(0, 3);
  if (rest.length && wichtig.length < 3) {
    wichtig.push({ art: "wartet", anzahl: rest.length, satz: rest.length === 1
      ? `${wasGesendet(rest[0].art).replace(/^./, (c) => c.toUpperCase())} an ${wer(rest[0])} ist raus, ich warte auf Antwort.`
      : `${rest.length} Nachrichten sind raus, ich warte auf die Antworten und sage dir Bescheid.` });
  }
  return wichtig;
}

// ---------- Datenbank ----------

/**
 * Ordnet neu abgeholte Mails offenen Sendungen zu. Läuft im Abruf des Postfachs mit den Rechten der Person.
 * Gibt die beantworteten Sendungen zurück (für eine Mitteilung).
 */
export async function antwortenZuordnen(c: pg.PoolClient, neu: (Eingang & { documentId: string })[]): Promise<{ id: string; an: string }[]> {
  if (!neu.length) return [];
  const offen = (await c.query(
    `SELECT id, an, betreff, message_id, nachfass_message_id, gesendet_at FROM sendungen
      WHERE status = 'gesendet' AND gesendet_at > now() - make_interval(days => $1)`, [ANTWORT_FENSTER_TAGE])).rows as OffeneSendung[];
  const treffer: { id: string; an: string }[] = [];
  for (const m of neu) {
    const s = antwortAuf(m, offen.filter((x) => !treffer.some((t) => t.id === x.id)));
    if (!s) continue;
    await c.query("UPDATE sendungen SET status = 'beantwortet', antwort_document_id = $2, antwort_at = $3 WHERE id = $1 AND status = 'gesendet'", [s.id, m.documentId, m.date]);
    treffer.push({ id: s.id, an: s.an });
  }
  return treffer;
}

// ---------- SMTP ----------

/**
 * Echter Versand per SMTP (STARTTLS auf 587) mit den Zugangsdaten des Postfachs. Danach legt Pearl eine Kopie
 * im Ordner „Gesendet“ ab, damit die Mail auch in der eigenen Mail-App auftaucht (bei Gmail macht das der Server selbst).
 */
export class SmtpSender implements PostfachSender {
  async senden(z: PostfachZugang, m: Ausgang): Promise<void> {
    const nodemailer = (await import("nodemailer")).default;
    const MailComposer = (await import("nodemailer/lib/mail-composer/index.js")).default;
    const smtp = smtpFuer(z.host);
    const nachricht = {
      from: m.von, to: m.an, subject: m.betreff, text: m.text, messageId: m.messageId,
      ...(m.inReplyTo ? { inReplyTo: m.inReplyTo, references: m.references ?? m.inReplyTo } : {}),
      headers: { "X-Mailer": "Pearl" },
    };
    const roh = await new MailComposer(nachricht).compile().build();
    const t = nodemailer.createTransport({ host: smtp.host, port: smtp.port, secure: false, requireTLS: true, auth: { user: z.username, pass: z.password }, connectionTimeout: 20_000, socketTimeout: 30_000 });
    await t.sendMail({ envelope: { from: m.von, to: [m.an] }, raw: roh });
    if (/gmail\.com$/.test(smtp.host)) return;
    try {
      const { ImapFlow } = await import("imapflow");
      const c = new ImapFlow({ host: z.host, port: z.port, secure: true, auth: { user: z.username, pass: z.password }, logger: false, socketTimeout: 30_000 });
      await c.connect();
      try {
        const boxen = await c.list();
        const gesendet = boxen.find((b) => b.specialUse === "\\Sent") ?? boxen.find((b) => /^(sent|gesendet|sent messages|gesendete objekte)$/i.test(b.name));
        if (gesendet) await c.append(gesendet.path, roh, ["\\Seen"]);
      } finally { await c.logout().catch(() => {}); }
    } catch { /* Kopie in „Gesendet“ ist nur Komfort; die Mail ist raus */ }
  }
}
