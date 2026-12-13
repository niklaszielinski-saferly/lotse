/**
 * Kennenlernen: Fragekarten zu Themen des Lebens. Ohne KI als Fragebaum:
 * Antworten schalten Folgefragen frei, füllen Lebensbereiche, Kontakte und (nur mit Datum oder bei klarem Bedarf) Aufgaben.
 * Mit KI kann sie eigene Folgefragen ergänzen; dieser Baum bleibt die verlässliche Grundlage.
 */

export type QType = "text" | "choice" | "yesno" | "month";

export interface Card {
  id: string;
  topic: string;
  text: string;
  type: QType;
  options?: string[];
  placeholder?: string;
  /** Lebensbereich, dem die Antwort zugeordnet wird (wird bei Bedarf angelegt) */
  area?: string;
  /** Abweichender Lebensbereich je Antwort, z. B. Studium nicht unter Arbeit */
  areaByAnswer?: Record<string, string>;
  /** Erscheint erst, wenn diese Frage so beantwortet wurde (ohne `is`: irgendwie beantwortet) */
  after?: { q: string; is?: string[] };
  /** Text-Antwort wird ein Kontakt dieser Art */
  actor?: "person" | "organisation" | "behoerde";
  /** month: Aufgabe zum Monatsersten. yesno: Aufgabe, wenn die Antwort `when` ist */
  task?: { kind: "frist" | "termin" | "zahlung" | "kuendigung" | "sonstiges"; title: string; when?: "ja" | "nein" };
  /** Antwort ist sensibel: wird nicht im Netz beschriftet */
  private?: boolean;
}

export const TOPICS = ["Wohnen", "Arbeit", "Geld", "Menschen", "Gesundheit", "Unterwegs", "Freizeit", "Ziele", "Alltag"] as const;

