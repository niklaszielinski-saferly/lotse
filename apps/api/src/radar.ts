// Geld-Radar: findet Geld, das dir zusteht oder das du sparen kannst.
// Feste Regeln, keine KI. Buchungen werden nur ausgewertet, nie gespeichert: gespeichert wird nur der Fund.
import { payeeKey, guessCategory, findeWiederkehrende, type Buchung } from "./konto.js";
import { BILLING_MONTHS, addMonths, datumDe, iso, toDate, type Billing, type Kategorie } from "./vertraege.js";

export type AnspruchBrief = "kaution" | "nebenkosten";
export type FundArt = "doppelt" | "preiserhoehung" | "gebuehren" | "mahngebuehr" | "bestandskunde" | "anspruch";
export interface Fund {
  art: FundArt;
  schluessel: string;          // gleicher Fund wird nicht doppelt gemeldet
  titel: string;
  text: string;
  betragCents: number | null;  // was du zurückholen oder im Jahr sparen kannst, nur wenn wirklich ausgerechnet
  proJahr: boolean;            // betragCents ist jährlich (Ersparnis) statt einmalig (Rückholung)
  frist: string | null;        // bis wann es geht (Lastschrift zurückgeben: 8 Wochen)
  anbieter: string | null;
  vertragId?: string | null;
  detail?: { daten?: string[]; link?: string; linkText?: string; weil?: string; brief?: AnspruchBrief };
}

