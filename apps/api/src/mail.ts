import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type pg from "pg";
import { abSql, FREISCHALTUNG } from "./plan.js";
import { asUser } from "./db.js";
import { encryptFile, decryptFile } from "./security.js";
import { domainSchluessel } from "./durchsehen.js";
import { antwortenZuordnen, type Eingang } from "./senden.js";

export interface MailCredentials {
  host: string;
  port: number;
  username: string;
  password: string;
}

export interface FetchedMail {
  uid: number;
  messageId: string;
  from: string | null;
  subject: string | null;
  date: Date;
  text: string;
  /** Ausgewählte Kopfzeilen in Kleinbuchstaben, z. B. list-unsubscribe, list-id, precedence, auto-submitted */
  headers?: Record<string, string>;
}

export interface MailFetcher {
  /** Prüft Zugangsdaten, ohne etwas zu lesen. */
  verify(creds: MailCredentials): Promise<void>;
  /** Holt neue Mails aus dem Posteingang. Beim ersten Mal nur die letzten `firstSyncDays` Tage. */
  fetchNew(creds: MailCredentials, state: { uidValidity: number | null; lastUid: number }, opts: { firstSyncDays: number; max: number }):
    Promise<{ uidValidity: number; mails: FetchedMail[] }>;
}

const KEEP_HEADERS = ["in-reply-to", "references", "list-unsubscribe", "list-id", "precedence", "auto-submitted", "x-campaign", "x-mailchimp-campaign", "feedback-id", "x-csa-complaints"];

export interface MailVerdict {
  category: "post" | "newsletter";
  senderAddress: string | null;
  unsubscribeUrl: string | null;
}

/**
 * Sortiert eine Mail ohne KI, nur nach Kopfzeilen und Absender.
 * Newsletter: Verteiler-Kopfzeilen (List-Unsubscribe, List-Id, Precedence bulk/list) oder Kampagnen-Kennungen.
 * Rechnungen und Bescheide verschicken Firmen manchmal auch über Verteiler, deshalb gewinnen klare Signale im Betreff.
 */
export function classifyMail(m: Pick<FetchedMail, "from" | "subject" | "headers">): MailVerdict {
  const h = m.headers ?? {};
  const senderAddress = /<([^>]+)>/.exec(m.from ?? "")?.[1]?.toLowerCase() ?? (/\S+@\S+/.exec(m.from ?? "")?.[0]?.toLowerCase() ?? null);
  const unsub = h["list-unsubscribe"] ?? "";
  const unsubscribeUrl = /<(https:\/\/[^>\s]+)>/i.exec(unsub)?.[1] ?? null;
  const bulk = !!unsub || !!h["list-id"] || /^(bulk|list|junk)$/i.test((h["precedence"] ?? "").trim())
    || !!h["x-campaign"] || !!h["x-mailchimp-campaign"] || !!h["x-csa-complaints"];
  const important = /rechnung|mahnung|zahlungserinnerung|bescheid|frist|kündigung|vertrag|beitrag|steuer|termin|bestätigung|lastschrift|kontoauszug|invoice|payment/i.test(m.subject ?? "");
  return { category: bulk && !important ? "newsletter" : "post", senderAddress, unsubscribeUrl };
}

export const ICLOUD = { host: "imap.mail.me.com", port: 993 };
const MAX_TEXT = 100_000;

/** Echter IMAP-Zugriff. Öffnet den Posteingang nur lesend, markiert nichts als gelesen. */
export class ImapFetcher implements MailFetcher {
  private client(creds: MailCredentials) {
    return new ImapFlow({
      host: creds.host, port: creds.port, secure: true,
      auth: { user: creds.username, pass: creds.password },
      logger: false, socketTimeout: 60_000,
    });
  }

  async verify(creds: MailCredentials): Promise<void> {
    const c = this.client(creds);
    await c.connect();
    await c.logout();
  }

