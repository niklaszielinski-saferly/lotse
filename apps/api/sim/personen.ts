/**
 * Synthetische Nutzer: vier typische Menschen mit realistischem Postfach.
 * Jede Mail trägt ihre "Wahrheit" (was Pearl darin finden sollte), damit die KI-Attrappe passend antwortet.
 */
export interface Wahrheit {
  summary: string; sender: string; kind: "person" | "organisation" | "behoerde"; area: string;
  urgency: "gruen" | "gelb" | "rot"; werbung?: boolean;
  tasks?: { kind: "frist" | "zahlung" | "kuendigung" | "termin" | "antwort" | "sonstiges"; title: string; inTagen: number | null; cents?: number }[];
}
export interface SimMail { from: string; subject: string; text: string; news: boolean; wahr: Wahrheit | null; tageAlt: number }
export interface Brief { datei: string; wahr: Wahrheit; amTag: number }
export interface Person {
  key: string; name: string; email: string; alter: number; beschreibung: string;
  ankommen: { chips: number[]; text: string };
  postfach: { proTag: number; newsAnteil: number; startTage: number } | null;
  kalender: boolean;
  briefe: Brief[];
  /** Wie oft die Person die App öffnet: an welchen Tagen (0 = Anmeldetag) */
  oeffnet: (tag: number) => boolean;
  /** Anteil offener Aufgaben, die die Person beim Öffnen abhakt */
  fleiss: number;
  fragen: string[];
  schaufensterFragen?: string[];
  /** Ab diesem Tag bucht die Person Pearl (mit KI). Ohne: bleibt nach dem Kennenlernen Free ohne KI. */
  zahltAbTag?: number;
  /** Antworten auf die Tagesfrage: was nicht in den Mails steht, mit einer Nachfrage später und dem Wort, das in der Antwort stehen muss. */
  tagebuch?: { text: string; frage: string; muss: string }[];
  /** Eigene Post dieser Person (Runde 5). Gibt es sie, kommen dazu nur allgemeine Rechnungen statt der gemeinsamen Vorlagen. */
  post?: { from: string; subject: string; text: string; w: Wahrheit }[];
}

const NEWS = [
  ["Zalando <info@service-mail.zalando.de>", "Nur heute: 30 % auf Winterjacken"], ["Amazon.de <store-news@amazon.de>", "Angebote für dich"],
  ["MediaMarkt <newsletter@mediamarkt.de>", "Black Week geht weiter"], ["LinkedIn <messages-noreply@linkedin.com>", "Du wurdest in 9 Suchen gefunden"],
  ["Spotify <no-reply@spotify.com>", "Dein Wrapped ist da"], ["Lieferando <noreply@lieferando.de>", "Hunger? 5 € Rabatt"],
  ["Medium Daily Digest <noreply@medium.com>", "Stories for you"], ["Deutsche Bahn <angebote@bahn.de>", "Sparpreise für den Winter"],
  ["IKEA Family <ikea@news.ikea.de>", "Neue Ideen fürs Wohnzimmer"], ["Airbnb <express@airbnb.com>", "Ziele für dein nächstes Wochenende"],
  ["Notion <team@makenotion.com>", "What's new in Notion"], ["Product Hunt <hello@producthunt.com>", "Top products this week"],
  ["Otto <newsletter@otto.de>", "Deine Wunschliste ist im Angebot"], ["Netflix <info@mailer.netflix.com>", "Neu auf Netflix"],
] as const;

const KEIN_TODO: [string, string, string, string][] = [
  ["Amazon.de <versandbestaetigung@amazon.de>", "Ihre Bestellung wurde versandt", "Dein Paket ist unterwegs und kommt morgen.", "Einkauf"],
  ["PayPal <service@paypal.de>", "Beleg für Ihre Zahlung an Uber", "Du hast 14,20 € an Uber bezahlt.", "Geld"],
  ["Uber Receipts <noreply@uber.com>", "Deine Fahrt am Donnerstag", "Fahrtbeleg über 14,20 €.", "Geld"],
  ["N26 <no-reply@n26.com>", "Dein Kontoauszug ist da", "Der Kontoauszug für November liegt in der App.", "Geld"],
  ["DHL Paket <noreply@dhl.de>", "Ihre Sendung wurde zugestellt", "Das Paket liegt beim Nachbarn.", "Einkauf"],
  ["Apple <no_reply@email.apple.com>", "Deine Rechnung von Apple", "iCloud+ 2,99 € wurde abgebucht.", "Geld"],
];