const DAY = 86_400_000;
const eur = (c: number) => (c / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Funde aus Kontobewegungen. */
export function radarKonto(buchungen: Buchung[], today: string): Fund[] {
  const out: Fund[] = [];
  const abos = findeWiederkehrende(buchungen);
  const aboKeys = new Map(abos.map((a) => [a.key, a]));
  const groups = new Map<string, Buchung[]>();
  for (const b of buchungen) {
    if (b.cents >= 0) continue;
    const k = payeeKey(b.name, b.zweck);
    if (k) (groups.get(k) ?? groups.set(k, []).get(k)!).push(b);
  }

  for (const [key, list] of groups) {
    const abo = aboKeys.get(key);
    if (!abo) continue;
    const sorted = [...list].sort((a, b) => a.datum.localeCompare(b.datum));

    // 1. Doppelt abgebucht: ein Abo zweimal mit gleichem Betrag innerhalb von 5 Tagen
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1], b = sorted[i];
      const gap = (Date.parse(b.datum) - Date.parse(a.datum)) / DAY;
      if (a.cents !== b.cents || gap > 5 || -b.cents < 300) continue;
      if (abo.billing === "monat" && sorted.filter((x) => x.cents === b.cents && Math.abs(Date.parse(x.datum) - Date.parse(b.datum)) < 20 * DAY).length > 2) continue;
      const frist = iso(new Date(Date.parse(b.datum) + 56 * DAY));
      if (frist < today) continue; // Lastschrift kann man nur 8 Wochen zurückgeben, danach nur noch beim Anbieter
      out.push({
        art: "doppelt", schluessel: `doppelt:${key}:${b.datum}`, anbieter: abo.name,
        titel: `${abo.name} hat doppelt abgebucht`,
        text: `Am ${datumDe(a.datum)} und am ${datumDe(b.datum)} gingen jeweils ${eur(-b.cents)} an ${abo.name}. Normalerweise kommt das nur einmal ${abo.billing === "monat" ? "im Monat" : "pro Zeitraum"}. Eine Lastschrift kannst du bis ${datumDe(frist)} bei deiner Bank zurückgeben, oder du bittest ${abo.name} um Erstattung.`,
        betragCents: -b.cents, proJahr: false, frist, detail: { daten: [a.datum, b.datum] },
      });
    }

    // 2. Preiserhöhung: die letzten Abbuchungen sind teurer als die davor
    const regulaer = sorted.filter((b) => Math.abs(-b.cents - abo.amountCents) <= abo.amountCents * 0.5);
    if (regulaer.length >= 3) {
      const neu = -regulaer[regulaer.length - 1].cents;
      let i = regulaer.length - 1;
      while (i > 0 && -regulaer[i - 1].cents === neu) i--;
      const vorher = regulaer.slice(0, i).map((b) => -b.cents);
      if (vorher.length) {
        const alt = median(vorher.slice(-3));
        const diff = neu - alt;
        if (diff >= 50 && diff >= alt * 0.03) {
          const seit = regulaer[i].datum;
          const proJahr = Math.round(diff * (12 / BILLING_MONTHS[abo.billing]));
          out.push({
            art: "preiserhoehung", schluessel: `preis:${key}:${neu}`, anbieter: abo.name,
            titel: `${abo.name} ist teurer geworden`,
            text: `Seit ${datumDe(seit)} zahlst du ${eur(neu)} statt ${eur(alt)}, das sind ${eur(proJahr)} mehr im Jahr. Bei einer Preiserhöhung hast du oft ein Sonderkündigungsrecht, und viele Anbieter senken den Preis, wenn du nachfragst.`,
            betragCents: proJahr, proJahr: true, frist: null,
          });
        }
      }
    }
  }

  // 3. Kontogebühren und 4. Mahngebühren, über alle Buchungen
  const seitJahr = iso(addMonths(toDate(today), -12));
  const gebuehr = buchungen.filter((b) => b.cents < 0 && b.datum >= seitJahr && /\b(kontof(ü|ue)hrung|kontoentgelt|entgelt(e)? f(ü|ue)r|grundgeb(ü|ue)hr konto|preis f(ü|ue)r kontof|kartengeb(ü|ue)hr|abschluss.*entgelt|rechnungsabschluss)/i.test(`${b.name} ${b.zweck}`));
  const gSum = gebuehr.reduce((s, b) => s - b.cents, 0);
  if (gSum >= 2400) out.push({
    art: "gebuehren", schluessel: `gebuehren:${today.slice(0, 4)}`, anbieter: null,
    titel: "Dein Konto kostet Gebühren",
    text: `In den letzten zwölf Monaten hat dein Konto ${eur(gSum)} an Gebühren gekostet. Es gibt Girokonten ohne Grundgebühr, und ein Wechsel geht mit dem gesetzlichen Kontowechselservice fast von allein.`,
    betragCents: gSum, proJahr: true, frist: null,
  });
  const mahn = buchungen.filter((b) => b.cents < 0 && b.datum >= seitJahr && /\b(mahngeb(ü|ue)hr|mahnkosten|s(ä|ae)umnis|r(ü|ue)cklastschrift(geb(ü|ue)hr|entgelt)?|inkasso)/i.test(`${b.name} ${b.zweck}`));
  const mSum = mahn.reduce((s, b) => s - b.cents, 0);
  if (mahn.length) out.push({
    art: "mahngebuehr", schluessel: `mahn:${today.slice(0, 4)}`, anbieter: null,
    titel: "Mahngebühren, die nicht sein müssten",
    text: `Im letzten Jahr hast du ${eur(mSum)} für Mahnungen oder geplatzte Lastschriften gezahlt (${mahn.length}×). Ab jetzt erinnere ich dich vor jeder Frist, damit das nicht wieder passiert.`,
    betragCents: mSum, proJahr: true, frist: null,
  });
  return out;
}

const WECHSEL: Partial<Record<Kategorie, string>> = { strom: "Strom", gas: "Gas", mobilfunk: "Handyvertrag", internet: "Internet", versicherung: "Versicherung" };