export const CARDS: Card[] = [
  // Wohnen
  { id: "wohnform", topic: "Wohnen", text: "Wie wohnst du?", type: "choice", options: ["Zur Miete", "Im Eigentum", "Bei Familie", "WG", "Anders"], area: "Wohnen" },
  { id: "vermieter", topic: "Wohnen", text: "Wer ist dein Vermieter oder deine Hausverwaltung?", type: "text", placeholder: "Name oder Firma", area: "Wohnen", actor: "organisation", after: { q: "wohnform", is: ["Zur Miete", "WG"] } },
  { id: "nk_abrechnung", topic: "Wohnen", text: "Ist die letzte Nebenkostenabrechnung schon da und geprüft?", type: "yesno", area: "Wohnen", after: { q: "wohnform", is: ["Zur Miete", "WG"] }, task: { kind: "frist", title: "Nebenkostenabrechnung prüfen", when: "nein" } },
  { id: "umzug", topic: "Wohnen", text: "Planst du in den nächsten zwölf Monaten einen Umzug?", type: "yesno", area: "Wohnen" },
  { id: "umzug_wann", topic: "Wohnen", text: "Wann ungefähr?", type: "month", area: "Wohnen", after: { q: "umzug", is: ["ja"] }, task: { kind: "termin", title: "Umzug" } },
  { id: "kuendigungsfrist", topic: "Wohnen", text: "Weißt du, wie lange deine Kündigungsfrist für die Wohnung ist?", type: "choice", options: ["3 Monate", "Andere", "Weiß nicht"], area: "Wohnen", after: { q: "umzug", is: ["ja"] } },
  { id: "hausrat", topic: "Wohnen", text: "Hast du eine Hausratversicherung?", type: "choice", options: ["Ja", "Nein", "Weiß nicht"], area: "Wohnen" },
  { id: "strom", topic: "Wohnen", text: "Bei wem hast du Strom?", type: "text", placeholder: "Anbieter", area: "Wohnen", actor: "organisation" },
  { id: "internet", topic: "Wohnen", text: "Bei wem hast du Internet und Handy?", type: "text", placeholder: "z. B. Telekom, Vodafone …", area: "Wohnen", actor: "organisation" },

  // Arbeit
  { id: "arbeit", topic: "Arbeit", text: "Was machst du beruflich gerade?", type: "choice", options: ["Angestellt", "Selbstständig", "Studium oder Ausbildung", "Auf Jobsuche", "Rente", "Anders"], area: "Arbeit", areaByAnswer: { "Studium oder Ausbildung": "Ausbildung", Rente: "Rente" } },
  { id: "arbeitgeber", topic: "Arbeit", text: "Bei wem arbeitest du?", type: "text", area: "Arbeit", actor: "organisation", after: { q: "arbeit", is: ["Angestellt"] } },
  { id: "arbeit_gefuehl", topic: "Arbeit", text: "Wie geht es dir gerade mit der Arbeit?", type: "choice", options: ["Gut", "Geht so", "Stressig", "Will wechseln"], area: "Arbeit", after: { q: "arbeit", is: ["Angestellt", "Selbstständig"] }, private: true },
  { id: "wechsel_ziel", topic: "Arbeit", text: "Wohin würdest du gern wechseln?", type: "text", area: "Arbeit", after: { q: "arbeit_gefuehl", is: ["Will wechseln"] } },
  { id: "finanzamt", topic: "Arbeit", text: "Welches Finanzamt ist für dich zuständig?", type: "text", placeholder: "z. B. Finanzamt Köln-Mitte", area: "Steuern", actor: "behoerde", after: { q: "arbeit", is: ["Selbstständig"] } },
  { id: "steuer_ab", topic: "Arbeit", text: "Ist deine letzte Steuererklärung abgegeben?", type: "yesno", area: "Steuern", task: { kind: "frist", title: "Steuererklärung abgeben", when: "nein" } },
  { id: "steuer_hilfe", topic: "Arbeit", text: "Machst du die Steuer selbst?", type: "choice", options: ["Selbst", "Steuerberatung", "Lohnsteuerhilfe", "Gar nicht"], area: "Steuern", after: { q: "steuer_ab" } },
  { id: "hochschule", topic: "Arbeit", text: "Wo studierst oder lernst du?", type: "text", area: "Ausbildung", actor: "organisation", after: { q: "arbeit", is: ["Studium oder Ausbildung"] } },
  { id: "jobcenter", topic: "Arbeit", text: "Hast du mit Arbeitsagentur oder Jobcenter zu tun?", type: "yesno", area: "Arbeit", after: { q: "arbeit", is: ["Auf Jobsuche"] } },

  // Geld
  { id: "ueberblick", topic: "Geld", text: "Wie gut hast du gerade den Überblick über dein Geld?", type: "choice", options: ["Sehr gut", "Ganz okay", "Eher nicht", "Gar nicht"], area: "Finanzen", private: true },
  { id: "schulden", topic: "Geld", text: "Laufen gerade Kredite, Ratenzahlungen oder offene Forderungen?", type: "yesno", area: "Finanzen", private: true },
  { id: "schulden_wie", topic: "Geld", text: "Was ist es ungefähr, und bei wem?", type: "text", placeholder: "z. B. Auto bei der Bank, Handy-Raten …", area: "Finanzen", after: { q: "schulden", is: ["ja"] }, private: true },
  { id: "inkasso", topic: "Geld", text: "Ist davon etwas schon bei einem Inkasso-Büro?", type: "yesno", area: "Finanzen", after: { q: "schulden", is: ["ja"] }, task: { kind: "frist", title: "Inkasso-Forderungen sortieren", when: "ja" }, private: true },
  { id: "bank", topic: "Geld", text: "Bei welcher Bank ist dein Hauptkonto?", type: "text", area: "Finanzen", actor: "organisation" },
  { id: "abos", topic: "Geld", text: "Hast du das Gefühl, du zahlst für Abos, die du kaum nutzt?", type: "choice", options: ["Ja", "Vielleicht", "Nein"], area: "Finanzen" },
  { id: "abos_welche", topic: "Geld", text: "Welche fallen dir spontan ein?", type: "text", placeholder: "z. B. Fitnessstudio, Streaming …", area: "Finanzen", after: { q: "abos", is: ["Ja", "Vielleicht"] }, task: { kind: "kuendigung", title: "Abos durchgehen und kündigen, was weg kann" } },
  { id: "sparen", topic: "Geld", text: "Sparst du gerade auf etwas hin?", type: "yesno", area: "Finanzen" },
  { id: "sparen_was", topic: "Geld", text: "Worauf?", type: "text", area: "Ziele", after: { q: "sparen", is: ["ja"] } },

  // Menschen
  { id: "partner", topic: "Menschen", text: "Lebst du in einer Partnerschaft?", type: "choice", options: ["Ja", "Nein", "Es ist kompliziert"], area: "Familie" },
  { id: "partner_name", topic: "Menschen", text: "Wie heißt dein Partner oder deine Partnerin?", type: "text", area: "Familie", actor: "person", after: { q: "partner", is: ["Ja"] } },
  { id: "kinder", topic: "Menschen", text: "Hast du Kinder?", type: "yesno", area: "Familie" },
  { id: "kinder_alter", topic: "Menschen", text: "Wie alt sind sie?", type: "text", placeholder: "z. B. 4 und 9", area: "Familie", after: { q: "kinder", is: ["ja"] } },
  { id: "kita_schule", topic: "Menschen", text: "Gibt es Kita oder Schule, mit der du oft zu tun hast?", type: "text", area: "Familie", actor: "organisation", after: { q: "kinder", is: ["ja"] } },
  { id: "pflege", topic: "Menschen", text: "Kümmerst du dich um jemanden, zum Beispiel Eltern?", type: "yesno", area: "Familie" },
  { id: "pflege_wer", topic: "Menschen", text: "Um wen?", type: "text", area: "Pflege", actor: "person", after: { q: "pflege", is: ["ja"] } },
  { id: "geburtstage", topic: "Menschen", text: "Wessen Geburtstag darfst du auf keinen Fall vergessen?", type: "text", placeholder: "Name", area: "Familie", actor: "person" },
  { id: "geburtstag_wann", topic: "Menschen", text: "In welchem Monat ist der Geburtstag?", type: "month", area: "Familie", after: { q: "geburtstage" }, task: { kind: "termin", title: "Geburtstag" } },

  // Gesundheit
  { id: "versicherung", topic: "Gesundheit", text: "Wie bist du krankenversichert?", type: "choice", options: ["Gesetzlich", "Privat", "Weiß nicht"], area: "Gesundheit" },
  { id: "kasse", topic: "Gesundheit", text: "Bei welcher Krankenkasse?", type: "text", placeholder: "z. B. TK, AOK …", area: "Gesundheit", actor: "organisation", after: { q: "versicherung", is: ["Gesetzlich", "Privat"] } },
  { id: "hausarzt", topic: "Gesundheit", text: "Hast du eine Hausärztin oder einen Hausarzt?", type: "text", placeholder: "Name der Praxis", area: "Gesundheit", actor: "organisation" },
  { id: "zahnarzt", topic: "Gesundheit", text: "Wann warst du zuletzt beim Zahnarzt?", type: "choice", options: ["Dieses Jahr", "Letztes Jahr", "Länger her"], area: "Gesundheit" },
  { id: "zahnarzt_termin", topic: "Gesundheit", text: "Soll ich dich an einen Kontrolltermin erinnern? Wann passt es?", type: "month", area: "Gesundheit", after: { q: "zahnarzt", is: ["Letztes Jahr", "Länger her"] }, task: { kind: "termin", title: "Zahnarzt-Kontrolle" } },
  { id: "befinden", topic: "Gesundheit", text: "Wie geht es dir gerade insgesamt?", type: "choice", options: ["Gut", "Okay", "Nicht so gut"], private: true },

  // Unterwegs
  { id: "mobil", topic: "Unterwegs", text: "Wie bist du meistens unterwegs?", type: "choice", options: ["Auto", "Öffis", "Fahrrad", "Zu Fuß", "Gemischt"], area: "Mobilität" },
  { id: "auto_hu", topic: "Unterwegs", text: "Wann ist die nächste Hauptuntersuchung (TÜV) fällig?", type: "month", area: "Mobilität", after: { q: "mobil", is: ["Auto", "Gemischt"] }, task: { kind: "termin", title: "Hauptuntersuchung (TÜV)" } },
  { id: "kfz_vers", topic: "Unterwegs", text: "Bei wem ist dein Auto versichert?", type: "text", area: "Mobilität", actor: "organisation", after: { q: "mobil", is: ["Auto", "Gemischt"] } },
  { id: "ticket", topic: "Unterwegs", text: "Hast du ein Deutschlandticket oder ein anderes Abo?", type: "yesno", area: "Mobilität", after: { q: "mobil", is: ["Öffis", "Gemischt"] } },
  { id: "perso", topic: "Unterwegs", text: "Bis wann ist dein Personalausweis gültig?", type: "month", area: "Dokumente", task: { kind: "frist", title: "Personalausweis verlängern" } },
  { id: "reisepass", topic: "Unterwegs", text: "Hast du einen Reisepass?", type: "yesno", area: "Dokumente" },
  { id: "reisepass_bis", topic: "Unterwegs", text: "Bis wann ist er gültig?", type: "month", area: "Dokumente", after: { q: "reisepass", is: ["ja"] }, task: { kind: "frist", title: "Reisepass verlängern" } },

  // Freizeit
  { id: "hobby", topic: "Freizeit", text: "Womit verbringst du gern deine freie Zeit?", type: "text", area: "Freizeit" },
  { id: "verein", topic: "Freizeit", text: "Bist du in einem Verein oder Fitnessstudio?", type: "text", placeholder: "Name, oder leer lassen", area: "Freizeit", actor: "organisation" },
  { id: "urlaub", topic: "Freizeit", text: "Steht ein Urlaub an?", type: "yesno", area: "Freizeit" },
  { id: "urlaub_wann", topic: "Freizeit", text: "Wann geht es los?", type: "month", area: "Freizeit", after: { q: "urlaub", is: ["ja"] }, task: { kind: "termin", title: "Urlaub" } },
  { id: "haustier", topic: "Freizeit", text: "Hast du ein Haustier?", type: "text", placeholder: "Welches? Oder leer lassen", area: "Haustier" },
  { id: "tierarzt", topic: "Freizeit", text: "Wann ist die nächste Impfung oder Kontrolle beim Tierarzt?", type: "month", area: "Haustier", after: { q: "haustier" }, task: { kind: "termin", title: "Tierarzt" } },

  // Ziele
  { id: "ziel_jahr", topic: "Ziele", text: "Was willst du im nächsten Jahr unbedingt geschafft haben?", type: "text", area: "Ziele" },
  { id: "ziel_hindernis", topic: "Ziele", text: "Was hält dich dabei am meisten auf?", type: "text", area: "Ziele", after: { q: "ziel_jahr" }, private: true },
  { id: "aufgeschoben", topic: "Ziele", text: "Was schiebst du gerade am längsten vor dir her?", type: "text", area: "Ziele", private: true },
  { id: "aufgeschoben_hilfe", topic: "Ziele", text: "Soll ich das als Aufgabe aufnehmen und dich daran erinnern?", type: "yesno", after: { q: "aufgeschoben" }, task: { kind: "sonstiges", title: "Endlich erledigen", when: "ja" } },

  // Alltag
  { id: "post_gefuehl", topic: "Alltag", text: "Wie fühlst du dich, wenn ein Brief vom Amt kommt?", type: "choice", options: ["Entspannt", "Etwas nervös", "Ich mache ihn lieber nicht auf"], private: true },
  { id: "post_stapel", topic: "Alltag", text: "Liegt gerade ungeöffnete Post bei dir herum?", type: "choice", options: ["Nein", "Ein bisschen", "Ein ganzer Stapel"], area: "Alltag" },
  { id: "post_stapel_plan", topic: "Alltag", text: "Wollen wir den Stapel zusammen angehen? Fotografier einfach einen Brief nach dem anderen.", type: "yesno", after: { q: "post_stapel", is: ["Ein bisschen", "Ein ganzer Stapel"] }, task: { kind: "sonstiges", title: "Post-Stapel abfotografieren", when: "ja" } },
  { id: "tageszeit", topic: "Alltag", text: "Wann hast du am ehesten Kopf für Papierkram?", type: "choice", options: ["Morgens", "Mittags", "Abends", "Am Wochenende"] },
  { id: "erinnerung_stil", topic: "Alltag", text: "Wie soll ich dich an Dinge erinnern?", type: "choice", options: ["Sanft", "Klar und direkt", "Mit Nachdruck"] },
];

