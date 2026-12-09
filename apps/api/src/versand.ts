/**
 * Versandwege für „Pearl handelt“. Hier geht etwas nach außen, deshalb gilt:
 * Aufgerufen wird nur aus handeln.ts, und dort nur für eine Freigabe mit Ja.
 */
import nodemailer from "nodemailer";

export interface SmtpZugang { host: string; port: number; username: string; password: string }

export interface AusgehendeMail {
  from: string;
  to: string;
  /** Kopie an den Nutzer selbst, damit er alles im eigenen Postfach hat */
  bcc: string;
  subject: string;
  text: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
  /** Kennung der Freigabe, landet als Kopfzeile in der Mail */
  freigabeId: string;
}

export interface MailSender {
  send(zugang: SmtpZugang, mail: AusgehendeMail): Promise<{ messageId: string }>;
}

/** Echter Versand über SMTP mit STARTTLS (iCloud: smtp.mail.me.com:587 mit demselben App-Passwort). */
export class SmtpSender implements MailSender {
  async send(z: SmtpZugang, m: AusgehendeMail) {
    const t = nodemailer.createTransport({
      host: z.host, port: z.port, secure: z.port === 465, requireTLS: z.port !== 465,
      auth: { user: z.username, pass: z.password },
      connectionTimeout: 20_000, greetingTimeout: 20_000, socketTimeout: 60_000,
      disableFileAccess: true, disableUrlAccess: true,
    });
    try {
      const r = await t.sendMail({
        from: m.from, to: m.to, bcc: m.bcc, subject: m.subject, text: m.text,
        attachments: m.attachments?.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })),
        headers: { "X-Lotse-Freigabe": m.freigabeId },
        disableFileAccess: true, disableUrlAccess: true,
      });
      return { messageId: r.messageId };
    } finally {
      t.close();
    }
  }
}

/** Wo der Ausgang eines Postfachs liegt. iCloud ist bekannt, sonst imap.x → smtp.x auf Port 587. */
export function smtpFuer(acc: { provider: string; host: string; email: string; username: string; smtp_host?: string | null; smtp_port?: number | null }): { host: string; port: number; username: string } {
  if (acc.smtp_host) return { host: acc.smtp_host, port: acc.smtp_port ?? 587, username: acc.username };
  // iCloud will beim Senden die volle Adresse als Benutzernamen
  if (acc.provider === "icloud" || acc.host === "imap.mail.me.com") return { host: "smtp.mail.me.com", port: 587, username: acc.email };
  return { host: acc.host.replace(/^imap\./i, "smtp."), port: 587, username: acc.username };
}

/** Eine einzelne, schlichte Mailadresse. Keine Listen, keine Anzeigenamen, keine Kommentare. */
export function istMailadresse(s: unknown): s is string {
  return typeof s === "string" && s.length <= 200 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/.test(s);
}

/**
 * Brief per Post über einen Druck- und Versanddienst (z. B. Pingen oder LetterXpress).
 * Bekommt ein fertiges PDF mit der Anschrift im Fenster. Noch nicht eingerichtet, solange kein Zugang da ist.
 */
export interface BriefDienst {
  readonly name: string;
  send(pdf: Buffer, o: { einschreiben: boolean; referenz: string }): Promise<{ auftrag: string; kostenCents: number | null }>;
}
