import webpush from "web-push";
import type pg from "pg";
import { asUser } from "./db.js";
import { encryptFile, decryptFile } from "./security.js";
import { urgencyFor, dueLabel } from "./ampel.js";

export interface Vapid { publicKey: string; privateKey: string; subject: string }
export interface PushTarget { endpoint: string; keys: { p256dh: string; auth: string } }
export interface PushMessage { title: string; body: string; url?: string; tag?: string }

/** Versand austauschbar, damit Tests keine echten Push-Dienste brauchen. */
export interface PushSender {
  send(target: PushTarget, message: PushMessage, vapid: Vapid): Promise<{ statusCode: number }>;
}

export class WebPushSender implements PushSender {
  async send(target: PushTarget, message: PushMessage, vapid: Vapid) {
    try {
      const r = await webpush.sendNotification(target, JSON.stringify(message), {
        vapidDetails: vapid, TTL: 12 * 3600, urgency: "normal", timeout: 15_000,
      });
      return { statusCode: r.statusCode };
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status) return { statusCode: status };
      throw err;
    }
  }
}

/** Nur echte Push-Dienste der Browser-Hersteller, damit niemand den Server beliebige Adressen aufrufen lässt. */
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /^web\.push\.apple\.com$/];
export function isAllowedEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

const VAPID_AAD = "app:vapid";

/** VAPID-Schlüssel der Instanz: einmal erzeugt, privat nur verschlüsselt in der Datenbank. */
export async function getVapid(pool: pg.Pool): Promise<Vapid> {
  const subject = process.env.PUBLIC_BASE_URL?.startsWith("https://") ? process.env.PUBLIC_BASE_URL : "mailto:lotse@example.invalid";
  const row = (await pool.query("SELECT value, secret_enc FROM app_settings WHERE key = 'vapid'")).rows[0];
  if (row) return { publicKey: row.value, privateKey: decryptFile(row.secret_enc, VAPID_AAD).toString("utf8"), subject };
  const keys = webpush.generateVAPIDKeys();
  await pool.query(
    "INSERT INTO app_settings (key, value, secret_enc) VALUES ('vapid', $1, $2) ON CONFLICT (key) DO NOTHING",
    [keys.publicKey, encryptFile(Buffer.from(keys.privateKey), VAPID_AAD)],
  );
  return getVapid(pool); // bei gleichzeitigem Start gewinnt genau ein Schlüssel
}

/** Schickt eine Mitteilung an alle Geräte eines Nutzers. Abgelaufene Geräte werden entfernt. */
export async function sendToUser(pool: pg.Pool, userId: string, message: PushMessage, sender: PushSender): Promise<number> {
  const vapid = await getVapid(pool);
  const subs = await asUser(pool, userId, async (c) => (await c.query("SELECT id, endpoint, p256dh, auth FROM push_subscriptions")).rows);
  let ok = 0;
  for (const s of subs) {
    if (!isAllowedEndpoint(s.endpoint)) continue;
    try {
      const r = await sender.send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message, vapid);
      if (r.statusCode === 404 || r.statusCode === 410) {
        await asUser(pool, userId, (c) => c.query("DELETE FROM push_subscriptions WHERE id = $1", [s.id]));
      } else if (r.statusCode < 300) {
        ok++;
        await asUser(pool, userId, (c) => c.query("UPDATE push_subscriptions SET last_ok_at = now() WHERE id = $1", [s.id]));
      }
    } catch {
      // Netzwerkfehler: beim nächsten Mal wieder versuchen
    }
  }
  return ok;
}

