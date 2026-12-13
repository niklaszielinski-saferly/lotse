/**
 * Die Enthüllung am Ende des Kennenlernens: Dinge über dein Leben, die du so nicht auf dem Schirm hattest.
 * Jede Erkenntnis kommt aus den echten Daten und trägt ihre Belege mit (antippen zeigt sie). Nichts wird erfunden,
 * nichts bewertet die Person. Gesundheit bleibt außen vor. Reine Regeln, keine KI: kostet nichts und stimmt nachprüfbar.
 */
import type pg from "pg";
import { titelWoerter } from "./lesen.js";

export interface Beleg { art: "dokument" | "frist" | "vertrag"; id: string; titel: string; datum?: string | null }
export interface Erkenntnis {
  /** Kurzer Schlüssel der Regel, für die Simulation und zum Nachprüfen. */
  art: "rauschen" | "vielschreiber" | "preise" | "abos" | "vorgang" | "warten" | "erledigt" | "frist" | "offen" | "gelesen";
  text: string;
  /** Wie überraschend: höher zuerst. Was man eh weiß (nächste Frist), steht hinten. */
  gewicht: number;
  belege: Beleg[];
}
export interface Vorbereitet { id: string; titel: string; handlung: string; von: string | null }

const GESUNDHEIT = "(gesundheit|arzt|ärzt|praxis|klinik|krankenhaus|therapie|apotheke)";
const zahl = (n: number) => n.toLocaleString("de-DE");
const eur = (cents: number) => (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: cents % 100 ? 2 : 0 });
const WOCHENTAG = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const AUTO = "(d.summary = 'Automatische Benachrichtigung ohne Aufgabe, ohne KI abgelegt.' OR d.category = 'newsletter')";
/** Nicht aus dem Bereich Gesundheit und nicht von einer Praxis: heikle Themen erscheinen nicht in der Enthüllung. */
const OHNE_GESUNDHEIT = (d: string, s: string) => `NOT EXISTS (SELECT 1 FROM life_areas la WHERE la.id = ${d}.life_area_id AND la.name ~* '${GESUNDHEIT}') AND coalesce(${s}.name, '') !~* '${GESUNDHEIT}'`;