export interface AnswerRow { question_id: string; answer: string | null; topic?: string }

/** Fragen, die gerade dran sein dürfen: unbeantwortet, und Voraussetzung erfüllt. */
export function availableCards(answers: AnswerRow[], gesperrt: readonly string[] = []): Card[] {
  const done = new Map(answers.map((a) => [a.question_id, a.answer]));
  return CARDS.filter((c) => {
    if (done.has(c.id) || gesperrt.includes(c.topic)) return false;
    if (!c.after) return true;
    const parent = done.get(c.after.q);
    if (parent === undefined || parent === null) return false;
    return !c.after.is || c.after.is.includes(parent);
  });
}

/**
 * Nächste Karte: zuerst Folgefragen zur letzten Antwort (fühlt sich wie ein Gespräch an),
 * sonst ein zufälliges Thema, bevorzugt eins, das noch wenig beantwortet ist.
 */
export function nextCard(answers: AnswerRow[], opts: { topic?: string; lastId?: string; random?: () => number; gesperrt?: readonly string[] } = {}): Card | null {
  const rnd = opts.random ?? Math.random;
  let pool = availableCards(answers, opts.gesperrt);
  if (opts.topic) pool = pool.filter((c) => c.topic === opts.topic);
  if (!pool.length) return null;
  if (opts.lastId) {
    const follow = pool.filter((c) => c.after?.q === opts.lastId);
    if (follow.length) return follow[0];
  }
  const count = new Map<string, number>();
  for (const a of answers) {
    const t = CARDS.find((c) => c.id === a.question_id)?.topic;
    if (t) count.set(t, (count.get(t) ?? 0) + 1);
  }
  const topics = [...new Set(pool.map((c) => c.topic))];
  const weights = topics.map((t) => 1 / (1 + (count.get(t) ?? 0)));
  let r = rnd() * weights.reduce((a, b) => a + b, 0);
  let topic = topics[topics.length - 1];
  for (let i = 0; i < topics.length; i++) { r -= weights[i]; if (r <= 0) { topic = topics[i]; break; } }
  const inTopic = pool.filter((c) => c.topic === topic);
  // Einstiegsfragen eines Themas zuerst
  const roots = inTopic.filter((c) => !c.after);
  const pick = roots.length ? roots : inTopic;
  return pick[Math.floor(rnd() * pick.length)];
}

