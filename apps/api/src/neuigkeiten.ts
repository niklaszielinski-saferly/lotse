/**
 * „Neu bei Pearl“: was sich geändert hat, in ruhigen, kurzen Sätzen. Neueste zuerst.
 * Ein Eintrag kommt erst dazu, wenn die Sache live ist. Die id bleibt für immer gleich,
 * weil sich die App die zuletzt gesehene id merkt.
 */
export interface Neuigkeit { id: string; datum: string; titel: string; text: string; wo?: string }

export const NEUIGKEITEN: readonly Neuigkeit[] = [
  { id: "2026-12-13-tagesfrage", datum: "2026-12-13", titel: "Gibt's was Neues?", wo: "jetzt",
    text: "Abends fragt Pearl einmal, ob es was Neues gibt. Fünf Minuten für dich: was war, was kommt, was dich beschäftigt. Pearl bleibt so auch bei dem auf dem Stand, was nicht per Mail kommt, und du kannst alles im Tagebuch nachlesen. Freiwillig, ohne Zähler, „Heute nicht“ reicht. Zeit und Rhythmus stellst du unter Einstellungen ein." },
  { id: "2026-12-13-handeln", datum: "2026-12-13", titel: "Direkt aus der Aufgabe handeln", wo: "jetzt",
    text: "Neben „Erledigt“ steht jetzt, was sich tun lässt: Überweisungsdaten zum Kopieren, eine Antwort oder eine Bitte um mehr Zeit, vorgeschrieben zum Senden über deine eigene Mail-App. Passt eine Zahlung gerade nicht, schreibt Pearl die Bitte um Raten oder Aufschub vor und merkt sich die neue Frist. Abgeschickt und überwiesen wird nur von dir." },
  { id: "2026-12-13-aufraeumen", datum: "2026-12-13", titel: "Großes Aufräumen", wo: "aufraeumen",
    text: "Pearl schaut einmal über alles, was sie von dir kennt, und zeigt, was sich aufräumen lässt: im Leben, etwa Doppeltes, lange Offenes oder viel Rauschen aus einer Quelle, und in Pearl selbst. Wo sie unsicher ist, fragt sie nach. Was sie selbst ordnen darf, macht sie erst nach deinem Ja." },
  { id: "2026-12-13-sprechweise", datum: "2026-12-13", titel: "Wie Pearl mit dir spricht", wo: "mehr",
    text: "Unter Einstellungen bei Pearl wählst du, wie sie im Gespräch klingt: knapp, trocken, warm oder ausführlicher erklärend. Oder du beschreibst es in eigenen Worten. Bei ernsten Themen bleibt sie immer sachlich." },
  { id: "2026-12-13-suche", datum: "2026-12-13", titel: "Suche nach Bedeutung", wo: "suche",
    text: "Die Suche findet jetzt auch Dokumente, in denen dein Wort gar nicht vorkommt, die aber inhaltlich passen. Solche Treffer sind mit „passt inhaltlich“ markiert. Pearl nutzt dieselbe Suche, wenn sie im Gespräch nachsieht." },
  { id: "2026-12-13-pearl", datum: "2026-12-13", titel: "Die App heißt jetzt Pearl",
    text: "Du fragst Pearl, also heißt die App auch so. Unnoise bleibt der Name dahinter, an deinen Daten, deinem Tarif und deinem Zugang ändert sich nichts. Liegt die App auf deinem Home-Bildschirm, füg sie einmal neu hinzu, dann steht dort Pearl." },
  { id: "2026-12-13-runde", datum: "2026-12-13", titel: "Deine Runde am Morgen", wo: "jetzt",
    text: "Jeden Morgen stellt Pearl zusammen, was heute dran ist: was dein Ja braucht, was bald fällig ist und was neu angekommen ist. Höchstens sechs Punkte, die du nacheinander durchgehst. Unter „Aktivität“ siehst du, was passiert ist." },
  { id: "2026-12-13-ordnung", datum: "2026-12-13", titel: "Übersicht, Kalender, Pearl, Suche",
    text: "Pearl ist neu geordnet: dein Leben in Bereichen auf der Übersicht, alles mit Datum im Kalender, Pearl zum Reden und eine Suche über alles. Die Einstellungen findest du hinter deinem Profilbild." },
  { id: "2026-12-13-look", datum: "2026-12-13", titel: "Ein ruhigerer Look",
    text: "Klarere Schrift, mehr Luft, Glas statt Effekte. Unter „Aussehen“ kannst du auch einen anderen Look wählen." },
  { id: "2026-12-12-werkzeuge", datum: "2026-12-12", titel: "Pearl sieht selbst nach", wo: "gespraech",
    text: "Wenn du etwas fragst, sucht Pearl in deinen Dokumenten, Fristen und Verträgen nach und zeigt, woher die Antwort kommt. Termine schlägt sie nur vor, eingetragen wird erst mit deinem Ja." },
  { id: "2026-12-12-bereiche", datum: "2026-12-12", titel: "Bereiche, die zu deinem Leben passen",
    text: "Ob Studium, Laufen oder Familie: Neue Bereiche bekommen eine passende Grundart, damit Ziele, Fristen und Dokumente richtig zusammenfinden." },
  { id: "2026-12-12-gedaechtnis", datum: "2026-12-12", titel: "Was Pearl über dich weiß",
    text: "Pearl merkt sich Wichtiges aus euren Gesprächen, immer mit Quelle. In den Einstellungen siehst du alles und kannst es ändern oder löschen. Privates bleibt privat." },
];

/** Wie viele Einträge neuer sind als der zuletzt gesehene. Wer noch nie geschaut hat, sieht höchstens drei als neu. */
export function ungelesen(gesehen: unknown, liste: readonly Neuigkeit[] = NEUIGKEITEN): number {
  const i = typeof gesehen === "string" ? liste.findIndex((n) => n.id === gesehen) : -1;
  return i >= 0 ? i : Math.min(3, liste.length);
}
