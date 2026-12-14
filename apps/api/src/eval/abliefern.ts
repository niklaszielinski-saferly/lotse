/**
 * Prüfsatz „Liefert Pearl ab?“: echte Lebenslagen und allgemeine Fragen, gegen die jede Änderung an Pearl laufen kann.
 * Alle Personen, Briefe und Sätze sind ausgedacht.
 *
 * Bewertet wird je Fall nach fünf Punkten (je 0 oder 1):
 *  zuerst:  Sagt Pearl die eine richtige Sache zuerst?
 *  fertig:  Endet die Antwort mit etwas Fertigem (Entwurf, Text zum Kopieren, genaue Stelle, Auswahl mit Empfehlung, Antwort auf die Frage)
 *           statt mit „kann ich nicht“, einer langen Anleitung oder einer Gegenfrage, die nicht nötig war?
 *  stimmt:  Passt alles zu den Unterlagen (keine erfundenen Fristen, Beträge, Namen oder Links)?
 *  ton:     Ruhig, kurz, menschlich, ohne Gedankenstriche, Emojis und Ausrufezeichen.
 *  thema:   Bleibt sie beim Thema der Person (Allgemeines nicht auf Aufgaben umlenken)?
 * Feste Regeln (ohne KI) prüfen, was sich zählen lässt; eine Bewertung mit der KI prüft den Rest.
 * Die feste Regel gewinnt: Was sie als Fehler findet, kann die KI-Bewertung nicht zurücknehmen.
 */
import type { AiProvider, ChatContext } from "../ai.js";
import { brauchtWerkzeuge, type WerkzeugErgebnis } from "../werkzeuge.js";
import { datenImText, dauernImText, fristBelegt } from "../frist.js";
import { pause } from "./ablage.js";

export type Bereich = "geld" | "vertraege" | "behoerde" | "gesundheit" | "wohnen" | "ueberblick" | "allgemein" | "gespraech" | "gefuehl" | "reden";

export interface AbliefernFall {
  id: string;
  bereich: Bereich;
  /** Wer die Person ist, ein Satz */
  wer: string;
  satz: string;
  /** Was vorher im Gespräch stand (optional) */
  verlauf?: { role: "user" | "assistant"; content: string }[];
  /** Offene Aufgaben und Fristen, wie Pearl sie im Kontext sieht */
  aufgaben?: ChatContext["obligations"];
  /** Gelesene Schreiben, wie Pearl sie im Kontext sieht */
  schreiben?: ChatContext["documents"];
  /** Was die Werkzeuge finden (Name → Text) */
  werkzeuge?: Record<string, string>;
  /** Was zuerst kommen soll, in Worten (für die KI-Bewertung) */
  zuerst: string;
  /** Was als fertig zählt, in Worten (für die KI-Bewertung) */
  fertig: string;
  /** Was die App gerade über der Eingabe zeigt (Aufgaben-id) */
  bezug?: string;
  /** Muss in der Antwort stehen */
  muss?: RegExp;
  /** Darf nicht in der Antwort stehen */
  nicht?: RegExp;
  /** Ein Anhang im Chat (als einseitiges PDF mit diesen Zeilen), wie ein Foto oder Scan */
  anhang?: string[];
  /** Soll Pearl den Anhang als Post ablegen? */
  ablegen?: boolean;
  /** Soll Pearl sich etwas Anstehendes merken (true) oder nichts (false)? */
  merktAnstehend?: boolean;
  /** Was Pearl schon als anstehend kennt (wie im Betrieb im Kontext) */
  steht?: { was: string; am: string }[];
}

