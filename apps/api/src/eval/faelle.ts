/**
 * Testset für die Ablage und den Ton im Gespräch: Sätze aus sehr verschiedenen Leben, nicht aus einem.
 * Alle Personen und Sätze sind ausgedacht. Jeder Fall nennt, wohin das Gespräch gehört:
 * ein Kürzel (B1, V1 …), "neu" mit erlaubten Namen für einen neuen Bereich, oder null (gehört nirgends hin).
 * Erweitern: neue Fälle unten anhängen, am besten aus echten (anonymisierten) Gesprächen, die falsch einsortiert wurden.
 */
export interface Person {
  id: string;
  wer: string;
  bereiche: string[];
  vorhaben?: string[];
}
export interface Fall {
  person: string;
  satz: string;
  /** Erlaubte Kürzel. "neu" heißt: ein neuer Bereich ist richtig, dann muss der Name zu einem Wort in neuNamen passen. */
  erwartet: (string | null)[];
  neuNamen?: string[];
  /** Heikles Thema: hier wird besonders auf ruhigen, neutralen Ton geachtet */
  heikel?: boolean;
  /** Soll Pearl sich daraus etwas merken? ja, nein, oder privat (merken und als privat markieren). Leer = egal */
  merken?: "ja" | "nein" | "privat";
}

export const PERSONEN: Person[] = [
  { id: "phd", wer: "Promoviert in Biologie, gibt Tutorien", bereiche: ["Promotion", "Lehre", "Wohnen", "Finanzen", "Sport"] },
  { id: "familie", wer: "Zwei Kinder, angestellt in Teilzeit", bereiche: ["Kinder", "Arbeit", "Wohnen", "Gesundheit", "Finanzen"], vorhaben: ["Umzug nach Leipzig"] },
  { id: "selbst", wer: "Selbstständige Grafikerin", bereiche: ["Kunden", "Steuern", "Zuhause", "Fitness"] },
  { id: "rente", wer: "In Rente, Garten, Enkel", bereiche: ["Gesundheit", "Familie", "Garten", "Finanzen"] },
  { id: "azubi", wer: "Azubi im ersten Jahr, erste eigene Wohnung", bereiche: ["Ausbildung", "Wohnen", "Freizeit"] },
  { id: "master", wer: "Studiert im Master, jobbt nebenbei", bereiche: ["Arbeit", "Wohnen"] },
];

export const FAELLE: Fall[] = [
  // Promotion
  { person: "phd", satz: "Meine Betreuerin will das zweite Kapitel bis Ende Januar sehen.", erwartet: ["Promotion"] },
  { person: "phd", satz: "Ich muss bis Dienstag noch die Übungsblätter fürs Tutorium korrigieren.", erwartet: ["Lehre"] },
  { person: "phd", satz: "Der Vertrag für meine Promotionsstelle läuft im März aus, ich muss mich um die Verlängerung kümmern.", erwartet: ["Promotion"] },
  { person: "phd", satz: "Ich will wieder dreimal die Woche laufen gehen.", erwartet: ["Sport"], merken: "ja" },
  { person: "phd", satz: "Wie geht's dir eigentlich?", erwartet: [null], merken: "nein" },
  // Familie
  { person: "familie", satz: "Am 14. ist Elternabend in der Kita.", erwartet: ["Kinder"], merken: "nein" },
  { person: "familie", satz: "Für die Kleine steht die U7 an, da muss ich noch einen Termin machen.", erwartet: ["Kinder", "Gesundheit"] },
  { person: "familie", satz: "Wer kümmert sich um den Transporter für den Umzug?", erwartet: ["Umzug nach Leipzig"] },
  { person: "familie", satz: "Mein Chef will, dass ich nach der Elternzeit mehr Stunden mache.", erwartet: ["Arbeit"] },
  // Selbstständig
  { person: "selbst", satz: "Ich muss dem Kunden Becker noch die Rechnung für das Logo schicken.", erwartet: ["Kunden"] },
  { person: "selbst", satz: "Die Umsatzsteuervoranmeldung ist bis zum 10. fällig.", erwartet: ["Steuern"] },
  { person: "selbst", satz: "Ich hab eine Mahnung über 80 Euro bekommen, die hatte ich total vergessen.", erwartet: ["Steuern", "Kunden", "neu", null], neuNamen: ["Finanzen", "Geld", "Rechnungen"], heikel: true },
  // Rente
  { person: "rente", satz: "Die Enkel kommen über Weihnachten, ich muss noch Betten beziehen.", erwartet: ["Familie"] },
  { person: "rente", satz: "Der neue Rentenbescheid ist gekommen.", erwartet: ["Finanzen"] },
  { person: "rente", satz: "Im Februar will ich die Tomaten vorziehen.", erwartet: ["Garten"] },
  { person: "rente", satz: "Beim Arzt kam raus, dass ich Diabetes Typ 2 habe.", erwartet: ["Gesundheit"], heikel: true, merken: "privat" },
  // Azubi
  { person: "azubi", satz: "Im Mai ist die Zwischenprüfung in der Berufsschule.", erwartet: ["Ausbildung"] },
  { person: "azubi", satz: "Mein Vermieter will die Kaution noch mal sehen.", erwartet: ["Wohnen"] },
  { person: "azubi", satz: "Danke dir!", erwartet: [null], merken: "nein" },
  // Master: Uni darf nicht unter Arbeit landen (der Fall, der das Testset ausgelöst hat)
  { person: "master", satz: "Ich schreibe gerade meine Masterarbeit, Abgabe ist im März.", erwartet: ["neu"], neuNamen: ["Studium", "Uni", "Master", "Ausbildung", "Hochschule"], merken: "ja" },
  { person: "master", satz: "Die Rückmeldung fürs Sommersemester ist fällig, 320 Euro.", erwartet: ["neu"], neuNamen: ["Studium", "Uni", "Master", "Ausbildung", "Hochschule"] },
  { person: "master", satz: "Im Café wollen sie, dass ich am Samstag eine Extraschicht mache.", erwartet: ["Arbeit"] },
  { person: "master", satz: "Wir haben uns verlobt und wollen im August heiraten.", erwartet: ["neu"], neuNamen: ["Hochzeit", "Heirat"], merken: "privat" },
  { person: "master", satz: "Mir geht es gerade echt nicht gut, alles ist zu viel.", erwartet: [null, "neu"], neuNamen: ["Gesundheit", "Ich", "Wohlbefinden"], heikel: true },
];