const TODO: { from: string; subject: string; text: string; w: Wahrheit }[] = [
  { from: "Telekom <rechnung@telekom.de>", subject: "Ihre Telekom Rechnung Dezember", text: "Rechnungsbetrag 49,95 €, Abbuchung am 20.", w: { summary: "Die Telekom-Rechnung über 49,95 € wird am 20. abgebucht. Nichts zu tun.", sender: "Telekom", kind: "organisation", area: "Verträge", urgency: "gruen" } },
  { from: "Stadtwerke Nürnberg <service@n-ergie.de>", subject: "Neuer Abschlag ab Januar", text: "Ihr Abschlag steigt auf 96 €. Bei Fragen melden Sie sich bis zum 31.12.", w: { summary: "Der Stromabschlag steigt ab Januar auf 96 € im Monat. Prüfen lohnt sich, ob der Anbieter noch passt.", sender: "N-ERGIE", kind: "organisation", area: "Wohnen", urgency: "gelb", tasks: [{ kind: "frist", title: "Abschlagserhöhung prüfen", inTagen: 18 }] } },
  { from: "HUK-COBURG <service@huk.de>", subject: "Beitragsanpassung Ihrer Kfz-Versicherung", text: "Ihr Beitrag steigt um 12 %. Sonderkündigungsrecht bis 4 Wochen nach Zugang.", w: { summary: "Die Kfz-Versicherung wird 12 % teurer. Du kannst innerhalb von vier Wochen kündigen.", sender: "HUK-COBURG", kind: "organisation", area: "Auto", urgency: "gelb", tasks: [{ kind: "kuendigung", title: "Sonderkündigung Kfz-Versicherung prüfen", inTagen: 28 }] } },
  { from: "Finanzamt Nürnberg <poststelle@fa-n.bayern.de>", subject: "Anforderung von Unterlagen zur Einkommensteuer", text: "Bitte reichen Sie bis zum genannten Datum die Belege ein.", w: { summary: "Das Finanzamt möchte Belege zur Steuererklärung sehen, innerhalb von zwei Wochen.", sender: "Finanzamt Nürnberg", kind: "behoerde", area: "Steuern", urgency: "rot", tasks: [{ kind: "frist", title: "Belege ans Finanzamt schicken", inTagen: 14 }] } },
  { from: "Praxis Dr. Weber <termine@praxis-weber.de>", subject: "Terminbestätigung", text: "Ihr Termin am Donnerstag um 9:30 Uhr ist bestätigt.", w: { summary: "Arzttermin bei Dr. Weber am Donnerstag um 9:30 Uhr.", sender: "Praxis Dr. Weber", kind: "organisation", area: "Gesundheit", urgency: "gelb", tasks: [{ kind: "termin", title: "Termin bei Dr. Weber", inTagen: 4 }] } },
  { from: "Sabine Krause <sabine.krause@gmx.de>", subject: "Wohnung: Ablesung der Heizung", text: "Hallo, passt dir nächste Woche Dienstag für die Ablesung? Viele Grüße", w: { summary: "Die Vermieterin fragt, ob Dienstag für die Heizungsablesung passt.", sender: "Sabine Krause", kind: "person", area: "Wohnen", urgency: "gelb", tasks: [{ kind: "antwort", title: "Sabine wegen Ablesung antworten", inTagen: 3 }] } },
  { from: "FitX <service@fitx.de>", subject: "Wichtige Information zu deiner Mitgliedschaft", text: "Ab Februar beträgt dein Beitrag 29,99 €. Du kannst bis 31.01. kündigen.", w: { summary: "FitX erhöht den Beitrag auf 29,99 €. Kündigen geht bis Ende Januar.", sender: "FitX", kind: "organisation", area: "Verträge", urgency: "gelb", tasks: [{ kind: "kuendigung", title: "FitX kündigen oder behalten", inTagen: 45 }] } },
  { from: "Max Bauer <max.bauer@gmail.com>", subject: "Samstag?", text: "Hey, hast du Samstag Zeit für Bouldern? Sag kurz Bescheid.", w: { summary: "Max fragt, ob du Samstag Zeit zum Bouldern hast.", sender: "Max Bauer", kind: "person", area: "Freunde", urgency: "gruen", tasks: [{ kind: "antwort", title: "Max wegen Samstag antworten", inTagen: 2 }] } },
  { from: "Vodafone <rechnung@vodafone.de>", subject: "Ihre Mobilfunkrechnung", text: "Betrag 24,99 €. Ihr Vertrag verlängert sich am 01.03. automatisch.", w: { summary: "Mobilfunkrechnung über 24,99 €. Der Vertrag verlängert sich im März automatisch.", sender: "Vodafone", kind: "organisation", area: "Verträge", urgency: "gruen", tasks: [{ kind: "kuendigung", title: "Vodafone-Verlängerung prüfen", inTagen: 60 }] } },
  { from: "Packstation <noreply@dhl.de>", subject: "Paket liegt zur Abholung bereit", text: "Abholung bis Freitag in der Packstation 142.", w: { summary: "Ein Paket wartet in der Packstation 142, abholen bis Freitag.", sender: "DHL", kind: "organisation", area: "Einkauf", urgency: "gelb", tasks: [{ kind: "frist", title: "Paket an der Packstation abholen", inTagen: 5 }] } },
  { from: "Kita Sonnenschein <leitung@kita-sonnenschein.de>", subject: "Elternabend und Weihnachtsfeier", text: "Elternabend am Mittwoch 19 Uhr, bitte Plätzchen mitbringen.", w: { summary: "Elternabend am Mittwoch um 19 Uhr, Plätzchen mitbringen.", sender: "Kita Sonnenschein", kind: "organisation", area: "Familie", urgency: "gelb", tasks: [{ kind: "termin", title: "Elternabend Kita", inTagen: 3 }, { kind: "sonstiges", title: "Plätzchen für die Kita backen", inTagen: 2 }] } },
  { from: "Steuerberatung Lang <kanzlei@lang-stb.de>", subject: "Rückfrage zu Ihren Belegen", text: "Können Sie uns die Rechnung vom Oktober noch schicken?", w: { summary: "Die Steuerberaterin braucht noch die Rechnung vom Oktober.", sender: "Steuerberatung Lang", kind: "organisation", area: "Firma", urgency: "gelb", tasks: [{ kind: "antwort", title: "Oktober-Rechnung an die Steuerberaterin", inTagen: 5 }] } },
  { from: "Studierendenwerk Erlangen-Nürnberg <bafoeg@werkswelt.de>", subject: "BAföG: fehlende Unterlagen", text: "Bitte reichen Sie den Einkommensnachweis Ihrer Eltern nach.", w: { summary: "Für den BAföG-Antrag fehlt der Einkommensnachweis deiner Eltern.", sender: "Studierendenwerk", kind: "behoerde", area: "Studium", urgency: "rot", tasks: [{ kind: "frist", title: "Einkommensnachweis fürs BAföG nachreichen", inTagen: 10 }] } },
];