/** Kandidaten sammeln, die stärksten zuerst. Läuft im Kontext der Person (RLS). */
export async function erkenntnisse(c: pg.PoolClient, now = new Date(), max = 5): Promise<Erkenntnis[]> {
  const out: Erkenntnis[] = [];

  // 1 · Wie viel Rauschen war und weg ist, und wie viel echte Post bleibt
  const r = (await c.query(
    `SELECT count(*)::int AS alle, count(*) FILTER (WHERE ${AUTO})::int AS auto,
            count(*) FILTER (WHERE NOT ${AUTO})::int AS echt,
            greatest(1, (extract(epoch FROM (max(received_at) - min(received_at))) / 86400)::int) AS tage
       FROM documents d WHERE d.source = 'mail'`)).rows[0];
  if (r.alle >= 30 && r.auto / r.alle >= 0.4) {
    const proTag = r.echt / r.tage;
    out.push({ art: "rauschen", gewicht: 70 + Math.round(r.auto / r.alle * 20), belege: [],
      text: `Von ${zahl(r.alle)} Mails waren ${Math.round(r.auto / r.alle * 100)} % Werbung oder Automatik. Die habe ich still abgelegt. Echte Post bekommst du ${proTag >= 1 ? `etwa ${zahl(Math.round(proTag))} am Tag` : `etwa ${zahl(Math.max(1, Math.round(proTag * 7)))} in der Woche`}.` });
  }

  // 2 · Wer dir am häufigsten automatisch schreibt (Belege, Bestellungen, Fahrten): ein Muster, das man selten zählt
  const v = (await c.query(
    `SELECT s.name, count(*)::int AS n, json_agg(json_build_object('id', d.id, 'titel', d.title, 'datum', to_char(d.received_at AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD')) ORDER BY d.received_at DESC) AS docs
       FROM documents d JOIN actors s ON s.id = d.sender_id
      WHERE d.source = 'mail' AND d.category IS DISTINCT FROM 'newsletter' AND d.received_at > $1::timestamptz - interval '30 days' AND ${OHNE_GESUNDHEIT("d", "s")}
      GROUP BY s.name HAVING count(*) >= 6 ORDER BY count(*) DESC LIMIT 2`, [now])).rows;
  if (v.length) {
    const [a, b] = v;
    const takt = a.n >= 35 ? " Das ist mehr als eine am Tag." : a.n >= 25 ? " Das ist fast jeden Tag eine." : a.n >= 13 ? ` Das sind etwa ${zahl(Math.round(a.n / 30 * 7))} in der Woche.` : "";
    // Eine Zählung, kein Zusammenhang: kommt nach Preisen, Verträgen, Vorgängen und Wartendem
    out.push({ art: "vielschreiber", gewicht: 60 + Math.min(10, Math.round(a.n / 5)), belege: a.docs.slice(0, 5).map((d: { id: string; titel: string; datum: string }) => ({ art: "dokument" as const, id: d.id, titel: d.titel, datum: d.datum })),
      text: `In den letzten 30 Tagen kamen ${zahl(a.n)} Mails von ${a.name}${b ? ` und ${zahl(b.n)} von ${b.name}` : ""}.${takt}` });
  }

  // 3 · Preiserhöhungen und Beitragsanpassungen: die kommen einzeln und fallen darum selten zusammen auf
  const p = (await c.query(
    `SELECT DISTINCT ON (coalesce(s.name, d.title)) d.id, d.title, s.name, to_char(d.received_at AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS datum FROM documents d LEFT JOIN actors s ON s.id = d.sender_id
      WHERE d.received_at > $1::timestamptz - interval '120 days' AND d.category IS DISTINCT FROM 'newsletter'
        AND (d.title ~* '(preiserhöhung|preisanpassung|preisänderung|beitragsanpassung|beitragserhöhung|wird teurer|neuer preis|neue preise)' OR d.summary ~* '(teurer|erhöht (den|die|seinen|ihren) (beitrag|preis)|steigt um)')
        AND ${OHNE_GESUNDHEIT("d", "s")}
      ORDER BY coalesce(s.name, d.title), d.received_at DESC LIMIT 6`, [now])).rows;
  if (p.length >= 2) {
    const namen = p.map((x) => x.name).filter(Boolean).slice(0, 3);
    out.push({ art: "preise", gewicht: 90, belege: p.map((x) => ({ art: "dokument" as const, id: x.id, titel: x.name ? `${x.name}: ${x.title}` : x.title, datum: x.datum })),
      text: `${p.length} Anbieter haben in den letzten Monaten die Preise erhöht${namen.length ? `: ${namen.join(", ")}${p.length > namen.length ? " und weitere" : ""}` : ""}. Ich habe sie dir zusammengelegt, damit du in Ruhe vergleichen kannst.` });
  }

  // 4 · Laufende Verträge und Abos: die Summe im Jahr hat kaum jemand im Kopf
  const k = (await c.query(
    `SELECT id, name, amount_cents, billing FROM contracts WHERE status = 'aktiv' AND amount_cents IS NOT NULL`)).rows;
  if (k.length >= 2) {
    const proMonat = k.reduce((s, x) => s + Number(x.amount_cents) / ({ monat: 1, quartal: 3, halbjahr: 6, jahr: 12 } as Record<string, number>)[x.billing], 0);
    out.push({ art: "abos", gewicht: 85, belege: k.slice(0, 6).map((x) => ({ art: "vertrag" as const, id: x.id, titel: x.name })),
      text: `Du hast ${k.length} laufende Verträge und Abos, zusammen etwa ${eur(Math.round(proMonat))} im Monat, also ${eur(Math.round(proMonat * 12))} im Jahr.` });
  }

  // 5 · Mehrere Schreiben zur selben offenen Sache: das ist ein Vorgang, kein Stapel.
  // Gezählt werden nur Schreiben, die im Titel zur Aufgabe passen, nicht alles vom selben Absender.
  const gs = (await c.query(
    `SELECT o.id, o.title, s.name, json_agg(json_build_object('id', d.id, 'titel', d.title, 'datum', to_char(d.received_at AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD')) ORDER BY d.received_at) AS docs
       FROM obligations o JOIN actors s ON s.id = o.counterparty JOIN documents d ON d.sender_id = o.counterparty
      WHERE o.status = 'offen' AND d.received_at > now() - interval '120 days' AND d.category IS DISTINCT FROM 'newsletter'
        AND d.summary IS DISTINCT FROM 'Automatische Benachrichtigung ohne Aufgabe, ohne KI abgelegt.' AND ${OHNE_GESUNDHEIT("o", "s")}
      GROUP BY o.id, o.title, s.name HAVING count(d.id) >= 2 LIMIT 20`)).rows;
  let bester: { id: string; title: string; name: string; docs: { id: string; titel: string; datum: string }[] } | null = null;
  for (const g of gs) {
    const wa = titelWoerter(g.title);
    const passend = (g.docs as { id: string; titel: string; datum: string }[]).filter((d) => titelWoerter(d.titel ?? "").some((w) => wa.includes(w)));
    if (passend.length >= 2 && (!bester || passend.length > bester.docs.length)) bester = { id: g.id, title: g.title, name: g.name, docs: passend };
  }
  if (bester) {
    const n = bester.docs.length;
    const tage = Math.round((Date.parse(bester.docs[n - 1].datum) - Date.parse(bester.docs[0].datum)) / 86_400_000);
    out.push({ art: "vorgang", gewicht: 75 + Math.min(15, n * 3), belege: [{ art: "frist", id: bester.id, titel: bester.title }, ...bester.docs.slice(-4).map((d) => ({ art: "dokument" as const, id: d.id, titel: d.titel, datum: d.datum }))],
      text: `${bester.name} hat dir ${n === 2 ? "zweimal" : n === 3 ? "dreimal" : `${zahl(n)}-mal`} zur selben Sache geschrieben${tage >= 7 ? `, verteilt über ${zahl(tage)} Tage` : ""}: „${bester.title}“. Ich habe das zu einem Vorgang zusammengelegt.` });
  }

  // 6 · Menschen, die auf eine Antwort warten, und seit wann
  const w = (await c.query(
    `SELECT o.id, o.title, s.name, (now()::date - coalesce(d.received_at, o.created_at)::date) AS tage
       FROM obligations o JOIN actors s ON s.id = o.counterparty LEFT JOIN documents d ON d.id = o.source_document_id
      WHERE o.status = 'offen' AND o.kind = 'antwort' AND s.kind = 'person' AND ${OHNE_GESUNDHEIT("o", "s")}
      ORDER BY coalesce(d.received_at, o.created_at) LIMIT 3`)).rows;
  if (w.length) {
    const vorn = (n: string) => n.split(/\s+/)[0];
    const alt = w[0];
    out.push({ art: "warten", gewicht: 72 + Math.min(20, alt.tage), belege: w.map((x) => ({ art: "frist" as const, id: x.id, titel: x.title })),
      text: w.length === 1
        ? `${vorn(alt.name)} wartet ${alt.tage >= 2 ? `seit ${zahl(alt.tage)} Tagen` : "seit kurzem"} auf eine Antwort von dir.`
        : `${w.map((x) => vorn(x.name)).slice(0, -1).join(", ")} und ${vorn(w[w.length - 1].name)} warten auf eine Antwort von dir${alt.tage >= 2 ? `, ${vorn(alt.name)} schon seit ${zahl(alt.tage)} Tagen` : ""}.` });
  }

  // 7 · Aufgaben aus älteren Mails, die sich vermutlich erledigt haben
  const e = (await c.query(
    `SELECT o.id, o.title FROM obligations o JOIN documents d ON d.id = o.source_document_id
      WHERE o.status = 'offen' AND o.aktuell_bestaetigt_am IS NULL AND d.received_at < o.created_at - interval '10 days'
        AND (o.due_at IS NULL OR o.due_at < now()) LIMIT 20`)).rows;
  if (e.length >= 2) out.push({ art: "erledigt", gewicht: 65, belege: e.slice(0, 5).map((x) => ({ art: "frist" as const, id: x.id, titel: x.title })),
    text: `${zahl(e.length)} Sachen aus älteren Mails haben sich vermutlich schon erledigt. Ich frage dich in deiner Runde kurz nach, statt sie dir als Aufgaben hinzulegen.` });

  // 8 · Die nächste Frist mit Wochentag (das weiß man oft, darum weiter hinten)
  const f = (await c.query(
    `SELECT o.id, o.title, o.due_at FROM obligations o LEFT JOIN actors s ON s.id = o.counterparty
      WHERE o.status = 'offen' AND o.due_at BETWEEN now() AND now() + interval '7 days' AND ${OHNE_GESUNDHEIT("o", "s")} ORDER BY o.due_at LIMIT 1`)).rows[0];
  if (f) {
    const tag = WOCHENTAG[new Date(new Date(f.due_at).toLocaleString("en-US", { timeZone: "Europe/Berlin" })).getDay()];
    out.push({ art: "frist", gewicht: 55, belege: [{ art: "frist", id: f.id, titel: f.title }], text: `Diese Woche läuft eine Frist ab: „${f.title}“, am ${tag}.` });
  }

  // 9 · Offene Rechnungen zusammengezählt
  const z = (await c.query(
    `SELECT count(*)::int AS n, coalesce(sum(amount_cents), 0)::bigint AS summe, json_agg(json_build_object('id', id, 'titel', title)) AS liste
       FROM obligations WHERE status = 'offen' AND kind = 'zahlung' AND amount_cents IS NOT NULL`)).rows[0];
  if (z.n >= 2) out.push({ art: "offen", gewicht: 50, belege: z.liste.slice(0, 5).map((x: { id: string; titel: string }) => ({ art: "frist" as const, id: x.id, titel: x.titel })),
    text: `Offen sind ${zahl(z.n)} Rechnungen über zusammen ${eur(Number(z.summe))}.` });

  // Rückfall bei wenig Post (etwa nur fotografierte Briefe): ehrlich sagen, was gelesen und gefunden wurde
  if (out.length < 3) {
    const g2 = (await c.query(
      `SELECT count(*) FILTER (WHERE status = 'verarbeitet' AND category IS DISTINCT FROM 'newsletter')::int AS gelesen,
              (SELECT count(*)::int FROM obligations WHERE status = 'offen') AS offen,
              (SELECT count(*)::int FROM obligations WHERE status = 'offen' AND due_at IS NOT NULL) AS fristen FROM documents`)).rows[0];
    if (g2.gelesen > 0) out.push({ art: "gelesen", gewicht: 10, belege: [],
      text: `Ich habe ${g2.gelesen === 1 ? "einen Brief" : `${zahl(g2.gelesen)} Mails und Briefe`} durchgesehen${g2.offen ? `. ${g2.offen === 1 ? `Eine Sache braucht dich${g2.fristen ? ", sie hat eine Frist" : ""}` : `${zahl(g2.offen)} Sachen brauchen dich${g2.fristen ? `, ${g2.fristen >= g2.offen ? "alle mit Frist" : g2.fristen === 1 ? "eine davon hat eine Frist" : `${zahl(g2.fristen)} davon haben eine Frist`}` : ""}`}` : ", und nichts davon braucht dich gerade"}. Je mehr du mir gibst, desto mehr Zusammenhänge sehe ich.` });
  }
  return out.sort((a, b) => b.gewicht - a.gewicht).slice(0, max);
}

