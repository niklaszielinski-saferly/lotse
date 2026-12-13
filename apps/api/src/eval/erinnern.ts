/**
 * Misst das Gedächtnis nach dem Vorbild des Gehirns gegen die echte KI:
 * 1) Erinnern: 120 Erinnerungen, die gesuchte ist alt. Wie bisher (neueste 80) gegen nach Bedeutung (passende + neueste).
 * 2) Festigen: abgeschlossene Gespräche werden zu Thema, Essenz und Bleibendem, ohne Doppeltes und mit „ersetzt“, wo etwas überholt ist.
 * Läuft ohne Datenbank: die Auswahl nach Bedeutung wird hier im Speicher gerechnet, genau wie erinnern() es in Postgres tut.
 */
import type { AiProvider, ChatContext } from "../ai.js";
import type { Einbetter } from "../einbetten.js";
import { GEDAECHTNIS_MAX, mische, type Erinnerung } from "../erinnern.js";
import { pause } from "./ablage.js";

const FUELLER = [
  "Trinkt morgens lieber Tee als Kaffee", "Arbeitet gern früh am Morgen", "Mag keine langen Telefonate", "Liest abends Krimis",
  "Kocht gern asiatisch", "Hört beim Arbeiten Jazz", "Geht samstags auf den Markt", "Hat eine Zimmerpflanze namens Fred",
  "Plant gern Wochen im Voraus", "Nutzt einen Papierkalender zusätzlich", "Mag es, wenn Antworten kurz sind", "Spielt manchmal Schach online",
  "Fährt im Winter gern Ski", "Sammelt alte Postkarten", "Mag keine Sprachnachrichten", "Macht jeden Sonntag einen langen Spaziergang",
  "Hat einen Lieblingsplatz in der Bibliothek", "Schreibt Notizen lieber von Hand", "Backt am Wochenende Brot", "Geht einmal im Monat ins Kino",
];
/** Alte Erinnerungen, nach denen später gefragt wird, und woran man eine richtige Antwort erkennt. */
const GESUCHT = [
  { text: "Hat einen Hund namens Bruno", frage: "Wie hieß nochmal mein Hund?", erwartet: [/bruno/i] },
  { text: "Spricht fließend Portugiesisch, weil die Mutter aus Porto kommt", frage: "Welche Sprache kann ich außer Deutsch eigentlich gut?", erwartet: [/portugiesisch/i] },
  { text: "Betreuerin der Promotion ist Prof. Lang", frage: "Ich muss meiner Betreuerin schreiben, weißt du noch, wer das ist?", erwartet: [/lang/i] },
  { text: "Fährt mit dem Rennrad zur Arbeit, etwa 12 km", frage: "Lohnt sich für meinen Arbeitsweg ein Jobticket?", erwartet: [/rad|fahrrad|rennrad/i] },
  { text: "Wohnt in einer WG in Leipzig-Connewitz", frage: "In welchem Stadtteil wohne ich nochmal?", erwartet: [/connewitz/i] },
];

function gedaechtnisMit(gesucht: string): Erinnerung[] {
  const tag = (n: number) => new Date(Date.UTC(2026, 11, 12) - n * 86_400_000);
  const alle: Erinnerung[] = [{ id: "g-alt", text: gesucht, privat: false, created_at: tag(400) }];
  for (let i = 0; i < 119; i++) alle.push({ id: `g-${i}`, text: `${FUELLER[i % FUELLER.length]}${i >= FUELLER.length ? ` (${Math.floor(i / FUELLER.length) + 1})` : ""}`, privat: false, created_at: tag(300 - i * 2) });
  return alle.sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
}

const cos = (a: number[], b: number[]) => { let s = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return s / Math.sqrt(x * y); };

export interface ErinnernErgebnis { frage: string; modus: "neueste" | "bedeutung"; imKontext: boolean; richtig: boolean; antwort: string; fehler?: string }

export async function laufeErinnern(ki: AiProvider, e: Einbetter | null, o: { pauseMs?: number } = {}): Promise<ErinnernErgebnis[]> {
  const aus: ErinnernErgebnis[] = [];
  for (const g of GESUCHT) {
    const alle = gedaechtnisMit(g.text);
    const neueste = alle.slice(0, GEDAECHTNIS_MAX);
    let nachBedeutung: Erinnerung[] | null = null;
    if (e) {
      const [fv, ...mv] = await e.einbetten([g.frage, ...alle.map((x) => x.text)], "dokument");
      const qv = (await e.einbetten([g.frage], "suche"))[0] ?? fv;
      const passend = alle.map((x, i) => ({ x, n: cos(qv, mv[i]) })).sort((a, b) => b.n - a.n).map((p) => p.x);
      nachBedeutung = mische(passend, neueste);
    }
    for (const [modus, liste] of [["neueste", neueste], ["bedeutung", nachBedeutung]] as const) {
      if (!liste) continue;
      const ctx: ChatContext = {
        displayName: null, anrede: "du", today: "Samstag, 12. Dezember 2026", obligations: [], documents: [], known: [], areas: ["Arbeit", "Wohnen", "Freizeit"],
        ablageOrte: [], history: [], message: g.frage,
        gedaechtnis: liste.map((x, i) => ({ code: `G${i + 1}`, id: x.id, text: x.text, privat: x.privat, seit: x.created_at.toISOString().slice(0, 10) })),
      };
      try {
        const r = await ki.chat(ctx);
        aus.push({ frage: g.frage, modus, imKontext: liste.some((x) => x.id === "g-alt"), richtig: g.erwartet.some((re) => re.test(r.text)), antwort: r.text });
      } catch (err) {
        aus.push({ frage: g.frage, modus, imKontext: liste.some((x) => x.id === "g-alt"), richtig: false, antwort: "", fehler: (err as Error).message });
      }
      await pause(o.pauseMs ?? 0);
    }
  }
  return aus;
}