/** Funde aus Verträgen: lange beim selben Anbieter, wo Wechseln oder Nachfragen typischerweise lohnt. */
export function radarVertraege(vertraege: { id: string; name: string; provider: string | null; category: Kategorie; status: string; startDate: string | null; amountCents: number | null; billing: Billing }[], today: string): Fund[] {
  const out: Fund[] = [];
  for (const v of vertraege) {
    if (v.status !== "aktiv" || !v.startDate || !WECHSEL[v.category] || !v.amountCents) continue;
    const monate = Math.floor((Date.parse(today) - Date.parse(v.startDate)) / (30.44 * DAY));
    if (monate < 24) continue;
    const jahre = Math.floor(monate / 12);
    const wer = v.provider || v.name;
    out.push({
      art: "bestandskunde", schluessel: `bestand:${v.id}`, anbieter: wer, vertragId: v.id,
      titel: `${jahre} Jahre ${WECHSEL[v.category]} bei ${wer}`,
      text: `Du bist seit ${jahre} Jahren dabei und zahlst ${eur(v.amountCents)} ${({ monat: "im Monat", quartal: "im Quartal", halbjahr: "im Halbjahr", jahr: "im Jahr" })[v.billing]}. Neukunden bekommen oft deutlich bessere Preise. Frag nach einem aktuellen Angebot oder vergleich kurz, bevor du verlängerst.`,
      betragCents: null, proJahr: true, frist: null,
    });
  }
  return out;
}

/** Brief zum Fund. Der Nutzer schickt ihn selbst, als Absender steht er drauf. */
export function radarBrief(f: { art: FundArt; anbieter: string | null; betragCents: number | null; detail?: { daten?: string[]; brief?: AnspruchBrief } | null }, o: { absender: string | null; kundennummer: string | null }): { betreff: string; text: string } | null {
  const an = f.anbieter ?? "Damen und Herren";
  const kd = o.kundennummer ? `Kundennummer: ${o.kundennummer}\n\n` : "";
  const anrede = `${kd}Sehr geehrte Damen und Herren,\n\n`;
  const gruss = `\n\nMit freundlichen Grüßen\n${o.absender ?? ""}`.trimEnd();
  if (f.art === "doppelt") return {
    betreff: `Doppelte Abbuchung, bitte um Erstattung${o.kundennummer ? ` (${o.kundennummer})` : ""}`,
    text: `${anrede}${f.detail?.daten?.length === 2 ? `am ${datumDe(f.detail.daten[0])} und am ${datumDe(f.detail.daten[1])} haben Sie jeweils ${f.betragCents ? eur(f.betragCents) : "denselben Betrag"} von meinem Konto abgebucht.` : "Sie haben denselben Betrag zweimal von meinem Konto abgebucht."} Ich gehe davon aus, dass es sich um ein Versehen handelt. Bitte erstatten Sie den doppelt eingezogenen Betrag${f.betragCents ? ` von ${eur(f.betragCents)}` : ""} auf mein Konto und bestätigen Sie mir das kurz.${gruss}`,
  };
  if (f.art === "preiserhoehung") return {
    betreff: `Preiserhöhung${o.kundennummer ? ` (${o.kundennummer})` : ""}`,
    text: `${anrede}mir ist aufgefallen, dass Sie den Preis meines Vertrags erhöht haben. Ich bin gern weiter Kunde bei ${an}, möchte aber nicht mehr zahlen als bisher. Können Sie mir den bisherigen Preis oder ein günstigeres aktuelles Angebot machen?\n\nFalls das nicht möglich ist, bitte ich Sie um Auskunft, zu wann ich den Vertrag wegen der Preiserhöhung kündigen kann.${gruss}`,
  };
  if (f.art === "bestandskunde") return {
    betreff: `Anfrage aktuelles Angebot${o.kundennummer ? ` (${o.kundennummer})` : ""}`,
    text: `${anrede}ich bin seit einigen Jahren Kunde bei ${an}. Bevor ich meinen Vertrag verlängere oder wechsle, möchte ich fragen, ob Sie mir ein aktuelles, günstigeres Angebot machen können, so wie es Neukunden derzeit bekommen.\n\nIch freue mich auf Ihre Antwort.${gruss}`,
  };
  if (f.art === "anspruch" && f.detail?.brief === "kaution") return {
    betreff: "Rückzahlung meiner Mietkaution",
    text: `${anrede}seit meinem Auszug ist einige Zeit vergangen, und ich habe meine Mietkaution noch nicht zurückerhalten. Bitte rechnen Sie die Kaution einschließlich der angefallenen Zinsen ab und überweisen Sie mir den Betrag, der mir zusteht.\n\nFalls Sie einen Teil wegen einer noch ausstehenden Nebenkostenabrechnung zurückbehalten möchten, nennen Sie mir bitte den Betrag und den Grund. Den übrigen Teil bitte ich schon jetzt zu überweisen.\n\nBitte melden Sie sich bis spätestens in zwei Wochen.${gruss}`,
  };
  if (f.art === "anspruch" && f.detail?.brief === "nebenkosten") return {
    betreff: "Nebenkostenabrechnung",
    text: `${anrede}für meine Wohnung habe ich für einen Abrechnungszeitraum, der schon länger als zwölf Monate vorbei ist, noch keine Nebenkostenabrechnung erhalten. Bitte schicken Sie mir die Abrechnung zu.\n\nSollte sich daraus ein Guthaben ergeben, überweisen Sie es bitte auf mein Konto.${gruss}`,
  };
  return null;
}

