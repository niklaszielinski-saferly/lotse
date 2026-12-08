/** Erzeugt einen iCalendar-Feed (RFC 5545) aus offenen Fristen und Terminen. */

export interface CalendarItem {
  id: string;
  kind: string;
  title: string;
  dueAt: Date;
  amountCents: number | null;
}

const TZ = "Europe/Berlin";
const KIND_LABEL: Record<string, string> = {
  frist: "Frist", zahlung: "Zahlung", kuendigung: "Kündigung", termin: "Termin", antwort: "Antwort", sonstiges: "Aufgabe",
};

function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Zeilen über 75 Byte umbrechen, ohne UTF-8-Zeichen zu zerteilen. */
function fold(line: string): string {
  const out: string[] = [];
  let cur = "", bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

function utcStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Datum und Uhrzeit in Berlin, z. B. { date: "20261224", hm: "00:00" } */
function berlinParts(d: Date): { date: string; hm: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d).map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}${p.month}${p.day}`, hm: `${p.hour}:${p.minute}` };
}

function nextDay(yyyymmdd: string): string {
  const d = new Date(Date.UTC(+yyyymmdd.slice(0, 4), +yyyymmdd.slice(4, 6) - 1, +yyyymmdd.slice(6, 8) + 1));
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

export function buildIcs(items: CalendarItem[], opts: { appUrl: string; now?: Date }): string {
  const now = utcStamp(opts.now ?? new Date());
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Unnoise//Fristen//DE", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:Unnoise", `X-WR-TIMEZONE:${TZ}`, "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
  ];
  for (const it of items) {
    const label = KIND_LABEL[it.kind] ?? "Aufgabe";
    const amount = it.amountCents === null ? "" : ` (${(it.amountCents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" })})`;
    const { date, hm } = berlinParts(it.dueAt);
    const timed = it.kind === "termin" && hm !== "00:00";
    lines.push("BEGIN:VEVENT", `UID:${it.id}@lotse`, `DTSTAMP:${now}`);
    if (timed) {
      lines.push(`DTSTART:${utcStamp(it.dueAt)}`, `DTEND:${utcStamp(new Date(it.dueAt.getTime() + 3600_000))}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${date}`, `DTEND;VALUE=DATE:${nextDay(date)}`, "TRANSP:TRANSPARENT");
    }
    lines.push(
      `SUMMARY:${escapeText(`${label}: ${it.title}${amount}`)}`,
      `DESCRIPTION:${escapeText(`Aus Unnoise. Erledigt? Dort abhaken: ${opts.appUrl}`)}`,
      `URL:${opts.appUrl}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapeText(`${label}: ${it.title}`)}`,
      timed ? "TRIGGER:-PT1H" : "TRIGGER:-PT15H", // ganztägig: am Vortag um 9 Uhr
      "END:VALARM", "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