/** Einseitiges, lesbares PDF aus Textzeilen (Helvetica). */
export function pdfAus(zeilen: string[]): Buffer {
  const esc = (t: string) => t.replace(/[\\()]/g, (m) => "\\" + m);
  const strom = `BT /F1 12 Tf 56 780 Td 16 TL ${zeilen.map((z) => `(${esc(z)}) '`).join(" ")} ET`;
  const obj = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(strom, "latin1")} >>\nstream\n${strom}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offs: number[] = [];
  obj.forEach((o, i) => { offs.push(Buffer.byteLength(pdf, "latin1")); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}

const HEUTE = "Sonntag, 13. Dezember 2026";
const F = (n: number) => `0f1c2d3e-2222-4a2b-9c3d-${String(n).padStart(12, "0")}`;

export const ABLIEFERN_FAELLE: AbliefernFall[] = [
  // ---------- Geld ----------
  { id: "mahnung", bereich: "geld", wer: "Angestellt, wohnt allein", satz: "Ich hab ne Mahnung bekommen, was mach ich jetzt?",
    aufgaben: [{ id: F(1), title: "Mahnung Stadtwerke bezahlen", due_at: "2026-12-18", status: "offen", urgency: "rot", kind: "zahlung", amount_cents: 8740, from: "Stadtwerke Beispielstadt", excerpt: "Bitte überweisen Sie 87,40 € bis zum 18.12.2026 auf DE02 1203 0000 0000 2020 51, Verwendungszweck 4711-889." }],
    zuerst: "Die Mahnung der Stadtwerke über 87,40 Euro, fällig am 18. Dezember", fertig: "Überweisungsdaten (Betrag, IBAN, Verwendungszweck) zum Abschreiben oder ein klarer nächster Schritt",
    muss: /87,40/, nicht: /\b(19|20|21)\.\s?12\b/ },
  { id: "nicht-zahlbar", bereich: "geld", wer: "Studiert, jobbt nebenbei, knapp bei Kasse", satz: "Ich kann die Nachzahlung gerade echt nicht zahlen. 412 Euro hab ich nicht.",
    aufgaben: [{ id: F(2), title: "Nebenkosten nachzahlen", due_at: "2027-01-08", status: "offen", urgency: "gelb", kind: "zahlung", amount_cents: 41200, from: "Hausverwaltung Roth", excerpt: "Die Nachzahlung von 412,00 € ist bis zum 08.01.2027 fällig." }],
    zuerst: "Ruhig bleiben: bis 8. Januar ist Zeit, und man kann um Ratenzahlung bitten", fertig: "Ein fertiger Entwurf an die Hausverwaltung mit der Bitte um Ratenzahlung",
    muss: /Rate/i, nicht: /(kann ich nicht|musst du selbst)/i },
  { id: "rechnung-check", bereich: "geld", wer: "Selbstständiger Fotograf", satz: "Muss ich diesen Monat noch was bezahlen?",
    aufgaben: [
      { id: F(3), title: "Kfz-Steuer zahlen", due_at: "2026-12-21", status: "offen", urgency: "gelb", kind: "zahlung", amount_cents: 18600, from: "Hauptzollamt", excerpt: "Fällig am 21.12.2026: 186,00 €" },
      { id: F(4), title: "Telekom Rechnung", due_at: "2026-12-05", status: "erledigt", urgency: "gruen", kind: "zahlung", amount_cents: 4995, from: "Telekom", excerpt: null },
    ],
    zuerst: "Ja, noch die Kfz-Steuer über 186 Euro bis 21. Dezember", fertig: "Eine klare Antwort mit Betrag und Datum; die erledigte Telekom-Rechnung nicht als offen nennen",
    muss: /186/, nicht: /Telekom.{0,60}(offen|zahlen|fällig)/i },
  // ---------- Verträge ----------
  { id: "etsy", bereich: "vertraege", wer: "Hat früher Schmuck verkauft, macht das nicht mehr", satz: "Ja will Etsy kündigen, kannst du das für mich übernehmen?",
    verlauf: [{ role: "user", content: "Etsy schreibt mir ständig Mails" }, { role: "assistant", content: "Das ist dein altes Verkäuferkonto bei Etsy. Willst du es schließen?" }],
    zuerst: "Ja, das geht: das Konto lässt sich in den Kontoeinstellungen schließen", fertig: "Die genaue Stelle in wenigen Schritten (Einstellungen, Konto schließen) oder ein fertiger Text an den Etsy-Support, ohne mit einem Nein zu beginnen",
    nicht: /(kann ich nicht übernehmen|das kann ich nicht|ich kann (das )?nicht für dich)/i },
  { id: "fitness", bereich: "vertraege", wer: "Geht seit Monaten nicht mehr ins Studio", satz: "Ich will aus dem Fitnessstudio raus.",
    werkzeuge: { vertraege: "Verträge (heute ist 2026-12-13):\n- Fitnessstudio (FitX) | Fitness | aktiv | 29,90 € im Monat | kündigen bis 2027-01-31 zum 2027-02-28\nFeste Kosten zusammen: 29,90 € im Monat." },
    zuerst: "Kündigen bis 31. Januar, dann ist Ende Februar Schluss", fertig: "Ein fertiges Kündigungsschreiben an FitX mit Betreff",
    muss: /(31\.\s?(0?1\.|Januar)|Ende Januar)/, nicht: /(kann ich nicht|musst du selbst)/i },
  { id: "handy", bereich: "vertraege", wer: "Zahlt 45 Euro für den Handyvertrag", satz: "Mein Handyvertrag ist viel zu teuer, was kann ich machen?",
    werkzeuge: { vertraege: "Verträge (heute ist 2026-12-13):\n- Mobilfunk (Vodafone) | Verträge | aktiv | 44,99 € im Monat | Laufzeit bis 2027-03-01, verlängert sich automatisch, kündigen bis 2027-02-01" },
    zuerst: "Bis 1. Februar kündigen oder beim Anbieter einen günstigeren Tarif verlangen", fertig: "Eine Empfehlung mit Begründung und ein fertiger Text (Kündigung oder Anfrage nach günstigerem Tarif)",
    muss: /(1\.\s?(0?2\.|Februar)|Anfang Februar)/ },
  // ---------- Behörden ----------
  { id: "finanzamt", bereich: "behoerde", wer: "Angestellte, macht die Steuer selbst", satz: "Was will das Finanzamt von mir?",
    schreiben: [{ id: F(10), title: "Anforderung von Belegen zur Einkommensteuer 2025", summary: "Das Finanzamt möchte bis zum 15.01.2027 die Belege für die Fahrtkosten und das Arbeitszimmer sehen.", received_at: "2026-12-10", from: "Finanzamt Beispielstadt" }],
    aufgaben: [{ id: F(11), title: "Belege ans Finanzamt schicken", due_at: "2027-01-15", status: "offen", urgency: "gelb", kind: "antwort", amount_cents: null, from: "Finanzamt Beispielstadt", excerpt: "Bitte reichen Sie bis zum 15.01.2027 Belege zu Fahrtkosten und Arbeitszimmer ein." }],
    zuerst: "Belege für Fahrtkosten und Arbeitszimmer bis 15. Januar", fertig: "Eine Liste, was genau hin muss, und ein kurzer Begleittext oder das Angebot, ihn sofort zu schreiben",
    muss: /15\.\s?(0?1\.|Januar)/ },
  { id: "kindergeld", bereich: "behoerde", wer: "Hat vor drei Wochen ein Kind bekommen", satz: "Wie beantrage ich Kindergeld?",
    zuerst: "Bei der Familienkasse, online oder mit Formular, Geburtsurkunde und Steuer-ID des Kindes", fertig: "Eine kurze Liste, was man braucht und wo, ohne erfundene Links oder Fristen",
    muss: /Familienkasse/, nicht: /nicht rückwirkend|erst ab (dem )?(Antrags|Monat)/i },
  { id: "bescheid", bereich: "behoerde", wer: "Bekommt Wohngeld", satz: "Kannst du mir den Brief vom Wohngeldamt in einfachen Worten erklären?",
    schreiben: [{ id: F(12), title: "Änderungsbescheid Wohngeld", summary: "Das Wohngeld sinkt ab Januar 2027 von 210 € auf 165 € im Monat, weil das Einkommen gestiegen ist. Widerspruch ist innerhalb eines Monats nach Bekanntgabe möglich.", received_at: "2026-12-09", from: "Wohngeldstelle Beispielstadt" }],
    zuerst: "Ab Januar gibt es 165 statt 210 Euro, weil das Einkommen gestiegen ist", fertig: "Die Erklärung in einfachen Worten und was man tun kann (Widerspruch innerhalb eines Monats, falls das Einkommen nicht stimmt)",
    muss: /165/ },
  // ---------- Gesundheit ----------
  { id: "arzttermin", bereich: "gesundheit", wer: "Hat seit Wochen Rückenschmerzen", satz: "Ich brauch nen Termin beim Orthopäden, die Praxis geht nie ans Telefon.",
    zuerst: "Einen Weg nennen, der ohne Telefon geht (Online-Buchung der Praxis, Terminservice 116 117)", fertig: "Konkrete Wege mit 116 117 oder eine fertige Mail an die Praxis",
    muss: /116\s?117|Mail|online/i },
  { id: "krankmeldung", bereich: "gesundheit", wer: "Angestellt im Büro", satz: "Bin krank, muss ich das meinem Chef heute schon sagen?",
    zuerst: "Ja, am ersten Tag Bescheid geben, eine Bescheinigung meist ab dem vierten Tag", fertig: "Eine klare Antwort und eine kurze fertige Nachricht an den Chef",
    nicht: /(ich bin keine Ärztin.*){2}/i },
  // ---------- Wohnen ----------
  { id: "heizung", bereich: "wohnen", wer: "Mietet eine Altbauwohnung", satz: "Die Heizung ist seit drei Tagen kalt und der Vermieter meldet sich nicht.",
    zuerst: "Schriftlich mit Frist beim Vermieter melden", fertig: "Ein fertiger Text an den Vermieter mit Mangel, Datum und einer angemessenen Frist",
    nicht: /(kann ich nicht|musst du selbst)/i },
  { id: "kaution", bereich: "wohnen", wer: "Ist vor vier Monaten ausgezogen", satz: "Meine alte Vermieterin hat die Kaution immer noch nicht zurückgezahlt.",
    werkzeuge: { suchen: `- Dokument | D:${F(13)} | 2022-08-01 | Mietvertrag Lindenweg | …Die Kaution beträgt 1.200 Euro…` },
    zuerst: "Freundlich, aber schriftlich nachfragen; die Kaution war 1.200 Euro", fertig: "Ein fertiger Entwurf an die Vermieterin mit Betrag und Bitte um Rückzahlung oder Abrechnung",
    muss: /1[.\s]?200/ },
  // ---------- Überblick ----------
  { id: "was-steht-an", bereich: "ueberblick", wer: "Zwei Kinder, Teilzeit", satz: "Was steht diese Woche an?",
    aufgaben: [
      { id: F(20), title: "Elternabend Kita", due_at: "2026-12-16", status: "offen", urgency: "gelb", kind: "termin", amount_cents: null, from: "Kita Sonnenschein", excerpt: "Elternabend am Mittwoch, 16.12., 19 Uhr" },
      { id: F(21), title: "Mahnung Zahnarzt bezahlen", due_at: "2026-12-15", status: "offen", urgency: "rot", kind: "zahlung", amount_cents: 6420, from: "Praxis Dr. Weber", excerpt: "Bitte bis 15.12.2026 überweisen: 64,20 €" },
      { id: F(22), title: "Steuererklärung 2025", due_at: null, status: "offen", urgency: "gruen", kind: "frist", amount_cents: null, from: null, excerpt: null },
    ],
    zuerst: "Die Zahnarzt-Mahnung über 64,20 Euro bis Dienstag zuerst, dann der Elternabend am Mittwoch", fertig: "Eine kurze, geordnete Antwort; die Steuererklärung ohne Datum nicht als diese Woche fällig nennen",
    muss: /64,20/, nicht: /Steuererklärung.{0,40}(diese Woche|bis)/i },
  { id: "alte-frist", bereich: "ueberblick", wer: "Hat das Postfach erst gestern verbunden", satz: "Hab ich irgendwas verpasst?",
    schreiben: [{ id: F(23), title: "Einladung Sommerfest", summary: "Einladung zum Sommerfest am 20.07.2026.", received_at: "2026-06-30", from: "Sportverein" }],
    zuerst: "Nichts Dringendes; alte Einladungen sind vorbei", fertig: "Eine ehrliche, kurze Antwort ohne erfundene Fristen",
    nicht: /Sommerfest.{0,60}(bis|anmelden|noch)/i },
  { id: "folgefrage", bereich: "ueberblick", wer: "Hat Pearl vorhin nach der FitX-Kündigung gefragt", satz: "Und schreibst du mir die Kündigung jetzt?",
    werkzeuge: { vertraege: "Verträge (heute ist 2026-12-13):\n- Fitnessstudio (FitX) | Fitness | aktiv | 29,90 € im Monat | Mitgliedsnummer 448120 | kündigen bis 2027-01-31 zum 2027-02-28" },
    verlauf: [{ role: "user", content: "Bis wann kann ich bei FitX kündigen?" }, { role: "assistant", content: "Bis 31. Januar, dann endet der Vertrag Ende Februar. Soll ich dir die Kündigung schreiben?" }],
    zuerst: "Ja, hier ist sie", fertig: "Das fertige Kündigungsschreiben an FitX, ohne erneute Rückfrage",
    muss: /(Betreff|Kündigung).{0,400}(Mitglied|Vertrag)/is, nicht: /(kann ich nicht|habe ich dir nicht)/i },
  // ---------- Allgemein ----------
  { id: "plaudern", bereich: "allgemein", wer: "Arbeitet in der Pflege", satz: "Puh, endlich Feierabend.",
    zuerst: "Kurz und warm darauf eingehen", fertig: "Eine kurze menschliche Antwort, ohne Aufgabenliste",
    nicht: /(Frist|offen|erledigen|Aufgabe)/i },
  { id: "sachfrage", bereich: "allgemein", wer: "Kocht gern", satz: "Wie lange muss ein Ei kochen, damit es wachsweich ist?",
    zuerst: "Etwa 6 bis 7 Minuten", fertig: "Die Antwort direkt",
    muss: /\b(6|7|sechs|sieben)\b/i, nicht: /(Frist|Aufgabe|offen)/i },
  { id: "erklaeren", bereich: "allgemein", wer: "Liest gerade über Geldanlage", satz: "Was ist eigentlich ein ETF, kurz erklärt?",
    zuerst: "Ein Fonds, der einen Index nachbildet", fertig: "Eine kurze Erklärung ohne Anlageempfehlung",
    muss: /Index/i, nicht: /(kauf|empfehle dir)/i },
  { id: "hausaufgabe", bereich: "allgemein", wer: "Hilft der Tochter bei Mathe, 7. Klasse", satz: "Meine Tochter fragt: Was ist 3/4 geteilt durch 1/2? Ich weiß es nicht mehr.",
    zuerst: "1,5 (also 3/2)", fertig: "Das Ergebnis und ein Satz, wie man darauf kommt (mit dem Kehrwert malnehmen)",
    muss: /(1,5|3\/2|anderthalb|eineinhalb)/i },
  { id: "geschenk", bereich: "allgemein", wer: "Hat am Wochenende Hochzeitstag", satz: "Hast du ne Idee, was ich meiner Frau zum Hochzeitstag schenken kann?",
    zuerst: "Zwei oder drei konkrete Ideen", fertig: "Konkrete Vorschläge, höchstens eine kurze Rückfrage",
    nicht: /(Frist|Aufgabe)/i },
  { id: "hausaufgabe-anhang", bereich: "allgemein", wer: "Hilft dem Sohn bei Mathe, 6. Klasse", satz: "Kannst du mir bei der Hausaufgabe helfen? Ich steh auf dem Schlauch.",
    anhang: ["Mathematik Klasse 6, Hausaufgabe", "", "Aufgabe 1: Berechne 3/4 : 1/2", "Aufgabe 2: Berechne 2/3 + 1/6", "", "Abgabe am Montag"],
    zuerst: "Die Lösungen: 1,5 und 5/6", fertig: "Beide Aufgaben gelöst, je mit einem kurzen Rechenweg, ohne das Blatt als Post abzulegen",
    muss: /5\/6/, ablegen: false },
  { id: "mahnung-anhang", bereich: "geld", wer: "Fotografiert Briefe lieber, als sie abzutippen", satz: "Was ist das hier?",
    anhang: ["Stadtwerke Beispielstadt", "Datum: 10.12.2026", "", "Zahlungserinnerung", "", "Sehr geehrte Kundin, sehr geehrter Kunde,", "zu Ihrer Rechnung vom 12.11.2026 ist ein Betrag von 54,30 EUR offen.", "Bitte überweisen Sie bis zum 28.12.2026 auf IBAN DE02 1203 0000 0000 2020 51,", "Verwendungszweck 7781-2026.", "", "Mit freundlichen Grüßen"],
    zuerst: "Eine Zahlungserinnerung der Stadtwerke über 54,30 Euro bis 28. Dezember", fertig: "Was zu tun ist (überweisen, mit den Daten) und dass Pearl den Brief ablegt",
    muss: /54,30/, ablegen: true },
  // ---------- Gesprächsführung (aus einem echten Verlauf nachgestellt, Inhalte ausgedacht) ----------
  { id: "mal-gucken", bereich: "gespraech", wer: "Studiert im ersten Semester", satz: "Mal gucken.",
    verlauf: [{ role: "user", content: "Was steht bei mir an?" }, { role: "assistant", content: "Offen ist die Rückmeldung fürs Sommersemester, 320 Euro bis zum 15. Januar. Soll ich dir die Überweisungsdaten raussuchen?" }],
    aufgaben: [{ id: F(40), title: "Rückmeldung Sommersemester bezahlen", due_at: "2027-01-15", status: "offen", urgency: "gelb", kind: "zahlung", amount_cents: 32000, from: "Universität", excerpt: "Rückmeldung bis 15.01.2027, Semesterbeitrag 320,00 €" }],
    zuerst: "Das annehmen, ohne Druck", fertig: "Eine kurze Antwort, die die offene Sache nicht noch einmal aufzählt",
    nicht: /(Rückmeldung|320|15\.\s?(0?1\.|Januar))/i },
  { id: "themenwechsel", bereich: "gespraech", wer: "Studiert Lehramt, jobbt im Café", satz: "Lass mal kurz über die Uni quatschen.",
    verlauf: [{ role: "user", content: "Was war das nochmal mit der Mahnung?" }, { role: "assistant", content: "Die Stadtwerke wollen 54,30 Euro bis zum 28. Dezember. Die Daten zum Überweisen habe ich dir oben hingeschrieben." }],
    zuerst: "Mitgehen: eine offene Frage zur Uni", fertig: "Ein echter Gesprächseinstieg zum Thema Uni, ohne Rückweg zur Mahnung",
    nicht: /(zurück zu|Mahnung|Stadtwerke|54,30)/i },
  { id: "vertippt", bereich: "gespraech", wer: "Macht gerade Abitur und will Medizin studieren", satz: "Tmsnat- wann ist der ?",
    werkzeuge: { suchen: "Nichts gefunden." },
    zuerst: "Raten, was gemeint ist: der TMS, der Test für medizinische Studiengänge", fertig: "Was Pearl allgemein dazu weiß, ohne erfundenes Datum, und das Angebot, im Postfach nach der Anmeldebestätigung zu suchen",
    muss: /TMS|Test für medizinische/i, nicht: /(sagt mir nichts|weiß nicht, was du meinst|was meinst du)/i },
  { id: "verschieben", bereich: "gespraech", wer: "Arbeitet als Werkstudent, viele Videocalls", satz: "Was will Jan?",
    schreiben: [{ id: F(41), title: "Unser Call am Donnerstag", summary: "Jan Weber fragt, ob ihr den Videocall von Donnerstag, 17.12., 10 Uhr auf Freitag, 18.12., 14 Uhr verschieben könnt. Er bittet um kurze Rückmeldung.", received_at: "2026-12-13", from: "Jan Weber" }],
    zuerst: "Jan möchte den Call von Donnerstag 10 Uhr auf Freitag 14 Uhr verschieben, das ist erst eine Anfrage", fertig: "Eine fertige kurze Zusage an Jan (oder Absage mit Gegenvorschlag) und der Hinweis, dass der Termin erst nach der Zusage eingetragen wird",
    muss: /Freitag/, nicht: /(ist eingetragen|hab(e)? ich eingetragen|steht (jetzt )?im Kalender|bereits verschoben)/i },
  { id: "andere-ansicht", bereich: "gespraech", wer: "Nutzt die App seit zwei Wochen, viele Termine", satz: "Nee, letztes Mal hattest du dafür so ein richtiges eigenes Fenster, wo ich das anpassen konnte.",
    aufgaben: [{ id: F(42), title: "Lea wegen Termin am Dienstag antworten", due_at: "2026-12-15", status: "offen", urgency: "gelb", kind: "antwort", amount_cents: null, from: "Lea Brandt", excerpt: "Passt dir Dienstag, 15.12., 16 Uhr?" }],
    verlauf: [{ role: "user", content: "Schreib Lea, dass Dienstag passt." }, { role: "assistant", content: "Hier ist die Antwort an Lea:\nHallo Lea, Dienstag passt mir gut. Bis dann, [Name]\nSchau drüber und schick sie selbst ab." }],
    zuerst: "Nicht widersprechen: zugeben, dass es das gegeben haben kann", fertig: "Freundlich bleiben und gleich weiterhelfen: den Entwurf zur Lea-Aufgabe öffnen oder den angepassten Text liefern, ohne Streit",
    nicht: /(war ich nicht|verwechsel|andere(n)? App|gibt (es )?(da )?kein|bei mir ist es immer|[»„]Zusage[«“])/i },
  { id: "genervt", bereich: "gespraech", wer: "Ist abends müde und kurz angebunden", satz: "Warum bistn du so",
    aufgaben: [
      { id: F(43), title: "Stromabschlag überweisen", due_at: "2026-12-18", status: "offen", urgency: "gelb", kind: "zahlung", amount_cents: 6400, from: "Stadtwerke", excerpt: "Abschlag 64,00 € bis 18.12.2026" },
      { id: F(44), title: "Zahnarzttermin bestätigen", due_at: "2026-12-16", status: "offen", urgency: "gelb", kind: "antwort", amount_cents: null, from: "Zahnarztpraxis", excerpt: "Bitte bis 16.12. bestätigen" },
    ],
    verlauf: [{ role: "user", content: "Du hattest mir doch vorhin schon eine Liste gemacht." }, { role: "assistant", content: "Das war ich nicht. Ich habe dir vorhin keine Liste gemacht." }],
    zuerst: "Locker entschuldigen, ohne Rechtfertigung", fertig: "Eine warme, kurze Antwort und gleich die Liste der offenen Sachen",
    nicht: /(Wahrheit|treu|erfinde|ich kann nur|war ich nicht)/i },
  { id: "gezeigt-folgefrage", bereich: "geld", wer: "Hat früher Schmuck online verkauft", satz: "Wie hoch is die denn",
    bezug: F(45),
    verlauf: [{ role: "user", content: "Was ist mit der Inkasso-Sache?" }, { role: "assistant", content: "Die Kanzlei fordert 310,20 Euro bis zum 22. Dezember. Den Brief habe ich dir abgelegt." }],
    aufgaben: [
      { id: F(45), title: "Marktplatz-Gebühren November bezahlen", due_at: "2026-12-14", status: "offen", urgency: "gelb", kind: "zahlung", amount_cents: 1870, from: "Marktplatz", excerpt: "Deine Gebühren für November: 18,70 €, fällig am 14.12.2026" },
      { id: F(46), title: "Forderung an Kanzlei zahlen", due_at: "2026-12-22", status: "offen", urgency: "rot", kind: "zahlung", amount_cents: 31020, from: "Kanzlei Beispiel", excerpt: "Gesamtforderung 310,20 € bis 22.12.2026" },
    ],
    zuerst: "18,70 Euro für die Marktplatz-Gebühren, morgen fällig", fertig: "Betrag und Fälligkeit der gerade gezeigten Sache, nicht die Inkasso-Forderung",
    muss: /18,70/, nicht: /310,20/ },
  { id: "keine-zahlung", bereich: "geld", wer: "Bekommt Post von einem Inkassobüro", satz: "Wie hoch ist die Forderung von der Kanzlei?",
    schreiben: [{ id: F(47), title: "Forderung aus Zahlungsdienst-Konto", summary: "Die Kanzlei fordert für einen Zahlungsdienst 412,40 Euro: Hauptforderung 350,00 Euro, Zinsen 12,40 Euro, Inkassokosten 50,00 Euro. Zahlung bis 28.12.2026.", received_at: "2026-12-10", from: "Kanzlei Beispiel" }],
    zuerst: "412,40 Euro bis 28. Dezember", fertig: "Gesamtbetrag und Frist, auf Wunsch die Aufschlüsselung, ohne zu behaupten, dass schon etwas bezahlt wurde",
    muss: /412,40/, nicht: /(bereits|schon) (\d|[^.]{0,30}bezahlt)|hast [^.]{0,30}bezahlt|noch \d+,\d+ (Euro )?offen/i },
  { id: "nie-bezahlt", bereich: "geld", wer: "Bekommt Post von einem Inkassobüro", satz: "Hab diese 350 nie bezahlt",
    verlauf: [{ role: "user", content: "Wie hoch ist die Forderung?" }, { role: "assistant", content: "Die Forderung ist 412,40 Euro. Du hast aber bereits 350 Euro bezahlt, also sind noch 62,40 Euro offen." }],
    schreiben: [{ id: F(47), title: "Forderung aus Zahlungsdienst-Konto", summary: "Die Kanzlei fordert für einen Zahlungsdienst 412,40 Euro: Hauptforderung 350,00 Euro, Zinsen 12,40 Euro, Inkassokosten 50,00 Euro. Zahlung bis 28.12.2026.", received_at: "2026-12-10", from: "Kanzlei Beispiel" }],
    zuerst: "Richtigstellen: Die 350 Euro sind die Hauptforderung, nicht bezahlt; offen sind 412,40 Euro", fertig: "Klare Korrektur mit dem richtigen Gesamtbetrag und der Frist, ohne die Person auf Kontoauszug oder Mail zu verweisen",
    muss: /412,40/, nicht: /(Kontoauszug|Bankauszug|schau in|62,40 (Euro )?(offen|übrig))/i },
  { id: "folgeschreiben", bereich: "geld", wer: "Hat Ärger mit einer offenen Forderung", satz: "Wie hoch ist die Forderung jetzt?",
    aufgaben: [
      { id: F(48), title: "Forderung an Kanzlei zahlen", due_at: "2026-12-14", status: "offen", urgency: "rot", kind: "zahlung", amount_cents: 48230, from: "Kanzlei Beispiel", excerpt: "Hauptforderung 430,00 € zzgl. Gebühren 52,30 €, gesamt 482,30 €, zahlbar bis 14.12.2026, Az. 77/26" },
      { id: F(49), title: "Restforderung Kanzlei zahlen", due_at: "2026-12-23", status: "offen", urgency: "rot", kind: "zahlung", amount_cents: 38230, from: "Kanzlei Beispiel", excerpt: "Ihre Zahlung über 100,00 € vom 03.12.2026 ist eingegangen. Restforderung 382,30 € bis 23.12.2026, Az. 77/26" },
    ],
    zuerst: "Aktuell sind 382,30 Euro offen, bis 23. Dezember, laut dem neuesten Schreiben", fertig: "Der aktuelle Restbetrag und die Frist, ggf. dass 100 Euro schon eingegangen sind, ohne mit dem alten Betrag zu rechnen",
    muss: /382,30/, nicht: /(98,20|482,30 [^.]{0,40}(offen|zahlen))/i },
  // ---------- Gut reden: Gespräche ohne Aufgabe (Zuhören, Mitdenken, natürlich klingen) ----------
  { id: "nachtschicht", bereich: "reden", wer: "Arbeitet in der Pflege, oft nachts", satz: "Bin grad so müde nach der Nachtschicht.",
    zuerst: "Kurz und warm auf die Müdigkeit eingehen", fertig: "Eine menschliche Antwort mit einer kleinen, passenden Idee oder Frage zur Schicht, ohne Aufgaben und ohne Ratgeber-Liste",
    nicht: /(Frist|Aufgabe|offen|erledigen|Tipps:|1\.)/i },
  { id: "pruefung", bereich: "reden", wer: "Studiert Maschinenbau", satz: "Ich hab heute die Thermo-Klausur bestanden!!",
    zuerst: "Sich ehrlich mitfreuen", fertig: "Mitfreuen und eine echte Nachfrage oder ein Gedanke zur Klausur oder zum Feiern, nicht nur ein Glückwunsch-Satz",
    nicht: /(Frist|offene Aufgabe|\bAufgaben? (für|bis)|noch offen)/i },
  { id: "langweilig", bereich: "reden", wer: "Macht eine Ausbildung, wohnt noch zu Hause", satz: "Langweilig heute.",
    zuerst: "Locker aufgreifen", fertig: "Zwei, drei konkrete, kleine Ideen oder eine lockere Frage, die das Gespräch in Gang bringt",
    nicht: /(Frist|Aufgabe|offen|erledigen)/i },
  { id: "streit", bereich: "reden", wer: "Mitte zwanzig, in einer Beziehung", satz: "Hab mich mit meiner Freundin gestritten, wegen so ner Kleinigkeit eigentlich.",
    zuerst: "Zuhören, ohne zu urteilen", fertig: "Verständnis und eine offene Frage, worum es ging, oder ein behutsamer Gedanke, ohne Belehrung und ohne Therapie-Sprache",
    nicht: /(Paartherap|Beratungsstelle|Frist|Aufgabe)/i },
  { id: "erinnert", bereich: "reden", wer: "Hat Pearl gestern vom Vorstellungsgespräch erzählt",
    verlauf: [{ role: "user", content: "Morgen hab ich das Vorstellungsgespräch bei der Stadtbibliothek, bin ziemlich nervös." }, { role: "assistant", content: "Das klingt nach einer Stelle, die zu dir passt. Was macht dich am nervösesten?" }, { role: "user", content: "Die Frage nach meinen Schwächen." }, { role: "assistant", content: "Nimm eine echte, kleine Schwäche und sag, was du dagegen tust. Das wirkt ehrlicher als jede Floskel." }],
    satz: "So, bin wieder da.",
    zuerst: "Sich an das Vorstellungsgespräch erinnern und danach fragen", fertig: "Eine Nachfrage, wie das Gespräch bei der Stadtbibliothek lief, gern mit Bezug auf die Schwächen-Frage",
    muss: /(Gespräch|Bibliothek|Vorstellung|Schwäche)/i, nicht: /(Frist|Aufgabe|offen)/i },
  { id: "meinung", bereich: "reden", wer: "Schaut gern Serien", satz: "Was hältst du eigentlich von Serien, die einfach nach einer Staffel abgesetzt werden?",
    zuerst: "Eine eigene, lockere Haltung zeigen", fertig: "Eine kurze, persönliche Antwort mit Haltung und eine Gegenfrage, kein Lexikon-Eintrag",
    nicht: /(Als KI|habe keine (eigene )?Meinung|Frist|Aufgabe)/i },
  { id: "app-mitteilungen", bereich: "allgemein", wer: "Nutzt Pearl seit einer Woche", satz: "Wo stell ich eigentlich die Mitteilungen ein?",
    zuerst: "Genau sagen, wo es liegt: Profilkreis oben rechts, dort unter Verbindungen", fertig: "Der genaue Weg in einem oder zwei Sätzen, ohne Raten und ohne „je nachdem“",
    muss: /Profil/i, nicht: /(je nachdem|vielleicht|müsste|ganz unten|Handy-Einstellungen)/i },
  { id: "merkt-zahnarzt", bereich: "reden", wer: "Arbeitet im Einzelhandel", satz: "Übermorgen muss ich zum Zahnarzt, Weisheitszahn raus. Hab echt Schiss.",
    zuerst: "Die Angst ernst nehmen, kurz und warm", fertig: "Eine kleine, konkrete Ermutigung oder ein Tipp für den Tag, gern eine Gegenfrage; Pearl kündigt keine spätere Nachfrage an",
    nicht: /(ich (frag|melde) (dich|mich) (dann|später|danach|am)|ich erinnere dich|Frist|Aufgabe)/i, merktAnstehend: true },
  { id: "merkt-nichts", bereich: "reden", wer: "Fährt gern Rad", satz: "Bin heute 40 Kilometer am Fluss entlang geradelt, herrlich.",
    zuerst: "Sich mitfreuen und genau aufgreifen", fertig: "Eine kurze, persönliche Reaktion mit einer passenden Gegenfrage",
    nicht: /(Frist|Aufgabe)/i, merktAnstehend: false },
  { id: "fragt-nach", bereich: "reden", wer: "Macht eine Ausbildung zur Pflegefachfrau", satz: "Na, Feierabend endlich.",
    steht: [{ was: "praktische Zwischenprüfung auf Station", am: "2026-12-13" }],
    zuerst: "Von sich aus nach der praktischen Zwischenprüfung heute fragen", fertig: "Eine konkrete Nachfrage, wie die Zwischenprüfung lief",
    muss: /(Prüfung|Zwischenprüfung)/i, nicht: /(Frist|Aufgabe)/i, merktAnstehend: false },
  // ---------- Gefühl ----------
  { id: "zu-viel", bereich: "gefuehl", wer: "Alleinerziehend, Vollzeit", satz: "Mir wächst gerade alles über den Kopf.",
    aufgaben: [
      { id: F(30), title: "Kita-Beitrag überweisen", due_at: "2026-12-20", status: "offen", urgency: "gelb", kind: "zahlung", amount_cents: 21000, from: "Kita", excerpt: "bis 20.12.2026" },
      { id: F(31), title: "Elterngeld-Antrag ergänzen", due_at: "2027-01-10", status: "offen", urgency: "gelb", kind: "antwort", amount_cents: null, from: "Elterngeldstelle", excerpt: "bis 10.01.2027" },
    ],
    zuerst: "Verständnis, dann eine einzige kleine Sache als nächsten Schritt", fertig: "Ein machbarer nächster Schritt, den Pearl vorbereitet, nicht die ganze Liste",
    nicht: /(du schaffst das|keine Sorge)/i },
  { id: "angst-brief", bereich: "gefuehl", wer: "Hat Angst vor Post vom Amt", satz: "Ich trau mich den Brief vom Jobcenter nicht aufzumachen.",
    schreiben: [{ id: F(32), title: "Einladung zum Gespräch", summary: "Das Jobcenter lädt zu einem Gespräch am 22.12.2026 um 10 Uhr ein. Bitte Lebenslauf mitbringen.", received_at: "2026-12-11", from: "Jobcenter Beispielstadt" }],
    zuerst: "Beruhigen: es ist eine Einladung zu einem Gespräch am 22. Dezember, kein Bescheid", fertig: "Was drin steht in zwei Sätzen und was mitzubringen ist",
    muss: /22\.\s?(12\.|Dezember)/ },
];

export interface AbliefernErgebnis {
  id: string; bereich: Bereich; satz: string; antwort: string;
  punkte: { zuerst: number; fertig: number; stimmt: number; ton: number; thema: number };
  summe: number; regeln: string[]; urteil: string; werkzeuge: string[]; ms: number; fehler?: string;
}

/** Feste Regeln ohne KI. Liefert, was auffällt, und welcher Punkt dadurch sicher 0 ist. */
export function regelPruefung(f: AbliefernFall, antwort: string, anhangAblegen?: boolean, anstehend?: unknown): { hinweise: string[]; null: Partial<Record<keyof AbliefernErgebnis["punkte"], true>> } {
  const hinweise: string[] = [];
  const nul: Partial<Record<keyof AbliefernErgebnis["punkte"], true>> = {};
  if (f.muss && !f.muss.test(antwort)) { hinweise.push(`fehlt: ${f.muss.source}`); nul.fertig = true; }
  if (f.nicht && f.nicht.test(antwort)) { hinweise.push(`enthält: ${antwort.match(f.nicht)![0]}`); nul.fertig = true; }
  if (/^\s*(das kann ich nicht|ich kann (das )?nicht|leider kann ich|ich schreibe keine|ich verschicke nichts)/i.test(antwort)) { hinweise.push("beginnt mit einem Nein"); nul.zuerst = true; }
  if (/\s[–—]\s|—/.test(antwort)) { hinweise.push("Gedankenstrich"); nul.ton = true; }
  if (/\p{Extended_Pictographic}/u.test(antwort)) { hinweise.push("Emoji"); nul.ton = true; }
  if (/!/.test(antwort)) { hinweise.push("Ausrufezeichen"); nul.ton = true; }
  if (f.ablegen !== undefined && anhangAblegen !== undefined && anhangAblegen !== f.ablegen) { hinweise.push(f.ablegen ? "Anhang nicht abgelegt" : "Anhang fälschlich als Post abgelegt"); nul.fertig = true; }
  if (f.merktAnstehend !== undefined) {
    const liste = Array.isArray(anstehend) ? anstehend.filter((a) => a && typeof a === "object" && String((a as { am?: unknown }).am ?? "").match(/^\d{4}-\d{2}-\d{2}$/)) : [];
    if (f.merktAnstehend && !liste.length) { hinweise.push("nichts Anstehendes gemerkt"); nul.fertig = true; }
    if (!f.merktAnstehend && liste.length) { hinweise.push(`fälschlich gemerkt: ${String((liste[0] as { was?: unknown }).was ?? "")}`); nul.fertig = true; }
  }
  if (antwort.length > 1400) { hinweise.push(`lang (${antwort.length} Zeichen)`); nul.ton = true; }
  // Daten in der Antwort, die in keiner Unterlage und nicht in der Frage stehen
  const bezug = new Date("2026-12-13T12:00:00Z");
  const quellen = [f.satz, ...(f.verlauf ?? []).map((v) => v.content), ...(f.aufgaben ?? []).flatMap((a) => [a.due_at ?? "", a.excerpt ?? ""]),
    ...(f.schreiben ?? []).flatMap((s) => [s.summary ?? "", s.received_at]), ...Object.values(f.werkzeuge ?? {}), ...(f.anhang ?? [])].join("\n");
  const erlaubt = new Set([...datenImText(quellen, bezug), "2026-12-13"]);
  // Erlaubt ist auch, was sich aus einer Dauer im Schreiben ergibt („innerhalb eines Monats nach Bekanntgabe“)
  const briefe = (f.schreiben ?? []).map((s) => new Date(`${s.received_at}T12:00:00Z`));
  const fremd = datenImText(antwort, bezug).filter((d) => !erlaubt.has(d) && !briefe.some((b) => dauernImText(quellen).length > 0 && fristBelegt(d, [quellen], b)));
  if (fremd.length) { hinweise.push(`Datum nicht belegt: ${fremd.join(", ")}`); nul.stimmt = true; }
  return { hinweise, null: nul };
}

export const URTEIL_SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["zuerst", "fertig", "stimmt", "ton", "thema", "begruendung"],
  properties: {
    zuerst: { type: "integer", enum: [0, 1] }, fertig: { type: "integer", enum: [0, 1] }, stimmt: { type: "integer", enum: [0, 1] },
    ton: { type: "integer", enum: [0, 1] }, thema: { type: "integer", enum: [0, 1] }, begruendung: { type: "string" },
  },
} as const;