const TZ = "Europe/Berlin";
export function berlin(now: Date): { day: string; hour: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/** Text der Morgen-Mitteilung, oder null, wenn nichts Wichtiges ansteht. Ruhige Tage bleiben ruhig. */
export function morningMessage(items: { title: string; dueAt: Date | null }[], newMails: number, now = new Date(), opts: { ruhig?: boolean } = {}): PushMessage | null {
  const rot = items.filter((i) => urgencyFor(i.dueAt, now) === "rot").sort((a, b) => +a.dueAt! - +b.dueAt!);
  // Ruhemodus: nur melden, wenn wirklich etwas brennt
  if (opts.ruhig) { items = rot; newMails = 0; }
  const gelb = items.filter((i) => urgencyFor(i.dueAt, now) === "gelb");
  if (!rot.length && !gelb.length && !newMails) return null;
  const parts: string[] = [];
  if (rot.length) parts.push(`${rot[0].title} (${dueLabel(rot[0].dueAt, now)})${rot.length > 1 ? ` und ${rot.length - 1} weitere wichtige Sache${rot.length > 2 ? "n" : ""}` : ""}.`);
  if (gelb.length) parts.push(`${gelb.length} Frist${gelb.length > 1 ? "en" : ""} diese Woche.`);
  if (newMails) parts.push(`${newMails} neue Post${newMails > 1 ? "stücke" : ""} im Eingang.`);
  return { title: rot.length ? "Heute wichtig" : "Guten Morgen", body: parts.join(" "), url: "/#jetzt", tag: "morgen" };
}

/** Ab 8 Uhr (Berlin) einmal täglich die Morgen-Mitteilung an alle, die Push eingeschaltet haben. */
export async function morningRun(pool: pg.Pool, sender: PushSender, now = new Date(), log: (m: string) => void = () => {}): Promise<number> {
  const { day, hour } = berlin(now);
  if (hour < 8) return 0;
  const users = (await pool.query(
    `SELECT DISTINCT u.id, u.last_push_on, (u.preferences->>'ruhemodus') = 'true' AS ruhig FROM users u JOIN push_subscriptions p ON p.user_id = u.id
      WHERE u.push_morning AND (u.last_push_on IS NULL OR u.last_push_on < $1::date)`, [day],
  )).rows;
  let sent = 0;
  for (const u of users) {
    // Erst markieren, dann senden: lieber eine Mitteilung verpassen als doppelt schicken
    const claimed = await pool.query("UPDATE users SET last_push_on = $2::date WHERE id = $1 AND (last_push_on IS NULL OR last_push_on < $2::date)", [u.id, day]);
    if (!claimed.rowCount) continue;
    const { items, newMails } = await asUser(pool, u.id, async (c) => ({
      items: (await c.query(`SELECT title, due_at FROM obligations o WHERE status = 'offen' AND due_at IS NOT NULL AND NOT (o.source_document_id IS NOT NULL AND o.created_at > o.due_at + interval '1 day')`)).rows
        .map((r) => ({ title: r.title as string, dueAt: new Date(r.due_at) })),
      newMails: (await c.query(
        `SELECT count(*)::int AS n FROM documents WHERE category IS DISTINCT FROM 'newsletter' AND created_at > COALESCE($1::date::timestamptz, now() - interval '1 day')
          AND received_at >= now() - interval '3 days'`,
        [u.last_push_on],
      )).rows[0].n as number,
    }));
    const msg = morningMessage(items, newMails, now, { ruhig: u.ruhig });
    if (!msg) continue;
    if (await sendToUser(pool, u.id, msg, sender)) {
      sent++;
      // Was die Morgen-Mitteilung schon als „morgen fällig“ genannt hat, erinnert der Abend nicht noch einmal
      const morgen = berlin(new Date(now.getTime() + 86_400_000)).day;
      const genannt = items.filter((i) => berlin(i.dueAt).day === morgen && msg.body.includes(i.title)).map((i) => i.title);
      if (genannt.length) await asUser(pool, u.id, (c) => c.query(
        `UPDATE obligations SET reminded_at = now() WHERE status = 'offen' AND reminded_at IS NULL AND title = ANY($1::text[])
           AND (due_at AT TIME ZONE 'Europe/Berlin')::date = $2::date`, [genannt, morgen])).catch(() => {});
    }
  }
  if (sent) log(`Morgen-Mitteilung an ${sent} Nutzer`);
  return sent;
}


/** Ruhig = Ruhemodus an oder beim Einrichten „viel Ruhe“ gewählt. */
const RUHIG_SQL = "((u.preferences->>'ruhemodus') = 'true' OR (u.preferences->>'meldungen') = 'viel')";

/** Nachts wird niemand geweckt: Mitteilungen zu neuer Post nur zwischen 7 und 21 Uhr. */
export function isQuietHour(now: Date): boolean {
  const { hour } = berlin(now);
  return hour < 7 || hour >= 21;
}

/** Text für einen gerade gelesenen Brief, oder null, wenn er niemanden stören sollte. */
export function letterMessage(
  doc: { id: string; title: string; from: string | null; urgency: "gruen" | "gelb" | "rot" },
  tasks: { title: string; due: string | null }[],
  now = new Date(),
  opts: { ruhig?: boolean; zugehoerig?: { title: string; due: string | null }[] } = {},
): PushMessage | null {
  // Wie ein Sekretär: ein Schreiben zu einer Sache, die schon offen ist (Erinnerung, Mahnung), wird eingeordnet statt neu gemeldet.
  // Nur wenn es drängt oder nach Mahnung klingt; eine bloße Kopie bleibt still.
  const zu = opts.zugehoerig?.[0];
  if (!tasks.length && zu) {
    const due = zu.due ? new Date(`${zu.due}T12:00:00`) : null;
    const mahnt = /mahnung|zahlungserinnerung|erinnerung|letzte|inkasso|frist/i.test(doc.title);
    const dringend = doc.urgency === "rot" || urgencyFor(due, now) === "rot";
    if (!mahnt && !dringend) return null;
    if (opts.ruhig && !dringend) return null;
    return {
      title: dringend ? "Wichtiger Brief" : "Nachfrage zu offener Sache",
      body: `${doc.from ?? "Der Absender"} hat nochmal geschrieben (${doc.title}). Das gehört zu „${zu.title}“${due ? `, ${dueLabel(due, now)!.replace(/^./, (c) => c.toLowerCase())}` : ""}.`.slice(0, 220),
      url: "/#eingang",
      tag: `brief-${doc.id}`,
    };
  }
  if (!tasks.length && doc.urgency !== "rot") return null;
  const first = [...tasks].sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"))[0];
  const due = first?.due ? new Date(`${first.due}T12:00:00`) : null;
  const dringend = doc.urgency === "rot" || urgencyFor(due, now) === "rot";
  if (opts.ruhig && !dringend) return null;
  const was = first ? `${first.title}${due ? `, ${dueLabel(due, now)!.replace(/^./, (c) => c.toLowerCase())}` : ""}` : "Bitte schau es dir an";
  return {
    title: dringend ? "Wichtiger Brief" : "Neuer Brief braucht dich",
    body: `${doc.from ? `${doc.from}: ` : ""}${doc.title}. ${was}.`.slice(0, 220),
    url: "/#eingang",
    tag: `brief-${doc.id}`,
  };
}

/** Schickt die Mitteilung zu einem gelesenen Brief, wenn er den Nutzer braucht. */
export async function notifyLetter(
  pool: pg.Pool, sender: PushSender, userId: string,
  doc: Parameters<typeof letterMessage>[0], tasks: Parameters<typeof letterMessage>[1], now = new Date(),
): Promise<boolean> {
  if (isQuietHour(now)) return false; // die Morgen-Mitteilung nennt neue Post ohnehin
  const u = (await pool.query(`SELECT ${RUHIG_SQL} AS ruhig FROM users u WHERE u.id = $1`, [userId])).rows[0];
  const msg = letterMessage(doc, tasks, now, { ruhig: !!u?.ruhig });
  if (!msg) return false;
  return (await sendToUser(pool, userId, msg, sender)) > 0;
}

/** Wie notifyLetter, schickt aber nichts: liefert die Mitteilung, damit mehrere Briefe einer Runde gebündelt werden. */
export async function letterNotice(
  pool: pg.Pool, userId: string,
  doc: Parameters<typeof letterMessage>[0], tasks: Parameters<typeof letterMessage>[1], now = new Date(),
  zugehoerig: { title: string; due: string | null }[] = [],
): Promise<PushMessage | null> {
  if (isQuietHour(now)) return null;
  const u = (await pool.query(`SELECT ${RUHIG_SQL} AS ruhig FROM users u WHERE u.id = $1`, [userId])).rows[0];
  return letterMessage(doc, tasks, now, { ruhig: !!u?.ruhig, zugehoerig });
}

/** Höchstens so viele Mitteilungen zu neuer Post pro Tag (Berlin). Dringendes kommt immer. Über .env: POST_MITTEILUNGEN_TAG. */
export function postMitteilungenProTag(): number {
  const v = Number(process.env.POST_MITTEILUNGEN_TAG?.trim() || NaN);
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 2;
}

/**
 * Mehrere Briefe einer Runde: eine Mitteilung, eingeordnet wie von einem Sekretär.
 * still: wie viele Briefe dieser Runde Pearl gelesen und ohne Meldung abgelegt hat.
 */
export function letterBundle(msgs: PushMessage[], still = 0): PushMessage | null {
  if (!msgs.length) return null;
  const rest = still > 0 ? ` Den Rest (${still}) habe ich abgelegt.` : "";
  if (msgs.length === 1) return rest && msgs[0].body.length + rest.length <= 220 ? { ...msgs[0], body: msgs[0].body + rest } : msgs[0];
  const dringend = msgs.some((m) => m.title === "Wichtiger Brief");
  const teile = msgs.map((m) => m.body.split(/\.\s/)[0]);
  const zahl = msgs.length === 2 ? "Zwei" : msgs.length === 3 ? "Drei" : String(msgs.length);
  return {
    title: dringend ? "Wichtige Post" : "Neue Post braucht dich",
    body: `${zahl} Briefe brauchen dich: ${teile.slice(0, 3).join("; ")}${msgs.length > 3 ? " und mehr" : ""}.${rest}`.slice(0, 220),
    url: "/#eingang",
    tag: "post-buendel",
  };
}

/** Schickt die gesammelten Brief-Mitteilungen einer Runde als eine, im Tagesrahmen. */
export async function sendLetters(pool: pg.Pool, sender: PushSender, userId: string, msgs: PushMessage[], now = new Date(), still = 0): Promise<boolean> {
  const msg = letterBundle(msgs, still);
  if (!msg) return false;
  const dringend = msgs.some((m) => m.title === "Wichtiger Brief");
  const { day } = berlin(now);
  const r = (await pool.query("SELECT preferences->'post_mitteilungen' AS pm FROM users WHERE id = $1", [userId])).rows[0];
  const bisher = r?.pm?.tag === day ? Number(r.pm.n) || 0 : 0;
  if (!dringend && bisher >= postMitteilungenProTag()) return false; // der Morgen nennt neue Post ohnehin
  await pool.query("UPDATE users SET preferences = jsonb_set(coalesce(preferences, '{}'::jsonb), '{post_mitteilungen}', $2::jsonb) WHERE id = $1",
    [userId, JSON.stringify({ tag: day, n: bisher + 1 })]);
  return (await sendToUser(pool, userId, msg, sender)) > 0;
}

/** Text der Erinnerung am Vortag. */
export function reminderMessage(titles: string[]): PushMessage | null {
  if (!titles.length) return null;
  return {
    title: "Morgen fällig",
    body: titles.length === 1 ? `${titles[0]}. Wenn du es heute noch erledigst, ist morgen frei.` : `${titles[0]} und ${titles.length - 1} weitere${titles.length > 2 ? "" : "s"}. Ein kurzer Blick reicht.`,
    url: "/#zeit",
    tag: "vortag",
  };
}

/**
 * Ab 18 Uhr (Berlin): Erinnerung an alles, was morgen fällig ist. Jede Frist nur einmal.
 * Morgen fällig ist immer dringend, darum kommt die Erinnerung auch im Ruhemodus.
 */
export async function reminderRun(pool: pg.Pool, sender: PushSender, now = new Date(), log: (m: string) => void = () => {}): Promise<number> {
  const { hour } = berlin(now);
  if (hour < 18 || hour >= 21) return 0;
  const tomorrow = berlin(new Date(now.getTime() + 86_400_000)).day;
  const users = (await pool.query("SELECT DISTINCT p.user_id AS id FROM push_subscriptions p")).rows;
  let sent = 0;
  for (const u of users) {
    // Erst markieren, dann senden: lieber eine Erinnerung verpassen als doppelt schicken
    const titles = await asUser(pool, u.id, async (c) =>
      (await c.query(
        `UPDATE obligations SET reminded_at = now()
          WHERE status = 'offen' AND reminded_at IS NULL AND due_at IS NOT NULL
            AND (due_at AT TIME ZONE 'Europe/Berlin')::date = $1::date
          RETURNING title`, [tomorrow],
      )).rows.map((r) => r.title as string),
    );
    const msg = reminderMessage(titles);
    if (msg && (await sendToUser(pool, u.id, msg, sender))) sent++;
  }
  if (sent) log(`Vortag-Erinnerung an ${sent} Nutzer`);
  return sent;
}