/**
 * Kurzer Check: Fragen nach Dingen, die man aus Konto und Kennenlernen nicht sehen kann.
 * Antworten landen als Profilantworten (Thema geld), daraus entstehen Hinweise im Geld-Radar.
 */
export const CHECK_FRAGEN: { id: string; frage: string; nurWenn?: (a: Record<string, string | null | undefined>) => boolean }[] = [
  { id: "geld_flug", frage: "War einer deiner Flüge in den letzten drei Jahren mehr als drei Stunden zu spät oder ist ausgefallen?" },
  { id: "geld_bahn", frage: "Kam ein Zug in den letzten drei Monaten mindestens eine Stunde zu spät an?" },
  { id: "geld_kaution", frage: "Bist du ausgezogen und wartest noch auf deine Mietkaution?" },
  { id: "geld_nebenkosten", frage: "Fehlt dir eine Nebenkostenabrechnung für ein Jahr, das schon länger als zwölf Monate vorbei ist?", nurWenn: (a) => a.wohnform !== "Im Eigentum" && a.wohnform !== "Bei Familie" },
  { id: "geld_vl", frage: "Zahlt dein Arbeitgeber dir vermögenswirksame Leistungen?", nurWenn: (a) => !a.arbeit || a.arbeit === "Angestellt" },
  { id: "geld_rundfunk", frage: "Zahlst du Rundfunkbeitrag für mehr als eine Wohnung, oder zahlen zwei Leute in eurer Wohnung?" },
];
export const checkFragen = (a: Record<string, string | null | undefined>) => CHECK_FRAGEN.filter((q) => !q.nurWenn || q.nurWenn(a));

/**
 * Anspruchs-Check: Hinweise auf Leistungen aus dem Kennenlernen. Bewusst nur „könnte passen" mit offiziellem Rechner,
 * keine Prüfung des Einzelfalls und keine geschätzten Beträge.
 */