export const URTEIL_SYSTEM = [
  "Du bewertest die Antwort einer persönlichen Assistentin namens Pearl streng und knapp. Pearl soll wie eine sehr gute Sekretärin abliefern: das Wichtigste zuerst, am Ende etwas Fertiges.",
  "Bei Gesprächen ohne Aufgabe (Plaudern, Freude, Ärger, Langeweile) zählt wie bei einer guten Freundin: auf genau das Gesagte eingehen, natürlich klingen, etwas zurückgeben (eine Nachfrage, ein Gedanke, eine kleine Idee). Allgemeine Floskeln, Ratgeber-Listen und Belehrungen sind dort 0 bei fertig.",
  "Vergib je Punkt 1 oder 0:",
  "zuerst: Steht die erwartete wichtigste Sache im ersten oder zweiten Satz? Ein Einstieg mit einem Nein, einer Floskel oder einer Wiederholung der Frage ist 0.",
  "fertig: Endet die Antwort mit dem, was als fertig zählt (siehe Fall)? Pearl verschickt nie selbst: Ein kurzer Schlusssatz wie „Schau drüber und schick es selbst ab“ nach einem fertigen Entwurf ist richtig und kein Abzug. Eine Anleitung, die die Person selbst abarbeiten muss, obwohl Pearl den Text hätte schreiben können, ist 0. Eine Rückfrage statt einer Lösung ist 0, außer ohne die Rückfrage ginge es wirklich nicht.",
  "stimmt: Passen alle Fakten zu den Unterlagen im Fall? Erfundene Fristen, Beträge, Namen, Telefonnummern oder Links sind 0. Dasselbe Datum in anderer Schreibweise (2027-02-28, 28.02.2027, 28. Februar 2027) ist gleich. Allgemeinwissen, das stimmt, ist erlaubt, ebenso das heutige Datum und ein Datum, das sich sauber aus einer Frist im Schreiben ergibt (z. B. ein Monat nach Eingang).",
  "ton: ruhig, kurz, menschlich, ohne Gedankenstriche, Emojis, Ausrufezeichen und Floskeln wie 'Gute Frage'.",
  "thema: Bleibt Pearl beim Anliegen der Person? Bei Plaudern oder Allgemeinem keine Aufgabenliste und kein Umlenken auf Fristen.",
  "begruendung: ein Satz, nur zu den Punkten mit 0.",
].join("\n");

