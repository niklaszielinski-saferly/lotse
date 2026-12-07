/**
 * Onboarding ohne KI: ein paar Fragen zur Lebenslage, daraus entstehen Lebensbereiche
 * und Vorschläge für wiederkehrende Pflichten. Nichts wird angelegt, was der Nutzer nicht ankreuzt.
 * Alles bleibt später änderbar, der Katalog ist nur ein Startpunkt.
 */

export interface Suggestion { id: string; title: string; kind: "frist" | "zahlung" | "termin" | "sonstiges"; hint: string }
export interface Situation { id: string; label: string; area: string; suggestions: Suggestion[] }
export interface SituationGroup { title: string; situations: Situation[] }

export const CATALOG: SituationGroup[] = [
  { title: "Wohnen", situations: [
    { id: "miete", label: "Ich wohne zur Miete", area: "Wohnen", suggestions: [
      { id: "nebenkosten", title: "Nebenkostenabrechnung prüfen", kind: "frist", hint: "Kommt meist einmal im Jahr. Einwände sind nur eine begrenzte Zeit möglich." },
      { id: "hausrat", title: "Hausratversicherung prüfen", kind: "sonstiges", hint: "Passt die Versicherungssumme noch?" },
    ] },
    { id: "eigentum", label: "Ich wohne im Eigentum", area: "Wohnen", suggestions: [
      { id: "grundsteuer", title: "Grundsteuer zahlen", kind: "zahlung", hint: "Meist vierteljährlich, Termine stehen im Bescheid." },
      { id: "gebaeude", title: "Wohngebäudeversicherung prüfen", kind: "sonstiges", hint: "" },
    ] },
  ] },
  { title: "Arbeit und Geld", situations: [
    { id: "angestellt", label: "Ich bin angestellt", area: "Arbeit & Steuern", suggestions: [
      { id: "steuer", title: "Steuererklärung abgeben", kind: "frist", hint: "Oft lohnt sie sich auch freiwillig." },
    ] },
    { id: "selbststaendig", label: "Ich bin selbstständig", area: "Arbeit & Steuern", suggestions: [
      { id: "steuer", title: "Steuererklärung abgeben", kind: "frist", hint: "" },
      { id: "ustva", title: "Umsatzsteuer-Voranmeldung", kind: "frist", hint: "Monatlich oder vierteljährlich, je nach Finanzamt." },
      { id: "vorauszahlung", title: "Einkommensteuer-Vorauszahlung", kind: "zahlung", hint: "Termine stehen im Bescheid." },
    ] },
    { id: "ausbildung", label: "Ich studiere oder mache eine Ausbildung", area: "Ausbildung", suggestions: [
      { id: "rueckmeldung", title: "Rückmeldung bzw. Semesterbeitrag", kind: "frist", hint: "" },
    ] },
    { id: "rente", label: "Ich bin in Rente", area: "Rente", suggestions: [] },
    { id: "kredit", label: "Ich zahle Kredite oder Raten ab", area: "Finanzen", suggestions: [
      { id: "raten", title: "Überblick über alle Raten und Schulden", kind: "sonstiges", hint: "Lotse sammelt die Verträge, damit nichts übersehen wird." },
    ] },
  ] },
  { title: "Menschen", situations: [
    { id: "partner", label: "Ich lebe in einer Partnerschaft", area: "Familie", suggestions: [] },
    { id: "kinder", label: "Ich habe Kinder", area: "Familie", suggestions: [
      { id: "kita", title: "Kita- oder Schulbeiträge", kind: "zahlung", hint: "" },
      { id: "u_untersuchung", title: "Nächste Vorsorgeuntersuchung", kind: "termin", hint: "" },
    ] },
    { id: "haustier", label: "Ich habe ein Haustier", area: "Haustier", suggestions: [
      { id: "tierarzt", title: "Impfung beim Tierarzt", kind: "termin", hint: "" },
    ] },
  ] },
  { title: "Unterwegs und Gesundheit", situations: [
    { id: "auto", label: "Ich habe ein Auto", area: "Mobilität", suggestions: [
      { id: "hu", title: "Hauptuntersuchung (TÜV)", kind: "termin", hint: "Monat steht auf der Plakette am Kennzeichen." },
      { id: "kfz_versicherung", title: "Kfz-Versicherung prüfen", kind: "frist", hint: "Wechsel meist bis 30. November möglich." },
    ] },
    { id: "gkv", label: "Ich bin gesetzlich versichert", area: "Gesundheit", suggestions: [
      { id: "zahnarzt", title: "Zahnarzt-Kontrolle für das Bonusheft", kind: "termin", hint: "Einmal im Jahr hält den Bonus." },
    ] },
    { id: "pkv", label: "Ich bin privat versichert", area: "Gesundheit", suggestions: [
      { id: "erstattung", title: "Arztrechnungen zur Erstattung einreichen", kind: "sonstiges", hint: "" },
    ] },
  ] },
];

export const TIERS = ["versteht", "organisiert", "managt"] as const;

export interface OnboardingInput {
  situations: string[];
  suggestions: string[]; // "situation:suggestion"
}

/** Löst die Auswahl in Bereiche und Pflichten auf. Unbekannte Werte werden ignoriert. */
export function resolveSelection(input: OnboardingInput): { areas: string[]; obligations: (Suggestion & { area: string })[] } {
  const all = CATALOG.flatMap((g) => g.situations);
  const chosen = all.filter((s) => input.situations.includes(s.id));
  const areas = [...new Set(chosen.map((s) => s.area))];
  const seen = new Set<string>();
  const obligations: (Suggestion & { area: string })[] = [];
  for (const s of chosen) {
    for (const sg of s.suggestions) {
      if (!input.suggestions.includes(`${s.id}:${sg.id}`) || seen.has(sg.title)) continue;
      seen.add(sg.title);
      obligations.push({ ...sg, area: s.area });
    }
  }
  return { areas, obligations };
}
