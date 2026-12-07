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
function berlin(now: Date): { day: string; hour: number } {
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
  if (rot.length) parts.push(`${rot[0].title} (${dueLabel(rot[0].dueAt, now)})${rot.length > 1 ? ` und ${rot.length - 1} weitere dringende Sache${rot.length > 2 ? "n" : ""}` : ""}.`);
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
      items: (await c.query("SELECT title, due_at FROM obligations WHERE status = 'offen' AND due_at IS NOT NULL")).rows
        .map((r) => ({ title: r.title as string, dueAt: new Date(r.due_at) })),
      newMails: (await c.query(
        `SELECT count(*)::int AS n FROM documents WHERE category IS DISTINCT FROM 'newsletter' AND created_at > COALESCE($1::date::timestamptz, now() - interval '1 day')`,
        [u.last_push_on],
      )).rows[0].n as number,
    }));
    const msg = morningMessage(items, newMails, now, { ruhig: u.ruhig });
    if (!msg) continue;
    if (await sendToUser(pool, u.id, msg, sender)) sent++;
  }
  if (sent) log(`Morgen-Mitteilung an ${sent} Nutzer`);
  return sent;
}