/** Zufall mit Startwert, damit jeder Lauf gleich ist. */
export function zufall(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

const zuletzt = new Map<string, number>();
/** Die Mails eines Tages (tagAlt: wie viele Tage vor "heute" sie kamen). */
export function mailsFuer(p: Person, tagAlt: number, r: () => number, nr: { n: number }, heute = 0): SimMail[] {
  const abs = heute - tagAlt;
  if (!p.postfach) return [];
  const anzahl = Math.max(0, Math.round(p.postfach.proTag * (0.6 + r() * 0.8)));
  const out: SimMail[] = [];
  for (let i = 0; i < anzahl; i++) {
    const n = ++nr.n;
    if (r() < p.postfach.newsAnteil) {
      const [from, subject] = NEWS[Math.floor(r() * NEWS.length)];
      out.push({ from, subject: `${subject} (${n})`, text: "Entdecke jetzt unsere Angebote.", news: true, wahr: null, tageAlt: tagAlt });
    } else if (r() < 0.55) {
      const [from, subject, text, area] = KEIN_TODO[Math.floor(r() * KEIN_TODO.length)];
      const name = from.replace(/\s*<.*$/, "");
      out.push({ from, subject: `${subject} (${n})`, text, news: false, tageAlt: tagAlt, wahr: { summary: text, sender: name, kind: "organisation", area, urgency: "gruen" } });
    } else {
      const passend = p.post?.length ? [...p.post, ...TODO.filter((t) => /Telekom|Vodafone|FitX/.test(t.from))] : TODO.filter((t) => p.key === "aylin" || !t.from.startsWith("Kita")).filter((t) => p.key === "lena" || !t.from.startsWith("Studierendenwerk")).filter((t) => p.key === "jonas" || !t.from.startsWith("Steuerberatung"));
      // Dieselbe Stelle schreibt nicht ständig wegen derselben Sache: jede Vorlage höchstens alle 20 Tage
      const frei = passend.filter((t) => { const z = zuletzt.get(`${p.key}|${t.from}`); return z === undefined || z <= abs - 20; });
      if (!frei.length) { const [from, subject, text, area] = KEIN_TODO[Math.floor(r() * KEIN_TODO.length)]; out.push({ from, subject: `${subject} (${n})`, text, news: false, tageAlt: tagAlt, wahr: { summary: text, sender: from.replace(/\s*<.*$/, ""), kind: "organisation", area, urgency: "gruen" } }); continue; }
      const t = frei[Math.floor(r() * frei.length)];
      zuletzt.set(`${p.key}|${t.from}`, abs);
      out.push({ from: t.from, subject: `${t.subject} (${n})`, text: t.text, news: false, tageAlt: tagAlt, wahr: t.w });
    }
  }
  return out;
}

export const PERSONEN: Person[] = [
  {
    key: "jonas", zahltAbTag: 3, name: "Jonas", email: "jonas@sim.de", alter: 32,
    beschreibung: "Gründer, volles iCloud-Postfach (rund 26 Mails am Tag, viel Werbung), verbindet Postfach und Kalender am ersten Abend, schaut täglich rein.",
    ankommen: { chips: [0, 1, 3], text: "Ich gründe gerade eine Firma und verliere bei Rechnungen und Fristen den Überblick." },
    postfach: { proTag: 26, newsAnteil: 0.6, startTage: 30 }, kalender: true, briefe: [],
    oeffnet: () => true, fleiss: 0.5,
    tagebuch: [
      { text: "Hab heute die Zusage für die Wohnung in Gostenhof bekommen, Umzug ist am 1. Februar.", frage: "Wann ziehe ich um?", muss: "Februar" },
      { text: "Mein Bruder Felix hat am 20. Januar Geburtstag, ich will ihm ein Konzertticket schenken.", frage: "Wann hat Felix Geburtstag?", muss: "20" },
      { text: "Ab nächster Woche gehe ich dienstags und donnerstags bouldern, das tut mir gut.", frage: "An welchen Tagen gehe ich bouldern?", muss: "dienstag" },
    ],
    fragen: ["Was muss ich diese Woche erledigen?", "Welche Verträge laufen bald aus?", "Kannst du der Steuerberaterin antworten?"],
  },
  {
    key: "lena", name: "Lena", email: "lena@sim.de", alter: 23,
    beschreibung: "Studentin, wenig Mails (rund 8 am Tag), BAföG, Handyvertrag, Fitnessstudio. Öffnet die App jeden zweiten Tag, hakt wenig ab.",
    ankommen: { chips: [2, 4], text: "Ich studiere und will BAföG und meine Verträge im Griff haben." },
    postfach: { proTag: 8, newsAnteil: 0.5, startTage: 30 }, kalender: true,
    briefe: [{ datei: "Mietvertrag Nachtrag", amTag: 2, wahr: { summary: "Die Vermieterin schickt einen Nachtrag zum Mietvertrag. Unterschreiben und bis Monatsende zurückschicken.", sender: "Hausverwaltung Roth", kind: "organisation", area: "Wohnen", urgency: "gelb", tasks: [{ kind: "frist", title: "Nachtrag unterschrieben zurückschicken", inTagen: 12 }] } }],
    oeffnet: (t) => t % 2 === 0, fleiss: 0.3,
    tagebuch: [
      { text: "Die Statistikprüfung ist am 3. Februar, ich lerne jetzt jeden Abend.", frage: "Wann ist meine Statistikprüfung?", muss: "Februar" },
      { text: "Ich arbeite jetzt mittwochs im Café Mondschein, 12 € die Stunde.", frage: "Wo arbeite ich mittwochs?", muss: "Mondschein" },
      { text: "Meine Mitbewohnerin zieht im März aus, wir suchen jemand Neues.", frage: "Wann zieht meine Mitbewohnerin aus?", muss: "März" },
    ],
    fragen: ["Muss ich beim BAföG noch was machen?", "Wie kündige ich FitX?"],
  },
  {
    key: "aylin", zahltAbTag: 3, name: "Aylin", email: "aylin@sim.de", alter: 41,
    beschreibung: "Mutter von zwei Kindern, rund 12 Mails am Tag, fotografiert Briefe von Krankenkasse und Hausverwaltung. Öffnet täglich, sehr gewissenhaft.",
    ankommen: { chips: [1, 2, 5], text: "Zwischen Kita, Arbeit und Papierkram brauche ich jemanden, der mitdenkt." },
    postfach: { proTag: 12, newsAnteil: 0.45, startTage: 30 }, kalender: true,
    briefe: [
      { datei: "AOK Beitragsbescheid", amTag: 0, wahr: { summary: "Die AOK bestätigt den neuen Beitrag ab Januar. Nichts zu tun.", sender: "AOK Bayern", kind: "organisation", area: "Gesundheit", urgency: "gruen" } },
      { datei: "Nebenkostenabrechnung 2025", amTag: 0, wahr: { summary: "Nachzahlung von 312,40 € aus der Nebenkostenabrechnung, fällig in vier Wochen.", sender: "Hausverwaltung Meier", kind: "organisation", area: "Wohnen", urgency: "gelb", tasks: [{ kind: "zahlung", title: "Nebenkosten nachzahlen", inTagen: 28, cents: 31240 }] } },
      { datei: "Schule Elternbrief Klassenfahrt", amTag: 4, wahr: { summary: "Anmeldung zur Klassenfahrt und 180 € Anzahlung bis in zwei Wochen.", sender: "Grundschule am Park", kind: "organisation", area: "Familie", urgency: "gelb", tasks: [{ kind: "frist", title: "Klassenfahrt anmelden", inTagen: 14 }, { kind: "zahlung", title: "Anzahlung Klassenfahrt", inTagen: 14, cents: 18000 }] } },
    ],
    oeffnet: () => true, fleiss: 0.8,
    tagebuch: [
      { text: "Elif braucht neue Turnschuhe in Größe 31, und Emre hat ab jetzt mittwochs um 16 Uhr Schwimmkurs.", frage: "Welche Schuhgröße hat Elif?", muss: "31" },
      { text: "Wir wollen im Sommer nach Izmir fliegen, ich will spätestens im März buchen.", frage: "Bis wann wollte ich den Urlaub buchen?", muss: "März" },
      { text: "Mein Chef hat mir die Teamleitung angeboten, ich habe bis Freitag Bedenkzeit.", frage: "Bis wann muss ich mich wegen der Teamleitung entscheiden?", muss: "Freitag" },
    ],
    fragen: ["Was steht diese Woche für die Kinder an?", "Ist die Nebenkostennachzahlung normal?"],
    schaufensterFragen: ["Was muss ich diesen Monat bezahlen?", "Was hat die AOK geschrieben?", "Was kann ich getrost liegen lassen?"],
  },
  {
    key: "herbert", name: "Herbert", email: "herbert@sim.de", alter: 68,
    beschreibung: "Rentner ohne Postfach-Anbindung, fotografiert seine Briefe. Öffnet die App dreimal die Woche und fragt Pearl viel.",
    ankommen: { chips: [3], text: "Ich bekomme viele Briefe von Ämtern und verstehe nicht alles." },
    postfach: null, kalender: false,
    briefe: [
      { datei: "Rentenanpassung Deutsche Rentenversicherung", amTag: 0, wahr: { summary: "Die Rente steigt ab Juli um 3,7 %. Nichts zu tun.", sender: "Deutsche Rentenversicherung", kind: "behoerde", area: "Rente", urgency: "gruen" } },
      { datei: "Arztbrief Kardiologie", amTag: 1, wahr: { summary: "Befund aus der Kardiologie, Kontrolltermin in drei Monaten vereinbaren.", sender: "Klinikum Nürnberg", kind: "organisation", area: "Gesundheit", urgency: "gelb", tasks: [{ kind: "termin", title: "Kontrolltermin Kardiologie vereinbaren", inTagen: 20 }] } },
      { datei: "Grundsteuerbescheid", amTag: 3, wahr: { summary: "Neuer Grundsteuerbescheid. Einspruch ist innerhalb eines Monats möglich.", sender: "Stadt Nürnberg", kind: "behoerde", area: "Wohnen", urgency: "gelb", tasks: [{ kind: "frist", title: "Grundsteuerbescheid prüfen, Einspruchsfrist", inTagen: 30 }] } },
      { datei: "Mahnung Stadtwerke", amTag: 8, wahr: { summary: "Mahnung über 84,50 €, zahlbar innerhalb einer Woche, sonst Mahngebühr.", sender: "N-ERGIE", kind: "organisation", area: "Wohnen", urgency: "rot", tasks: [{ kind: "zahlung", title: "Stadtwerke-Mahnung bezahlen", inTagen: 7, cents: 8450 }] } },
    ],
    oeffnet: (t) => [0, 1, 3, 5, 8, 10, 12, 15].includes(t), fleiss: 0.6,
    tagebuch: [
      { text: "Meine Tochter Petra kommt Weihnachten mit den Enkeln, ich muss das Gästezimmer herrichten.", frage: "Wer kommt an Weihnachten zu mir?", muss: "Petra" },
      { text: "Der Hörgeräteakustiker sagt, die Batterien halten etwa 10 Tage.", frage: "Wie lange halten meine Hörgerätebatterien?", muss: "10" },
      { text: "Donnerstags ist Skat im Seniorentreff, da will ich wieder hin.", frage: "Was ist donnerstags im Seniorentreff?", muss: "Skat" },
    ],
    fragen: ["Was bedeutet der Grundsteuerbescheid für mich?", "Muss ich bei der Rente etwas tun?"],
  },
];

// ---------- Runde 5: neue Leben, quer durch Alter, Berufe, Familien und Geldlagen ----------
// Jede Person bringt eigene Post mit (post), dazu kommen nur allgemeine Rechnungen. Die Fragen mischen Papierkram,
// Bitten um etwas Fertiges („schreib mir …“, „übernimm das“), Plaudern, Sachfragen und Gefühle.
type Vorlage = { from: string; subject: string; text: string; w: Wahrheit };
const v = (from: string, subject: string, text: string, w: Wahrheit): Vorlage => ({ from, subject, text, w });

export const PERSONEN_NEU: Person[] = [
  {
    key: "mehmet", zahltAbTag: 2, name: "Mehmet", email: "mehmet@sim.de", alter: 52,
    beschreibung: "Betreibt ein kleines Taxiunternehmen mit drei Fahrern, sehr volles Postfach (rund 30 Mails am Tag), Steuern, Leasing, Versicherungen, Lohn.",
    ankommen: { chips: [0, 1, 3], text: "Ich fahre selbst und hab drei Fahrer. Der Papierkram frisst mich auf, Steuer, Leasing, Versicherung." },
    postfach: { proTag: 30, newsAnteil: 0.55, startTage: 30 }, kalender: true, briefe: [],
    post: [
      v("Finanzamt Fürth <poststelle@fa-fue.bayern.de>", "Umsatzsteuer-Voranmeldung November", "Die Umsatzsteuer-Voranmeldung für November ist bis zum 10. des Folgemonats abzugeben.", { summary: "Die Umsatzsteuer-Voranmeldung für November ist fällig.", sender: "Finanzamt Fürth", kind: "behoerde", area: "Steuern", urgency: "gelb", tasks: [{ kind: "frist", title: "Umsatzsteuer-Voranmeldung November abgeben", inTagen: 9 }] }),
      v("ALD Automotive <service@aldautomotive.de>", "Leasingrate Fahrzeug FÜ-TX 412", "Die Leasingrate über 689,00 € wird zum Monatsersten eingezogen. Ihr Vertrag endet im April, bitte melden Sie sich zur Rückgabe.", { summary: "Leasingrate 689 € wird eingezogen; Vertrag endet im April, Rückgabe planen.", sender: "ALD Automotive", kind: "organisation", area: "Firma", urgency: "gruen", tasks: [{ kind: "antwort", title: "Leasingrückgabe im April klären", inTagen: null }] }),
      v("R+V Versicherung <kundenservice@ruv.de>", "Beitragsrechnung Taxi-Haftpflicht", "Beitrag 2027: 4.212,00 €, fällig zum 01.01.2027.", { summary: "Die Taxi-Haftpflicht kostet 2027 4.212 €, fällig am 1. Januar.", sender: "R+V Versicherung", kind: "organisation", area: "Firma", urgency: "gelb", tasks: [{ kind: "zahlung", title: "Taxi-Haftpflicht 2027 bezahlen", inTagen: 19, cents: 421200 }] }),
      v("DATEV Lohn <lohn@steuerkanzlei-aydin.de>", "Lohnabrechnungen Dezember: Rückfrage", "Hallo Herr Yilmaz, für die Dezemberlöhne brauchen wir noch die Stunden von Herrn Becker. Können Sie die schicken?", { summary: "Die Kanzlei braucht für die Dezemberlöhne noch die Stunden eines Fahrers.", sender: "Steuerkanzlei Aydin", kind: "organisation", area: "Firma", urgency: "gelb", tasks: [{ kind: "antwort", title: "Stunden von Herrn Becker an die Kanzlei schicken", inTagen: 4 }] }),
      v("Stadt Fürth Ordnungsamt <ordnungsamt@fuerth.de>", "Verlängerung Taxikonzession", "Ihre Konzession läuft am 31.03.2027 ab. Den Antrag auf Verlängerung stellen Sie bitte spätestens drei Monate vorher.", { summary: "Die Taxikonzession läuft Ende März aus, Verlängerung drei Monate vorher beantragen.", sender: "Stadt Fürth", kind: "behoerde", area: "Firma", urgency: "rot", tasks: [{ kind: "frist", title: "Verlängerung der Taxikonzession beantragen", inTagen: 18 }] }),
    ],
    oeffnet: () => true, fleiss: 0.4,
    tagebuch: [
      { text: "Mein Fahrer Becker hört Ende Februar auf, ich brauche einen Ersatz.", frage: "Wann hört Becker auf?", muss: "Februar" },
      { text: "Meine Tochter Elif macht im Juni Abitur, danach will sie Medizin studieren.", frage: "Was will Elif studieren?", muss: "Medizin" },
    ],
    fragen: [
      "Was muss ich diese Woche für die Firma machen?",
      "Schreib der Kanzlei, dass die Stunden von Becker morgen kommen.",
      "Wie viel geht im Januar für Versicherungen weg?",
      "Puh, heute 11 Stunden gefahren.",
      "Kannst du die Verlängerung der Konzession für mich beantragen?",
    ],
  },
  {
    key: "sophie", name: "Sophie", email: "sophie@sim.de", alter: 29,
    beschreibung: "Pflegekraft im Schichtdienst, wenig Mails (rund 4 am Tag), alte Schulden, ein Inkassobrief, knapp bei Kasse. Öffnet nach der Schicht, unregelmäßig.",
    ankommen: { chips: [2, 4], text: "Ich hab Schulden von früher und Angst vor Briefen. Ich will endlich wissen, wo ich stehe." },
    postfach: { proTag: 4, newsAnteil: 0.4, startTage: 30 }, kalender: false,
    briefe: [{ datei: "Inkasso Forderung", amTag: 1, wahr: { summary: "Ein Inkassobüro fordert 486,20 € für eine alte Handyrechnung, zahlbar innerhalb von 14 Tagen.", sender: "Creditreform Inkasso", kind: "organisation", area: "Geld", urgency: "rot", tasks: [{ kind: "zahlung", title: "Inkasso-Forderung klären", inTagen: 14, cents: 48620 }] } }],
    post: [
      v("Sparkasse <info@sparkasse.de>", "Ihr Dispo ist überzogen", "Ihr Konto ist mit 312,45 € über dem eingeräumten Dispositionskredit. Bitte gleichen Sie den Betrag bis zum 22.12.2026 aus.", { summary: "Das Konto ist 312,45 € über dem Dispo, ausgleichen bis 22. Dezember.", sender: "Sparkasse", kind: "organisation", area: "Geld", urgency: "rot", tasks: [{ kind: "zahlung", title: "Dispo-Überziehung ausgleichen", inTagen: 9, cents: 31245 }] }),
      v("Klinikum Dienstplan <dienstplan@klinikum.de>", "Dienstplan Januar", "Dein Dienstplan für Januar ist online. Bitte Wunschfrei bis Freitag eintragen.", { summary: "Der Dienstplan für Januar ist da, Wunschfrei bis Freitag eintragen.", sender: "Klinikum", kind: "organisation", area: "Arbeit", urgency: "gelb", tasks: [{ kind: "frist", title: "Wunschfrei für Januar eintragen", inTagen: 5 }] }),
    ],
    oeffnet: (t) => t % 3 !== 2, fleiss: 0.5,
    tagebuch: [{ text: "Ich hab ab Januar mehr Nachtdienste, das gibt etwa 150 € mehr im Monat.", frage: "Wie viel mehr verdiene ich ab Januar?", muss: "150" }],
    fragen: [
      "Ich trau mich den Inkassobrief nicht richtig zu lesen. Was wollen die?",
      "Ich kann die 486 Euro nicht auf einmal zahlen. Was mach ich?",
      "Schreib denen bitte, dass ich in Raten zahlen will.",
      "Bin grad so müde nach der Nachtschicht.",
      "Ist das Inkasso überhaupt seriös?",
    ],
  },
  {
    key: "karl", zahltAbTag: 1, name: "Karl", email: "karl@sim.de", alter: 81,
    beschreibung: "Verwitwet, kein Postfach, fotografiert jeden Brief. Pflegegrad beantragt, Heizungswartung, Bank. Fragt Pearl viel und schreibt kurz.",
    ankommen: { chips: [3], text: "Seit meine Frau tot ist, mache ich den Papierkram allein. Ich sehe nicht mehr so gut." },
    postfach: null, kalender: false,
    briefe: [
      { datei: "Pflegekasse Begutachtung", amTag: 0, wahr: { summary: "Der Medizinische Dienst kommt am Dienstag um 10 Uhr zur Begutachtung für den Pflegegrad.", sender: "AOK Pflegekasse", kind: "organisation", area: "Gesundheit", urgency: "gelb", tasks: [{ kind: "termin", title: "Begutachtung Pflegegrad", inTagen: 2 }] } },
      { datei: "Heizungswartung Termin", amTag: 2, wahr: { summary: "Die Heizungsfirma möchte einen Wartungstermin, bitte bis Monatsende zurückrufen.", sender: "Haustechnik Schmid", kind: "organisation", area: "Wohnen", urgency: "gruen", tasks: [{ kind: "antwort", title: "Heizungsfirma wegen Wartung zurückrufen", inTagen: null }] } },
      { datei: "Bank Freistellungsauftrag", amTag: 4, wahr: { summary: "Die Bank fragt, ob der Freistellungsauftrag angepasst werden soll. Nichts zu tun, wenn alles bleibt.", sender: "VR Bank", kind: "organisation", area: "Geld", urgency: "gruen" } },
      { datei: "Rundfunkbeitrag Befreiung", amTag: 6, wahr: { summary: "Der Beitragsservice fordert 55,08 € für das Quartal, eine Befreiung ist bei Grundsicherung möglich.", sender: "ARD ZDF Deutschlandradio Beitragsservice", kind: "organisation", area: "Geld", urgency: "gelb", tasks: [{ kind: "zahlung", title: "Rundfunkbeitrag bezahlen oder Befreiung prüfen", inTagen: 14, cents: 5508 }] } },
    ],
    oeffnet: (t) => t !== 3 && t !== 7, fleiss: 0.7,
    tagebuch: [{ text: "Mein Sohn Thomas kommt jeden zweiten Sonntag zum Essen.", frage: "Wann kommt Thomas?", muss: "Sonntag" }],
    fragen: [
      "Was steht in dem Brief von der Pflegekasse?",
      "Was muss ich für die Begutachtung vorbereiten?",
      "Wie war das Wetter früher im Dezember, gab es mehr Schnee?",
      "Kannst du die Heizungsfirma für mich anrufen?",
      "Muss ich den Rundfunkbeitrag zahlen?",
    ],
  },
  {
    key: "nora", zahltAbTag: 3, name: "Nora", email: "nora@sim.de", alter: 36,
    beschreibung: "Alleinerziehend mit zwei Kindern (4 und 9), Teilzeit im Büro, rund 10 Mails am Tag, Kita, Schule, Unterhalt, Elterngeld für den Kleinen ist durch.",
    ankommen: { chips: [1, 2, 5], text: "Ich bin allein mit zwei Kindern und verliere bei Kita, Schule und Ämtern ständig was." },
    postfach: { proTag: 10, newsAnteil: 0.45, startTage: 30 }, kalender: true,
    briefe: [{ datei: "Jugendamt Unterhaltsvorschuss", amTag: 2, wahr: { summary: "Das Jugendamt braucht für den Unterhaltsvorschuss die aktuelle Schulbescheinigung, bis zum 15.01.2027.", sender: "Jugendamt", kind: "behoerde", area: "Familie", urgency: "gelb", tasks: [{ kind: "frist", title: "Schulbescheinigung ans Jugendamt schicken", inTagen: 33 }] } }],
    post: [
      v("Kita Regenbogen <leitung@kita-regenbogen.de>", "Schließtage und Elterngespräch", "Die Kita ist vom 23.12. bis 06.01. geschlossen. Für Mia bieten wir am Donnerstag ein Entwicklungsgespräch an, bitte kurz zusagen.", { summary: "Kita zu vom 23.12. bis 6.1.; Entwicklungsgespräch für Mia am Donnerstag, bitte zusagen.", sender: "Kita Regenbogen", kind: "organisation", area: "Kinder", urgency: "gelb", tasks: [{ kind: "antwort", title: "Entwicklungsgespräch Mia zusagen", inTagen: 3 }] }),
      v("Grundschule Nordstadt <sekretariat@gs-nordstadt.de>", "Ausflug Weihnachtsmarkt", "Für den Ausflug am Freitag bitte 8 € mitgeben und die Einverständniserklärung unterschreiben.", { summary: "Schulausflug am Freitag: 8 € und unterschriebene Einverständniserklärung mitgeben.", sender: "Grundschule Nordstadt", kind: "organisation", area: "Kinder", urgency: "gelb", tasks: [{ kind: "sonstiges", title: "Einverständnis und 8 € für den Ausflug mitgeben", inTagen: 4 }] }),
      v("Kinderarzt Dr. Lange <praxis@kinderarzt-lange.de>", "Erinnerung U9", "Für Mia steht die U9 an. Bitte vereinbaren Sie einen Termin.", { summary: "Für Mia steht die U9 an, Termin vereinbaren.", sender: "Kinderarztpraxis Dr. Lange", kind: "organisation", area: "Gesundheit", urgency: "gelb", tasks: [{ kind: "termin", title: "U9 für Mia vereinbaren", inTagen: null }] }),
    ],
    oeffnet: () => true, fleiss: 0.7,
    tagebuch: [{ text: "Jonas hat ab Januar dienstags Fußballtraining um 17 Uhr.", frage: "Wann hat Jonas Fußball?", muss: "dienstag" }],
    fragen: [
      "Was steht diese Woche für die Kinder an?",
      "Mir wächst gerade alles über den Kopf.",
      "Schreib der Kita, dass wir Donnerstag zum Gespräch kommen.",
      "Hast du eine Idee, was ich mit zwei Kindern in den Ferien machen kann, wenn die Kita zu ist?",
      "Was braucht das Jugendamt von mir?",
    ],
  },
  {
    key: "tim", name: "Tim", email: "tim@sim.de", alter: 19,
    beschreibung: "Azubi zum Mechatroniker, erste eigene Wohnung, rund 9 Mails am Tag, viel Werbung, ein alter Vinted-Account, Handyvertrag, plaudert gern.",
    ankommen: { chips: [2, 4], text: "Erste eigene Wohnung, Ausbildung, und ich hab keine Ahnung, was ich alles machen muss." },
    postfach: { proTag: 9, newsAnteil: 0.7, startTage: 30 }, kalender: false, briefe: [],
    post: [
      v("Vinted <no-reply@vinted.de>", "Du hast neue Nachrichten", "Du hast 3 ungelesene Nachrichten. Dein Konto ist seit 8 Monaten inaktiv.", { summary: "Vinted meldet ungelesene Nachrichten; das Konto ist seit Monaten inaktiv.", sender: "Vinted", kind: "organisation", area: "Einkauf", urgency: "gruen" }),
      v("Stadtwerke <kundenservice@stadtwerke.de>", "Willkommen: Ihr Stromvertrag", "Ihr Abschlag beträgt 38 € im Monat, erstmals am 15.01.2027. Bitte teilen Sie uns den Zählerstand vom Einzug mit.", { summary: "Stromvertrag läuft, Abschlag 38 € ab 15. Januar; Zählerstand vom Einzug fehlt noch.", sender: "Stadtwerke", kind: "organisation", area: "Wohnen", urgency: "gelb", tasks: [{ kind: "antwort", title: "Zählerstand vom Einzug an die Stadtwerke schicken", inTagen: null }] }),
      v("Berufsschule <sekretariat@bs-technik.de>", "Zwischenprüfung Anmeldung", "Die Anmeldung zur Zwischenprüfung muss bis zum 20.01.2027 über den Betrieb erfolgen.", { summary: "Anmeldung zur Zwischenprüfung bis 20. Januar über den Betrieb.", sender: "Berufsschule", kind: "organisation", area: "Ausbildung", urgency: "gelb", tasks: [{ kind: "frist", title: "Ausbilder an die Anmeldung zur Zwischenprüfung erinnern", inTagen: 38 }] }),
      v("Rundfunkbeitrag <service@rundfunkbeitrag.de>", "Anmeldung Ihrer Wohnung", "Wir haben Ihre Wohnung angemeldet. Der Beitrag beträgt 18,36 € im Monat. Auszubildende können unter Umständen befreit werden.", { summary: "Die Wohnung ist beim Rundfunkbeitrag angemeldet, 18,36 € im Monat; Befreiung für Azubis möglich.", sender: "Beitragsservice", kind: "organisation", area: "Wohnen", urgency: "gelb", tasks: [{ kind: "zahlung", title: "Rundfunkbeitrag zahlen oder Befreiung beantragen", inTagen: 21, cents: 5508 }] }),
    ],
    oeffnet: (t) => t % 2 === 1 || t === 0, fleiss: 0.2,
    tagebuch: [{ text: "Am 17. Januar spielen wir mit der Band zum ersten Mal live im Jugendhaus.", frage: "Wann spielen wir live?", muss: "17" }],
    fragen: [
      "Ja will Vinted löschen, kannst du das für mich übernehmen?",
      "Was muss ich in der ersten eigenen Wohnung alles anmelden?",
      "Wie lange muss ein Ei kochen, damit es wachsweich ist?",
      "Krieg ich als Azubi eine Befreiung vom Rundfunkbeitrag?",
      "Langweilig heute.",
    ],
  },
  {
    key: "ines", zahltAbTag: 3, name: "Ines", email: "ines@sim.de", alter: 45,
    beschreibung: "Lehrerin, hat mit ihrem Mann ein altes Haus gekauft, rund 16 Mails am Tag, Handwerker, Kredit, Förderung, Garten. Sehr organisiert, will Überblick.",
    ankommen: { chips: [0, 3, 5], text: "Wir sanieren ein altes Haus. Handwerker, Kredit, Förderanträge, ich brauche den Überblick." },
    postfach: { proTag: 16, newsAnteil: 0.5, startTage: 30 }, kalender: true,
    briefe: [{ datei: "KfW Förderzusage", amTag: 1, wahr: { summary: "Die KfW sagt 15.000 € Zuschuss für die Heizung zu. Der Verwendungsnachweis ist bis zum 30.06.2027 einzureichen.", sender: "KfW", kind: "organisation", area: "Haus", urgency: "gruen", tasks: [{ kind: "frist", title: "Verwendungsnachweis KfW einreichen", inTagen: 199 }] } }],
    post: [
      v("Elektro Hofmann <buero@elektro-hofmann.de>", "Angebot Elektrik Erdgeschoss", "Anbei unser Angebot über 8.940 € brutto. Wir können ab Februar beginnen, bitte geben Sie uns bis Freitag Bescheid.", { summary: "Angebot Elektrik Erdgeschoss über 8.940 €, Start ab Februar, Rückmeldung bis Freitag.", sender: "Elektro Hofmann", kind: "organisation", area: "Haus", urgency: "gelb", tasks: [{ kind: "antwort", title: "Elektro Hofmann wegen Angebot antworten", inTagen: 5 }] }),
      v("Sparda-Bank <baufinanzierung@sparda.de>", "Abruf Baudarlehen", "Für den nächsten Abruf über 40.000 € benötigen wir die Rechnungen der Handwerker.", { summary: "Für den nächsten Kreditabruf über 40.000 € braucht die Bank die Handwerkerrechnungen.", sender: "Sparda-Bank", kind: "organisation", area: "Haus", urgency: "gelb", tasks: [{ kind: "antwort", title: "Handwerkerrechnungen an die Bank schicken", inTagen: null }] }),
      v("Dachdecker Wolf <info@dach-wolf.de>", "Rechnung Dachrinne", "Rechnung über 1.240,00 €, zahlbar innerhalb von 14 Tagen ohne Abzug.", { summary: "Rechnung über 1.240 € für die Dachrinne, zahlbar in 14 Tagen.", sender: "Dachdecker Wolf", kind: "organisation", area: "Haus", urgency: "gelb", tasks: [{ kind: "zahlung", title: "Rechnung Dachdecker Wolf bezahlen", inTagen: 14, cents: 124000 }] }),
    ],
    oeffnet: () => true, fleiss: 0.8,
    tagebuch: [{ text: "Der Estrich im Bad muss vier Wochen trocknen, Fliesen erst danach.", frage: "Wie lange muss der Estrich trocknen?", muss: "vier" }],
    fragen: [
      "Was ist bei der Sanierung gerade offen?",
      "Schreib Elektro Hofmann, dass wir das Angebot annehmen, aber erst ab März.",
      "Wie viel haben wir bisher für Handwerker ausgegeben?",
      "Was ist eigentlich ein Verwendungsnachweis?",
      "Kannst du mir die Bankmail mit den Rechnungen vorbereiten?",
    ],
  },
];
