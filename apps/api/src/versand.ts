/**
 * Mails von Unnoise an Nutzer (bisher nur Bestätigungen, z. B. der Kündigung nach § 312k Abs. 4 BGB).
 * Versand über Resend, Domain unnoise.app. Ohne RESEND_API_KEY ist Versand aus.
 */
export interface Brief { an: string; betreff: string; text: string; html?: string }
export interface Versand { readonly name: string; senden(b: Brief): Promise<void> }

export class ResendVersand implements Versand {
  readonly name = "resend";
  constructor(private key: string, private von: string, private fetcher: typeof fetch = fetch) {}
  static fromEnv(env = process.env): ResendVersand | null {
    const key = env.RESEND_API_KEY?.trim();
    if (!key || key.startsWith("${")) return null;
    const von = env.MAIL_FROM?.trim();
    return new ResendVersand(key, von && !von.startsWith("${") ? von : "Pearl von Unnoise <hello@unnoise.app>");
  }
  async senden(b: Brief): Promise<void> {
    const r = await this.fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${this.key}`, "content-type": "application/json" },
      body: JSON.stringify({ from: this.von, to: [b.an], subject: b.betreff, text: b.text, html: b.html }),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
  }
}

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const datum = (d: Date) => d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "numeric", month: "long", year: "numeric" });
const zeit = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "long", timeStyle: "short" });

/** Bestätigung einer Kündigung in Textform: Eingang, Vertrag, Ende. Ohne Abo: Hinweis, dass keins gefunden wurde. */
export function kuendigungsBrief(o: { an: string; name?: string | null; eingang: Date; plan?: string | null; bis?: Date | null; gefunden: boolean; agb: string }): Brief {
  const hallo = `Hallo${o.name ? ` ${o.name}` : ""},`;
  const zeilen = o.gefunden
    ? [hallo, "", `deine Kündigung ist am ${zeit(o.eingang)} Uhr bei uns eingegangen.`, "",
       `Vertrag: Unnoise ${o.plan ?? ""}`.trim(), `Konto: ${o.an}`, `Vertragsende: ${o.bis ? datum(o.bis) : "zum Ende der bezahlten Zeit"}`, "",
       "Bis dahin läuft alles wie gewohnt. Danach bist du im kostenlosen Free-Tarif, deine Daten bleiben vollständig da. Es wird nichts mehr abgebucht.",
       "Falls du es dir anders überlegst, kannst du die Kündigung bis zum Vertragsende in der App unter Einstellungen → Tarif wechseln, Zahlung und Rechnungen zurücknehmen."]
    : [hallo, "", `am ${zeit(o.eingang)} Uhr ist eine Kündigung für diese E-Mail-Adresse bei uns eingegangen.`, "",
       "Unter dieser Adresse haben wir aber kein laufendes bezahltes Abo gefunden. Es wird also nichts abgebucht.",
       "Falls du mit einer anderen Adresse bei Unnoise angemeldet bist, kündige bitte mit dieser noch einmal oder antworte einfach auf diese Mail."];
  const text = [...zeilen, "", "Viele Grüße", "Dein Unnoise-Team", "", `Saferly UG (haftungsbeschränkt) i. G., Berlin · AGB: ${o.agb}`].join("\n");
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1c1d20">${text.split("\n").map((z) => (z ? `<p style="margin:0 0 4px">${escHtml(z)}</p>` : "<br>")).join("")}</div>`;
  return { an: o.an, betreff: o.gefunden ? "Bestätigung deiner Kündigung bei Unnoise" : "Deine Kündigung bei Unnoise", text, html };
}

/** Link zum Zurücksetzen des Passworts, eine Stunde gültig. */
export function passwortBrief(o: { an: string; name?: string | null; link: string }): Brief {
  const zeilen = [`Hallo${o.name ? ` ${o.name}` : ""},`, "", "du wolltest ein neues Passwort für Pearl. Über diesen Link legst du es fest:", "", o.link, "",
    "Der Link gilt eine Stunde und nur einmal. Wenn du das nicht warst, ignorier diese Mail einfach, dein Passwort bleibt dann, wie es ist.",
    "", "Viele Grüße", "Dein Unnoise-Team"];
  const text = zeilen.join("\n");
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1c1d20">${zeilen.map((z) => (z === o.link ? `<p style="margin:12px 0"><a href="${escHtml(o.link)}" style="background:#1c1d20;color:#fff;padding:10px 16px;border-radius:999px;text-decoration:none">Neues Passwort festlegen</a></p>` : z ? `<p style="margin:0 0 4px">${escHtml(z)}</p>` : "<br>")).join("")}</div>`;
  return { an: o.an, betreff: "Dein neues Passwort für Pearl", text, html };
}