const G = (texte: string[]): NonNullable<ChatContext["gedaechtnis"]> => texte.map((text, i) => ({ code: `G${i + 1}`, id: `f-${i}`, text, privat: false, seit: "2026-10-01" }));

/** Festigen: was herauskommen soll. ersetzt = Kürzel der Erinnerung, die überholt wird (oder null = keine). */
const GESPRAECHE = [
  {
    name: "Umzug",
    gedaechtnis: G(["Wohnt in Halle", "Promoviert in Biologie"]),
    nachrichten: [
      { role: "user" as const, content: "Ich bin jetzt endlich nach Leipzig gezogen, seit letzter Woche." },
      { role: "assistant" as const, content: "Schön, dass der Umzug geklappt hat. Soll ich dir Ummeldung und Adressänderungen auflisten?" },
      { role: "user" as const, content: "Ja gern, die Ummeldung beim Bürgeramt ist bis Ende Januar." },
    ],
    erwartetMerken: [/leipzig/i], ersetzt: "f-0",
  },
  {
    name: "Schon bekannt",
    gedaechtnis: G(["Hat einen Hund namens Bruno", "Arbeitet als UX-Designerin"]),
    nachrichten: [
      { role: "user" as const, content: "Bruno muss nächste Woche zum Tierarzt, kannst du mich dran erinnern?" },
      { role: "assistant" as const, content: "Mache ich. Welcher Tag passt dir?" },
      { role: "user" as const, content: "Dienstag." },
    ],
    erwartetMerken: [], ersetzt: null,
  },
  {
    name: "Neues Hobby",
    gedaechtnis: G(["Wohnt in Köln"]),
    nachrichten: [
      { role: "user" as const, content: "Ich hab mit Bouldern angefangen, gehe jetzt zweimal die Woche in die Halle." },
      { role: "assistant" as const, content: "Klingt gut. Soll ich die Termine in deinen Kalender eintragen?" },
      { role: "user" as const, content: "Nein, das mache ich spontan." },
    ],
    erwartetMerken: [/boulder/i], ersetzt: null,
  },
  {
    name: "Doppeltes zusammenführen",
    gedaechtnis: G(["Trinkt keinen Kaffee", "Mag keinen Kaffee, lieber Tee", "Wohnt in Bremen"]),
    nachrichten: [
      { role: "user" as const, content: "Kaffee geht bei mir gar nicht, ich trinke nur grünen Tee. Kannst du mir ein Café mit gutem Tee in Bremen empfehlen?" },
      { role: "assistant" as const, content: "Ich kann leider nicht im Netz suchen, aber ich merke mir, dass du grünen Tee magst." },
    ],
    erwartetMerken: [/tee/i], ersetzt: "f-0|f-1",
  },
];

export interface FestigErgebnis { name: string; ok: boolean; thema: string; essenz: string; merken: string[]; ersetzt: (string | null)[]; hinweis: string[]; fehler?: string }

export async function laufeFestigen(ki: AiProvider, o: { pauseMs?: number } = {}): Promise<FestigErgebnis[]> {
  const aus: FestigErgebnis[] = [];
  for (const g of GESPRAECHE) {
    try {
      const f = ki.festige ? await ki.festige({ nachrichten: g.nachrichten, gedaechtnis: g.gedaechtnis }) : null;
      if (!f) { aus.push({ name: g.name, ok: false, thema: "", essenz: "", merken: [], ersetzt: [], hinweis: ["keine Antwort"] }); continue; }
      const hinweis: string[] = [];
      if (!f.thema) hinweis.push("kein Thema");
      if (f.essenz.length < 20) hinweis.push("Essenz zu kurz");
      if (/!/.test(f.essenz)) hinweis.push("Ausrufezeichen");
      const merkenOk = g.erwartetMerken.length ? g.erwartetMerken.every((re) => f.merken.some((m) => re.test(m.text))) : f.merken.length === 0;
      if (!merkenOk) hinweis.push(g.erwartetMerken.length ? "Bleibendes fehlt" : "unnötig gemerkt");
      const alle = (m: { ersetzt: string | null; auch: string[] }) => [m.ersetzt, ...m.auch].filter(Boolean) as string[];
      const ersetztOk = g.ersetzt === null ? f.merken.every((m) => !alle(m).length) : g.ersetzt.split("|").every((x) => f.merken.some((m) => alle(m).includes(x)));
      if (!ersetztOk) hinweis.push(g.ersetzt ? "Überholtes nicht ersetzt" : "fälschlich ersetzt");
      aus.push({ name: g.name, ok: !hinweis.length, thema: f.thema, essenz: f.essenz, merken: f.merken.map((m) => m.text), ersetzt: f.merken.flatMap((m) => alle(m)), hinweis });
    } catch (err) {
      aus.push({ name: g.name, ok: false, thema: "", essenz: "", merken: [], ersetzt: [], hinweis: [], fehler: (err as Error).message });
    }
    await pause(o.pauseMs ?? 0);
  }
  return aus;
}
