/**
 * Pearl handelt: Vorbereiten, Ansehen, Freigeben und Versenden.
 * Geht etwas nach außen, dann nur über freigeben() und senden(), und nur mit Status 'freigegeben' und approved_at.
 */
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { asUser } from "./db.js";
import { decryptFile } from "./security.js";
import type { AiProvider } from "./ai.js";
import { loadFile } from "./lesen.js";
import { takeAi } from "./budget.js";
import { pearlWach } from "./plan.js";
import { briefPdf } from "./pdf.js";
import { radarBrief } from "./radar.js";
import { kuendigungsText, naechsteFrist, proMonat, type VertragDaten } from "./vertraege.js";
import { smtpFuer, type BriefDienst, type MailSender } from "./versand.js";
import {
  ANTRAEGE, ANTRAG_ANSCHRIFT, ART_NAME, FreigabeFehler, MAX_PRO_TAG, NACHHAKEN_TAGE,
  antragVorlage, empfohlenerKanal, istArt, istBehoerde, kiWunsch, monatText, pruefeFreigabe, pruefsumme, titelFuer, wege, widerspruchVorlage,
  type Aktion, type Art,
} from "./handeln.js";

export interface HandelnDeps {
  pool: pg.Pool;
  ai: AiProvider;
  filesDir: string;
  sender: MailSender | null;
  brief: BriefDienst | null;
  log: (userId: string, proposalId: string | null, kind: string, detail: object, result: string) => Promise<void>;
  warn: (m: string, err?: unknown) => void;
}

