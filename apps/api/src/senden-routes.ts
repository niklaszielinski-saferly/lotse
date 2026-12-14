/**
 * Schnittstellen für „Pearl sendet selbst und hält nach“ (Regeln in senden.ts).
 * Eine Freigabe gilt genau für den Text, der mitgeschickt wird: Er wird geprüft, mit Prüfsumme protokolliert und so versendet.
 */
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { asUser } from "./db.js";
import { decryptFile } from "./security.js";
import { neueFrist, VORLAGEN, type Vorlage } from "./handeln.js";
import { schluessel as ordnerSchluessel } from "./ordner.js";
import { meldungen, nachfassenAm, nachfassText, neueMessageId, pruefeAusgang, pruefsumme, SENDEN_PRO_TAG, standSatz, wasGesendet, type PostfachSender, type SendungStand } from "./senden.js";

export interface SendenDeps {
  pool: pg.Pool;
  /** Server-Rolle, um den Schalter am Konto zu lesen */
  server: pg.Pool;
  sender: PostfachSender | null;
  log: (userId: string, proposalId: string | null, kind: string, detail: object, result: string) => Promise<void>;
  warn: (m: string, err?: unknown) => void;
}

const fehler = (status: number, msg: string) => Object.assign(new Error(msg), { statusCode: status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown) => { if (typeof v !== "string" || !UUID.test(v)) throw fehler(404, "Nicht gefunden"); return v; };
const feld = (b: unknown, k: string, max: number): string => {
  const v = (b as Record<string, unknown> | null)?.[k];
  if (typeof v !== "string") return "";
  if (v.length > max) throw fehler(400, "Das ist zu lang.");
  return v;
};
const tag = (b: unknown, k: string): string | null => {
  const v = (b as Record<string, unknown> | null)?.[k];
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
};
/** Fehlermeldungen vom Mailserver ohne Zugangsdaten oder Adressen, kurz und verständlich. */
const versandFehler = (err: unknown): string => {
  const m = String((err as Error)?.message ?? "");
  if (/auth|535|534|login|credential|password/i.test(m)) return "Das Postfach hat die Anmeldung abgelehnt. Prüf das App-Passwort in den Einstellungen";
  if (/timeout|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket/i.test(m)) return "Der Mailserver war gerade nicht erreichbar";
  if (/5\d\d/.test(m)) return "Der Mailserver hat die Mail nicht angenommen";
  return "Der Versand hat nicht geklappt";
};

const STAND_SQL = `SELECT s.id, s.status, s.art, s.an, s.betreff, s.gesendet_at, s.nachfassen_am, s.nachgefasst_at, s.antwort_at, s.antwort_document_id,
       s.obligation_id, s.fehler, s.created_at, o.due_at AS frist, o.title AS aufgabe, COALESCE(cp.name, ds.name) AS gegenueber, ad.title AS antwort_titel
  FROM sendungen s LEFT JOIN obligations o ON o.id = s.obligation_id LEFT JOIN actors cp ON cp.id = o.counterparty
  LEFT JOIN documents d ON d.id = s.document_id LEFT JOIN actors ds ON ds.id = d.sender_id
  LEFT JOIN documents ad ON ad.id = s.antwort_document_id`;

export function sendenRoutes(priv: FastifyInstance, deps: SendenDeps) {
  const { pool, server, sender, log } = deps;

  const schalter = async (userId: string) => !!sender && !!(await server.query("SELECT selbst_senden FROM users WHERE id = $1", [userId])).rows[0]?.selbst_senden;
  /** Das Postfach, aus dem gesendet wird: das zuerst verbundene. */
  const postfach = (c: pg.PoolClient) => c.query("SELECT id, email, host, port, username, secret_enc FROM mail_accounts ORDER BY created_at LIMIT 1").then((r) => r.rows[0] ?? null);
  const heuteGesendet = async (c: pg.PoolClient) => Number((await c.query(
    `SELECT (SELECT count(*) FROM sendungen WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Europe/Berlin') AT TIME ZONE 'Europe/Berlin')
          + (SELECT count(*) FROM sendungen WHERE nachgefasst_at >= date_trunc('day', now() AT TIME ZONE 'Europe/Berlin') AT TIME ZONE 'Europe/Berlin') AS n`)).rows[0].n);
  const zugang = (acc: Record<string, any>, userId: string) => ({ host: acc.host, port: acc.port, username: acc.username, password: decryptFile(acc.secret_enc, userId).toString("utf8") });
  const mapStand = (r: Record<string, any>, heute = new Date()) => ({
    id: r.id, status: r.status, art: r.art, was: wasGesendet(r.art), an: r.an, betreff: r.betreff, gegenueber: r.gegenueber ?? null,
    key: ordnerSchluessel(r.gegenueber), aufgabe: r.aufgabe ?? null, obligationId: r.obligation_id, gesendetAm: r.gesendet_at, nachgefasstAm: r.nachgefasst_at,
    antwortAm: r.antwort_at, antwortDokument: r.antwort_document_id, antwortTitel: r.antwort_titel ?? null, satz: standSatz(r as SendungStand, heute),
  });

  /** Ob Pearl für dieses Konto selbst senden darf, und aus welchem Postfach. */
  priv.get("/api/senden", async (req) => {
    const an = await schalter(req.userId!);
    if (!an) return { an: false };
    const r = await asUser(pool, req.userId!, async (c) => ({ acc: await postfach(c), n: await heuteGesendet(c) }));
    return { an: !!r.acc, postfach: r.acc?.email ?? null, heuteNoch: Math.max(0, SENDEN_PRO_TAG - r.n) };
  });

  /**
   * Die Freigabe einer einzelnen Nachricht. Pearl sendet genau diesen Text aus dem verbundenen Postfach,
   * merkt sich den Vorgang und fragt später, ob sie nachfassen soll. Derselbe Schlüssel sendet nie zweimal.
   */
  priv.post("/api/obligations/:id/senden", async (req, reply) => {
    const userId = req.userId!;
    const id = uuid((req.params as { id: string }).id);
    if (!(await schalter(userId))) throw fehler(403, "Selbst senden ist für dein Konto noch nicht eingeschaltet.");
    const b = req.body;
    const an = feld(b, "an", 200).trim().toLowerCase(), betreff = feld(b, "betreff", 300).trim(), text = feld(b, "text", 20000).replace(/\r\n/g, "\n").trim();
    const art = feld(b, "vorlage", 40) || "antwort";
    if (!(VORLAGEN as readonly string[]).includes(art)) throw fehler(400, "Unbekannte Vorlage.");
    const key = feld(b, "schluessel", 80);
    if (key.length < 8) throw fehler(400, "Es fehlt der Schlüssel der Freigabe.");
    const grund = pruefeAusgang({ an, betreff, text });
    if (grund) throw fehler(400, grund);
    const frist = neueFrist(art as Vorlage, { bis: tag(b, "bis"), ab: tag(b, "ab") });

    // Anlegen (oder die schon angelegte Sendung zu diesem Schlüssel zurückgeben)
    const vor = await asUser(pool, userId, async (c) => {
      const o = (await c.query("SELECT id, title, status, source_document_id FROM obligations WHERE id = $1", [id])).rows[0];
      if (!o) throw fehler(404, "Nicht gefunden");
      const alt = (await c.query(`${STAND_SQL} WHERE s.schluessel = $1`, [key])).rows[0];
      if (alt) return { alt };
      const acc = await postfach(c);
      if (!acc) throw fehler(409, "Zum Senden braucht Pearl ein verbundenes Postfach.");
      if ((await heuteGesendet(c)) >= SENDEN_PRO_TAG) throw fehler(429, `Heute habe ich schon ${SENDEN_PRO_TAG} Nachrichten für dich gesendet. Morgen gern weiter.`);
      const d = o.source_document_id ? (await c.query("SELECT id, source, source_ref FROM documents WHERE id = $1", [o.source_document_id])).rows[0] : null;
      const messageId = neueMessageId(acc.email);
      const r = (await c.query(
        `INSERT INTO sendungen (user_id, obligation_id, document_id, mail_account_id, art, absender, an, betreff, text, text_sha256, schluessel, message_id, freigegeben_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now()) RETURNING id`,
        [userId, id, d?.id ?? null, acc.id, art, acc.email, an, betreff, text, pruefsumme(text), key, messageId])).rows[0];
      return { sid: r.id as string, acc, messageId, inReplyTo: d?.source === "mail" && /^<[^>\s]+>$/.test(d.source_ref ?? "") ? d.source_ref as string : null, title: o.title as string };
    });
    if ("alt" in vor) return mapStand(vor.alt);
    await log(userId, null, "selbst_senden_freigegeben", { id: vor.sid, aufgabe: id, title: vor.title, an, sha256: pruefsumme(text) }, "ok");

    try {
      await sender!.senden(zugang(vor.acc, userId), { von: vor.acc.email, an, betreff, text, messageId: vor.messageId, inReplyTo: vor.inReplyTo, references: vor.inReplyTo });
    } catch (err) {
      const grundText = versandFehler(err);
      deps.warn("Selbst senden fehlgeschlagen", err);
      await asUser(pool, userId, (c) => c.query("UPDATE sendungen SET status = 'fehler', fehler = $2 WHERE id = $1", [vor.sid, grundText]));
      await log(userId, null, "selbst_senden", { id: vor.sid, aufgabe: id, title: vor.title }, "fehler");
      return reply.code(502).send({ error: `${grundText}. Nichts ist rausgegangen.`, sendung: vor.sid });
    }

    const jetzt = new Date();
    const row = await asUser(pool, userId, async (c) => {
      await c.query("UPDATE sendungen SET status = 'gesendet', gesendet_at = $2, nachfassen_am = $3, fehler = NULL WHERE id = $1", [vor.sid, jetzt, nachfassenAm(jetzt, art, frist)]);
      // Die Aufgabe weiß, dass gehandelt wurde. Eine Antwort ist damit erledigt, eine Bitte um Zeit verschiebt die Frist.
      const erledigt = art === "antwort" || art === "kuendigung" || art === "termin_verschieben" || art === "termin_absagen";
      await c.query(
        `UPDATE obligations SET handlung = $2,
                due_at = COALESCE($3::date::timestamptz, due_at),
                reminded_at = CASE WHEN $3::text IS NULL THEN reminded_at ELSE NULL END,
                status = CASE WHEN $4 THEN 'erledigt' ELSE status END,
                done_at = CASE WHEN $4 THEN now() ELSE done_at END
          WHERE id = $1 AND status = 'offen'`,
        [id, { art, am: jetzt.toISOString(), bis: frist, gesendet: true }, frist, erledigt]);
      return (await c.query(`${STAND_SQL} WHERE s.id = $1`, [vor.sid])).rows[0];
    });
    await log(userId, null, "selbst_senden", { id: vor.sid, aufgabe: id, title: vor.title, an, sha256: pruefsumme(text) }, "ok");
    return mapStand(row, jetzt);
  });

  /** Was Pearl verschickt hat, neueste zuerst. Mit ?aufgabe= nur zu einer Aufgabe. */
  priv.get("/api/sendungen", async (req) => {
    const q = req.query as Record<string, string>;
    const aufgabe = q.aufgabe ? uuid(q.aufgabe) : null;
    const rows = await asUser(pool, req.userId!, async (c) => (await c.query(
      `${STAND_SQL} WHERE ($1::uuid IS NULL OR s.obligation_id = $1) ORDER BY s.created_at DESC LIMIT 100`, [aufgabe])).rows);
    const heute = new Date();
    return { sendungen: rows.map((r) => mapStand(r, heute)) };
  });

  /** Nachhalten fürs Gespräch: Antworten, fälliges Nachfassen (mit fertigem Text), Fristen ohne Antwort. */
  priv.get("/api/sendungen/meldungen", async (req) => {
    if (!(await schalter(req.userId!))) return { meldungen: [] };
    const r = await asUser(pool, req.userId!, async (c) => ({
      rows: (await c.query(`${STAND_SQL} WHERE s.status IN ('gesendet','beantwortet') AND s.gemeldet_at IS NULL ORDER BY s.gesendet_at`)).rows,
      name: (await c.query("SELECT display_name FROM users WHERE id = current_setting('app.user_id')::uuid")).rows[0]?.display_name as string | null,
    }));
    const heute = new Date();
    const liste = meldungen(r.rows as SendungStand[], heute);
    return {
      meldungen: liste.map((m) => "sendung" in m
        ? { art: m.art, satz: m.satz, sendung: mapStand(m.sendung as unknown as Record<string, any>, heute),
            ...(m.art === "nachfassen" ? { entwurf: nachfassText({ betreff: m.sendung.betreff, gesendetAm: m.sendung.gesendet_at!, name: r.name }) } : {}) }
        : { art: m.art, satz: m.satz, anzahl: m.anzahl }),
    };
  });

  /** Einmal nachfassen: eigene Freigabe für genau diesen Text, als Antwort auf die erste Mail. */
  priv.post("/api/sendungen/:id/nachfassen", async (req) => {
    const userId = req.userId!;
    const sid = uuid((req.params as { id: string }).id);
    if (!(await schalter(userId))) throw fehler(403, "Selbst senden ist für dein Konto noch nicht eingeschaltet.");
    const betreff = feld(req.body, "betreff", 300).trim(), text = feld(req.body, "text", 20000).replace(/\r\n/g, "\n").trim();
    const vor = await asUser(pool, userId, async (c) => {
      // Sperre gegen doppeltes Tippen: nur wer nachgefasst_at von NULL auf jetzt setzt, sendet
      const s = (await c.query(
        "UPDATE sendungen SET nachgefasst_at = now() WHERE id = $1 AND status = 'gesendet' AND nachgefasst_at IS NULL RETURNING *", [sid])).rows[0];
      if (!s) throw fehler(409, "Hier habe ich schon nachgefasst, oder die Antwort ist inzwischen da.");
      const grund = pruefeAusgang({ an: s.an, betreff, text });
      if (grund || (await heuteGesendet(c)) > SENDEN_PRO_TAG) {
        await c.query("UPDATE sendungen SET nachgefasst_at = NULL WHERE id = $1", [sid]);
        throw fehler(grund ? 400 : 429, grund ?? `Heute habe ich schon ${SENDEN_PRO_TAG} Nachrichten für dich gesendet. Morgen gern weiter.`);
      }
      const acc = (await c.query("SELECT id, email, host, port, username, secret_enc FROM mail_accounts WHERE id = $1", [s.mail_account_id])).rows[0] ?? await postfach(c);
      if (!acc) { await c.query("UPDATE sendungen SET nachgefasst_at = NULL WHERE id = $1", [sid]); throw fehler(409, "Zum Senden braucht Pearl ein verbundenes Postfach."); }
      return { s, acc };
    });
    const voll = `${text}\n\n\n----- Meine Nachricht vom ${new Date(vor.s.gesendet_at).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })} -----\n${vor.s.text}`;
    const messageId = neueMessageId(vor.acc.email);
    try {
      await sender!.senden(zugang(vor.acc, userId), { von: vor.acc.email, an: vor.s.an, betreff, text: voll, messageId, inReplyTo: vor.s.message_id, references: vor.s.message_id });
    } catch (err) {
      deps.warn("Nachfassen fehlgeschlagen", err);
      await asUser(pool, userId, (c) => c.query("UPDATE sendungen SET nachgefasst_at = NULL WHERE id = $1", [sid]));
      throw fehler(502, `${versandFehler(err)}. Nichts ist rausgegangen.`);
    }
    const row = await asUser(pool, userId, async (c) => {
      await c.query("UPDATE sendungen SET nachfass_message_id = $2 WHERE id = $1", [sid, messageId]);
      return (await c.query(`${STAND_SQL} WHERE s.id = $1`, [sid])).rows[0];
    });
    await log(userId, null, "selbst_nachgefasst", { id: sid, an: vor.s.an, sha256: pruefsumme(text) }, "ok");
    return mapStand(row);
  });

  /** Gesehen oder erledigt: Pearl meldet den Vorgang nicht mehr. Mit erledigt=true ist er abgeschlossen. */
  priv.post("/api/sendungen/:id/gesehen", async (req) => {
    const sid = uuid((req.params as { id: string }).id);
    const erledigt = (req.body as Record<string, unknown> | null)?.erledigt === true;
    const row = await asUser(pool, req.userId!, async (c) => {
      const r = (await c.query(
        `UPDATE sendungen SET gemeldet_at = CASE WHEN $2 OR status = 'beantwortet' THEN now() ELSE gemeldet_at END,
                status = CASE WHEN $2 THEN 'erledigt' ELSE status END,
                -- Später nochmal fragen: Nachfassen um drei Tage schieben
                nachfassen_am = CASE WHEN NOT $2 AND status = 'gesendet' THEN (now() AT TIME ZONE 'Europe/Berlin')::date + 3 ELSE nachfassen_am END
          WHERE id = $1 AND status IN ('gesendet','beantwortet','fehler') RETURNING id`, [sid, erledigt])).rows[0];
      return r ? (await c.query(`${STAND_SQL} WHERE s.id = $1`, [sid])).rows[0] : null;
    });
    if (!row) throw fehler(404, "Nicht gefunden");
    return mapStand(row);
  });
}