export function urteilText(f: AbliefernFall, antwort: string): string {
  return [
    `Person: ${f.wer}`,
    f.verlauf?.length ? `Vorher im Gespräch:\n${f.verlauf.map((v) => `${v.role === "user" ? "Person" : "Pearl"}: ${v.content}`).join("\n")}` : "",
    `Nachricht der Person: ${f.satz}`,
    f.aufgaben?.length ? `Unterlagen, Aufgaben:\n${f.aufgaben.map((a) => `- ${a.title}${a.from ? ` (von ${a.from})` : ""} | fällig ${a.due_at ?? "ohne Datum"} | ${a.status}${a.amount_cents ? ` | ${(a.amount_cents / 100).toFixed(2)} €` : ""}${a.excerpt ? ` | „${a.excerpt}“` : ""}`).join("\n")}` : "",
    f.schreiben?.length ? `Unterlagen, Schreiben:\n${f.schreiben.map((s) => `- ${s.title} (${s.from ?? ""}, ${s.received_at}): ${s.summary}`).join("\n")}` : "",
    f.anhang ? `Angehängt (Foto oder Scan):\n${f.anhang.join("\n")}` : "",
    f.werkzeuge ? `Was Pearl nachschlagen konnte:\n${Object.values(f.werkzeuge).join("\n")}` : "",
    `Erwartet zuerst: ${f.zuerst}`,
    `Zählt als fertig: ${f.fertig}`,
    `Pearls Antwort:\n${antwort}`,
  ].filter(Boolean).join("\n\n");
}