/** Fehler mit Status unter 500: Die App zeigt die Meldung so, wie sie ist. */
const fehler = (status: number, msg: string) => Object.assign(new Error(msg), { statusCode: status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown) => { if (typeof v !== "string" || !UUID.test(v)) throw fehler(404, "Nicht gefunden"); return v; };
const isoDay = (d: Date | string) => typeof d === "string" ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const eur = (c: number) => (c / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const datumDe = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
const vDaten = (r: Record<string, any>): VertragDaten => ({
  status: r.status, amountCents: r.amount_cents === null ? null : Number(r.amount_cents), billing: r.billing,
  startDate: r.start_date ? isoDay(r.start_date) : null, minTermMonths: r.min_term_months, renewalMonths: r.renewal_months,
  noticeValue: r.notice_value, noticeUnit: r.notice_unit, termEnd: r.term_end ? isoDay(r.term_end) : null,
});

export function handelnRoutes(priv: FastifyInstance, d: HandelnDeps) {
  const { pool, ai } = d;

  /** Kann Pearl gerade per Mail oder Brief senden? */
  async function bereitschaft(userId: string) {
    const acc = await asUser(pool, userId, async (c) =>
      (await c.query("SELECT id, email, send_allowed FROM mail_accounts ORDER BY send_allowed DESC, created_at LIMIT 1")).rows[0]);
    return {
      mail: { konto: acc ? { id: acc.id, email: acc.email } : null, erlaubt: !!acc?.send_allowed, bereit: !!acc?.send_allowed && !!d.sender },
      brief: { bereit: !!d.brief, dienst: d.brief?.name ?? null },
    };
  }

  const mapAktion = (p: Record<string, any>) => ({
    id: p.id, status: p.status, titel: p.title, grund: p.reason, aktion: p.payload as Aktion,
    sentAt: p.sent_at ?? null, versand: p.versand ?? null, createdAt: p.created_at,
  });

  async function kiDarf(userId: string) {
    return ai.name !== "platzhalter" && await pearlWach(pool, userId);
  }

  /** Baut die Aktion aus Vertrag, Dokument oder Geld-Fund. Schreibt noch nichts. */
  async function bauen(userId: string, b: Record<string, unknown>): Promise<Omit<Aktion, "kanal" | "kanaele" | "form">> {
    const wunsch = typeof b.wunsch === "string" ? b.wunsch.slice(0, 500) : "";
    const vorgabe = typeof b.text === "string" && b.text.trim() ? { betreff: String(b.betreff ?? "").slice(0, 300), text: b.text.slice(0, 8000) } : null;
    const me = (await pool.query("SELECT display_name, preferences FROM users WHERE id = $1", [userId])).rows[0];
    const absender: string | null = me?.display_name ?? null;

    if (b.vertragId !== undefined) {
      const id = uuid(b.vertragId);
      const v = await asUser(pool, userId, async (c) => (await c.query("SELECT * FROM contracts WHERE id = $1", [id])).rows[0]);
      if (!v) throw fehler(404, "Vertrag nicht gefunden");
      if (v.status !== "aktiv") throw fehler(409, "Dieser Vertrag ist schon gekündigt.");
      const daten = vDaten(v);
      const f = naechsteFrist(daten);
      const brief = vorgabe ?? kuendigungsText({ name: v.name, provider: v.provider, customerNumber: v.customer_number, laufzeitEnde: f?.laufzeitEnde ?? null, absender });
      const pm = proMonat(daten);
      const empfaenger = v.provider || v.name;
      return {
        art: "kuendigung", empfaenger, behoerde: false, an: v.contact_email ?? null, anschrift: null, ...brief, hinweis: null,
        warum: [
          f ? `Bis ${datumDe(f.kuendigenBis)} muss die Kündigung bei ${empfaenger} sein, dann endet der Vertrag am ${datumDe(f.laufzeitEnde)}.` : `Ich kündige zum nächstmöglichen Termin.`,
          ...(pm ? [`Danach hast du ${eur(pm)} im Monat mehr.`] : []),
          ...(f?.annahme ? ["Laufzeit und Frist habe ich nach dem Gesetz für neue Verträge angenommen, weil nicht alles eingetragen ist."] : []),
        ],
        quelle: `Dein Vertrag „${v.name}“`, frist: f?.kuendigenBis ?? null, bezug: { vertragId: id }, ki: false,
      };
    }

    if (b.dokumentId !== undefined) {
      const id = uuid(b.dokumentId);
      const art: Art = istArt(b.art) ? b.art : "antwort";
      const doc = await asUser(pool, userId, async (c) => {
        const row = (await c.query(
          `SELECT d.title, d.summary, d.received_at, d.text_content, d.storage_key, d.mime_type, d.sender_address, d.original_name,
                  s.name AS from_name, s.kind AS from_kind, s.contact AS from_contact
             FROM documents d LEFT JOIN actors s ON s.id = d.sender_id WHERE d.id = $1`, [id])).rows[0];
        if (!row) return null;
        const frist = (await c.query(`SELECT due_at FROM obligations WHERE source_document_id = $1 AND status = 'offen' AND due_at IS NOT NULL ORDER BY due_at LIMIT 1`, [id])).rows[0];
        return { ...row, frist: frist ? new Date(frist.due_at).toISOString().slice(0, 10) : null };
      });
      if (!doc) throw fehler(404, "Dokument nicht gefunden");
      const empfaenger = (doc.from_name ?? doc.original_name ?? "").replace(/\s*<[^>]*>\s*$/, "").trim() || "Absender";
      const behoerde = istBehoerde(empfaenger, doc.from_kind);
      let brief = vorgabe;
      let hinweis: string | null = null;
      let ki = !!vorgabe;
      if (!brief && await kiDarf(userId)) {
        if (!(await takeAi(pool, userId, "entwurf"))) throw fehler(429, "Für heute habe ich genug Entwürfe geschrieben. Morgen gern wieder.");
        try {
          const r = await ai.draft({
            today: new Date().toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" }),
            displayName: absender, anrede: me?.preferences?.anrede === "sie" ? "sie" : "du",
            doc: { title: doc.title, summary: doc.summary, from: empfaenger, receivedAt: new Date(doc.received_at).toISOString().slice(0, 10), text: doc.text_content },
            file: doc.storage_key ? loadFile(d.filesDir, userId, doc.storage_key, doc.mime_type) : null,
            wunsch: kiWunsch(art, wunsch),
          });
          if (r) { brief = { betreff: r.betreff, text: r.text }; hinweis = r.hinweis; ki = true; }
        } catch (err) { d.warn("Handeln: Entwurf fehlgeschlagen", err); }
        // Für Widerspruch und Kündigung gibt es eine feste Vorlage, die greift unten. Sonst lieber ehrlich abbrechen.
        if (!brief && art !== "widerspruch" && art !== "kuendigung") throw fehler(409, "Der Entwurf hat gerade nicht geklappt. Versuch es bitte gleich nochmal.");
      }
      if (!brief) {
        if (art === "widerspruch") brief = widerspruchVorlage({ empfaenger, titel: doc.title, datum: null, eingang: new Date(doc.received_at).toISOString().slice(0, 10), absender, grund: wunsch });
        else if (art === "kuendigung") brief = kuendigungsText({ name: empfaenger, provider: null, customerNumber: null, laufzeitEnde: null, absender });
        else throw fehler(402, "Diesen Brief schreibt Pearl ab Lite. Widersprüche und Kündigungen bereite ich dir auch so vor.");
      }
      const mail = doc.sender_address ?? (typeof doc.from_contact?.email === "string" ? doc.from_contact.email : null);
      const empfangen = new Date(doc.received_at).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "numeric", month: "long" });
      return {
        art, empfaenger, behoerde, an: mail, anschrift: null, ...brief, hinweis,
        warum: [doc.summary ? String(doc.summary).split(/(?<=[.!?])\s/)[0] : `Es geht um „${doc.title ?? "dein Schreiben"}“.`,
          ...(doc.frist ? [`Frist: ${datumDe(doc.frist)}.`] : [])],
        quelle: `${doc.title ? `„${doc.title}“` : "Schreiben"} von ${empfaenger}, eingegangen am ${empfangen}`,
        frist: doc.frist, bezug: { dokumentId: id }, ki,
      };
    }

    if (b.fundId !== undefined) {
      const id = uuid(b.fundId);
      const { f, v } = await asUser(pool, userId, async (c) => {
        const f = (await c.query("SELECT * FROM geld_funde WHERE id = $1", [id])).rows[0];
        if (!f) return { f: null, v: null };
        const v = (f.contract_id ? (await c.query("SELECT customer_number, contact_email FROM contracts WHERE id = $1", [f.contract_id])).rows[0]
          : f.anbieter ? (await c.query(`SELECT customer_number, contact_email FROM contracts WHERE status <> 'beendet' AND (lower(provider) = lower($1) OR lower(name) = lower($1))
              ORDER BY created_at LIMIT 1`, [f.anbieter])).rows[0] : null) ?? null;
        return { f, v };
      });
      if (!f) throw fehler(404, "Nicht gefunden");
      if (f.art === "anspruch") {
        const key = String(f.schluessel).replace(/^anspruch:/, "").split(":")[0];
        const a = ANTRAEGE[key];
        const brief = vorgabe ?? antragVorlage(key, { absender, monat: monatText() });
        if (!a || !brief) throw fehler(409, key === "steuer" ? "Die Steuererklärung geht am besten direkt über ELSTER. Dafür gibt es keinen Brief." : "Dafür gibt es keinen Antrag zum Verschicken.");
        return {
          art: "antrag", empfaenger: a.stelle, behoerde: true, an: null, anschrift: ANTRAG_ANSCHRIFT[key] ?? null, ...brief, hinweis: a.hinweis,
          warum: [f.detail?.weil ?? f.titel, "Ein formloser Antrag sichert dir den Monat. Formulare und Nachweise kommen danach."],
          quelle: `Anspruchs-Check: ${f.titel}`, frist: null, bezug: { fundId: id }, ki: false,
        };
      }
      const brief = vorgabe ?? radarBrief({ art: f.art, anbieter: f.anbieter, betragCents: f.betrag_cents === null ? null : Number(f.betrag_cents), detail: f.detail },
        { absender, kundennummer: v?.customer_number ?? null });
      if (!brief) throw fehler(409, "Dafür gibt es keinen Brief.");
      return {
        art: f.art === "preiserhoehung" ? "widerspruch" : "antwort", empfaenger: f.anbieter ?? "Anbieter", behoerde: false, an: v?.contact_email ?? null, anschrift: null,
        ...brief, hinweis: null, warum: [f.text], quelle: `Geld-Radar: ${f.titel}`, frist: f.frist ? isoDay(f.frist) : null, bezug: { fundId: id }, ki: false,
      };
    }
    throw fehler(400, "Worum geht es? Vertrag, Dokument oder Fund fehlt.");
  }

  /** Nach dem Versand: Vertrag als gekündigt markieren, Erledigtes abhaken, Nachhaken einplanen. */
  async function folgen(c: pg.PoolClient, userId: string, a: Aktion) {
    if (a.art === "kuendigung" && a.bezug.vertragId) {
      const cur = (await c.query("SELECT * FROM contracts WHERE id = $1", [a.bezug.vertragId])).rows[0];
      if (cur && cur.status === "aktiv") {
        const f = naechsteFrist(vDaten(cur));
        await c.query("UPDATE contracts SET status = 'gekuendigt', cancelled_at = now(), ends_on = $2, updated_at = now() WHERE id = $1", [cur.id, f?.laufzeitEnde ?? null]);
        if (cur.reminder_obligation_id) await c.query("UPDATE obligations SET status = 'erledigt', done_at = now() WHERE id = $1 AND status = 'offen'", [cur.reminder_obligation_id]);
      }
    }
    if (a.bezug.dokumentId) {
      // Die Antwort ist raus: offene Antwort-Aufgaben aus diesem Brief sind erledigt
      await c.query(`UPDATE obligations SET status = 'erledigt', done_at = now() WHERE source_document_id = $1 AND status = 'offen'
                      AND (kind = 'antwort' OR (kind = 'kuendigung' AND $2 = 'kuendigung') OR ($2 = 'widerspruch' AND title ~* '(widerspruch|einspruch)'))`, [a.bezug.dokumentId, a.art]);
    }
    const titel = a.art === "kuendigung" ? `Kündigungsbestätigung von ${a.empfaenger} da?` : `${ART_NAME[a.art]} an ${a.empfaenger}: Antwort da?`;
    await c.query(`INSERT INTO obligations (user_id, kind, title, due_at, source_document_id, source_excerpt) VALUES ($1, 'antwort', $2, now() + make_interval(days => $3), $4, $5)`,
      [userId, titel.slice(0, 160), NACHHAKEN_TAGE[a.art], a.bezug.dokumentId ?? null, `Verschickt am ${new Date().toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })}. Ohne Antwort hake ich nach.`]);
  }

  /** Absenderzeilen und Datum für den PDF-Brief. */
  async function pdfFuer(userId: string, a: Pick<Aktion, "empfaenger" | "anschrift" | "betreff" | "text">, adresseNeu?: string) {
    const me = (await pool.query("SELECT display_name, preferences FROM users WHERE id = $1", [userId])).rows[0];
    if (adresseNeu !== undefined && adresseNeu !== me.preferences?.adresse) await pool.query("UPDATE users SET preferences = preferences || $2::jsonb WHERE id = $1", [userId, JSON.stringify({ adresse: adresseNeu })]);
    const adresse = String(adresseNeu ?? me.preferences?.adresse ?? "");
    const zeilen = adresse.split(/\n|,/).map((x) => x.trim()).filter(Boolean);
    const ort = zeilen.at(-1)?.replace(/^\d{5}\s*/, "") ?? "";
    const datum = new Date().toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" });
    return {
      adresse: zeilen,
      pdf: briefPdf({
        absender: [me.display_name ?? "", ...zeilen],
        empfaenger: (a.anschrift ?? a.empfaenger).split(/\n|,/).map((x) => x.trim()).filter(Boolean),
        ortDatum: ort ? `${ort}, ${datum}` : datum, betreff: a.betreff, text: a.text,
      }),
    };
  }

  /**
   * Verschickt eine freigegebene Aktion. Nimmt sie mit einem atomaren Statuswechsel auf 'sendet' an sich,
   * damit ein doppelter Tipp nie zweimal verschickt.
   */
  async function senden(userId: string, id: string): Promise<{ status: string; kanal: string; an: string | null }> {
    const p = await asUser(pool, userId, async (c) => (await c.query(
      `UPDATE proposals SET status = 'sendet' WHERE id = $1 AND status = 'freigegeben' AND approved_at IS NOT NULL
         AND action_kind = ANY($2::text[]) RETURNING *`, [id, ["kuendigung", "widerspruch", "antrag", "antwort"]])).rows[0]);
    if (!p) throw fehler(409, "Das ist nicht freigegeben oder schon unterwegs.");
    const a = p.payload as Aktion;
    let versand: Record<string, unknown> = { kanal: a.kanal, pruefsumme: pruefsumme(a) };
    try {
      if (a.kanal === "mail") {
        if (!d.sender) throw fehler(409, "Senden per Mail ist hier nicht eingerichtet.");
        const acc = await asUser(pool, userId, async (c) => (await c.query("SELECT * FROM mail_accounts WHERE send_allowed ORDER BY created_at LIMIT 1")).rows[0]);
        if (!acc) throw fehler(409, "Erlaube Pearl zuerst, von deinem Postfach zu senden.");
        const s = smtpFuer(acc);
        const r = await d.sender.send({ ...s, password: decryptFile(acc.secret_enc, userId).toString("utf8") },
          { from: acc.email, to: a.an!, bcc: acc.email, subject: a.betreff, text: a.text, freigabeId: id });
        versand = { ...versand, an: a.an, von: acc.email, messageId: r.messageId };
      } else if (a.kanal === "brief") {
        if (!d.brief) throw fehler(409, "Briefe per Post sind noch nicht eingerichtet.");
        const { pdf } = await pdfFuer(userId, a);
        const r = await d.brief.send(pdf, { einschreiben: a.einschreiben === true, referenz: id });
        versand = { ...versand, anschrift: a.anschrift, dienst: d.brief.name, auftrag: r.auftrag, kostenCents: r.kostenCents, einschreiben: a.einschreiben === true };
      } else {
        versand = { ...versand, selbst: true };
      }
    } catch (err) {
      const msg = (err as Error).message?.slice(0, 300) ?? "Unbekannter Fehler";
      await asUser(pool, userId, (c) => c.query("UPDATE proposals SET status = 'fehlgeschlagen', versand = $2 WHERE id = $1", [id, { ...versand, fehler: msg }]));
      await d.log(userId, id, "versand", { title: p.title, kanal: a.kanal, fehler: msg }, "fehler");
      d.warn(`Handeln: Versand fehlgeschlagen (${a.kanal})`, err);
      throw (err as { statusCode?: number }).statusCode ? err : fehler(409, a.kanal === "mail"
        ? "Die Mail ging gerade nicht raus. Prüf bitte, ob dein App-Passwort noch gilt, und versuch es nochmal."
        : "Der Brief ging gerade nicht raus. Versuch es bitte gleich nochmal.");
    }
    await asUser(pool, userId, async (c) => {
      await c.query("UPDATE proposals SET status = 'ausgefuehrt', sent_at = now(), versand = $2 WHERE id = $1", [id, versand]);
      await c.query("INSERT INTO action_log (user_id, proposal_id, action_kind, detail, result) VALUES ($1, $2, 'versendet', $3, 'ok')",
        [userId, id, { title: p.title, art: a.art, ...versand }]);
      await folgen(c, userId, a);
    });
    return { status: "ausgefuehrt", kanal: a.kanal, an: a.kanal === "mail" ? a.an : a.kanal === "brief" ? a.anschrift : null };
  }

  /** Das Ja: prüft die endgültige Fassung, speichert sie mit Prüfsumme und verschickt. */
  async function freigeben(userId: string, id: string, b: Record<string, unknown>) {
    const bereit = await bereitschaft(userId);
    const adresse = typeof b.adresse === "string" ? b.adresse.trim().slice(0, 300) : undefined;
    const final = await asUser(pool, userId, async (c) => {
      const p = (await c.query("SELECT * FROM proposals WHERE id = $1 FOR UPDATE", [id])).rows[0];
      if (!p || !istArt(p.action_kind)) throw fehler(404, "Nicht gefunden");
      if (!["offen", "geaendert", "fehlgeschlagen"].includes(p.status)) throw fehler(409, p.status === "ausgefuehrt" ? "Das ist schon raus." : "Darüber wurde schon entschieden.");
      if (!Array.isArray(p.payload?.kanaele)) throw fehler(409, "Diese Freigabe ist zu alt. Bitte lass Pearl sie neu vorbereiten.");
      let a: Aktion;
      try { a = pruefeFreigabe(p.payload as Aktion, b); } catch (err) { if (err instanceof FreigabeFehler) throw fehler(400, err.message); throw err; }
      if (typeof b.einschreiben === "boolean") a = { ...a, einschreiben: b.einschreiben };
      if (a.kanal === "mail" && !bereit.mail.bereit) throw fehler(409, bereit.mail.konto ? "Erlaube Pearl zuerst, von deinem Postfach zu senden." : "Verbinde zuerst dein Postfach, dann kann Pearl per Mail senden.");
      if (a.kanal === "brief" && !bereit.brief.bereit) throw fehler(409, "Briefe per Post sind noch nicht eingerichtet. Hol dir das PDF und schick es selbst.");
      if (a.kanal !== "selbst") {
        const n = Number((await c.query("SELECT count(*) FROM action_log WHERE action_kind = 'versendet' AND created_at > now() - interval '24 hours'")).rows[0].count);
        if (n >= MAX_PRO_TAG) throw fehler(429, "Für heute hat Pearl genug verschickt. Morgen gern wieder.");
      }
      await c.query("UPDATE proposals SET payload = $2, status = 'freigegeben', approved_at = now() WHERE id = $1", [id, a]);
      await c.query("INSERT INTO action_log (user_id, proposal_id, action_kind, detail, result) VALUES ($1, $2, 'freigabe_ja', $3, 'freigegeben')",
        [userId, id, { title: p.title, kanal: a.kanal, an: a.kanal === "mail" ? a.an : null, pruefsumme: pruefsumme(a) }]);
      return a;
    });
    if (final.kanal === "brief") {
      const me = (await pool.query("SELECT preferences FROM users WHERE id = $1", [userId])).rows[0];
      const meine = adresse ?? me?.preferences?.adresse ?? "";
      if (String(meine).split(/\n|,/).filter((x: string) => x.trim()).length < 2) {
        await asUser(pool, userId, (c) => c.query("UPDATE proposals SET status = 'geaendert', approved_at = NULL WHERE id = $1", [id]));
        throw fehler(400, "Für den Brief brauche ich deine eigene Adresse als Absender.");
      }
      if (adresse !== undefined) await pool.query("UPDATE users SET preferences = preferences || $2::jsonb WHERE id = $1", [userId, JSON.stringify({ adresse })]);
    }
    return senden(userId, id);
  }

  // ---------- Routen ----------
  priv.get("/api/handeln/bereit", async (req) => bereitschaft(req.userId!));

  priv.post("/api/handeln", async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const userId = req.userId!;
    const roh = await bauen(userId, b);
    const bereit = await bereitschaft(userId);
    const { kanaele, form } = wege(roh.art, roh.behoerde);
    const aktion: Aktion = {
      ...roh, kanaele, form,
      // Postfach verbunden reicht für die Empfehlung: die Erlaubnis zum Senden holt die Ansicht direkt vor dem Ja ein
      kanal: empfohlenerKanal(kanaele, { an: roh.an, mailBereit: !!bereit.mail.konto && !!d.sender, briefBereit: bereit.brief.bereit }),
      einschreiben: roh.art === "widerspruch" || (roh.art === "kuendigung" && !!roh.frist),
    };
    const titel = titelFuer(aktion.art, aktion.empfaenger).slice(0, 200);
    const row = await asUser(pool, userId, async (c) => {
      // Gleiche Sache schon vorbereitet? Dann die vorhandene Freigabe auffrischen statt eine zweite anzulegen.
      const alt = (await c.query(`SELECT id FROM proposals WHERE action_kind = $1 AND status IN ('offen','geaendert','fehlgeschlagen') AND payload->'bezug' = $2::jsonb
                                   ORDER BY created_at DESC LIMIT 1`, [aktion.art, JSON.stringify(aktion.bezug)])).rows[0];
      if (alt) return (await c.query("UPDATE proposals SET payload = $2, title = $3, reason = $4, status = 'offen', approved_at = NULL WHERE id = $1 RETURNING *",
        [alt.id, aktion, titel, aktion.warum[0] ?? aktion.form])).rows[0];
      return (await c.query("INSERT INTO proposals (user_id, action_kind, title, reason, payload) VALUES ($1, $2, $3, $4, $5) RETURNING *",
        [userId, aktion.art, titel, aktion.warum[0] ?? aktion.form, aktion])).rows[0];
    });
    await d.log(userId, row.id, "handeln_vorbereitet", { title: titel, art: aktion.art, ki: aktion.ki }, "ok");
    reply.status(201);
    return { ...mapAktion(row), bereit };
  });

  priv.get("/api/handeln/:id", async (req) => {
    const id = uuid((req.params as { id: string }).id);
    const row = await asUser(pool, req.userId!, async (c) => (await c.query("SELECT * FROM proposals WHERE id = $1", [id])).rows[0]);
    if (!row || !istArt(row.action_kind)) throw fehler(404, "Nicht gefunden");
    return { ...mapAktion(row), bereit: await bereitschaft(req.userId!) };
  });

  priv.post("/api/handeln/:id/freigeben", async (req) => {
    const id = uuid((req.params as { id: string }).id);
    return freigeben(req.userId!, id, (req.body ?? {}) as Record<string, unknown>);
  });

  // PDF der aktuellen Fassung: zum Selbst-Abschicken, Ausdrucken oder Hochladen beim Anbieter
  priv.post("/api/handeln/:id/pdf", async (req, reply) => {
    const id = uuid((req.params as { id: string }).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const row = await asUser(pool, req.userId!, async (c) => (await c.query("SELECT * FROM proposals WHERE id = $1", [id])).rows[0]);
    if (!row || !istArt(row.action_kind)) throw fehler(404, "Nicht gefunden");
    const a = row.payload as Aktion;
    const pick = (k: string, max: number, fallback: string | null) => typeof b[k] === "string" && (b[k] as string).trim() ? (b[k] as string).slice(0, max) : fallback;
    const { pdf } = await pdfFuer(req.userId!, { empfaenger: a.empfaenger, anschrift: pick("anschrift", 400, a.anschrift), betreff: pick("betreff", 300, a.betreff)!, text: pick("text", 8000, a.text)! },
      typeof b.adresse === "string" ? b.adresse.trim().slice(0, 300) : undefined);
    await d.log(req.userId!, id, "handeln_pdf", { title: row.title }, "ok");
    reply.header("Content-Type", "application/pdf");
    reply.header("Content-Disposition", `attachment; filename="${encodeURIComponent(`${ART_NAME[a.art]}-${a.empfaenger}`.replace(/[^\wäöüÄÖÜß-]+/g, "-"))}.pdf"`);
    reply.header("Cache-Control", "private, no-store");
    return reply.send(pdf);
  });

  // Senden aus dem eigenen Postfach erlauben oder zurücknehmen. Lesen bleibt davon unberührt.
  priv.post("/api/mail-accounts/:id/senden", async (req) => {
    const id = uuid((req.params as { id: string }).id);
    const erlaubt = (req.body as { erlaubt?: unknown } | null)?.erlaubt === true;
    const row = await asUser(pool, req.userId!, async (c) => (await c.query("UPDATE mail_accounts SET send_allowed = $2 WHERE id = $1 RETURNING email", [id, erlaubt])).rows[0]);
    if (!row) throw fehler(404, "Nicht gefunden");
    await d.log(req.userId!, null, erlaubt ? "senden_erlaubt" : "senden_entzogen", { title: `${erlaubt ? "Senden erlaubt" : "Senden zurückgenommen"}: ${row.email}` }, "ok");
    return { erlaubt };
  });

  return { freigeben, istHandeln: istArt };
}