export function progress(answers: AnswerRow[], gesperrt: readonly string[] = []): { topic: string; done: number; open: number; gesperrt?: true }[] {
  const avail = availableCards(answers);
  return TOPICS.map((t) => ({
    topic: t,
    ...(gesperrt.includes(t) ? { gesperrt: true as const } : {}),
    done: answers.filter((a) => (CARDS.find((c) => c.id === a.question_id)?.topic ?? a.topic) === t).length,
    open: avail.filter((c) => c.topic === t).length,
  }));
}

/** Lebensbereich für eine Antwort: Wer „Studium oder Ausbildung“ wählt, landet nicht unter Arbeit. */
export function areaFor(card: Card, answer: string | null): string | null {
  if (answer === null) return null;
  return card.areaByAnswer?.[answer] ?? card.area ?? null;
}

/** Prüft und normalisiert eine Antwort. Gibt null zurück, wenn sie nicht zur Karte passt (nur bei Monaten möglich). */
export function normalizeAnswer(card: Card, raw: string): string | null {
  const v = raw.replace(/\s+/g, " ").trim().slice(0, 500);
  if (!v) return null;
  // Antwort-Knöpfe sind nur Vorschläge: Wer frei schreibt oder spricht, wird genauso verstanden
  if (card.type === "yesno") return /^ja[.!]?$/i.test(v) ? "ja" : /^nein[.!]?$/i.test(v) ? "nein" : v;
  if (card.type === "choice") return card.options!.find((o) => o.toLowerCase() === v.toLowerCase()) ?? v;
  if (card.type === "month") return /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : null;
  return v;
}

/** Themen, die besondere Kategorien nach Art. 9 DSGVO berühren und nur mit Einwilligung gefragt werden. */
export const EINWILLIGUNG_THEMEN: Record<string, "gesundheit"> = { Gesundheit: "gesundheit" };

export const EINWILLIGUNG_GESUNDHEIT = {
  fassung: "2026-12-13-1",
  text:
    "Ich willige ein, dass Unnoise meine Angaben zu Gesundheit (zum Beispiel Krankenversicherung, Arztpraxen, Arzttermine, mein Befinden und meine Ziele zu Fitness, Ernährung und Gesundheit) speichert und nutzt, " +
    "um mich an Termine zu erinnern, mir beim Planen meiner Ziele zu helfen und mir passende Hinweise zu geben. Die Angaben werden nicht an Dritte gegeben (außer an Menschen, die ich selbst unter Begleiten freigebe) und nie für Werbung genutzt. " +
    "Ich kann die Einwilligung jederzeit unter Einstellungen → Gesundheitsdaten widerrufen. Dann löscht Unnoise meine Gesundheitsantworten und diese Ziele.",
};
