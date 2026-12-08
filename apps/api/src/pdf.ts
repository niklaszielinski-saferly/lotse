// Ein schlichter Brief als PDF, ohne Abhängigkeiten: A4, Helvetica, deutsche Umlaute über WinAnsi.

const W = 595.28, H = 841.89, LEFT = 70, SIZE = 11, LEAD = 15.5;
// Breiten der Helvetica in 1/1000 em für die gängigen Zeichen, sonst Mittelwert
const WIDTHS: Record<string, number> = { " ": 278, i: 222, l: 222, j: 222, t: 278, f: 278, r: 333, I: 278, ".": 278, ",": 278, ":": 278, ";": 278, "!": 278, "(": 333, ")": 333, "-": 333, m: 833, w: 722, M: 833, W: 944, "@": 1015 };
const charW = (c: string) => WIDTHS[c] ?? (c >= "A" && c <= "Z" ? 667 : c >= "0" && c <= "9" ? 556 : 556);
const textW = (s: string, size = SIZE) => [...s].reduce((a, c) => a + charW(c), 0) * size / 1000;

/** Zeilen umbrechen, damit sie in die Breite passen. */
export function umbrechen(text: string, breite: number, size = SIZE): string[] {
  const out: string[] = [];
  for (const absatz of text.replace(/\r/g, "").split("\n")) {
    if (!absatz.trim()) { out.push(""); continue; }
    let line = "";
    for (const wort of absatz.split(/ +/)) {
      const t = line ? `${line} ${wort}` : wort;
      if (textW(t, size) <= breite || !line) line = t; else { out.push(line); line = wort; }
    }
    out.push(line);
  }
  return out;
}

/** Text in WinAnsi-Bytes für einen PDF-String, mit Escapes. */
function pdfString(s: string): string {
  let out = "";
  for (const ch of s) {
    let code = ch === "€" ? 0x80 : ch === "„" ? 0x84 : ch === "“" ? 0x93 : ch === "”" ? 0x94 : ch === "–" ? 0x96 : ch === "—" ? 0x97 : ch === "‚" ? 0x82 : ch === "‘" ? 0x91 : ch === "’" ? 0x92 : ch.codePointAt(0)!;
    if (code > 0xff) code = 0x3f; // ?
    const c = String.fromCharCode(code);
    out += c === "(" || c === ")" || c === "\\" ? `\\${c}` : code < 0x20 ? " " : c;
  }
  return `(${out})`;
}

export interface Brief { absender: string[]; empfaenger: string[]; ortDatum: string; betreff: string; text: string }

export function briefPdf(b: Brief): Buffer {
  const ops: string[] = [];
  const line = (x: number, y: number, s: string, font = "F1", size = SIZE) => ops.push(`BT /${font} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${pdfString(s)} Tj ET`);
  const pages: string[] = [];
  let y = H - 60;
  const breite = W - LEFT * 2;
  const neueSeite = () => { pages.push(ops.splice(0).join("\n")); y = H - 70; };
  const zeile = (s: string, font = "F1", size = SIZE) => { if (y < 70) neueSeite(); line(LEFT, y, s, font, size); y -= LEAD; };

  // Absender oben rechts klein, Rücksendezeile, Empfänger im Fensterbereich (DIN 5008 grob)
  let ay = H - 60;
  for (const a of b.absender.filter(Boolean)) { line(W - LEFT - textW(a, 9), ay, a, "F1", 9); ay -= 12; }
  y = H - 150;
  const rueck = b.absender.filter(Boolean).join(", ");
  if (rueck) { line(LEFT, y, rueck.length > 90 ? `${rueck.slice(0, 89)}…` : rueck, "F1", 7); y -= 16; }
  for (const e of b.empfaenger.filter(Boolean)) zeile(e);
  y = Math.min(y, H - 260);
  line(W - LEFT - textW(b.ortDatum), y, b.ortDatum); y -= LEAD * 2.5;
  for (const l of umbrechen(b.betreff, breite)) zeile(l, "F2");
  y -= LEAD;
  for (const l of umbrechen(b.text, breite)) zeile(l);
  pages.push(ops.join("\n"));

  // Objekte zusammenbauen
  const objs: string[] = [];
  const add = (s: string) => { objs.push(s); return objs.length; };
  const catalog = add(""), pagesId = add("");
  const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids: number[] = [];
  for (const content of pages) {
    const bytes = Buffer.from(content, "latin1");
    const cid = add(`<< /Length ${bytes.length} >>\nstream\n${content}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${cid} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let pdf = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(pdf, "latin1")); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}
