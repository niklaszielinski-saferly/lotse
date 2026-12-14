/**
 * Mock für Bedrock: verhält sich wie Claude, ohne Netz und ohne Schlüssel.
 * Für Tests und lokale Vorschau. Merkt sich jede Anfrage, damit Tests prüfen können, was rausginge.
 */
import type { KiAnfrage, KiRohantwort, KiTransport } from "./ai.js";
import { verbuche } from "./ki-kosten.js";

export type MockAntwort = string | Partial<KiRohantwort> | ((a: KiAnfrage) => string | Partial<KiRohantwort>);

export class MockTransport implements KiTransport {
  readonly ort = "mock eu-central-1";
  readonly modell = "eu.anthropic.claude-sonnet-5-5";
  readonly anfragen: KiAnfrage[] = [];
  private warteschlange: MockAntwort[] = [];

  /** Nächste Antworten vorgeben, in Reihenfolge. Ohne Vorgabe antwortet der Mock passend zur Anfrage. */
  dann(...a: MockAntwort[]) { this.warteschlange.push(...a); return this; }

  async create(a: KiAnfrage): Promise<KiRohantwort> {
    this.anfragen.push(a);
    const v = this.warteschlange.shift() ?? standard;
    const r = typeof v === "function" ? v(a) : v;
    const o = typeof r === "string" ? { text: r } : r;
    // Wie Bedrock: jede Antwort meldet ihre Tokens
    const usage = o.usage ?? { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    await verbuche(usage, this.modell);
    // Wie Bedrock: content mit Blöcken, auch tool_use, wenn der Test es vorgibt
    return { text: o.text ?? "", stop: o.stop ?? "end_turn", model: o.model ?? this.modell, usage, content: o.content ?? [{ type: "text", text: o.text ?? "" }] };
  }
}

/** Plausible Standardantworten je nach Art der Anfrage. */
function standard(a: KiAnfrage): string {
  const s = a.schema as { properties?: Record<string, unknown> } | undefined;
  if (s?.properties?.tasks) return JSON.stringify({
    title: "Nebenkostenabrechnung 2025", summary: "Deine Hausverwaltung hat abgerechnet. Du musst 123,45 Euro nachzahlen, bis zum 15. Januar.",
    sender_name: "Hausverwaltung Meier", sender_kind: "organisation", area: "Wohnen", urgency: "gelb", werbung: false,
    bezug: "Abrechnung 2025, Kundennummer 40-118", antwort_an: "",
    tasks: [{ kind: "zahlung", title: "Nebenkosten nachzahlen", due: "2027-01-15", amount_cents: 12345, excerpt: "zahlbar bis 15.01.2027",
      iban: "DE02 1203 0000 0000 2020 51", empfaenger: "Hausverwaltung Meier", verwendungszweck: "NK 2025 40-118" }],
  });
  if (s?.properties?.betreff) return JSON.stringify({ betreff: "Ihr Schreiben vom 3.12.2026", text: "Sehr geehrte Damen und Herren,\n\n[Text]\n\nMit freundlichen Grüßen", hinweis: "" });
  if (s?.properties?.next) return JSON.stringify({ reaction: "", extract: { area: "", actor_name: "", actor_kind: "", task_title: "", task_kind: "", task_due: "", label: "", private: false }, next: { done: false, text: "Wie wohnst du gerade?", type: "choice", topic: "Wohnen", options: ["Miete", "Eigentum", "WG"], placeholder: "" } });
  if (s?.properties?.in_monaten) return JSON.stringify({
    art: "sparen", titel: "Zwei Wochen Japan", zielwert: 3500, einheit: "", in_monaten: 10,
    satz: "Flug, Unterkunft und Bahnpass kosten grob 3.500 Euro. In zehn Monaten sind das etwa 350 Euro im Monat.",
    schritte: [{ titel: "Flugpreise für Oktober vergleichen", in_tagen: 2 }, { titel: "Dauerauftrag auf ein Tagesgeldkonto einrichten", in_tagen: 5 }, { titel: "Reiseführer ausleihen", in_tagen: -1 }],
  });
  if (s?.properties?.antwort) {
    // Mit Anhang (Bild oder PDF in der letzten Nachricht): eine Antwort, die zeigt, dass Pearl hinsieht
    const letzte = a.messages[a.messages.length - 1]?.content;
    const mitAnhang = Array.isArray(letzte) && letzte.some((b) => ["image", "document"].includes((b as { type?: string }).type ?? ""));
    if (mitAnhang) return JSON.stringify({ antwort: "Das ist die Nebenkostenabrechnung deiner Hausverwaltung. Du zahlst 123,45 Euro nach, Zeit ist bis 15. Januar. Ich lege sie dir unter Wohnen ab.", belege: [], ablage: { ziel: "keins", neuer_bereich: "", grundart: "", aufgaben: [] }, merken: [], anhang_ablegen: true });
    // Kapitel: Thema aus den ersten Wörtern, neues Thema, wenn die Nachricht ausdrücklich wechselt
    const text = typeof letzte === "string" ? letzte : String((Array.isArray(letzte) ? letzte.find((b) => (b as { type?: string }).type === "text") as { text?: string } | undefined : undefined)?.text ?? "");
    const neu = /^(ganz was anderes|andere sache|übrigens|neues thema)\b/i.test(text.trim());
    // Für den Rundgang ein paar sprechende Themen, sonst die ersten Wörter
    const thema = /umzug|ziehe/i.test(text) ? "Umzug im Februar" : /ebene|physik/i.test(text) ? "Physik, schiefe Ebene" : /serie|film/i.test(text) ? "Serie für heute Abend"
      : text.replace(/^(ganz was anderes|andere sache|übrigens|neues thema)[:,.]?\s*/i, "").split(/\s+/).slice(0, 4).join(" ").replace(/[?.!,]+$/, "");
    // Fenster der App: bei „zusagen“ oder Erinnerung an das Entwurfsfenster die erste passende Aufgabe aus den Fakten
    if (/fenster|zusag|bestätig/i.test(text)) {
      const kontext = typeof (a as { kontext?: unknown }).kontext === "string" ? (a as { kontext: string }).kontext : "";
      const f = kontext.split("\n").find((z) => /^F:[0-9a-f-]{36} \|.*\| (termin|antwort)\b/.test(z))?.slice(2, 38);
      if (f) return JSON.stringify({ antwort: "Das Fenster gibt es, ich öffne dir die fertige Zusage. Dort passt du An, Betreff und Text an und schickst sie mit einem Tipp ab.", belege: [`F:${f}`], ablage: { ziel: "keins", neuer_bereich: "", aufgaben: [] }, kapitel: { thema, neu }, oeffnen: { aufgabe: `F:${f}`, art: "zusage" } });
    }
    return JSON.stringify({ antwort: "Verstanden. Ich schaue es mir an.", belege: [], ablage: { ziel: "keins", neuer_bereich: "", aufgaben: [] }, kapitel: { thema, neu } });
  }
  return "Verstanden. Ich schaue es mir an.\nBelege: keine";
}