/** Drei Dinge, die schon vorbereitet sind: offene Aufgaben mit fertiger Handlung (Vorlage, Überweisungsdaten, Kündigung). */
export async function vorbereitet(c: pg.PoolClient, label: (kind: string) => string | null): Promise<Vorbereitet[]> {
  const rows = (await c.query(
    `SELECT o.id, o.title, o.kind, s.name AS von FROM obligations o LEFT JOIN actors s ON s.id = o.counterparty
      WHERE o.status = 'offen' AND o.kind IN ('zahlung', 'antwort', 'frist', 'kuendigung', 'termin') AND ${OHNE_GESUNDHEIT("o", "s")}
        AND (o.due_at >= now() OR NOT EXISTS (SELECT 1 FROM documents d WHERE d.id = o.source_document_id AND d.received_at < o.created_at - interval '10 days' AND o.aktuell_bestaetigt_am IS NULL))
      ORDER BY o.due_at NULLS LAST, o.created_at DESC LIMIT 12`)).rows;
  const out: Vorbereitet[] = [], arten = new Set<string>();
  // Möglichst verschiedene Arten zeigen: eine Zahlung, eine Antwort, eine Kündigung statt dreimal dasselbe
  for (const pass of [true, false]) for (const r of rows) {
    if (out.length >= 3 || out.some((x) => x.id === r.id) || (pass && arten.has(r.kind))) continue;
    const h = label(r.kind);
    if (!h) continue;
    arten.add(r.kind);
    out.push({ id: r.id, titel: r.title, handlung: h, von: r.von });
  }
  return out;
}