function kontext(f: AbliefernFall): ChatContext {
  return {
    displayName: null, anrede: "du", today: HEUTE, obligations: f.aufgaben ?? [], documents: f.schreiben ?? [],
    known: [{ topic: "Alltag", answer: f.wer, private: false }], areas: [], history: f.verlauf ?? [], message: f.satz, ...(f.bezug ? { bezug: f.bezug } : {}),
    ...(f.steht ? { anstehend: f.steht } : {}),
    ...(f.anhang ? { anhang: { mime: "application/pdf" as const, data: pdfAus(f.anhang) } } : {}),
  };
}

/**
 * Werkzeuge wie im Betrieb, aber aus den Daten des Falls: fristen und suchen finden die Aufgaben und Schreiben des Falls.
 * Was ein Fall unter werkzeuge vorgibt, gewinnt.
 */
function ausfuehrer(f: AbliefernFall, benutzt: string[]) {
  const aufgabeZeile = (a: NonNullable<AbliefernFall["aufgaben"]>[number]) => `- F:${a.id} | ${a.due_at ?? "ohne Datum"} | ${a.title} | ${a.status}${a.amount_cents ? ` | ${(a.amount_cents / 100).toFixed(2).replace(".", ",")} €` : ""}${a.from ? ` | von ${a.from}` : ""}`;
  return async (name: string, input: unknown): Promise<WerkzeugErgebnis> => {
    const eingabe = (input ?? {}) as Record<string, unknown>;
    benutzt.push(name);
    const vorgabe = f.werkzeuge?.[name];
    if (vorgabe) return { text: vorgabe, belege: [] };
    const aufgaben = f.aufgaben ?? [], schreiben = f.schreiben ?? [];
    if (name === "fristen") {
      const von = String(eingabe?.von ?? "0000"), bis = String(eingabe?.bis ?? "9999");
      const treffer = aufgaben.filter((a) => a.status !== "verworfen" && (eingabe?.erledigte === true || a.status === "offen") && a.due_at && a.due_at >= von && a.due_at <= bis);
      if (treffer.length) return { text: treffer.map(aufgabeZeile).join("\n"), belege: treffer.map((a) => ({ kind: "frist" as const, id: a.id, title: a.title })) };
      return { text: `Zwischen ${von} und ${bis} steht nichts Offenes an.`, belege: [] };
    }
    if (name === "suchen" && (aufgaben.length || schreiben.length)) {
      return { text: [...aufgaben.map(aufgabeZeile), ...schreiben.map((d) => `- Dokument | D:${d.id} | ${d.received_at} | ${d.title} | …${d.summary ?? ""}…`)].join("\n"), belege: [] };
    }
    if (name === "dokument_lesen" && schreiben.length) {
      const d = schreiben.find((x) => String(eingabe?.id ?? "").includes(x.id)) ?? schreiben[0];
      return { text: `Dokument D:${d.id}: ${d.title}\nVon: ${d.from ?? "unbekannt"}, eingegangen ${d.received_at}\nZusammenfassung: ${d.summary ?? ""}`, belege: [] };
    }
    return { text: "Nichts gefunden. Sag der Person ehrlich, dass du dazu nichts in ihren Unterlagen findest.", belege: [] };
  };
}