  async fetchNew(creds: MailCredentials, state: { uidValidity: number | null; lastUid: number }, opts: { firstSyncDays: number; max: number }) {
    const c = this.client(creds);
    await c.connect();
    const mails: FetchedMail[] = [];
    let uidValidity = 0;
    try {
      const mailbox = await c.mailboxOpen("INBOX", { readOnly: true });
      uidValidity = Number(mailbox.uidValidity);
      const fresh = state.uidValidity === null || state.uidValidity !== uidValidity;
      let uids: number[];
      if (fresh) {
        const since = new Date(Date.now() - opts.firstSyncDays * 86_400_000);
        uids = ((await c.search({ since }, { uid: true })) || []) as number[];
      } else {
        uids = ((await c.search({ uid: `${state.lastUid + 1}:*` }, { uid: true })) || []) as number[];
        uids = uids.filter((u) => u > state.lastUid);
      }
      uids.sort((a, b) => a - b);
      const batch = uids.slice(0, opts.max);
      if (batch.length > 0) {
        for await (const msg of c.fetch(batch.join(","), { uid: true, source: true, envelope: true }, { uid: true })) {
          if (!msg.source) continue;
          const parsed = await simpleParser(msg.source);
          const text = (parsed.text ?? (typeof parsed.html === "string" ? parsed.html.replace(/<[^>]+>/g, " ") : "")).trim();
          mails.push({
            uid: Number(msg.uid),
            messageId: parsed.messageId ?? `uid-${uidValidity}-${msg.uid}`,
            from: parsed.from?.text ?? null,
            subject: parsed.subject ?? null,
            date: parsed.date ?? new Date(),
            text: text.slice(0, MAX_TEXT),
            headers: Object.fromEntries(
              parsed.headerLines
                .filter((l) => KEEP_HEADERS.includes(l.key))
                .map((l) => [l.key, l.line.slice(l.line.indexOf(":") + 1).replace(/\s+/g, " ").trim()]),
            ),
          });
        }
      }
    } finally {
      await c.logout().catch(() => {});
    }
    mails.sort((a, b) => a.uid - b.uid);
    return { uidValidity, mails };
  }
}

export function sealSecret(password: string, userId: string): Buffer {
  return encryptFile(Buffer.from(password, "utf8"), userId);
}
function openSecret(blob: Buffer, userId: string): string {
  return decryptFile(blob, userId).toString("utf8");
}

