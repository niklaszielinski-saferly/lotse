/**
 * Onboarding ohne KI: Lebenslage (daraus entstehen Lebensbereiche), eigene Bereiche,
 * ein offenes „Was beschäftigt dich gerade?“ und die Autonomie-Stufe.
 * Bewusst keine festen Aufgabenlisten: Konkretes entsteht aus der echten Post und dem Gespräch.
 */

export interface Situation { id: string; label: string; area: string }
export interface SituationGroup { title: string; situations: Situation[] }

export const CATALOG: SituationGroup[] = [
  { title: "Wohnen", situations: [
    { id: "miete", label: "Ich wohne zur Miete", area: "Wohnen" },
    { id: "eigentum", label: "Ich wohne im Eigentum", area: "Wohnen" },
  ] },
  { title: "Arbeit und Geld", situations: [
    { id: "angestellt", label: "Ich bin angestellt", area: "Arbeit & Steuern" },
    { id: "selbststaendig", label: "Ich bin selbstständig", area: "Arbeit & Steuern" },
    { id: "ausbildung", label: "Ich studiere oder mache eine Ausbildung", area: "Ausbildung" },
    { id: "rente", label: "Ich bin in Rente", area: "Rente" },
    { id: "kredit", label: "Ich zahle Kredite oder Raten ab", area: "Finanzen" },
  ] },
  { title: "Menschen", situations: [
    { id: "partner", label: "Ich lebe in einer Partnerschaft", area: "Familie" },
    { id: "kinder", label: "Ich habe Kinder", area: "Familie" },
    { id: "haustier", label: "Ich habe ein Haustier", area: "Haustier" },
  ] },
  { title: "Was du vorhast", situations: [
    { id: "sparziel", label: "Ich spare auf etwas oder baue Rücklagen auf", area: "Sparen" },
    { id: "karriere", label: "Ich will beruflich weiterkommen", area: "Karriere" },
    { id: "lernen", label: "Ich lerne gerade etwas Neues", area: "Lernen" },
    { id: "sport", label: "Ich trainiere regelmäßig", area: "Sport" },
  ] },
  { title: "Unterwegs und Gesundheit", situations: [
    { id: "auto", label: "Ich habe ein Auto", area: "Mobilität" },
    { id: "gkv", label: "Ich bin gesetzlich versichert", area: "Gesundheit" },
    { id: "pkv", label: "Ich bin privat versichert", area: "Gesundheit" },
  ] },
];

export const TIERS = ["versteht", "organisiert", "managt"] as const;

/** Lebensbereiche aus gewählten Lagen und eigenen Einträgen. Unbekannte IDs werden ignoriert. */
export function resolveAreas(situations: string[], own: string[]): string[] {
  const all = CATALOG.flatMap((g) => g.situations);
  const fromCatalog = all.filter((s) => situations.includes(s.id)).map((s) => s.area);
  const custom = own.map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => x.length >= 2 && x.length <= 40).slice(0, 10);
  const seen = new Set<string>();
  return [...fromCatalog, ...custom].filter((a) => !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase()));
}

/**
 * Rückfragen passend zur gewählten Lebenslage. Alle überspringbar.
 * Antworten werden zu Kontext für die KI, zu Kontakten oder, wenn ein Datum genannt ist, zu einer Aufgabe.
 */
export interface Question {
  id: string;
  situation: string;
  text: string;
  type: "text" | "month" | "yesno";
  placeholder?: string;
  /** text: Antwort wird Kontakt dieser Art */
  actor?: "person" | "organisation" | "behoerde";
  /** month: Aufgabe mit diesem Titel am Monatsersten; yesno: Aufgabe, wenn die Antwort „nein“ ist */
  task?: { kind: "frist" | "termin" | "zahlung" | "sonstiges"; title: string };
}

export const QUESTIONS: Question[] = [
  { id: "vermieter", situation: "miete", text: "Wer ist dein Vermieter oder deine Hausverwaltung?", type: "text", placeholder: "Name oder Firma", actor: "organisation" },
  { id: "arbeitgeber", situation: "angestellt", text: "Bei wem arbeitest du?", type: "text", placeholder: "Arbeitgeber", actor: "organisation" },
  { id: "steuer_ab", situation: "angestellt", text: "Ist deine letzte Steuererklärung schon abgegeben?", type: "yesno", task: { kind: "frist", title: "Steuererklärung abgeben" } },
  { id: "finanzamt", situation: "selbststaendig", text: "Welches Finanzamt ist für dich zuständig?", type: "text", placeholder: "z. B. Finanzamt Köln-Mitte", actor: "behoerde" },
  { id: "steuer_ab_s", situation: "selbststaendig", text: "Ist deine letzte Steuererklärung schon abgegeben?", type: "yesno", task: { kind: "frist", title: "Steuererklärung abgeben" } },
  { id: "kredite", situation: "kredit", text: "Wie viele Kredite oder Ratenzahlungen laufen gerade ungefähr, und bei wem?", type: "text", placeholder: "z. B. Auto bei der Bank, Handy-Raten …" },
  { id: "kinder_alter", situation: "kinder", text: "Wie alt sind deine Kinder?", type: "text", placeholder: "z. B. 4 und 9" },
  { id: "tier", situation: "haustier", text: "Was für ein Tier hast du?", type: "text", placeholder: "z. B. Hund" },
  { id: "hu", situation: "auto", text: "Wann ist die nächste Hauptuntersuchung (TÜV) fällig?", type: "month", task: { kind: "termin", title: "Hauptuntersuchung (TÜV)" } },
  { id: "kasse", situation: "gkv", text: "Bei welcher Krankenkasse bist du?", type: "text", placeholder: "z. B. TK, AOK …", actor: "organisation" },
  { id: "pkv_name", situation: "pkv", text: "Bei welcher Versicherung bist du?", type: "text", actor: "organisation" },
];

export interface ResolvedAnswers {
  tasks: { kind: string; title: string; dueAt: string | null; area: string }[];
  actors: { kind: string; name: string; area: string }[];
  context: Record<string, string>;
}

export function resolveAnswers(situations: string[], answers: Record<string, unknown>): ResolvedAnswers {
  const areaOf = new Map(CATALOG.flatMap((g) => g.situations).map((s) => [s.id, s.area]));
  const out: ResolvedAnswers = { tasks: [], actors: [], context: {} };
  const titles = new Set<string>();
  for (const q of QUESTIONS) {
    if (!situations.includes(q.situation)) continue;
    const raw = answers[q.id];
    if (typeof raw !== "string") continue;
    const v = raw.replace(/\s+/g, " ").trim().slice(0, 300);
    if (!v) continue;
    const area = areaOf.get(q.situation)!;
    if (q.type === "text") {
      out.context[q.id] = v;
      if (q.actor && v.length <= 120) out.actors.push({ kind: q.actor, name: v, area });
    } else if (q.type === "month" && q.task && /^\d{4}-(0[1-9]|1[0-2])$/.test(v)) {
      out.context[q.id] = v;
      if (!titles.has(q.task.title)) { titles.add(q.task.title); out.tasks.push({ ...q.task, dueAt: `${v}-01`, area }); }
    } else if (q.type === "yesno" && (v === "ja" || v === "nein")) {
      out.context[q.id] = v;
      if (v === "nein" && q.task && !titles.has(q.task.title)) { titles.add(q.task.title); out.tasks.push({ ...q.task, dueAt: null, area }); }
    }
  }
  return out;
}