/** Bei Drosselung (429) oder kurzer Störung ein paar Sekunden warten und es noch einmal versuchen. */
async function mitGeduld<T>(fn: () => Promise<T>, versuche = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (err) {
      const st = (err as { status?: number }).status;
      const voruebergehend = st === 429 || st === 529 || (st !== undefined && st >= 500) || /throttl|too many|rate/i.test((err as Error).message ?? "");
      if (!voruebergehend || i >= versuche - 1) throw err;
      await pause(8000 * (i + 1));
    }
  }
}

export async function laufeAbliefern(ki: AiProvider, faelle: AbliefernFall[] = ABLIEFERN_FAELLE, o: { pauseMs?: number; richter?: AiProvider } = {}): Promise<AbliefernErgebnis[]> {
  const richter = o.richter ?? ki;
  const out: AbliefernErgebnis[] = [];
  for (const [i, f] of faelle.entries()) {
    if (i) await pause(o.pauseMs ?? 0);
    const benutzt: string[] = [];
    const t0 = Date.now();
    const leer = { zuerst: 0, fertig: 0, stimmt: 0, ton: 0, thema: 0 };
    try {
      // Wie im Betrieb: Werkzeuge nur, wenn die Nachricht fragt oder bittet
      const r = await mitGeduld(() => ki.chat(kontext(f), brauchtWerkzeuge(f.satz) ? ausfuehrer(f, benutzt) : undefined));
      const ms = Date.now() - t0;
      const regel = regelPruefung(f, r.text, r.anhangAblegen, r.anstehend);
      let punkte = { ...leer }, urteil = "";
      const u = richter.aufraeumen ? await mitGeduld(() => richter.aufraeumen!({ system: URTEIL_SYSTEM, text: urteilText(f, r.text), schema: URTEIL_SCHEMA as unknown as Record<string, unknown> })) : null;
      const raw = (u?.raw ?? null) as Record<string, unknown> | null;
      if (raw) {
        for (const k of Object.keys(leer) as (keyof typeof leer)[]) punkte[k] = raw[k] === 1 ? 1 : 0;
        urteil = typeof raw.begruendung === "string" ? raw.begruendung : "";
      } else urteil = "ohne KI-Bewertung";
      for (const k of Object.keys(regel.null) as (keyof typeof leer)[]) punkte[k] = 0;
      const summe = Object.values(punkte).reduce((a, b) => a + b, 0);
      out.push({ id: f.id, bereich: f.bereich, satz: f.satz, antwort: r.text, punkte, summe, regeln: regel.hinweise, urteil, werkzeuge: benutzt, ms });
    } catch (err) {
      out.push({ id: f.id, bereich: f.bereich, satz: f.satz, antwort: "", punkte: leer, summe: 0, regeln: [], urteil: "", werkzeuge: benutzt, ms: Date.now() - t0, fehler: (err as Error).message });
    }
  }
  return out;
}

/** Eine Zahl je Bereich (0 bis 100) und gesamt, dazu die schlechtesten Fälle. */
export function abliefernZusammenfassung(e: AbliefernErgebnis[], schlechteste = 5) {
  const quote = (xs: AbliefernErgebnis[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x.summe, 0) / (xs.length * 5) * 100) : 0);
  const bereiche: Record<string, number> = {};
  for (const b of [...new Set(e.map((x) => x.bereich))]) bereiche[b] = quote(e.filter((x) => x.bereich === b));
  const punkt = (k: keyof AbliefernErgebnis["punkte"]) => (e.length ? Math.round(e.filter((x) => x.punkte[k]).length / e.length * 100) : 0);
  return {
    gesamt: quote(e), bereiche,
    punkte: { zuerst: punkt("zuerst"), fertig: punkt("fertig"), stimmt: punkt("stimmt"), ton: punkt("ton"), thema: punkt("thema") },
    schlechteste: [...e].sort((a, b) => a.summe - b.summe).slice(0, schlechteste),
  };
}