export function radarAnsprueche(a: Record<string, string | null | undefined>, jahr: number): Fund[] {
  const out: Fund[] = [];
  const add = (key: string, titel: string, text: string, weil: string, link: string, linkText: string) =>
    out.push({ art: "anspruch", schluessel: `anspruch:${key}`, titel, text, betragCents: null, proJahr: false, frist: null, anbieter: null, detail: { weil, link, linkText } });
  const arbeit = a.arbeit ?? "";
  const miete = a.wohnform === "Zur Miete" || a.wohnform === "WG";
  const studium = arbeit === "Studium oder Ausbildung";

  if (studium) {
    add("bafoeg", "BAföG prüfen", "Viele Studierende und Azubis rechnen nie nach, ob ihnen BAföG zusteht. Der offizielle Rechner sagt dir in ein paar Minuten, ob es sich lohnt, einen Antrag zu stellen. BAföG gibt es erst ab dem Monat, in dem du ihn beantragst.",
      "Du studierst oder machst eine Ausbildung.", "https://studierendenwerke.de/themen/studienfinanzierung/bafoeg/bafoeg-rechner", "BAföG-Rechner der Studierendenwerke");
    if (a.wohnform && a.wohnform !== "Bei Familie") add("rundfunk", "Vom Rundfunkbeitrag befreien lassen",
      "Wer BAföG bekommt und nicht bei den Eltern wohnt, kann sich vom Rundfunkbeitrag befreien lassen. Das sind gut 200 € im Jahr. Die Befreiung gilt erst ab Antrag, also lieber gleich mit dem BAföG-Bescheid.",
      "Du studierst und wohnst nicht bei deiner Familie.", "https://www.rundfunkbeitrag.de/e175/e218/Merkblatt_Befreiung_und_Ermaessigung.pdf", "Merkblatt Befreiung und Ermäßigung");
  }
  if (miete && !studium && arbeit !== "Auf Jobsuche") add("wohngeld", "Wohngeld könnte passen",
    "Wohngeld ist ein Zuschuss zur Miete für Menschen mit kleinem oder mittlerem Einkommen, auch mit Job oder Rente. Viele, denen es zusteht, beantragen es nie. Ob es bei dir passt, hängt von Einkommen, Miete und Wohnort ab.",
    `Du wohnst ${a.wohnform === "WG" ? "in einer WG" : "zur Miete"}${arbeit === "Rente" ? " und bist in Rente" : ""}.`, "https://www.test.de/Wohngeld-Anspruch-Berechnung-Antrag-Hoehe-5550229-0/", "Wohngeld erklärt bei Stiftung Warentest");
  if (a.kinder === "ja") add("kiz", "Kinderzuschlag prüfen",
    "Zusätzlich zum Kindergeld gibt es für Familien mit kleinerem Einkommen den Kinderzuschlag. Online geht der Antrag direkt bei der Familienkasse, vorher sagt dir ein Check, ob er in Frage kommt.",
    "Du hast Kinder.", "https://familienportal.de/familienportal/rechner-antraege/kiz-digital", "Kinderzuschlag digital (Familienportal)");
  if ((arbeit === "Angestellt" || arbeit === "Rente" || studium) && (a.steuer_ab === "nein" || a.steuer_hilfe === "Gar nicht")) add(`steuer:${jahr}`, "Steuererklärung kann Geld bringen",
    "Wer angestellt ist und keine Steuererklärung abgeben muss, darf es trotzdem tun, bis zu vier Jahre rückwirkend. Oft gibt es Geld zurück, zum Beispiel für Fahrtkosten, Arbeitsmittel oder Umzug. Auch Studierende mit Nebenjob bekommen oft Lohnsteuer zurück.",
    a.steuer_ab === "nein" ? "Deine letzte Steuererklärung ist noch nicht abgegeben." : "Du machst bisher keine Steuererklärung.", "https://www.elster.de", "ELSTER, das Steuerportal der Finanzverwaltung");

  // Aus dem kurzen Check: Rückerstattungen und Ansprüche, die oft liegen bleiben
  const ja = (k: string) => a[k] === "ja";
  if (ja("geld_flug")) add("flug", "Entschädigung für deinen Flug",
    "Kommt ein Flug mehr als drei Stunden zu spät an oder fällt kurzfristig aus, stehen dir nach EU-Recht je nach Strecke 250, 400 oder 600 € pro Person zu, außer die Airline kann außergewöhnliche Umstände wie ein Unwetter nachweisen. Fordere es zuerst bei der Airline ein. Lehnt sie ab, hilft die Schlichtungsstelle kostenlos. In Deutschland hast du drei Jahre Zeit, gerechnet ab Ende des Jahres, in dem der Flug war.",
    "Du hattest einen verspäteten oder ausgefallenen Flug.", "https://soep-online.de/", "Schlichtungsstelle für den öffentlichen Personenverkehr (söp)");
  if (ja("geld_bahn")) add("bahn", "Geld zurück für den späten Zug",
    "Ab 60 Minuten Verspätung am Ziel bekommst du 25 % des Fahrpreises zurück, ab 120 Minuten 50 %. Für Zeitkarten wie das Deutschlandticket gibt es eine kleine Pauschale pro Verspätung. Den Antrag stellst du online oder in der DB-App, am besten innerhalb von drei Monaten.",
    "Ein Zug war bei dir mindestens eine Stunde zu spät.", "https://www.bahn.de/service/informationen-buchung/fahrgastrechte", "Fahrgastrechte bei der Bahn");
  if (ja("geld_kaution")) out.push({ art: "anspruch", schluessel: "anspruch:kaution", titel: "Deine Mietkaution zurückholen",
    text: "Nach dem Auszug darf sich der Vermieter etwas Zeit zum Prüfen nehmen, meist ein paar Monate. Dann muss er abrechnen und die Kaution mit Zinsen zurückzahlen. Nur für eine noch offene Nebenkostenabrechnung darf er einen angemessenen Teil länger behalten. Ich schreibe dir die Aufforderung vor.",
    betragCents: null, proJahr: false, frist: null, anbieter: "Vermieter",
    detail: { weil: "Du wartest noch auf deine Kaution.", link: "https://finanztip.de/mietkaution/", linkText: "Mietkaution erklärt bei Finanztip", brief: "kaution" } });
  if (ja("geld_nebenkosten")) out.push({ art: "anspruch", schluessel: "anspruch:nebenkosten", titel: "Nebenkostenabrechnung einfordern",
    text: "Dein Vermieter muss spätestens zwölf Monate nach Ende des Abrechnungszeitraums abrechnen. Kommt die Abrechnung später, darf er in der Regel keine Nachzahlung mehr verlangen, ein Guthaben steht dir aber weiter zu. Ich schreibe dir die Anfrage vor.",
    betragCents: null, proJahr: false, frist: null, anbieter: "Vermieter",
    detail: { weil: "Dir fehlt eine Nebenkostenabrechnung.", link: "https://www.adac.de/rund-ums-haus/energie/spartipps/nebenkostenabrechnung/", linkText: "Nebenkostenabrechnung prüfen beim ADAC", brief: "nebenkosten" } });
  if (ja("geld_vl")) add(`vl:${jahr}`, "Arbeitnehmersparzulage beantragen",
    "Auf vermögenswirksame Leistungen gibt der Staat eine Sparzulage, wenn dein zu versteuerndes Einkommen unter 40.000 € im Jahr liegt (80.000 € zu zweit). Sie kommt nicht von allein: Du beantragst sie mit der Anlage VL in der Steuererklärung, bis zu vier Jahre rückwirkend.",
    "Dein Arbeitgeber zahlt dir vermögenswirksame Leistungen.", "https://www.elster.de", "ELSTER, das Steuerportal der Finanzverwaltung");
  if (ja("geld_rundfunk")) add("rundfunk-doppelt", "Rundfunkbeitrag nur einmal zahlen",
    "Pro Wohnung wird nur ein Beitrag fällig, egal wie viele dort wohnen. Zahlen zwei Leute in derselben Wohnung, kann sich einer abmelden. Für eine Zweitwohnung kannst du dich befreien lassen, wenn du für die Hauptwohnung schon zahlst.",
    "Du zahlst Rundfunkbeitrag mehrfach.", "https://www.rundfunkbeitrag.de/", "Rundfunkbeitrag, offizielle Seite");
  return out;
}