/** Holt neue Mails eines Postfachs und legt sie als Dokumente in den Eingang. Gibt die Zahl neuer Mails zurück. */
export async function syncAccount(pool: pg.Pool, userId: string, accountId: string, fetcher: MailFetcher): Promise<number> {
  const acc = await asUser(pool, userId, async (c) => (await c.query("SELECT * FROM mail_accounts WHERE id = $1", [accountId])).rows[0]);
  if (!acc) throw new Error("Postfach nicht gefunden");
  const creds = { host: acc.host, port: acc.port, username: acc.username, password: openSecret(acc.secret_enc, userId) };
  try {
    const { uidValidity, mails } = await fetcher.fetchNew(
      creds,
      { uidValidity: acc.uid_validity === null ? null : Number(acc.uid_validity), lastUid: Number(acc.last_uid) },
      { firstSyncDays: 30, max: 200 },
    );
    const reset = acc.uid_validity === null || Number(acc.uid_validity) !== uidValidity;
    let added = 0;
    await asUser(pool, userId, async (c) => {
      let lastUid = reset ? 0 : Number(acc.last_uid);
      const rules = new Map<string, string>(
        (await c.query("SELECT sender_address, verdict FROM sender_rules")).rows.map((r) => [r.sender_address, r.verdict]),
      );
      // Post, die eine Antwort auf etwas sein kann, das Pearl gesendet hat
      const eingang: (Eingang & { documentId: string })[] = [];
      for (const m of mails) {
        const title = (m.subject?.trim() || "(ohne Betreff)").slice(0, 300);
        const v = classifyMail(m);
        // Regel für die Adresse selbst, sonst für ihre Domain (aus dem Wischen gelernt oder von dir gesetzt)
        const dom = domainSchluessel(v.senderAddress);
        const category = (v.senderAddress && (rules.get(v.senderAddress) ?? (dom ? rules.get(dom) : undefined))) || v.category;
        const isNews = category === "newsletter";
        const r = await c.query(
          `INSERT INTO documents (user_id, source, source_ref, title, text_content, received_at, status, mime_type, size_bytes, original_name,
                                  category, sender_address, unsubscribe_url, summary)
           VALUES ($1, 'mail', $2, $3, $4, $5, $6, 'text/plain', $7, $8, $9, $10, $11, $12)
           ON CONFLICT (user_id, source_ref) WHERE source = 'mail' DO NOTHING RETURNING id`,
          [userId, m.messageId, title, m.from ? `Von: ${m.from}\n\n${m.text}` : m.text, m.date,
            isNews ? "verarbeitet" : "wartet_auf_ki", Buffer.byteLength(m.text), m.from, category, v.senderAddress, v.unsubscribeUrl, isNews ? "Newsletter oder Werbung, automatisch aussortiert." : null],
        );
        added += r.rowCount ?? 0;
        if (r.rows[0] && !isNews) eingang.push({ documentId: r.rows[0].id, from: m.from, subject: m.subject, date: m.date, headers: m.headers });
        lastUid = Math.max(lastUid, m.uid);
      }
      if (eingang.length) {
        const beantwortet = await antwortenZuordnen(c, eingang);
        if (beantwortet.length) await c.query("INSERT INTO action_log (user_id, action_kind, detail, result) VALUES ($1, 'antwort_erkannt', $2, 'ok')", [userId, { title: `Antwort auf ${beantwortet.length === 1 ? "eine Nachricht" : `${beantwortet.length} Nachrichten`}, die Pearl gesendet hat`, ids: beantwortet.map((b) => b.id) }]);
      }
      await c.query(
        "UPDATE mail_accounts SET uid_validity = $2, last_uid = $3, last_sync_at = now(), last_error = NULL WHERE id = $1",
        [accountId, uidValidity, lastUid],
      );
      if (added > 0) {
        await c.query("INSERT INTO action_log (user_id, action_kind, detail, result) VALUES ($1, 'mails_abgeholt', $2, 'ok')", [userId, { title: `${added} neue Mail${added === 1 ? "" : "s"} aus ${acc.email}`, count: added }]);
      }
    });
    return added;
  } catch (err) {
    const msg = (err as Error).message?.slice(0, 300) ?? "Unbekannter Fehler";
    await asUser(pool, userId, (c) => c.query("UPDATE mail_accounts SET last_error = $2, last_sync_at = now() WHERE id = $1", [accountId, msg]));
    throw err;
  }
}

/** Synchronisiert alle Postfächer aller Nutzer. Läuft als Eigentümerrolle, schreibt aber pro Nutzer mit dessen Rechten. */
export async function syncAll(pool: pg.Pool, fetcher: MailFetcher, log: (m: string) => void = () => {}): Promise<void> {
  // Postfach gibt es mit Pearl: Nach einem Wechsel zu Free ruht der Abruf, die Verbindung bleibt.
  const accounts = (await pool.query(`SELECT m.id, m.user_id FROM mail_accounts m JOIN users u ON u.id = m.user_id WHERE ${abSql(FREISCHALTUNG.postfach.ab, "u")}`)).rows;
  for (const a of accounts) {
    try {
      const n = await syncAccount(pool, a.user_id, a.id, fetcher);
      if (n) log(`Postfach ${a.id}: ${n} neue Mails`);
    } catch (err) {
      log(`Postfach ${a.id}: ${(err as Error).message}`);
    }
  }
}
