import { naechsterZeitpunkt, regelText as routineRegelText, uhr } from "./routinen.js";
import { anstehendFuerGespraech, anstehendMerken, leseAnstehend } from "./anstehend.js";
import { blickDaten, blickZeilen, naechsteMeldung } from "./imblick.js";
import { brauchtWerkzeuge, fuehreAus } from "./werkzeuge.js";
import { type Grundart } from "./bereiche.js";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import type pg from "pg";
import { asUser, als } from "./db.js";
import { hashPassword, verifyPassword, newToken, sha256, newTotpSecret, verifyTotp, encryptFile, decryptFile, fileKey } from "./security.js";
import { urgencyFor, dueLabel } from "./ampel.js";
import { aktivitaet, aehnlich, ausduennen, fristWichtig, zusammen, type Spur } from "./gehirn.js";
import { MIN_NAEHE } from "./einbetten.js";
import { episodeFuer, erinnern, erinnernNachBedeutung } from "./erinnern.js";
import { Leser, loadFile } from "./lesen.js";
import { aiZurueck, takeAi, usageToday, ausgaben, imSparmodus, probeLesen, kennenlernenStand, kannNoch, type AiKind } from "./budget.js";
import { platz } from "./platz.js";
import { kuendigungsBrief, passwortBrief, type Versand } from "./versand.js";
import { isBezahlPlan, rechtsLinks, webhookAnwenden, type Zahlung } from "./stripe.js";
import { FREIER_PLATZ_PLAN, freiePlaetze, studiAngebot, PLAENE, kennenlernenTage, isPlan, isIntervall, pearlWach, planStand, plaene, setNurBetreiber, freieBriefe, freieGespraeche, freigabeFuer, TarifSperre, type Funktion } from "./plan.js";
import { INTRO_MAX, type AblageVorschlag, type AiProvider, type ChatReply, type AskContext, type AskQuestion, type AskTurn } from "./ai.js";
import { ICLOUD, sealSecret, syncAccount, type MailFetcher } from "./mail.js";
import { createBackup, newRecoveryKeys } from "./backup.js";
import { buildIcs } from "./ics.js";
import { berlin, getVapid, isAllowedEndpoint, sendToUser, type PushSender } from "./push.js";
import { CATALOG, QUESTIONS, TIERS, resolveAreas, resolveAnswers } from "./onboarding.js";
import { anteile as hhAnteile, ausgleich as hhAusgleich, proMonat as hhProMonat, naechsterTermin as hhNaechsterTermin, naechsteDran as hhNaechsteDran, TAKTE as HH_TAKTE, WIEDERHOLUNGEN as HH_WIEDERHOLUNGEN, type Takt as HhTakt, type Wiederholung as HhWiederholung } from "./haushalt.js";
import { TYPEN as VORHABEN_TYPEN, isTyp as isVorhabenTyp, vorlage as vorhabenVorlage, hinweise as vorhabenHinweise, neuerLinkCode as vorhabenLinkCode, type Typ as VorhabenTyp } from "./vorhaben.js";
import { ARTEN as TRESOR_ARTEN, isArt as isTresorArt, zustand, erinnerung, fehlt as tresorFehlt, type Art as TresorArt } from "./tresor.js";
import { CARDS, nextCard, progress, normalizeAnswer, areaFor, EINWILLIGUNG_THEMEN, EINWILLIGUNG_GESUNDHEIT, type Card } from "./kennenlernen.js";
import { buildExport } from "./export.js";
import { neuerBetaCode, betaCodeHash, istBetaCode, naechsteFrage, pruefeAntwort, FRAGE_IDS, wochenzahlen, betaTag, ERSTE_TESTER, ERSTE_WELLE } from "./beta.js";
import { briefPdf } from "./pdf.js";
import { VORLAGEN, adressePruefen, beratungZeigen, findeAntwortAdresse, findeBezug, handlungText, handlungsLabel, ibanSchoen, neueFrist, vorlageSchreiben, vorlagenFuer, wunschFuer, zahlungAus, type Vorlage } from "./handeln.js";
import { SPRACHEN, sprache as findeSprache } from "./sprache.js";
import { PARTNER_MONATE, PARTNER_PROVISION, PARTNER_RABATT, einblickHash, freieBetaPlaetze, istPartnerCode, neuerEinblick, normCode, partnerZahlen, partnerZuCode } from "./partner.js";
import { begriffe, muster, ausschnitt, punkte, trefferOhneKi } from "./suche.js";
import { erkenntnisse, vorbereitet } from "./enthuellung.js";
import { istWohin, lernen, regelFuer, regelText, vorschlag, type Bilanz, type Gelernt, type Regel } from "./durchsehen.js";
import { radarKonto, radarVertraege, radarBrief, radarAnsprueche, checkFragen, CHECK_FRAGEN, type Fund } from "./radar.js";
import { bankState, checkBankState, maskIban, type BankProvider } from "./bank.js";
import { parseKonto, decodeCsv, findeWiederkehrende, type Buchung } from "./konto.js";
import { kiKontextHook, budgets, eurAusMikro, preisliste, kostenMikroEur } from "./ki-kosten.js";
import { holeRunde, markiere, aktivitaetText } from "./tagesrunde.js";
import { aktuell as richtungAktuell, verlauf as richtungVerlauf, setzen as richtungSetzen, loeschen as richtungLoeschen, pruefe as richtungPruefe, seitZahlen as richtungSeitZahlen, seitSaetze as richtungSeitSaetze, BEISPIELE as RICHTUNG_BEISPIELE } from "./richtung.js";
import { stand as frageStand, eintragen, tagebuch, pruefeAenderung, einstellung as frageEinstellung, RHYTHMEN, ZEITEN } from "./tagesfrage.js";
import { AUFRAEUMEN_SCHEMA, aktualisiere as aufraeumenAktualisiere, alsLauf, aufraeumenSystem, bildOhneKi, fuehreAus as aufraeumenAusfuehren, leseKi, plan as aufraeumenPlan,
  regeln as aufraeumenRegeln, sammle as aufraeumenSammle, fortschritt as aufraeumenFortschritt, schaetzeMikroEur, uebersicht as aufraeumenUebersicht, zahlen as aufraeumenZahlen, zusammenhaengeOhneKi,
  type Frage as AufraeumenFrage, type Schritt as AufraeumenSchritt } from "./aufraeumen.js";
import { NEUIGKEITEN, ungelesen } from "./neuigkeiten.js";
import { SPRECHWEISEN, BEISPIEL_FRAGE, MAX_EIGENE, istSprechweise, eigeneBeschreibung } from "./sprechweise.js";
import { aehnlicheDokumente, type Einbetter } from "./einbetten.js";
import { zieleRoutes, zieleFuerPearl, zieleKoerperLoeschen } from "./ziele-routes.js";
import { einstellungen as pkEinstellungen, oeffentlich as pkOeffentlich, immerPrivat as pkImmerPrivat, neuerCode as pkNeuerCode, codeHash as pkCodeHash, normCode as pkNormCode, istCode as pkIstCode, freieFenster as pkFreieFenster, freigabe as pkFreigabe, darfSehen as pkDarfSehen, fragPrompt as pkFragPrompt, CODE_MINUTEN as PK_CODE_MINUTEN, type Bereich as PkBereich } from "./pearlkarte.js";
import { ordne, ueberholt, schluessel, type OAufgabe } from "./ordner.js";
import { sendenRoutes } from "./senden-routes.js";
import type { PostfachSender } from "./senden.js";
import { KATEGORIEN, naechsteFrist, proMonat, kuendigungsText, datumDe, heute, iso, toDate, type Kategorie, type VertragDaten } from "./vertraege.js";

/** Faire Plätze (Studienrabatt vormerken, freie Plätze) erst mit FAIRE_PLAETZE=1. */
const faireAn = () => process.env.FAIRE_PLAETZE === "1";

export interface AppOptions {
  /** App-Rolle (lotse_system, ohne RLS-Umgehung): nur für Abfragen im Namen einer Person (asUser/als). */
  pool: pg.Pool;
  /** Server-Rolle (lotse_server, umgeht RLS): nur für Aufgaben über Personen hinweg. Fehlt sie, gilt pool. */
  server?: pg.Pool;
  ai: AiProvider;
  filesDir: string;
  inviteCode?: string;
  /** Offener Start: Registrierung ohne Code (mit Zustimmung zu AGB und Datenschutz). Codes wirken weiter. */
  offen?: boolean;
  secureCookies?: boolean;
  publicDir?: string;
  logger?: boolean;
  mail?: MailFetcher;
  push?: PushSender;
  /** Kontoinformationsdienst; null = Bank verbinden ist nicht eingerichtet */
  bank?: BankProvider | null;
  /** Zusätzlich eingeschaltete Module aus der „Bald“-Liste (sonst nur der Kern) */
  features?: string[];
  /** Bezahlen (Stripe); null = Tarife setzt nur der Betreiber */
  zahlung?: Zahlung | null;
  /** Mails an Nutzer (Resend); null = kein Versand */
  versand?: Versand | null;
  /** Suche nach Bedeutung (Bedrock in Frankfurt); null = nur Suche nach Wörtern */
  einbetter?: Einbetter | null;
  /** Pearl sendet selbst aus dem Postfach der Person (SMTP); null = aus. Zusätzlich braucht das Konto den Schalter selbst_senden. */
  postfachSender?: PostfachSender | null;
}

/** Fassung der AGB, der bei der Registrierung zugestimmt wird. Bei geänderten AGB per AGB_VERSION hochzählen. */
export const AGB_VERSION = process.env.AGB_VERSION?.trim() && !process.env.AGB_VERSION.startsWith("${") ? process.env.AGB_VERSION.trim() : "2026-12-09";

/** Gebaut, aber zum Start ausgeblendet: erscheinen in der App unter „Bald“. Daten bleiben erhalten. */
export const BALD: { id: string; name: string; text: string; gebaut: boolean }[] = [
  { id: "postadresse", name: "Digitale Postadresse", text: "Deine Papierpost kommt gescannt bei Pearl an, ohne Umweg über den Briefkasten.", gebaut: false },
  { id: "radar", name: "Geld-Radar", text: "Abos aus dem Kontoauszug finden, doppelte Abbuchungen und Preiserhöhungen sehen, prüfen, was dir zustehen könnte.", gebaut: true },
  { id: "haushalt", name: "Gemeinsamer Haushalt", text: "Fixkosten fair teilen und ein Putzplan, der reihum geht.", gebaut: true },
  { id: "ziele", name: "Ziele und Wünsche", text: "Sparen, Sport, Karriere oder ein großer Wunsch: aufschreiben, dranbleiben, und Pearl schlägt einen Weg dorthin vor.", gebaut: true },
  { id: "tresor", name: "Dokumenten-Tresor", text: "Ausweis, Pass und Führerschein an einem Ort, mit Erinnerung vor dem Ablauf.", gebaut: true },
];
/** Früher unter „Bald“, jetzt für alle da: Begleiten (Eltern, Betreuer, Vertraute) gehört zur Barrierefreiheit. */
export const KERN = ["begleiten"];
/** Schritte der Einrichtung (Verbindungen), in dieser Reihenfolge. Welche jemand sieht, bestimmt der Tarif. */
export const EINRICHTUNG = ["push", "kalender", "postfach", "bank"] as const;

/**
 * Was „Pearl zurücksetzen“ löscht: alles, was Pearl gelernt, gelesen und geordnet hat.
 * Bleiben: Konto, Anmeldung, Abo, Postfach- und Bankverbindung, Mitteilungen, Kalender, Einwilligungen, Protokoll,
 * KI-Zähler (sonst ließen sich Limits umgehen) und alles, was mit anderen geteilt ist (Haushalt, Vorhaben, Begleiten).
 */
export const RESET_TABELLEN = ["sendungen", "routinen", "anstehend", "aufraeumen", "episoden", "erklaerungen", "vorhaben_hinweise", "ziel_eintraege", "ziel_schritte", "ziele", "geld_funde", "contracts", "tresor",
  "proposals", "goals", "obligations", "gedaechtnis", "chat_messages", "documents", "profile_answers", "sender_rules", "actors", "life_areas"] as const;

const SESSION_COOKIE = "lotse_session";
const SESSION_DAYS = 30;
const ADMIN_OHNE_2FA = "Betreiber-Funktionen gehen nur mit Zwei-Faktor-Anmeldung. Richte sie in den Einstellungen ein.";
/** Content-Security-Policy für HTML-Seiten. Exportiert für Tests. */
export const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "media-src 'self' blob:", "font-src 'self'", "connect-src 'self'", "worker-src 'self'", "manifest-src 'self'",
  "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
].join("; ");
const MAX_UPLOAD = 20 * 1024 * 1024;
const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/heic", "image/webp"]);

declare module "fastify" {
  interface FastifyRequest {
    userId?: string;
  }
  interface FastifyInstance {
    leser: Leser;
  }
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** pg liefert date-Spalten als Date um Mitternacht Ortszeit; wir brauchen den Kalendertag. */
const isoDay = (d: Date | string) => typeof d === "string" ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuidParam(v: string): string {
  if (!UUID.test(v)) throw new HttpError(404, "Nicht gefunden");
  return v;
}

function str(body: unknown, key: string, opts: { min?: number; max?: number; optional?: boolean } = {}): string | undefined {
  const v = (body as Record<string, unknown> | null)?.[key];
  if (v === undefined || v === null || v === "") {
    if (opts.optional) return undefined;
    throw new HttpError(400, `Feld ${key} fehlt`);
  }
  if (typeof v !== "string") throw new HttpError(400, `Feld ${key} muss Text sein`);
  if (opts.min && v.length < opts.min) throw new HttpError(400, `Feld ${key} ist zu kurz`);
  if (v.length > (opts.max ?? 5000)) throw new HttpError(400, `Feld ${key} ist zu lang`);
  return v;
}

/** Einfache Bremse gegen Passwort-Raten: 10 Versuche pro 15 Minuten je E-Mail und IP. */
const attempts = new Map<string, { n: number; until: number }>();
function throttle(key: string) {
  const now = Date.now();
  const a = attempts.get(key);
  if (a && a.until > now && a.n >= 10) throw new HttpError(429, "Zu viele Versuche. Bitte in ein paar Minuten noch einmal.");
  if (!a || a.until <= now) attempts.set(key, { n: 1, until: now + 15 * 60_000 });
  else a.n++;
}

/** Pausen (ms), mit denen ein Gespräch bei Drosselung nachfasst. Über .env: CHAT_WIEDERHOLUNG_MS="2000,5000". */
const CHAT_WIEDERHOLUNGEN = (process.env.CHAT_WIEDERHOLUNG_MS ?? "2000,5000").split(",").map(Number).filter((n) => Number.isFinite(n) && n >= 0);

function mapObligation(o: Record<string, any>, now = new Date()) {
  const due = o.due_at ? new Date(o.due_at) : null;
  return {
    id: o.id,
    kind: o.kind,
    title: o.title,
    dueAt: due?.toISOString() ?? null,
    dueLabel: dueLabel(due, now),
    amountCents: o.amount_cents === null ? null : Number(o.amount_cents),
    status: o.status,
    doneAt: o.done_at,
    urgency: urgencyFor(due, now, o.status),
    lifeArea: o.life_area_name ?? null,
    sourceDocumentId: o.source_document_id,
    sourceExcerpt: o.source_excerpt,
    // Woher die Aufgabe kommt (mail, upload, ...), damit der Knopf „Mail ansehen“ statt „Brief ansehen“ sagt
    sourceKind: o.source_kind ?? null,
    kuemmert: o.kuemmert ?? null,
    kuemmertNotiz: o.kuemmert_notiz ?? null,
    // Handeln aus der App: Beschriftung des Knopfs neben „Erledigt“ und was zuletzt schon passiert ist
    handeln: o.status === "offen" ? handlungsLabel(o as { kind: string; source_document_id?: string | null }) : null,
    handlung: handlungText(o.handlung),
  };
}

/** Ein Anhang fürs Gespräch: Bild (JPEG, PNG, WebP) oder PDF, als Base64, höchstens 6 MB. Alles andere wird abgelehnt. */
type ChatMime = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
export function leseChatAnhang(roh: unknown): { mime: ChatMime; data: Buffer } | null {
  if (roh == null) return null;
  const a = roh as { mime?: unknown; daten?: unknown };
  const erlaubt: string[] = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (typeof a.mime !== "string" || !erlaubt.includes(a.mime) || typeof a.daten !== "string") throw new HttpError(400, "Diesen Anhang kann ich nicht öffnen. Bilder und PDFs gehen.");
  const data = Buffer.from(a.daten, "base64");
  if (!data.length) throw new HttpError(400, "Der Anhang ist leer.");
  if (data.length > 6 * 1024 * 1024) throw new HttpError(413, "Der Anhang ist zu groß. Bis 6 MB geht es.");
  return { mime: a.mime as ChatMime, data };
}

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const { pool, ai } = opts;
  // Alles, was nicht im Namen genau einer Person läuft (Anmeldung, Stripe, Betreiber, Beitreten per Code,
  // Mitteilungen an andere), geht ausdrücklich über sys. pool allein nur über asUser/als.
  const sys = opts.server ?? pool;
  /** Tarif-Sperre auf dem Server: Fehlt die Funktion im Tarif, antwortet die Anfrage mit 402 und „ab Tarif“. */
  async function brauche(userId: string, f: Funktion) {
    if (!(await freigabeFuer(sys, userId)).frei.includes(f)) throw new TarifSperre(f);
  }
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 1024 * 1024, trustProxy: true });
  app.decorate("leser", new Leser(sys, ai, opts.filesDir, (m) => app.log.info(m), opts.push));
  await app.register(cookie);
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD, files: 1 } });
  if (opts.publicDir && fs.existsSync(opts.publicDir)) {
    // Nach jedem Ausrollen sofort die neue Oberfläche: HTML, JS und CSS immer beim Server nachfragen (ETag macht das billig)
    await app.register(fastifyStatic, {
      root: opts.publicDir, prefix: "/",
      setHeaders: (res, p) => { if (/\.(html|js|css|webmanifest)$/.test(p)) res.header("cache-control", "no-cache"); },
    });
  }
  // Stand der Oberfläche: ändert sich, sobald sich eine Datei ändert. Die App lädt neu, wenn sie zurückkommt und der Stand ein anderer ist.
  const oberflaecheStand = (() => {
    if (!opts.publicDir || !fs.existsSync(opts.publicDir)) return "dev";
    const h = crypto.createHash("sha256");
    for (const f of fs.readdirSync(opts.publicDir).filter((n) => /\.(html|js|css)$/.test(n)).sort()) h.update(f).update(fs.readFileSync(path.join(opts.publicDir, f)));
    return h.digest("hex").slice(0, 12);
  })();
  app.get("/api/stand", async (_req, reply) => reply.header("cache-control", "no-store").send({ stand: oberflaecheStand }));

  app.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.message });
    if (err instanceof TarifSperre) return reply.status(402).send({ error: err.message, tarif: true, funktion: err.funktion, ab: err.ab });
    if (err.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ error: err.message });
    app.log.error(err);
    return reply.status(500).send({ error: "Da ist etwas schiefgelaufen." });
  });

  // ---------- Sitzungen ----------
  async function startSession(reply: any, userId: string) {
    const token = newToken();
    await sys.query("INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, now() + $3::interval)", [
      sha256(token), userId, `${SESSION_DAYS} days`,
    ]);
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true, sameSite: "strict", secure: opts.secureCookies ?? false, path: "/", maxAge: SESSION_DAYS * 86400,
    });
  }

  async function requireUser(req: FastifyRequest) {
    const token = req.cookies[SESSION_COOKIE];
    if (!token) throw new HttpError(401, "Bitte melde dich an.");
    const r = await sys.query(
      "UPDATE sessions SET last_seen = now() WHERE id = $1 AND expires_at > now() RETURNING user_id",
      [sha256(token)],
    );
    if (r.rowCount === 0) throw new HttpError(401, "Bitte melde dich an.");
    req.userId = r.rows[0].user_id;
  }

  // Sicherheits-Header für jede Antwort. Die CSP ist das Netz unter der Anzeige fremder Inhalte (Mails, Briefe):
  // nur eigene Skripte, keine fremden Verbindungen, keine Einbettung in fremde Seiten. Inline-Styles bleiben erlaubt.
  app.addHook("onSend", async (_req, reply, payload) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "same-origin");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()");
    if (opts.secureCookies) reply.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    const typ = String(reply.getHeader("content-type") ?? "");
    if (typ.startsWith("text/html")) reply.header("Content-Security-Policy", CSP);
    return payload;
  });

  // KI-Kosten: jede Anfrage bekommt einen eigenen Zählkontext, damit Tokens bei der richtigen Person landen
  app.addHook("onRequest", kiKontextHook);

  // Schutz gegen Cross-Site-Anfragen: schreibende API-Aufrufe brauchen diesen Kopf, den nur unsere eigene Seite setzt
  app.addHook("onRequest", async (req) => {
    if (req.url.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      // Ausnahme: Stripe-Webhooks, die stattdessen ihre Signatur prüfen
      if (req.headers["x-lotse"] !== "1" && req.url !== "/api/stripe/webhook") throw new HttpError(403, "Anfrage abgelehnt.");
    }
  });

  // ---------- Bezahlen: Stripe meldet Abo-Änderungen. Rohdaten nötig, weil die Signatur über den Originaltext geht ----------
  app.register(async (s) => {
    s.removeAllContentTypeParsers();
    s.addContentTypeParser("*", { parseAs: "buffer" }, (_req, body, done) => done(null, body));
    s.post("/api/stripe/webhook", async (req, reply) => {
      if (!opts.zahlung) return reply.status(404).send({ error: "Bezahlen ist nicht eingerichtet." });
      let ev;
      try { ev = opts.zahlung.ereignis(req.body as Buffer, req.headers["stripe-signature"] as string | undefined); }
      catch { return reply.status(400).send({ error: "Signatur ungültig." }); }
      const r = await webhookAnwenden(sys, ev, (uid, typ, d) => logAction(uid, null, typ, d, "ok"), opts.zahlung);
      app.log.info({ event: "stripe_webhook", typ: ev.type, verarbeitet: r.verarbeitet, grund: r.grund }, "Stripe-Ereignis");
      return { ok: true };
    });
  });

  // ---------- Kündigen (§ 312k BGB) ----------
  /**
   * Kündigt das Abo eines Kontos zum nächstmöglichen Termin oder zum Wunschdatum (falls später) und
   * bestätigt per Mail. Auch ohne Treffer geht eine Mail raus, damit niemand im Unklaren bleibt.
   */
  async function kuendigeAbo(wer: { userId: string } | { email: string }, wunsch: Date | null, name: string | null, quelle: "app" | "seite") {
    const eingang = new Date();
    const u = (await sys.query(
      "SELECT id, email, display_name, plan, abo_id, abo_status, abo_kuendigt, abo_bis FROM users WHERE " + ("userId" in wer ? "id = $1" : "lower(email) = lower($1)"),
      ["userId" in wer ? wer.userId : wer.email.trim()],
    )).rows[0];
    const aktiv = !!u?.abo_id && u.abo_status !== "canceled";
    let bis: Date | null = u?.abo_bis ? new Date(u.abo_bis) : null;
    if (aktiv && !u.abo_kuendigt) {
      const zum = wunsch && bis && wunsch.getTime() > bis.getTime() ? wunsch : null;
      try { bis = (await opts.zahlung!.kuendigen(u.abo_id, zum)).bis ?? bis; }
      catch (e) { app.log.error(e); throw new HttpError(502, "Die Kündigung ging gerade nicht durch. Bitte versuch es gleich noch einmal oder schreib uns an hello@unnoise.app."); }
      await sys.query("UPDATE users SET abo_kuendigt = true, abo_bis = coalesce($2, abo_bis) WHERE id = $1", [u.id, bis]);
      await logAction(u.id, null, "abo_gekuendigt", { plan: u.plan, bis: bis?.toISOString() ?? null, eingang: eingang.toISOString(), quelle }, "ok");
      if (opts.push) sendToUser(sys, u.id, { title: "Pearl", body: `Deine Kündigung ist eingegangen. Dein Tarif läuft${bis ? ` bis ${bis.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })}` : " bis zum Ende der bezahlten Zeit"}, danach Free. Deine Daten bleiben.`, url: "/#mehr", tag: "kuendigung" }, opts.push).catch(() => {});
    }
    // In der App ohne Abo: Fehler anzeigen statt Mail
    if (!aktiv && quelle === "app") return { gefunden: false, eingang, bis, email: u?.email ?? null, mail: false };
    const an = u?.email ?? ("email" in wer ? wer.email.trim() : null);
    let mail = false;
    if (an && opts.versand) {
      const plan = aktiv ? PLAENE.find((x) => x.id === u.plan)?.name ?? null : null;
      try { await opts.versand.senden(kuendigungsBrief({ an, name: name ?? u?.display_name ?? null, eingang, plan, bis, gefunden: aktiv, agb: rechtsLinks().agb })); mail = true; }
      catch (e) { app.log.error(e); }
    } else if (an) app.log.warn({ event: "kuendigung_ohne_mail" }, "Kündigungsbestätigung nicht gesendet: Mailversand ist nicht eingerichtet");
    return { gefunden: aktiv, eingang, bis, email: an, mail };
  }

  // Öffentliche Kündigungsseite: ohne Anmeldung, mit Name, E-Mail und Zeitpunkt.
  // Antwort ist immer gleich, damit niemand herausfinden kann, wer ein Konto hat.
  app.post("/api/kuendigen", async (req) => {
    throttle(`kuendigen|${req.ip}`);
    const name = str(req.body, "name", { max: 200 })!.trim();
    const email = str(req.body, "email", { max: 200 })!.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Bitte gib eine gültige E-Mail-Adresse an.");
    throttle(`kuendigen|${email.toLowerCase()}`);
    const zeitpunkt = str(req.body, "zeitpunkt", { optional: true, max: 20 }) ?? "naechstmoeglich";
    let wunsch: Date | null = null;
    if (zeitpunkt === "datum") {
      const d = str(req.body, "datum", { max: 10 })!;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(new Date(`${d}T00:00:00Z`).getTime())) throw new HttpError(400, "Das Datum sieht nicht richtig aus.");
      wunsch = new Date(`${d}T12:00:00Z`); // mittags: in Berlin eindeutig dieser Tag
    }
    if (!opts.zahlung) throw new HttpError(503, "Kündigen ist gerade nicht möglich. Bitte schreib uns an hello@unnoise.app.");
    const r = await kuendigeAbo({ email }, wunsch, name || null, "seite");
    return { ok: true, eingang: r.eingang.toISOString() };
  });

  // Die Seite dazu liegt unter /kuendigen (app.unnoise.app/kuendigen)
  app.get("/kuendigen", async (_req, reply) => {
    if (!opts.publicDir || !fs.existsSync(path.join(opts.publicDir, "kuendigen.html"))) return reply.status(404).send("Nicht gefunden");
    return reply.type("text/html; charset=utf-8").header("cache-control", "no-cache").send(fs.readFileSync(path.join(opts.publicDir, "kuendigen.html")));
  });

  app.get("/health", async () => {
    await sys.query("SELECT 1");
    return { ok: true, service: "lotse-api", env: process.env.NODE_ENV ?? "dev", ki: ai.name, ...(ai.testbetrieb ? { testbetrieb: true } : {}) };
  });

  const vorhabenCodeHash = (c: string) => sha256(`vorhaben:${c.replace(/[^A-Za-z0-9]/g, "")}`);

  // Vorschau für einen Einladungslink (ohne Anmeldung): nur Titel, Art, Zeitraum und wer einlädt
  app.get("/api/vorhaben/link/:code", async (req) => {
    throttle(`vlink|${req.ip}`);
    const code = (req.params as { code: string }).code;
    const r = (await sys.query(
      `SELECT v.titel, v.typ, v.start_am, v.ende_am, u.display_name, u.email FROM vorhaben_einladungen e JOIN vorhaben v ON v.id = e.vorhaben_id
         LEFT JOIN users u ON u.id = e.created_by WHERE e.code_hash = $1 AND e.revoked_at IS NULL AND e.expires_at > now() AND v.archiviert_at IS NULL`, [vorhabenCodeHash(code)])).rows[0];
    if (!r) throw new HttpError(404, "Dieser Link ist abgelaufen oder wurde zurückgezogen.");
    const von = ((r.display_name || r.email?.split("@")[0] || "Jemand") as string).split(/\s+/)[0];
    return { titel: r.titel, typ: r.typ, typName: VORHABEN_TYPEN[r.typ as VorhabenTyp], start: r.start_am ? isoDay(new Date(r.start_am)) : null, ende: r.ende_am ? isoDay(new Date(r.ende_am)) : null, von };
  });

  // Creator-Code prüfen (ohne Anmeldung): nur Name, Rabatt und ob er in die Beta führt
  app.get("/api/partner/code/:code", async (req) => {
    throttle(`pcode|${req.ip}`);
    const p = await partnerZuCode(sys, (req.params as { code: string }).code);
    if (!p) throw new HttpError(404, "Diesen Creator-Code kennen wir nicht.");
    return { code: p.code, name: p.name, rabatt: PARTNER_RABATT, monate: PARTNER_MONATE, beta: p.beta_plaetze > 0 && (await freieBetaPlaetze(sys, p.id)) > 0 };
  });
  // Einblick für den Creator: nur Summen, keine Namen, keine Adressen
  app.get("/api/partner/einblick/:token", async (req) => {
    throttle(`peinblick|${req.ip}`);
    const p = (await sys.query("SELECT id, code, name, beta_plaetze FROM partner WHERE einblick_hash = $1", [einblickHash((req.params as { token: string }).token)])).rows[0];
    if (!p) throw new HttpError(404, "Dieser Link gilt nicht.");
    return { code: p.code, name: p.name, regeln: { rabatt: PARTNER_RABATT, provision: PARTNER_PROVISION, monate: PARTNER_MONATE }, betaPlaetze: p.beta_plaetze, ...(await partnerZahlen(sys, p.id)) };
  });

  // ---------- Anmeldung ----------
  // Was die Anmeldeseite vor dem Login wissen muss
  app.get("/api/auth/start", async () => ({ offen: !!opts.offen, mail: !!opts.versand, recht: rechtsLinks(), kennenlernen: kennenlernenTage() > 0 }));

  app.post("/api/auth/register", async (req, reply) => {
    const invite = str(req.body, "inviteCode", { optional: true, max: 200 })?.trim() ?? "";
    const zugestimmt = (req.body as { zustimmung?: unknown } | null)?.zustimmung === true;
    // Gäste dürfen sich mit dem Link zu einem gemeinsamen Vorhaben registrieren
    const instanzCode = !!opts.inviteCode && !!invite && crypto.timingSafeEqual(Buffer.from(sha256(invite)), Buffer.from(sha256(opts.inviteCode)));
    let vorhabenLink: { vorhaben_id: string } | undefined;
    // Beta: persönlicher Code, einmal einlösbar, mit Welle und eigener Pearl-Zeit
    let beta: { id: string; welle: number; pearl_tage: number } | undefined;
    if (!instanzCode && invite && istBetaCode(invite)) {
      throttle(`register|${req.ip}`);
      beta = (await sys.query("SELECT id, welle, pearl_tage FROM beta_codes WHERE code_hash = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()", [betaCodeHash(invite)])).rows[0];
      if (!beta) throw new HttpError(403, "Dieser Beta-Code gilt nicht mehr. Schreib uns kurz, dann bekommst du einen neuen.");
    }
    // Creator-Code mit Beta-Plätzen: öffnet die Beta, solange Plätze frei sind
    let partnerBeta: { id: string; beta_welle: number | null } | undefined;
    // Offener Start: ein Creator-Code im Codefeld gilt als Creator-Code (Rabatt), nicht als Einladung
    let partnerOffen: { id: string } | null = null;
    if (!instanzCode && !beta && invite && istPartnerCode(invite)) {
      throttle(`register|${req.ip}`);
      const p = await partnerZuCode(sys, invite);
      if (p && opts.offen && !(p.beta_plaetze > 0 && (await freieBetaPlaetze(sys, p.id)) > 0)) {
        partnerOffen = p;
      } else if (p && p.beta_plaetze > 0) {
        if ((await freieBetaPlaetze(sys, p.id)) <= 0) throw new HttpError(403, `Die Beta-Plätze über ${p.name} sind gerade alle vergeben. Trag dich gern auf unnoise.app ein, dann melden wir uns.`);
        partnerBeta = p;
      } else if (p) {
        throw new HttpError(403, `Schön, dass du über ${p.name} kommst. Anmelden geht, sobald Pearl startet. Dein Code gilt dann.`);
      }
    }
    // Zusätzlich angegebener Creator-Code (z. B. mit Beta-Code oder Instanz-Code)
    const partnerCodeRaw = str(req.body, "partnerCode", { optional: true, max: 40 })?.trim();
    let partnerExtra: { id: string } | null = partnerOffen;
    if (partnerCodeRaw && !partnerBeta && !partnerOffen) {
      partnerExtra = await partnerZuCode(sys, partnerCodeRaw);
      if (!partnerExtra) throw new HttpError(400, "Diesen Creator-Code kennen wir nicht. Lass das Feld gern leer.");
    }
    if (!instanzCode && !beta && !partnerBeta && !partnerOffen) {
      throttle(`register|${req.ip}`);
      if (invite) vorhabenLink = (await sys.query("SELECT vorhaben_id FROM vorhaben_einladungen WHERE code_hash = $1 AND revoked_at IS NULL AND expires_at > now()", [vorhabenCodeHash(invite)])).rows[0];
      if (!vorhabenLink && !opts.offen) throw new HttpError(403, opts.inviteCode ? "Der Einladungscode stimmt nicht." : "Registrierung ist geschlossen.");
      if (!vorhabenLink && invite) throw new HttpError(400, "Diesen Code kennen wir nicht. Lass das Feld einfach leer, Anmelden geht auch ohne.");
    }
    // Jede Registrierung braucht das Häkchen zu AGB und Datenschutz (bei Beta-Codes zusätzlich die Beta-Bedingungen)
    if (!zugestimmt) throw new HttpError(400, "Bitte akzeptier die AGB und bestätige, dass du die Datenschutzerklärung gelesen hast.");
    const email = str(req.body, "email", { max: 200 })!.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "Die E-Mail-Adresse sieht nicht richtig aus.");
    const password = str(req.body, "password", { min: 10, max: 200 })!;
    const displayName = str(req.body, "displayName", { optional: true, max: 80 })?.trim() || null;
    const client = await sys.connect();
    try {
      await client.query("BEGIN");
      const u = await client.query(
        // Wer sich als Erstes registriert, betreibt die Instanz (Backups)
        // Jedes neue Konto bekommt einmal das Kennenlernen mit KI (Gesamtgrenzen in budget.ts), danach Free ohne KI
        "INSERT INTO users (email, display_name, is_admin, probe_bis, kennenlernen) VALUES ($1, $2, NOT EXISTS (SELECT 1 FROM users), now() + make_interval(secs => $3 * 86400), true) ON CONFLICT (email) DO NOTHING RETURNING id",
        [email, displayName, kennenlernenTage()],
      );
      if (u.rowCount === 0) throw new HttpError(409, "Diese E-Mail-Adresse ist schon registriert.");
      await client.query("INSERT INTO credentials (user_id, password_hash) VALUES ($1, $2)", [u.rows[0].id, hashPassword(password)]);
      if (beta) {
        const used = await client.query("UPDATE beta_codes SET used_at = now(), used_by = $2 WHERE id = $1 AND used_at IS NULL RETURNING id", [beta.id, u.rows[0].id]);
        if (!used.rowCount) throw new HttpError(409, "Dieser Beta-Code wurde gerade schon benutzt.");
        await client.query("UPDATE users SET beta_welle = $2, beta_seit = now(), bedingungen_at = now(), probe_bis = now() + make_interval(days => $3), kennenlernen = false WHERE id = $1", [u.rows[0].id, beta.welle, beta.pearl_tage]);
      }
      if (partnerBeta) {
        // Plätze in der Transaktion noch einmal prüfen, damit zwei gleichzeitige Anmeldungen nicht über das Kontingent gehen
        await client.query("SELECT id FROM partner WHERE id = $1 FOR UPDATE", [partnerBeta.id]);
        if ((await freieBetaPlaetze(client, partnerBeta.id)) <= 0) throw new HttpError(403, "Die Beta-Plätze über diesen Code sind gerade alle vergeben.");
        await client.query("UPDATE users SET beta_welle = $2, beta_seit = now(), probe_bis = now() + interval '30 days', kennenlernen = false, partner_id = $3, partner_seit = now() WHERE id = $1", [u.rows[0].id, partnerBeta.beta_welle ?? 1, partnerBeta.id]);
      } else if (partnerExtra) {
        await client.query("UPDATE users SET partner_id = $2, partner_seit = now() WHERE id = $1", [u.rows[0].id, partnerExtra.id]);
      }
      // Offener Start: die ersten Menschen ohne Beta-Code laufen als Welle 0 mit (Fragekarte, Rückmeldung, Wochenzahlen)
      if (opts.offen && !beta && !partnerBeta) {
        await client.query("SELECT pg_advisory_xact_lock(hashtext('erste_tester'))");
        await client.query(
          "UPDATE users SET beta_welle = $2, beta_seit = now() WHERE id = $1 AND NOT is_admin AND (SELECT count(*) FROM users WHERE beta_welle = $2) < $3",
          [u.rows[0].id, ERSTE_WELLE, ERSTE_TESTER]);
      }
      await client.query("UPDATE users SET agb_at = now(), agb_version = $2 WHERE id = $1", [u.rows[0].id, AGB_VERSION]);
      if (vorhabenLink) await client.query("INSERT INTO vorhaben_teilnehmer (vorhaben_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [vorhabenLink.vorhaben_id, u.rows[0].id]);
      await client.query("COMMIT");
      await startSession(reply, u.rows[0].id);
      return reply.status(201).send({ ok: true, vorhaben: vorhabenLink?.vorhaben_id ?? null });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  });

  app.post("/api/auth/login", async (req, reply) => {
    const email = str(req.body, "email", { max: 200 })!.trim().toLowerCase();
    const password = str(req.body, "password", { max: 200 })!;
    const code = str(req.body, "totp", { optional: true, max: 10 });
    throttle(`${email}|${req.ip}`);
    const r = await sys.query(
      "SELECT u.id, c.password_hash, c.totp_secret, c.totp_enabled FROM users u JOIN credentials c ON c.user_id = u.id WHERE u.email = $1",
      [email],
    );
    const row = r.rows[0];
    if (!row || !verifyPassword(password, row.password_hash)) throw new HttpError(401, "E-Mail oder Passwort stimmen nicht.");
    if (row.totp_enabled) {
      if (!code) return reply.status(401).send({ error: "Bitte gib den Code aus deiner Authenticator-App ein.", needTotp: true });
      if (!verifyTotp(row.totp_secret, code)) throw new HttpError(401, "Der Code stimmt nicht.");
    }
    await startSession(reply, row.id);
    return { ok: true };
  });

  // ---------- Passwort vergessen ----------
  // Antwortet immer gleich, damit niemand herausfinden kann, ob eine Adresse registriert ist.
  app.post("/api/auth/passwort-vergessen", async (req) => {
    const email = str(req.body, "email", { max: 200 })!.trim().toLowerCase();
    throttle(`pwreset|${req.ip}`);
    throttle(`pwreset|${email}`);
    const u = (await sys.query("SELECT id, display_name FROM users WHERE email = $1", [email])).rows[0];
    if (u && opts.versand) {
      // Höchstens drei Links pro Stunde und Person
      const n = Number((await sys.query("SELECT count(*) AS n FROM passwort_resets WHERE user_id = $1 AND created_at > now() - interval '1 hour'", [u.id])).rows[0].n);
      if (n < 3) {
        const token = newToken();
        await sys.query("INSERT INTO passwort_resets (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [u.id, sha256(token)]);
        const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") || `${req.protocol}://${req.host}`;
        try { await opts.versand.senden(passwortBrief({ an: email, name: u.display_name, link: `${base}/#reset/${token}` })); }
        catch (err) { app.log.error({ err, event: "pwreset_mail_fehler" }, "Mail zum Zurücksetzen konnte nicht gesendet werden"); }
      }
    }
    return { ok: true, mail: !!opts.versand };
  });

  app.post("/api/auth/passwort-neu", async (req, reply) => {
    const token = str(req.body, "token", { max: 200 })!;
    const password = str(req.body, "password", { min: 10, max: 200 })!;
    throttle(`pwneu|${req.ip}`);
    const r = await sys.query("UPDATE passwort_resets SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id", [sha256(token)]);
    const userId = r.rows[0]?.user_id as string | undefined;
    if (!userId) throw new HttpError(400, "Dieser Link gilt nicht mehr. Fordere einfach einen neuen an.");
    await sys.query("UPDATE credentials SET password_hash = $2 WHERE user_id = $1", [userId, hashPassword(password)]);
    // Alle bisherigen Sitzungen beenden, offene Links verwerfen
    await sys.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
    await sys.query("UPDATE passwort_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [userId]);
    await startSession(reply, userId);
    return { ok: true };
  });

  app.post("/api/auth/logout", async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) await sys.query("DELETE FROM sessions WHERE id = $1", [sha256(token)]);
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });


  // Testbetrieb außerhalb der EU: Pearl nur für den Betreiber, nie für Beta-Tester
  setNurBetreiber(ai.testbetrieb === true);

  /** Was Pearl für diese Person gerade kann: claude, platzhalter (kein Schlüssel) oder schlaeft (Free). */
  async function kiFuer(userId: string): Promise<string> {
    if (ai.name === "platzhalter") return ai.name;
    return (await pearlWach(sys, userId)) ? ai.name : "schlaeft";
  }
  const SCHLAEFT = "Das beantworte ich dir gern mit Pearl. Was ich beim Kennenlernen über dich gelernt habe, bleibt, deine Fristen, Termine und Dokumente auch.";

  /**
   * Fehler, wenn takeAi nein sagt: Im Kennenlernen ist die Gesamtgrenze erreicht (402, mit Pearl geht es weiter),
   * nach dem Kennenlernen schläft Pearl (402), sonst ist es das Tageslimit (429, Text der Stelle).
   */
  const KENNENLERNEN_VOLL: Partial<Record<AiKind, string>> = {
    entwurf: "Die Entwürfe aus dem Kennenlernen sind geschrieben. Weitere schreibe ich dir mit Pearl.",
    gespraech: "Die Gespräche aus dem Kennenlernen sind aufgebraucht. Mit Pearl erkläre und beantworte ich dir alles Weitere.",
    aufraeumen: "Das Aufräumen aus dem Kennenlernen ist gemacht. Mit Pearl passe ich den Plan weiter an.",
  };
  async function kiGrenze(userId: string, kind: AiKind, tagesText: string): Promise<HttpError> {
    const k = await kennenlernenStand(sys, userId);
    if ((k.aktiv && (k.kostenVoll || k.genutzt[kind] >= k.grenzen[kind])) || !(await pearlWach(sys, userId))) return new HttpError(402, KENNENLERNEN_VOLL[kind] ?? "Das geht mit Pearl.");
    return new HttpError(429, tagesText);
  }

  // ---------- Backup ----------
  // Betreiber-Funktionen reichen an die Daten aller Personen heran (Backup, Nutzerlisten). Deshalb nur mit Zwei-Faktor.
  async function requireAdmin(userId: string) {
    const r = await sys.query("SELECT u.is_admin, c.totp_enabled FROM users u LEFT JOIN credentials c ON c.user_id = u.id WHERE u.id = $1", [userId]);
    if (!r.rows[0]?.is_admin) throw new HttpError(403, "Das darf nur, wer Unnoise betreibt.");
    if (!r.rows[0].totp_enabled) throw new HttpError(403, ADMIN_OHNE_2FA);
  }

  // Abruf per Kurzbefehl (Bearer-Token) oder angemeldet im Browser. Erstellt das Backup frisch und verschlüsselt.
  const downloads: number[] = [];
  app.get("/api/backup/download", async (req, reply) => {
    const cfg = (await sys.query("SELECT public_key, token_hash FROM backup_config WHERE id = 1")).rows[0];
    if (!cfg) throw new HttpError(404, "Backup ist noch nicht eingerichtet.");
    const auth = req.headers.authorization;
    if (auth) {
      const m = /^Bearer\s+(\S+)$/i.exec(auth);
      const given = Buffer.from(sha256(m?.[1] ?? ""));
      if (!crypto.timingSafeEqual(given, Buffer.from(cfg.token_hash))) throw new HttpError(401, "Backup-Schlüssel stimmt nicht.");
    } else {
      await requireUser(req);
      await requireAdmin(req.userId!);
    }
    const now = Date.now();
    while (downloads.length && downloads[0] < now - 3600_000) downloads.shift();
    if (downloads.length >= 12) throw new HttpError(429, "Zu viele Backups in kurzer Zeit. Bitte später noch einmal.");
    downloads.push(now);
    const blob = await createBackup(sys, opts.filesDir, fileKey().toString("hex"), cfg.public_key);
    await sys.query("UPDATE backup_config SET last_download_at = now() WHERE id = 1");
    const day = new Date().toISOString().slice(0, 10);
    return reply
      .header("content-type", "application/octet-stream")
      .header("content-disposition", `attachment; filename="lotse-backup-${day}.lotse"`)
      .header("cache-control", "no-store")
      .send(blob);
  });


  // ---------- Kalender-Abo (geheimer Link, für Apple/Google Kalender) ----------
  app.get("/kalender/:file", async (req, reply) => {
    const m = /^([A-Za-z0-9_-]{20,100})\.ics$/.exec((req.params as { file: string }).file);
    if (!m) throw new HttpError(404, "Nicht gefunden");
    const u = (await sys.query("SELECT id FROM users WHERE calendar_token_hash = $1", [sha256(m[1])])).rows[0];
    if (!u) throw new HttpError(404, "Nicht gefunden");
    const rows = await asUser(pool, u.id, async (c) =>
      (await c.query(
        `SELECT id, kind, title, due_at, amount_cents FROM obligations
          WHERE status = 'offen' AND im_kalender AND due_at IS NOT NULL AND due_at > now() - interval '30 days'
          ORDER BY due_at LIMIT 500`,
      )).rows,
    );
    const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") || `${req.protocol}://${req.host}`;
    // Gemeinsame Vorhaben: offene Schritte mit Datum, die bei mir oder bei niemandem liegen, plus der Zeitraum selbst
    const vs = (await sys.query(
      `SELECT s.id, s.titel, s.faellig, v.titel AS vorhaben FROM vorhaben_schritte s JOIN vorhaben v ON v.id = s.vorhaben_id
         JOIN vorhaben_teilnehmer t ON t.vorhaben_id = v.id AND t.user_id = $1
        WHERE v.archiviert_at IS NULL AND s.erledigt_at IS NULL AND s.faellig IS NOT NULL AND s.faellig > now() - interval '30 days' AND (s.zustaendig IS NULL OR s.zustaendig = $1)
        UNION ALL
       SELECT v.id, v.titel, v.start_am, NULL FROM vorhaben v JOIN vorhaben_teilnehmer t ON t.vorhaben_id = v.id AND t.user_id = $1
        WHERE v.archiviert_at IS NULL AND v.start_am IS NOT NULL AND v.start_am > now() - interval '30 days' LIMIT 300`, [u.id])).rows;
    const items = [
      ...rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, dueAt: new Date(r.due_at), amountCents: r.amount_cents === null ? null : Number(r.amount_cents) })),
      ...vs.map((r) => ({ id: r.id, kind: "sonstiges", title: r.vorhaben ? `${r.titel} (${r.vorhaben})` : r.titel, dueAt: new Date(`${isoDay(new Date(r.faellig))}T09:00:00Z`), amountCents: null })),
    ];
    const ics = buildIcs(items, { appUrl: `${base}/#aufgaben` });
    return reply.header("content-type", "text/calendar; charset=utf-8").header("cache-control", "private, max-age=300").send(ics);
  });

  // ---------- Ab hier nur angemeldet ----------
  app.register(async (priv) => {
    priv.addHook("onRequest", requireUser);

    priv.get("/api/me", async (req) => {
      const r = await sys.query(
        "SELECT u.email, u.display_name, u.autonomy_tier, u.preferences, u.is_admin, c.totp_enabled FROM users u JOIN credentials c ON c.user_id = u.id WHERE u.id = $1",
        [req.userId],
      );
      const u = r.rows[0];
      // Kern immer; Bald-Module nur, wenn für die Instanz eingeschaltet oder als Vorschau für den Betreiber
      const vorschau = !!u.is_admin && u.preferences?.vorschau === true;
      const plan = await planStand(sys, req.userId!);
      const features = [...KERN, ...BALD.filter((b) => b.gebaut && (vorschau || (opts.features ?? []).includes(b.id))).map((b) => b.id)];
      const partner = await partnerStand(req.userId!);
      // Ein Bereichssystem: eigene Namen mit ihrer Grundart, damit die App jeden Bereich gleich einfärbt
      const bereichArten = Object.fromEntries((await als(pool, req.userId!).query("SELECT name, grundart FROM life_areas WHERE grundart IS NOT NULL")).rows.map((r) => [r.name, r.grundart]));
      return { partner, bereichArten, email: u.email, displayName: u.display_name, tier: u.autonomy_tier, preferences: u.preferences, totpEnabled: u.totp_enabled, isAdmin: u.is_admin, ki: await kiFuer(req.userId!), testbetrieb: !!u.is_admin && ai.testbetrieb === true,
        plan, freigabe: await freigabeFuer(sys, req.userId!), verbindungen: { postfach: !!opts.mail, bank: !!opts.bank },
        plaene: plaene(), studi: faireAn() ? studiAngebot() : null, probeLesen: await (async () => { const p = await probeLesen(sys, req.userId!); return p.voll ? p : null; })(), bezahlen: !!opts.zahlung, recht: rechtsLinks(), features, bald: BALD.filter((b) => !features.includes(b.id)).map(({ id, name, text }) => ({ id, name, text })) };
    });

    priv.post("/api/auth/totp/setup", async (req) => {
      // Ist Zwei-Faktor schon aktiv, darf ihn nur ersetzen, wer Passwort und aktuellen Code kennt. Sonst reicht eine gestohlene Sitzung.
      const aktiv = (await sys.query("SELECT totp_enabled FROM credentials WHERE user_id = $1", [req.userId])).rows[0]?.totp_enabled;
      if (aktiv) await confirmIdentity(req);
      const secret = newTotpSecret();
      await sys.query("UPDATE credentials SET totp_secret = $2, totp_enabled = false, updated_at = now() WHERE user_id = $1", [req.userId, secret]);
      const me = await als(pool, req.userId!).query("SELECT email FROM users WHERE id = $1", [req.userId]);
      const label = encodeURIComponent(`Unnoise:${me.rows[0].email}`);
      return { secret, otpauth: `otpauth://totp/${label}?secret=${secret}&issuer=Unnoise` };
    });

    priv.post("/api/auth/totp/enable", async (req) => {
      const code = str(req.body, "code", { max: 10 })!;
      const r = await sys.query("SELECT totp_secret FROM credentials WHERE user_id = $1", [req.userId]);
      if (!r.rows[0]?.totp_secret || !verifyTotp(r.rows[0].totp_secret, code)) throw new HttpError(400, "Der Code stimmt nicht.");
      await sys.query("UPDATE credentials SET totp_enabled = true, updated_at = now() WHERE user_id = $1", [req.userId]);
      return { ok: true };
    });

    // ---------- Meine Daten: Export und Löschen (nur mit Passwort, ggf. 2FA) ----------
    async function confirmIdentity(req: FastifyRequest) {
      const password = str(req.body, "password", { max: 200 })!;
      const code = str(req.body, "totp", { optional: true, max: 10 });
      throttle(`konto|${req.userId}|${req.ip}`);
      const c = (await sys.query("SELECT password_hash, totp_secret, totp_enabled FROM credentials WHERE user_id = $1", [req.userId])).rows[0];
      if (!c || !verifyPassword(password, c.password_hash)) throw new HttpError(401, "Das Passwort stimmt nicht.");
      if (c.totp_enabled && (!code || !verifyTotp(c.totp_secret, code))) throw new HttpError(401, code ? "Der Code stimmt nicht." : "Bitte gib auch den Code aus deiner Authenticator-App ein.");
    }

    priv.post("/api/me/export", async (req, reply) => {
      await confirmIdentity(req);
      const data = await buildExport(sys, opts.filesDir, req.userId!);
      await logAction(req.userId!, null, "daten_exportiert", { bytes: data.length }, "ok");
      const day = new Date().toISOString().slice(0, 10);
      return reply.header("content-type", "application/zip").header("content-disposition", `attachment; filename="unnoise-export-${day}.zip"`).header("cache-control", "no-store").send(data);
    });

    priv.post("/api/me/loeschen", async (req, reply) => {
      if (str(req.body, "bestaetigung", { max: 20 }) !== "LÖSCHEN") throw new HttpError(400, "Bitte tippe LÖSCHEN zur Bestätigung.");
      await confirmIdentity(req);
      const userId = uuidParam(req.userId!);
      // Laufendes Abo sofort beenden, damit nach dem Löschen nichts mehr abgebucht wird
      const abo = (await sys.query("SELECT abo_id, abo_status FROM users WHERE id = $1", [userId])).rows[0];
      if (abo?.abo_id && abo.abo_status !== "canceled") {
        if (!opts.zahlung) throw new HttpError(503, "Dein Abo läuft noch. Bitte schreib uns, dann beenden wir es und löschen dein Konto.");
        try { await opts.zahlung.beenden(abo.abo_id); }
        catch (e) { app.log.error(e); throw new HttpError(502, "Dein Abo ließ sich gerade nicht beenden. Bitte versuch es gleich noch einmal."); }
      }
      // Bank-Freigaben beim Anbieter widerrufen (best effort), dann löschen
      if (opts.bank) {
        const links = await asUser(pool, userId, async (c) => (await c.query("SELECT session_enc FROM bank_links")).rows);
        for (const l of links) await opts.bank.deleteSession(decryptFile(l.session_enc, userId).toString()).catch(() => {});
      }
      // Alles hängt per ON DELETE CASCADE am Nutzer: Daten, Sitzungen, Zugänge, Geräte
      await sys.query("DELETE FROM users WHERE id = $1", [userId]);
      await sys.query("DELETE FROM haushalte h WHERE NOT EXISTS (SELECT 1 FROM haushalt_mitglieder m WHERE m.haushalt_id = h.id)");
      await sys.query("DELETE FROM vorhaben v WHERE NOT EXISTS (SELECT 1 FROM vorhaben_teilnehmer t WHERE t.vorhaben_id = v.id)");
      fs.rmSync(path.join(opts.filesDir, userId), { recursive: true, force: true });
      reply.clearCookie(SESSION_COOKIE, { path: "/" });
      app.log.info({ event: "konto_geloescht" }, "Ein Konto wurde auf Wunsch gelöscht");
      return { ok: true };
    });

    // Pearl zurücksetzen: einmal aufräumen. Konto, Anmeldung, Abo und Verbindungen bleiben, alles Gelernte und Gesammelte geht.
    priv.post("/api/me/zuruecksetzen", async (req) => {
      if (str(req.body, "bestaetigung", { max: 20 }) !== "ZURÜCKSETZEN") throw new HttpError(400, "Bitte tippe ZURÜCKSETZEN zur Bestätigung.");
      await confirmIdentity(req);
      const userId = uuidParam(req.userId!);
      // Im Namen der Person: Postgres lässt nur ihre eigenen Zeilen löschen, alles in einer Transaktion
      const dateien = await asUser(pool, userId, async (c) => {
        const keys = (await c.query("SELECT storage_key FROM documents WHERE storage_key IS NOT NULL UNION ALL SELECT storage_key FROM tresor WHERE storage_key IS NOT NULL")).rows.map((r) => r.storage_key as string);
        // ai_usage bleibt, sonst ließen sich Limits und Free-Briefe durch Zurücksetzen umgehen
        for (const t of RESET_TABELLEN) await c.query(`DELETE FROM ${t} WHERE user_id = $1`, [userId]);
        await c.query("UPDATE users SET preferences = preferences - 'onboarded' - 'lebenslagen' - 'antworten' - 'adresse' WHERE id = $1", [userId]);
        return keys;
      });
      // Nur Dateien im Ordner dieser Person, egal was in storage_key steht
      const dir = path.resolve(opts.filesDir, userId);
      for (const k of dateien) { const f = path.resolve(opts.filesDir, k); if (f.startsWith(dir + path.sep)) fs.rmSync(f, { force: true }); }
      await logAction(userId, null, "pearl_zurueckgesetzt", { dateien: dateien.length }, "ok");
      return { ok: true };
    });

    // ---------- Fristen ----------
    priv.get("/api/obligations", async (req) => {
      const status = (req.query as Record<string, string>).status;
      const rows = await asUser(pool, req.userId!, async (c) =>
        (await c.query(
          `SELECT o.*, a.name AS life_area_name,
                  (SELECT helper_name FROM care_claims cc WHERE cc.obligation_id = o.id ORDER BY cc.created_at DESC LIMIT 1) AS kuemmert,
                  (SELECT note FROM care_claims cc WHERE cc.obligation_id = o.id ORDER BY cc.created_at DESC LIMIT 1) AS kuemmert_notiz,
                  (SELECT dd.source FROM documents dd WHERE dd.id = o.source_document_id) AS source_kind
             FROM obligations o LEFT JOIN life_areas a ON a.id = o.life_area_id
           WHERE ($1::text IS NULL OR o.status = $1) ORDER BY o.status = 'offen' DESC, o.due_at NULLS LAST, o.created_at`,
          [status ?? null],
        )).rows,
      );
      return rows.map((o) => mapObligation(o));
    });

    priv.post("/api/obligations", async (req, reply) => {
      const title = str(req.body, "title", { max: 300 })!.trim();
      const kind = str(req.body, "kind", { optional: true }) ?? "frist";
      const dueRaw = str(req.body, "dueAt", { optional: true });
      const due = dueRaw ? new Date(dueRaw) : null;
      if (due && isNaN(due.getTime())) throw new HttpError(400, "Das Datum sieht nicht richtig aus.");
      const row = await asUser(pool, req.userId!, async (c) =>
        (await c.query("INSERT INTO obligations (user_id, kind, title, due_at) VALUES ($1, $2, $3, $4) RETURNING *", [req.userId, kind, title, due])).rows[0],
      );
      await logAction(req.userId!, null, "frist_angelegt", { id: row.id, title }, "ok");
      return reply.status(201).send(mapObligation(row));
    });

    priv.patch("/api/obligations/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      // „Steht noch an“ auf die Frage „Ist das noch aktuell?“: merken, nicht wieder fragen
      if ((req.body as { aktuell?: unknown } | null)?.aktuell === true) {
        const r = await asUser(pool, req.userId!, async (c) =>
          (await c.query("UPDATE obligations SET aktuell_bestaetigt_am = now() WHERE id = $1 RETURNING *", [id])).rows[0]);
        if (!r) throw new HttpError(404, "Nicht gefunden");
        return mapObligation(r);
      }
      const status = str(req.body, "status")!;
      if (!["offen", "erledigt", "verworfen"].includes(status)) throw new HttpError(400, "Unbekannter Status.");
      const row = await asUser(pool, req.userId!, async (c) =>
        (await c.query(
          "UPDATE obligations SET status = $2, done_at = CASE WHEN $2 = 'erledigt' THEN now() ELSE NULL END WHERE id = $1 RETURNING *",
          [id, status],
        )).rows[0],
      );
      if (!row) throw new HttpError(404, "Nicht gefunden");
      await logAction(req.userId!, null, `frist_${status}`, { id, title: row.title }, "ok");
      return mapObligation(row);
    });

    // ---------- Aus der App heraus handeln ----------
    // Ohne KI: Vorlagen, Überweisungsdaten und Antwortadresse aus dem Gelesenen. Pearl verschickt nichts und bewegt kein Geld.
    const VORLAGE_LABEL: Record<Vorlage, string> = {
      raten: "In Raten zahlen", stundung: "Später zahlen", zahlfrist: "Etwas mehr Zeit", antwort: "Antworten",
      mehr_zeit: "Um mehr Zeit bitten", kuendigung: "Kündigen", termin_verschieben: "Andere Zeit vorschlagen",
      termin_zusagen: "Termin bestätigen", termin_absagen: "Absagen",
    };
    const handelnLaden = async (userId: string, id: string) => {
      const r = await asUser(pool, userId, async (c) => {
        const o = (await c.query(
          `SELECT o.*, a.name AS life_area_name, s.name AS von_name
             FROM obligations o LEFT JOIN life_areas a ON a.id = o.life_area_id LEFT JOIN actors s ON s.id = o.counterparty WHERE o.id = $1`, [id])).rows[0];
        if (!o) return null;
        const d = o.source_document_id ? (await c.query(
          `SELECT d.id, d.title, d.summary, d.text_content, d.sender_address, d.antwort_an, d.bezug, d.source, s.name AS von_name
             FROM documents d LEFT JOIN actors s ON s.id = d.sender_id WHERE d.id = $1`, [o.source_document_id])).rows[0] ?? null : null;
        const vertrag = (await c.query("SELECT id, contact_email, customer_number FROM contracts WHERE reminder_obligation_id = $1 LIMIT 1", [id])).rows[0] ?? null;
        const offeneZahlungen = Number((await c.query("SELECT count(*) AS n FROM obligations WHERE status = 'offen' AND kind = 'zahlung'")).rows[0].n);
        const me = (await c.query("SELECT display_name FROM users WHERE id = $1", [userId])).rows[0];
        return { o, d, vertrag, offeneZahlungen, name: (me?.display_name as string | null) ?? null };
      });
      if (!r) throw new HttpError(404, "Nicht gefunden");
      const { o, d, vertrag } = r;
      const von = (d?.von_name ?? o.von_name ?? null) as string | null;
      // Antwortadresse: aus dem Brief gelesen, sonst Absender der Mail, sonst Vertrag. Nie eine no-reply-Adresse.
      const an = adressePruefen(d?.antwort_an) ?? adressePruefen(d?.sender_address) ?? adressePruefen(vertrag?.contact_email) ?? adressePruefen(findeAntwortAdresse(d?.text_content)) ?? null;
      const bezug = (d?.bezug as string | null) ?? findeBezug(d?.text_content) ?? (vertrag?.customer_number ? `Kundennummer ${vertrag.customer_number}` : null);
      // Überweisungsdaten: beim Lesen gemerkt; bei älteren Briefen aus dem Text, aber nur wenn dort von Überweisung die Rede ist
      const text = d?.text_content as string | null;
      const zahlung = o.kind !== "zahlung" ? null
        : o.zahlung ?? (text && /überweis|zahlbar|bankverbindung|empfänger|kontoinhaber/i.test(text) ? zahlungAus(null, text, { empfaenger: von, zweck: bezug }) : null);
      return { ...r, von, an, bezug, zahlung };
    };
    const tagFeld = (body: unknown, key: string): string | null => {
      const v = (body as Record<string, unknown> | null)?.[key];
      if (v === undefined || v === null || v === "") return null;
      if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new HttpError(400, "Das Datum sieht nicht richtig aus.");
      return v;
    };
    const vorlageFeld = (body: unknown): Vorlage => {
      const v = str(body, "vorlage", { max: 40 })!;
      if (!(VORLAGEN as readonly string[]).includes(v)) throw new HttpError(400, "Unbekannte Vorlage.");
      return v as Vorlage;
    };
    const rateFeld = (body: unknown): number | null => {
      const v = (body as Record<string, unknown> | null)?.rateCents;
      if (v === undefined || v === null || v === "") return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 100 || n > 1e9) throw new HttpError(400, "Die Rate sieht nicht richtig aus.");
      return n;
    };

    /** Alles, was es braucht, um eine Aufgabe direkt aus der App heraus anzugehen. */
    priv.get("/api/obligations/:id/handeln", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const h = await handelnLaden(req.userId!, id);
      const { o, d } = h;
      return {
        aufgabe: mapObligation(o),
        von: h.von,
        an: h.an,
        bezug: h.bezug,
        dokument: d ? { id: d.id, title: d.title, summary: d.summary } : null,
        vertragId: h.vertrag?.id ?? null,
        zahlung: h.zahlung ? { ...h.zahlung, ibanSchoen: ibanSchoen(h.zahlung.iban), betragCents: o.amount_cents === null ? null : Number(o.amount_cents) } : null,
        vorlagen: vorlagenFuer(o.kind, [o.title, d?.title, d?.summary].filter(Boolean).join(" ")).map((v) => ({ id: v, label: VORLAGE_LABEL[v] })),
        beratung: o.kind === "zahlung" && beratungZeigen({ offeneZahlungen: h.offeneZahlungen, text: [d?.title, d?.summary, o.title].filter(Boolean).join(" ") }),
        name: h.name,
      };
    });

    /** Text aus einer festen Vorlage, ohne KI. Fehlendes steht in [eckigen Klammern]. */
    priv.post("/api/obligations/:id/handeln/vorlage", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const vorlage = vorlageFeld(req.body);
      const bis = tagFeld(req.body, "bis"), ab = tagFeld(req.body, "ab"), rateCents = rateFeld(req.body);
      const h = await handelnLaden(req.userId!, id);
      const brief = vorlageSchreiben({
        vorlage, titel: h.o.title, betragCents: h.o.amount_cents === null ? null : Number(h.o.amount_cents), bezug: h.bezug, von: h.von, name: h.name,
        bis, ab, rateCents, // Nur bei festen Terminen ist due_at der Termin selbst; bei einer Antwort-Aufgabe ist es die Antwortfrist
        terminAm: h.o.kind === "termin" && h.o.due_at ? isoDay(new Date(h.o.due_at)) : null,
      });
      return { ...brief, an: h.an, wunsch: wunschFuer(vorlage, { rateCents, ab, bis }), neueFrist: neueFrist(vorlage, { bis, ab }) };
    });

    /** Die Person hat gehandelt (z. B. um Raten gebeten und selbst abgeschickt): merken, auch ein erbetenes Datum; die Fälligkeit bleibt, bis die Gegenseite zustimmt. */
    priv.post("/api/obligations/:id/handeln", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const vorlage = vorlageFeld(req.body);
      const bis = tagFeld(req.body, "bis"), ab = tagFeld(req.body, "ab");
      const frist = neueFrist(vorlage, { bis, ab });
      const handlung = { art: vorlage, am: new Date().toISOString(), bis: frist };
      const row = await asUser(pool, req.userId!, async (c) => (await c.query(
        `UPDATE obligations SET handlung = $2,
                -- Eine erbetene Frist (Raten, Stundung, mehr Zeit) ist nur eine Bitte: die echte Fälligkeit bleibt, bis die Gegenseite zustimmt
                -- Ein Abo gekündigt statt die Zahlung erneuert: die Zahlungsaufgabe ist damit vom Tisch
                status = CASE WHEN ($3 AND kind = 'zahlung') OR $4 THEN 'erledigt' ELSE status END,
                done_at = CASE WHEN ($3 AND kind = 'zahlung') OR $4 THEN now() ELSE done_at END
          WHERE id = $1 AND status = 'offen' RETURNING *`, [id, handlung, vorlage === "kuendigung", vorlage === "termin_absagen"])).rows[0]);
      if (!row) throw new HttpError(404, "Nicht gefunden");
      await logAction(req.userId!, null, `handlung_${vorlage}`, { id, title: row.title, neueFrist: frist }, "ok");
      return mapObligation(row);
    });

    /** Ein Termin als Kalenderdatei, für Apple oder Google Kalender. */
    priv.get("/api/obligations/:id/termin.ics", async (req, reply) => {
      const id = uuidParam((req.params as { id: string }).id);
      const o = await asUser(pool, req.userId!, async (c) => (await c.query("SELECT id, kind, title, due_at, amount_cents FROM obligations WHERE id = $1", [id])).rows[0]);
      if (!o || !o.due_at) throw new HttpError(404, "Nicht gefunden");
      const base = process.env.PUBLIC_BASE_URL ?? "";
      const ics = buildIcs([{ id: o.id, kind: o.kind, title: o.title, dueAt: new Date(o.due_at), amountCents: o.amount_cents === null ? null : Number(o.amount_cents) }], { appUrl: `${base}/#aufgaben` })
        .replace(/REFRESH-INTERVAL[^\r\n]*\r?\n|X-PUBLISHED-TTL[^\r\n]*\r?\n/g, "");
      return reply.header("content-type", "text/calendar; charset=utf-8").header("content-disposition", 'attachment; filename="termin.ics"').send(ics);
    });

    // ---------- Verträge ----------
    const VERTRAG_SQL = `SELECT k.*, a.name AS life_area_name FROM contracts k LEFT JOIN life_areas a ON a.id = k.life_area_id`;
    const vDaten = (r: Record<string, any>): VertragDaten => ({
      status: r.status, amountCents: r.amount_cents === null ? null : Number(r.amount_cents), billing: r.billing,
      startDate: r.start_date ? isoDay(r.start_date) : null, minTermMonths: r.min_term_months, renewalMonths: r.renewal_months,
      noticeValue: r.notice_value, noticeUnit: r.notice_unit, termEnd: r.term_end ? isoDay(r.term_end) : null,
    });
    const mapVertrag = (r: Record<string, any>) => {
      const d = vDaten(r);
      return {
        id: r.id, name: r.name, provider: r.provider, category: r.category, categoryLabel: KATEGORIEN[r.category as Kategorie] ?? "Sonstiges",
        lifeArea: r.life_area_name ?? null, ...d, customerNumber: r.customer_number, contactEmail: r.contact_email,
        endsOn: r.ends_on ? isoDay(r.ends_on) : null, cancelledAt: r.cancelled_at, reminder: r.reminder, source: r.source,
        sourceDocumentId: r.source_document_id, note: r.note, proMonatCents: proMonat(d), frist: naechsteFrist(d),
      };
    };
    function vertragInput(body: unknown, partial: boolean) {
      const b = (body ?? {}) as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      const has = (k: string) => Object.prototype.hasOwnProperty.call(b, k);
      const text = (k: string, col: string, max: number) => { if (has(k)) { const v = b[k]; if (v !== null && typeof v !== "string") throw new HttpError(400, `Feld ${k} muss Text sein`); out[col] = typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null; } };
      const int = (k: string, col: string, lo: number, hi: number) => { if (has(k)) { const v = b[k]; if (v === null || v === "") { out[col] = null; return; } const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw new HttpError(400, `Feld ${k} passt nicht`); out[col] = n; } };
      const day = (k: string, col: string) => { if (has(k)) { const v = b[k]; if (v === null || v === "") { out[col] = null; return; } if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v))) throw new HttpError(400, `Das Datum bei ${k} sieht nicht richtig aus.`); out[col] = v; } };
      const oneOf = (k: string, col: string, allowed: readonly string[], nullable = false) => { if (has(k)) { const v = b[k]; if (nullable && (v === null || v === "")) { out[col] = null; return; } if (typeof v !== "string" || !allowed.includes(v)) throw new HttpError(400, `Feld ${k} passt nicht`); out[col] = v; } };
      text("name", "name", 120); text("provider", "provider", 120); text("customerNumber", "customer_number", 60); text("note", "note", 1000);
      if (has("contactEmail") && b.contactEmail && (typeof b.contactEmail !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.contactEmail))) throw new HttpError(400, "Die E-Mail-Adresse sieht nicht richtig aus.");
      text("contactEmail", "contact_email", 200);
      oneOf("category", "category", Object.keys(KATEGORIEN)); oneOf("billing", "billing", ["monat", "quartal", "halbjahr", "jahr"]);
      oneOf("noticeUnit", "notice_unit", ["tage", "wochen", "monate"], true);
      int("amountCents", "amount_cents", 0, 10_000_000); int("minTermMonths", "min_term_months", 0, 120); int("renewalMonths", "renewal_months", 1, 60); int("noticeValue", "notice_value", 0, 24);
      day("startDate", "start_date"); day("termEnd", "term_end");
      oneOf("source", "source", ["nutzer", "konto"]);
      if (has("reminder")) { if (typeof b.reminder !== "boolean") throw new HttpError(400, "Feld reminder passt nicht"); out.reminder = b.reminder; }
      if (has("area")) { const v = b.area; if (v !== null && typeof v !== "string") throw new HttpError(400, "Feld area muss Text sein"); out.area = typeof v === "string" ? v.trim().slice(0, 60) || null : null; }
      if (!partial && !out.name) throw new HttpError(400, "Wie heißt der Vertrag?");
      if (partial && has("name") && !out.name) throw new HttpError(400, "Wie heißt der Vertrag?");
      return out;
    }
    /** Hält die Erinnerung passend zur nächsten Frist: 14 Tage vorher, „kündigen oder behalten?“. */
    async function syncReminder(c: pg.PoolClient, userId: string, r: Record<string, any>) {
      const f = naechsteFrist(vDaten(r));
      const want = r.reminder && r.status === "aktiv" && f;
      if (!want) {
        if (r.reminder_obligation_id) await c.query("UPDATE obligations SET status = 'verworfen' WHERE id = $1 AND status = 'offen'", [r.reminder_obligation_id]);
        return;
      }
      const due = new Date(`${iso(new Date(Math.max(toDate(f.kuendigenBis).getTime() - 14 * 86_400_000, toDate(heute()).getTime())))}T09:00:00Z`);
      const title = `Kündigen oder behalten: ${r.name}`;
      const excerpt = `Kündigen bis ${datumDe(f.kuendigenBis)}, sonst läuft der Vertrag bis ${datumDe(f.laufzeitEnde)} weiter.${r.amount_cents ? ` Kostet ${(proMonat(vDaten(r)) / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" })} im Monat.` : ""}`;
      const cur = r.reminder_obligation_id ? (await c.query("SELECT id, status, due_at FROM obligations WHERE id = $1", [r.reminder_obligation_id])).rows[0] : null;
      // Schon entschieden („Behalten“ oder verworfen) für genau diese Frist: nicht erneut fragen
      if (cur && cur.status !== "offen" && new Date(cur.due_at).getTime() === due.getTime()) return;
      if (cur && cur.status === "offen") {
        await c.query("UPDATE obligations SET title = $2, due_at = $3, source_excerpt = $4, life_area_id = $5 WHERE id = $1", [cur.id, title, due, excerpt, r.life_area_id]);
      } else {
        const id = (await c.query(
          "INSERT INTO obligations (user_id, kind, title, due_at, source_excerpt, life_area_id) VALUES ($1, 'kuendigung', $2, $3, $4, $5) RETURNING id",
          [userId, title, due, excerpt, r.life_area_id],
        )).rows[0].id;
        await c.query("UPDATE contracts SET reminder_obligation_id = $2 WHERE id = $1", [r.id, id]);
      }
    }
    async function areaId(c: pg.PoolClient, userId: string, name: string | null | undefined): Promise<string | null | undefined> {
      if (name === undefined) return undefined;
      if (name === null) return null;
      const found = (await c.query("SELECT id FROM life_areas WHERE lower(name) = lower($1) LIMIT 1", [name])).rows[0];
      if (found) return found.id;
      return (await c.query("INSERT INTO life_areas (user_id, name, created_by) VALUES ($1, $2, 'nutzer') RETURNING id", [userId, name])).rows[0].id;
    }
    async function saveVertrag(c: pg.PoolClient, userId: string, id: string | null, input: Record<string, unknown>) {
      const { area, ...cols } = input;
      const la = await areaId(c, userId, area as string | null | undefined);
      if (la !== undefined) cols.life_area_id = la;
      let row;
      if (id) {
        const keys = Object.keys(cols);
        if (!keys.length) row = (await c.query("SELECT * FROM contracts WHERE id = $1", [id])).rows[0];
        else row = (await c.query(`UPDATE contracts SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")}, updated_at = now() WHERE id = $1 RETURNING *`, [id, ...keys.map((k) => cols[k])])).rows[0];
      } else {
        const keys = ["user_id", ...Object.keys(cols)];
        row = (await c.query(`INSERT INTO contracts (${keys.join(", ")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING *`, [userId, ...Object.keys(cols).map((k) => cols[k])])).rows[0];
      }
      if (!row) throw new HttpError(404, "Nicht gefunden");
      await syncReminder(c, userId, row);
      return (await c.query(`${VERTRAG_SQL} WHERE k.id = $1`, [row.id])).rows[0];
    }

    // Lage seit dem letzten Besuch: was neu kam, was davon zählt, was still abgelegt ist. Ohne KI, Pearl formuliert daraus in der App.
    priv.get("/api/lage", async (req) => {
      const q = req.query as Record<string, string>;
      const seit = q.seit && !Number.isNaN(Date.parse(q.seit)) ? new Date(q.seit) : new Date(Date.now() - 24 * 3600_000);
      const r = await asUser(pool, req.userId!, async (c) => {
        const z = (await c.query(
          `SELECT count(*) FILTER (WHERE category IS DISTINCT FROM 'newsletter')::int AS neu, count(*) FILTER (WHERE category = 'newsletter')::int AS werbung
             FROM documents WHERE created_at > $1`, [seit])).rows[0];
        const wichtig = (await c.query(
          `SELECT o.id, o.kind, o.title, o.due_at, o.amount_cents, o.status, o.created_at, d.received_at AS quelle_am, d.created_at > $1 AS neu,
                  COALESCE(cp.name, s.name) AS gegenueber, COALESCE(cp.kind, s.kind) AS gegenueber_art
             FROM obligations o LEFT JOIN documents d ON d.id = o.source_document_id LEFT JOIN actors s ON s.id = d.sender_id LEFT JOIN actors cp ON cp.id = o.counterparty
            WHERE o.status = 'offen' ORDER BY o.due_at NULLS LAST`, [seit])).rows;
        return { z, wichtig };
      });
      const now = new Date();
      return {
        seit: seit.toISOString(), neu: r.z.neu, werbung: r.z.werbung,
        wichtig: (() => { const b = ueberholt(r.wichtig as OAufgabe[]); return r.wichtig.filter((o) => o.neu && !b.weg.has(o.id)).slice(0, 6).map((o) => ({ ...o, gehoert_zu: (b.zusammen.get(o.id) ?? 1) > 1 })); })().map((o) => ({ id: o.id, kind: o.kind, title: o.title, amountCents: o.amount_cents === null ? null : Number(o.amount_cents), dueLabel: dueLabel(o.due_at ? new Date(o.due_at) : null, now), gegenueber: o.gegenueber, gegenueberArt: o.gegenueber_art, gehoertZu: o.gehoert_zu })),
      };
    });

    // Ein Bereich als Ordner: je Gegenüber alles zusammen, mehrere Schreiben zur selben Sache als ein Vorgang, darüber nach Art gegliedert
    priv.get("/api/bereich/:name/ordner", async (req) => {
      const name = decodeURIComponent((req.params as { name: string }).name).slice(0, 80);
      const r = await asUser(pool, req.userId!, async (c) => {
        const area = (await c.query("SELECT id, name, grundart FROM life_areas WHERE lower(name) = lower($1) LIMIT 1", [name])).rows[0];
        if (!area) return null;
        const aufgaben = (await c.query(
          `SELECT o.*, a.name AS life_area_name, d.source AS source_kind, d.received_at AS quelle_am,
                  COALESCE(cp.name, ds.name) AS gegenueber, COALESCE(cp.kind, ds.kind) AS gegenueber_art,
                  (SELECT helper_name FROM care_claims cc WHERE cc.obligation_id = o.id ORDER BY cc.created_at DESC LIMIT 1) AS kuemmert
             FROM obligations o LEFT JOIN life_areas a ON a.id = o.life_area_id
             LEFT JOIN actors cp ON cp.id = o.counterparty
             LEFT JOIN documents d ON d.id = o.source_document_id LEFT JOIN actors ds ON ds.id = d.sender_id
            WHERE o.life_area_id = $1 AND o.status = 'offen'`, [area.id])).rows;
        const schreiben = (await c.query(
          `SELECT d.id, d.title, d.summary, d.received_at, d.source, d.bezug, s.name AS gegenueber, s.kind AS gegenueber_art,
                  (SELECT count(*)::int FROM obligations o WHERE o.source_document_id = d.id AND o.status = 'offen') AS offen
             FROM documents d LEFT JOIN actors s ON s.id = d.sender_id
            WHERE d.life_area_id = $1 AND d.category IS DISTINCT FROM 'newsletter'
            ORDER BY d.received_at DESC NULLS LAST LIMIT 300`, [area.id])).rows;
        const vertraege = (await c.query("SELECT id, name, provider, amount_cents, billing, status FROM contracts WHERE life_area_id = $1 AND status <> 'beendet'", [area.id])).rows;
        const erledigt = (await c.query("SELECT title, done_at FROM obligations WHERE life_area_id = $1 AND status = 'erledigt' ORDER BY done_at DESC NULLS LAST LIMIT 3", [area.id])).rows;
        // Was Pearl sich zu diesem Bereich gemerkt hat und worüber zuletzt gesprochen wurde: dieselben Bausteine wie überall, nur gefiltert
        const gemerkt = (await c.query(
          "SELECT id, text, privat FROM gedaechtnis WHERE life_area_id = $1 AND ersetzt_am IS NULL ORDER BY created_at DESC LIMIT 4", [area.id])).rows;
        const gespraeche = (await c.query(
          `SELECT x.created_at, x.episode_id, (SELECT left(y.content, 160) FROM chat_messages y WHERE y.id < x.id AND y.role = 'user' ORDER BY y.id DESC LIMIT 1) AS frage
             FROM chat_messages x WHERE x.ablage_bereich = $1 AND x.role = 'assistant' ORDER BY x.id DESC LIMIT 3`, [area.id])).rows;
        return { area, aufgaben, schreiben, vertraege, erledigt, gemerkt, gespraeche };
      });
      if (!r) throw new HttpError(404, "Diesen Bereich gibt es nicht.");
      const now = new Date();
      const o = ordne(r.aufgaben, r.schreiben, r.vertraege);
      const m = (x: Record<string, any>) => ({ ...mapObligation(x, now), gegenueber: x.gegenueber ?? null });
      const vg = (v: { haupt: Record<string, any>; frueher: Record<string, any>[] }) => ({ haupt: m(v.haupt), frueher: v.frueher.map(m) });
      const sch = (d: Record<string, any>) => ({ id: d.id, title: d.title, summary: d.summary, receivedAt: d.received_at, source: d.source, offen: d.offen });
      return {
        name: r.area.name,
        offen: r.aufgaben.length,
        gruppen: o.gruppen.map((g) => ({ art: g.art, titel: g.titel, ordner: g.ordner.map((x) => ({
          key: x.key, name: x.name, art: x.art, gegenueberArt: x.gegenueberArt, offenCents: x.offenCents, naechste: x.naechste, zuletzt: x.zuletzt,
          vorgaenge: x.vorgaenge.map(vg), schreiben: x.schreiben.slice(0, 12).map(sch), schreibenGesamt: x.schreiben.length,
          vertraege: x.vertraege.map((v) => ({ id: v.id, name: v.name, amountCents: v.amount_cents, billing: v.billing })),
        })) })),
        ohne: o.ohne.map(vg),
        erledigt: r.erledigt.map((e) => ({ title: e.title, doneAt: e.done_at })),
        grundart: r.area.grundart ?? null,
        gemerkt: r.gemerkt.map((g) => ({ id: g.id, text: g.text, privat: g.privat })),
        gespraeche: r.gespraeche.filter((g) => g.frage).map((g) => ({ frage: g.frage, am: g.created_at, kapitel: g.episode_id ?? null })),
      };
    });

    priv.get("/api/vertraege", async (req) => {
      const rows = await asUser(pool, req.userId!, async (c) => {
        const all = (await c.query(`${VERTRAG_SQL} ORDER BY k.status = 'aktiv' DESC, k.created_at`)).rows;
        // Erinnerungen nachziehen, falls eine Frist inzwischen verstrichen ist
        for (const r of all) if (r.reminder) await syncReminder(c, req.userId!, r);
        return all;
      });
      const list = rows.map(mapVertrag);
      const aktiv = list.filter((v) => v.status !== "beendet");
      const naechste = list.filter((v) => v.frist).sort((a, b) => a.frist!.kuendigenBis.localeCompare(b.frist!.kuendigenBis))[0] ?? null;
      const monatlich = aktiv.filter((v) => v.status === "aktiv").reduce((s, v) => s + v.proMonatCents, 0);
      const gespart = list.filter((v) => v.status !== "aktiv").reduce((s, v) => s + proMonat({ ...v, status: "aktiv" }), 0);
      return {
        vertraege: list,
        summe: { monatlichCents: monatlich, jaehrlichCents: monatlich * 12, gekuendigtMonatlichCents: gespart, anzahl: aktiv.length },
        naechsteFrist: naechste && { id: naechste.id, name: naechste.name, ...naechste.frist },
        kategorien: KATEGORIEN,
      };
    });

    priv.post("/api/vertraege", async (req, reply) => {
      const input = vertragInput(req.body, false);
      const row = await asUser(pool, req.userId!, (c) => saveVertrag(c, req.userId!, null, input));
      await logAction(req.userId!, null, "vertrag_angelegt", { id: row.id, name: row.name }, "ok");
      return reply.status(201).send(mapVertrag(row));
    });

    priv.patch("/api/vertraege/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const input = vertragInput(req.body, true);
      const b = (req.body ?? {}) as Record<string, unknown>;
      if (b.status !== undefined) {
        if (!["aktiv", "gekuendigt", "beendet"].includes(b.status as string)) throw new HttpError(400, "Unbekannter Status.");
        input.status = b.status;
        if (b.status === "aktiv") { input.cancelled_at = null; input.ends_on = null; }
      }
      const row = await asUser(pool, req.userId!, (c) => saveVertrag(c, req.userId!, id, input));
      return mapVertrag(row);
    });

    priv.delete("/api/vertraege/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const row = await asUser(pool, req.userId!, async (c) => {
        const r = (await c.query("DELETE FROM contracts WHERE id = $1 RETURNING name, reminder_obligation_id", [id])).rows[0];
        if (r?.reminder_obligation_id) await c.query("UPDATE obligations SET status = 'verworfen' WHERE id = $1 AND status = 'offen'", [r.reminder_obligation_id]);
        return r;
      });
      if (!row) throw new HttpError(404, "Nicht gefunden");
      await logAction(req.userId!, null, "vertrag_geloescht", { id, name: row.name }, "ok");
      return { ok: true };
    });

    // ---------- Begleiten ----------
    // Wer begleitet wird, lädt ein und bestimmt, wie viel der andere sieht. Der Server prüft jede Anfrage gegen eine aktive Verknüpfung.
    const CODE_ZEICHEN = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const ROLLEN = ["familie", "partner", "freund", "sonstige"];
    const neuerCode = () => Array.from(crypto.randomBytes(8), (b) => CODE_ZEICHEN[b % CODE_ZEICHEN.length]).join("");
    const codeHash = (c: string) => sha256(`begleiten:${c.toUpperCase().replace(/[^A-Z0-9]/g, "")}`);
    const userName = async (id: string) => {
      const u = (await sys.query("SELECT display_name, email FROM users WHERE id = $1", [id])).rows[0];
      return (u?.display_name || u?.email?.split("@")[0] || "Jemand") as string;
    };
    /** Aktive Verknüpfung, in der ich begleite. Sonst 404, damit nichts verraten wird. */
    const alsBegleiter = async (linkId: string, helperId: string) => {
      const l = (await sys.query("SELECT * FROM care_links WHERE id = $1 AND helper_id = $2 AND status = 'aktiv'", [linkId, helperId])).rows[0];
      if (!l) throw new HttpError(404, "Nicht gefunden");
      return l as { id: string; owner_id: string; helper_id: string; scope: "wichtiges" | "alles" };
    };

    priv.post("/api/begleitung/einladung", async (req) => {
      const scope = (req.body as Record<string, unknown> | null)?.scope === "alles" ? "alles" : "wichtiges";
      const rolleIn = (req.body as Record<string, unknown> | null)?.rolle;
      const rolle = rolleIn === undefined ? "familie" : String(rolleIn);
      if (!ROLLEN.includes(rolle)) throw new HttpError(400, "Unbekannte Rolle");
      const offen = Number((await sys.query("SELECT count(*) FROM care_invites WHERE owner_id = $1 AND used_at IS NULL AND expires_at > now()", [req.userId])).rows[0].count);
      if (offen >= 5) throw new HttpError(429, "Du hast schon mehrere offene Einladungen. Warte, bis eine angenommen ist.");
      const code = neuerCode();
      const r = (await sys.query("INSERT INTO care_invites (owner_id, code_hash, scope, rolle, expires_at) VALUES ($1, $2, $3, $4, now() + interval '48 hours') RETURNING expires_at", [req.userId, codeHash(code), scope, rolle])).rows[0];
      await logAction(req.userId!, null, "begleitung_eingeladen", { scope, rolle }, "ok");
      return { code: `${code.slice(0, 4)}-${code.slice(4)}`, scope, rolle, expiresAt: r.expires_at };
    });

    priv.post("/api/begleitung/annehmen", async (req) => {
      throttle(`begleiten:${req.userId}`);
      const code = str(req.body, "code", { max: 20 })!;
      const inv = (await sys.query("SELECT * FROM care_invites WHERE code_hash = $1 AND used_at IS NULL AND expires_at > now()", [codeHash(code)])).rows[0];
      if (!inv) throw new HttpError(404, "Diesen Code kenne ich nicht, oder er ist abgelaufen. Lass dir einen neuen geben.");
      if (inv.owner_id === req.userId) throw new HttpError(400, "Das ist dein eigener Code. Gib ihn der Person, die dich begleiten soll.");
      const c = await sys.connect();
      try {
        await c.query("BEGIN");
        const used = await c.query("UPDATE care_invites SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id", [inv.id]);
        if (!used.rowCount) throw new HttpError(404, "Dieser Code wurde gerade schon benutzt.");
        await c.query("UPDATE care_links SET status = 'beendet', ended_at = now() WHERE owner_id = $1 AND helper_id = $2 AND status = 'aktiv'", [inv.owner_id, req.userId]);
        const link = (await c.query("INSERT INTO care_links (owner_id, helper_id, scope, rolle) VALUES ($1, $2, $3, $4) RETURNING id", [inv.owner_id, req.userId, inv.scope, inv.rolle])).rows[0];
        await c.query("COMMIT");
        const [ich, wer] = await Promise.all([userName(req.userId!), userName(inv.owner_id)]);
        await logAction(inv.owner_id, null, "begleitung_begonnen", { title: ich, scope: inv.scope }, "ok");
        if (opts.push) sendToUser(sys, inv.owner_id, { title: "Pearl", body: `${ich} begleitet dich jetzt. Du kannst das jederzeit beenden.`, url: "/#mehr", tag: "begleitung" }, opts.push).catch(() => {});
        return { id: link.id, name: wer, scope: inv.scope, rolle: inv.rolle };
      } catch (err) {
        await c.query("ROLLBACK").catch(() => {});
        throw err;
      } finally { c.release(); }
    });

    priv.get("/api/begleitung", async (req) => {
      const rows = (await sys.query(
        `SELECT l.id, l.owner_id, l.helper_id, l.scope, l.rolle, l.created_at,
                o.display_name AS owner_name, o.email AS owner_email, h.display_name AS helper_name, h.email AS helper_email
           FROM care_links l JOIN users o ON o.id = l.owner_id JOIN users h ON h.id = l.helper_id
          WHERE l.status = 'aktiv' AND (l.owner_id = $1 OR l.helper_id = $1) ORDER BY l.created_at`, [req.userId])).rows;
      const ichBegleite = [];
      for (const l of rows.filter((r) => r.helper_id === req.userId)) {
        const lage = await asUser(pool, l.owner_id, async (c) => (await c.query(
          `SELECT count(*)::int AS offen, count(*) FILTER (WHERE due_at < now() + interval '3 days')::int AS dringend FROM obligations WHERE status = 'offen'`)).rows[0]);
        ichBegleite.push({ id: l.id, name: l.owner_name || l.owner_email.split("@")[0], scope: l.scope, rolle: l.rolle, seit: l.created_at, offen: lage.offen, dringend: lage.dringend });
      }
      const begleitenMich = rows.filter((r) => r.owner_id === req.userId).map((l) => ({ id: l.id, name: l.helper_name || l.helper_email.split("@")[0], scope: l.scope, rolle: l.rolle, seit: l.created_at }));
      // Transparenz: wer hat wann bei mir reingeschaut
      const zugriffe = begleitenMich.length ? await asUser(pool, req.userId!, async (c) => (await c.query(
        `SELECT action_kind, detail, created_at FROM action_log WHERE action_kind IN ('begleitung_angesehen', 'begleitung_brief_geoeffnet')
          AND created_at >= now() - interval '14 days' ORDER BY created_at DESC LIMIT 8`)).rows.map((r) => ({
          wer: r.detail?.von ?? r.detail?.title ?? "Jemand", was: r.action_kind === "begleitung_brief_geoeffnet" ? `hat „${r.detail?.title ?? "einen Brief"}“ geöffnet` : "hat reingeschaut", am: r.created_at }))) : [];
      return { ichBegleite, begleitenMich, zugriffe };
    });

    priv.patch("/api/begleitung/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const b = (req.body ?? {}) as Record<string, unknown>;
      if (b.scope !== undefined && b.scope !== "alles" && b.scope !== "wichtiges") throw new HttpError(400, "Unbekannter Umfang");
      if (b.rolle !== undefined && !ROLLEN.includes(String(b.rolle))) throw new HttpError(400, "Unbekannte Rolle");
      if (b.scope === undefined && b.rolle === undefined) throw new HttpError(400, "Nichts zu ändern");
      // Nur wer begleitet wird, darf Umfang und Rolle ändern
      const r = (await sys.query("UPDATE care_links SET scope = coalesce($3, scope), rolle = coalesce($4, rolle) WHERE id = $1 AND owner_id = $2 AND status = 'aktiv' RETURNING scope, rolle",
        [id, req.userId, b.scope ?? null, b.rolle ?? null])).rows[0];
      if (!r) throw new HttpError(404, "Nicht gefunden");
      if (b.scope !== undefined) await logAction(req.userId!, null, "begleitung_umfang", { scope: r.scope }, "ok");
      return { ok: true, scope: r.scope, rolle: r.rolle };
    });

    priv.delete("/api/begleitung/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const r = (await sys.query("UPDATE care_links SET status = 'beendet', ended_at = now() WHERE id = $1 AND (owner_id = $2 OR helper_id = $2) AND status = 'aktiv' RETURNING owner_id, helper_id", [id, req.userId])).rows[0];
      if (!r) throw new HttpError(404, "Nicht gefunden");
      await sys.query("DELETE FROM care_claims WHERE link_id = $1", [id]);
      await logAction(r.owner_id, null, "begleitung_beendet", { durch: r.owner_id === req.userId ? "dich" : "begleitung" }, "ok");
      return { ok: true };
    });

    /** Was bei der begleiteten Person gerade wichtig ist. Jeder Blick wird in ihrem Protokoll vermerkt. */
    priv.get("/api/begleitung/:id/lage", async (req) => {
      const l = await alsBegleiter(uuidParam((req.params as { id: string }).id), req.userId!);
      const d = await asUser(pool, l.owner_id, async (c) => ({
        offen: (await c.query(
          `SELECT o.*, a.name AS life_area_name,
                  (SELECT helper_name FROM care_claims cc WHERE cc.obligation_id = o.id ORDER BY cc.created_at DESC LIMIT 1) AS kuemmert,
                  (SELECT note FROM care_claims cc WHERE cc.obligation_id = o.id ORDER BY cc.created_at DESC LIMIT 1) AS kuemmert_notiz,
                  (SELECT dd.source FROM documents dd WHERE dd.id = o.source_document_id) AS source_kind
             FROM obligations o LEFT JOIN life_areas a ON a.id = o.life_area_id
            WHERE o.status = 'offen' ORDER BY o.due_at NULLS LAST LIMIT 40`)).rows,
        post: (await c.query(
          `SELECT d.id, d.title, d.summary, d.received_at, d.mime_type, s.name AS sender_name, d.original_name,
                  (SELECT count(*)::int FROM obligations o WHERE o.source_document_id = d.id AND o.status = 'offen') AS open_tasks
             FROM documents d LEFT JOIN actors s ON s.id = d.sender_id
            WHERE d.category IS DISTINCT FROM 'newsletter' ${l.scope === "alles" ? "" : "AND EXISTS (SELECT 1 FROM obligations o WHERE o.source_document_id = d.id AND o.status = 'offen')"}
            ORDER BY d.received_at DESC LIMIT 30`)).rows,
        erledigt: Number((await c.query("SELECT count(*) FROM obligations WHERE status = 'erledigt' AND done_at >= now() - interval '7 days'")).rows[0].count),
      }));
      const name = await userName(l.owner_id);
      await logAction(l.owner_id, null, "begleitung_angesehen", { title: await userName(req.userId!) }, "ok");
      const items = d.offen.map((o) => ({ ...mapObligation(o), kuemmert: o.kuemmert ?? null, kuemmertNotiz: o.kuemmert_notiz ?? null }));
      return {
        name, scope: l.scope, erledigtWoche: d.erledigt,
        aufgaben: items,
        post: d.post.map((x) => ({
          id: x.id, titel: x.title, von: x.sender_name ?? x.original_name, datum: isoDay(new Date(x.received_at)),
          // Bei „Wichtiges" nur, worum es geht, bei „Alles" auch der Brief selbst
          summary: x.summary, offen: x.open_tasks, ansehen: l.scope === "alles",
          art: x.mime_type === "message/rfc822" ? "Mail" : x.mime_type === "application/pdf" ? "PDF" : "Brief",
        })),
      };
    });

    priv.get("/api/begleitung/:id/dokument/:doc", async (req, reply) => {
      const p = req.params as { id: string; doc: string };
      const l = await alsBegleiter(uuidParam(p.id), req.userId!);
      if (l.scope !== "alles") throw new HttpError(403, "Briefe selbst darfst du hier nicht öffnen. Das kann nur die Person freigeben, die du begleitest.");
      const docId = uuidParam(p.doc);
      const d = await asUser(pool, l.owner_id, async (c) => (await c.query("SELECT storage_key, mime_type, original_name, title, text_content FROM documents WHERE id = $1", [docId])).rows[0]);
      if (!d) throw new HttpError(404, "Nicht gefunden");
      await logAction(l.owner_id, null, "begleitung_brief_geoeffnet", { title: d.title ?? d.original_name ?? "Dokument", von: await userName(req.userId!) }, "ok");
      reply.header("Cache-Control", "private, no-store");
      reply.header("X-Content-Type-Options", "nosniff");
      if (!d.storage_key) { reply.header("Content-Type", "text/plain; charset=utf-8"); return reply.send(`${d.title ?? ""}\n\n${d.text_content ?? ""}`); }
      const data = decryptFile(fs.readFileSync(path.join(opts.filesDir, d.storage_key)), l.owner_id);
      reply.header("Content-Type", d.mime_type ?? "application/octet-stream");
      reply.header("Content-Disposition", `inline; filename="${encodeURIComponent(d.original_name ?? "dokument")}"`);
      return reply.send(data);
    });

    priv.post("/api/begleitung/:id/kuemmern", async (req) => {
      const l = await alsBegleiter(uuidParam((req.params as { id: string }).id), req.userId!);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const oid = uuidParam(String(b.obligationId ?? ""));
      const note = str(b, "note", { optional: true, max: 280 }) ?? null;
      const o = await asUser(pool, l.owner_id, async (c) => (await c.query("SELECT id, title FROM obligations WHERE id = $1 AND status = 'offen'", [oid])).rows[0]);
      if (!o) throw new HttpError(404, "Nicht gefunden");
      const ich = await userName(req.userId!);
      await sys.query(
        `INSERT INTO care_claims (link_id, owner_id, helper_id, helper_name, obligation_id, note) VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (link_id, obligation_id) DO UPDATE SET note = EXCLUDED.note, created_at = now()`, [l.id, l.owner_id, req.userId, ich, oid, note]);
      await logAction(l.owner_id, null, "begleitung_kuemmert", { title: o.title, von: ich }, "ok");
      if (opts.push) sendToUser(sys, l.owner_id, { title: "Pearl", body: `${ich} kümmert sich um „${o.title}“.${note ? ` ${note}` : ""}`, url: "/#jetzt", tag: `kuemmert-${oid}` }, opts.push).catch(() => {});
      return { ok: true };
    });

    priv.delete("/api/begleitung/:id/kuemmern/:oid", async (req) => {
      const p = req.params as { id: string; oid: string };
      const l = await alsBegleiter(uuidParam(p.id), req.userId!);
      await sys.query("DELETE FROM care_claims WHERE link_id = $1 AND obligation_id = $2", [l.id, uuidParam(p.oid)]);
      return { ok: true };
    });

    // ---------- Geld-Radar ----------
    const saveFunde = async (c: pg.PoolClient, userId: string, funde: Fund[]) => {
      let neu = 0;
      for (const f of funde) {
        const r = await c.query(
          `INSERT INTO geld_funde (user_id, art, schluessel, titel, text, betrag_cents, pro_jahr, frist, anbieter, contract_id, detail)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (user_id, schluessel) DO NOTHING RETURNING id`,
          [userId, f.art, f.schluessel, f.titel, f.text, f.betragCents, f.proJahr, f.frist, f.anbieter, f.vertragId ?? null, JSON.stringify(f.detail ?? {})]);
        neu += r.rowCount ?? 0;
      }
      return neu;
    };
    const mapFund = (r: Record<string, any>) => ({
      id: r.id, art: r.art, titel: r.titel, text: r.text, betragCents: r.betrag_cents === null ? null : Number(r.betrag_cents), proJahr: r.pro_jahr,
      frist: r.frist ? isoDay(r.frist) : null, anbieter: r.anbieter, vertragId: r.contract_id, status: r.status,
      gespartCents: r.gespart_cents === null ? null : Number(r.gespart_cents), brief: ["doppelt", "preiserhoehung", "bestandskunde"].includes(r.art) || !!r.detail?.brief,
      link: r.detail?.link ?? null, linkText: r.detail?.linkText ?? null, weil: r.detail?.weil ?? null,
    });

    priv.get("/api/radar", async (req) => {
      await brauche(req.userId!, "radar");
      const today = heute();
      const rows = await asUser(pool, req.userId!, async (c) => {
        const vs = (await c.query(`${VERTRAG_SQL} WHERE k.status = 'aktiv'`)).rows.map(mapVertrag);
        await saveFunde(c, req.userId!, radarVertraege(vs, today));
        const antworten = Object.fromEntries((await c.query("SELECT question_id, answer FROM profile_answers")).rows.map((r) => [r.question_id, r.answer]));
        // Rückwärts speichern, weil neueste zuerst angezeigt werden: so stehen sie in der gedachten Reihenfolge (BAföG vor Rundfunkbeitrag)
        await saveFunde(c, req.userId!, radarAnsprueche(antworten, Number(today.slice(0, 4))).reverse());
        // Abgelaufene Rückgabefristen fallen raus, Erledigtes bleibt als Erfolg sichtbar
        return (await c.query(`SELECT * FROM geld_funde WHERE status <> 'verworfen' AND (status = 'erledigt' OR frist IS NULL OR frist >= $1::date)
                                ORDER BY status = 'offen' DESC, frist NULLS LAST, betrag_cents DESC NULLS LAST, created_at DESC`, [today])).rows;
      });
      const funde = rows.map(mapFund);
      const offen = funde.filter((f) => f.status === "offen");
      const geholt = funde.filter((f) => f.status === "erledigt" && (f.gespartCents ?? f.betragCents ?? 0) > 0);
      return {
        funde,
        potenzialCents: offen.reduce((s, f) => s + (f.betragCents ?? 0), 0),
        gespartCents: funde.filter((f) => f.status === "erledigt").reduce((s, f) => s + (f.gespartCents ?? f.betragCents ?? 0), 0),
        offen: offen.length,
        // Für die teilbare Bilanz: nur Anzahl und Arten, nie Anbieter oder Daten
        geholt: { anzahl: geholt.length, arten: [...new Set(geholt.map((f) => f.art))] },
      };
    });

    // Kurzer Check: ein paar Ja-Nein-Fragen zu Dingen, die weder Konto noch Kennenlernen zeigen
    priv.get("/api/radar/check", async (req) => {
      await brauche(req.userId!, "radar");
      const antworten = await asUser(pool, req.userId!, async (c) =>
        Object.fromEntries((await c.query("SELECT question_id, answer FROM profile_answers")).rows.map((r) => [r.question_id, r.answer])));
      return { fragen: checkFragen(antworten).map((q) => ({ id: q.id, frage: q.frage, antwort: antworten[q.id] ?? null })) };
    });
    priv.post("/api/radar/check", async (req) => {
      await brauche(req.userId!, "radar");
      const b = ((req.body ?? {}) as { antworten?: Record<string, unknown> }).antworten ?? {};
      const fragen = new Map(CHECK_FRAGEN.map((q) => [q.id, q]));
      const eintraege = Object.entries(b).filter(([id]) => fragen.has(id));
      if (!eintraege.length || eintraege.some(([, v]) => v !== "ja" && v !== "nein")) throw new HttpError(400, "Bitte mit ja oder nein antworten.");
      await asUser(pool, req.userId!, async (c) => {
        for (const [id, v] of eintraege) await c.query(
          `INSERT INTO profile_answers (user_id, question_id, topic, question, answer) VALUES ($1, $2, 'Geld', $3, $4)
           ON CONFLICT (user_id, question_id) DO UPDATE SET answer = EXCLUDED.answer, question = EXCLUDED.question, created_at = now()`,
          [req.userId, id, fragen.get(id)!.frage, v]);
      });
      await logAction(req.userId!, null, "geld_check", { fragen: eintraege.length, ja: eintraege.filter(([, v]) => v === "ja").length }, "ok");
      return { ok: true };
    });

    priv.patch("/api/radar/:id", async (req) => {
      await brauche(req.userId!, "radar");
      const id = uuidParam((req.params as { id: string }).id);
      const b = (req.body ?? {}) as Record<string, unknown>;
      if (!["offen", "erledigt", "verworfen"].includes(String(b.status))) throw new HttpError(400, "Unbekannter Status");
      const gespart = b.gespartCents === undefined || b.gespartCents === null ? null : Number(b.gespartCents);
      if (gespart !== null && (!Number.isInteger(gespart) || gespart < 0 || gespart > 100_000_000)) throw new HttpError(400, "Betrag passt nicht");
      const row = await asUser(pool, req.userId!, async (c) => (await c.query(
        `UPDATE geld_funde SET status = $2, gespart_cents = CASE WHEN $2 = 'erledigt' THEN COALESCE($3, betrag_cents) ELSE NULL END,
                erledigt_at = CASE WHEN $2 = 'offen' THEN NULL ELSE now() END WHERE id = $1 RETURNING *`, [id, b.status, gespart])).rows[0]);
      if (!row) throw new HttpError(404, "Nicht gefunden");
      await logAction(req.userId!, null, "geldfund", { art: row.art, status: row.status }, "ok");
      return mapFund(row);
    });

    priv.get("/api/radar/:id/brief", async (req) => {
      await brauche(req.userId!, "radar");
      const id = uuidParam((req.params as { id: string }).id);
      const { f, v, me } = await asUser(pool, req.userId!, async (c) => {
        const f = (await c.query("SELECT * FROM geld_funde WHERE id = $1", [id])).rows[0];
        if (!f) return { f: null, v: null, me: null };
        // Passenden Vertrag finden: direkt verknüpft oder über den Anbieternamen
        const v = (f.contract_id ? (await c.query("SELECT customer_number, contact_email FROM contracts WHERE id = $1", [f.contract_id])).rows[0]
          : f.anbieter ? (await c.query(`SELECT customer_number, contact_email FROM contracts WHERE status <> 'beendet' AND (lower(provider) = lower($1) OR lower(name) = lower($1)
              OR lower($1) LIKE lower(split_part(coalesce(provider, name), ' ', 1)) || '%') ORDER BY created_at LIMIT 1`, [f.anbieter])).rows[0] : null) ?? null;
        const me = (await c.query("SELECT display_name FROM users WHERE id = $1", [req.userId])).rows[0];
        return { f, v, me };
      });
      if (!f) throw new HttpError(404, "Nicht gefunden");
      const brief = radarBrief({ art: f.art, anbieter: f.anbieter, betragCents: f.betrag_cents === null ? null : Number(f.betrag_cents), detail: f.detail },
        { absender: me?.display_name ?? null, kundennummer: v?.customer_number ?? null });
      if (!brief) throw new HttpError(404, "Dafür gibt es keinen Brief");
      return { ...brief, an: v?.contact_email ?? null };
    });

    priv.get("/api/vertraege/:id/kuendigung", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const { row, me } = await asUser(pool, req.userId!, async (c) => ({
        row: (await c.query(`${VERTRAG_SQL} WHERE k.id = $1`, [id])).rows[0],
        me: (await c.query("SELECT display_name FROM users WHERE id = $1", [req.userId])).rows[0],
      }));
      if (!row) throw new HttpError(404, "Nicht gefunden");
      const v = mapVertrag(row);
      const brief = kuendigungsText({ name: v.name, provider: v.provider, customerNumber: v.customerNumber, laufzeitEnde: v.frist?.laufzeitEnde ?? null, absender: me?.display_name ?? null });
      return { ...brief, an: v.contactEmail, frist: v.frist };
    });

    // Kündigung als PDF, zum Ausdrucken oder Hochladen beim Anbieter. Text kommt so, wie der Nutzer ihn bearbeitet hat.
    priv.post("/api/vertraege/:id/kuendigung.pdf", async (req, reply) => {
      const id = uuidParam((req.params as { id: string }).id);
      const betreff = str(req.body, "betreff", { max: 300 })!;
      const text = str(req.body, "text", { max: 8000 })!;
      const adresse = str(req.body, "adresse", { optional: true, max: 300 });
      const an = str(req.body, "an", { optional: true, max: 300 });
      const v = await asUser(pool, req.userId!, async (c) => (await c.query("SELECT name, provider FROM contracts WHERE id = $1", [id])).rows[0]);
      if (!v) throw new HttpError(404, "Nicht gefunden");
      const me = (await als(pool, req.userId!).query("SELECT display_name, preferences FROM users WHERE id = $1", [req.userId])).rows[0];
      if (adresse !== undefined && adresse !== me.preferences?.adresse) await als(pool, req.userId!).query("UPDATE users SET preferences = preferences || $2::jsonb WHERE id = $1", [req.userId, JSON.stringify({ adresse })]);
      const meineAdresse = (adresse ?? me.preferences?.adresse ?? "") as string;
      const ort = meineAdresse.split(/\n|,/).map((x) => x.trim()).filter(Boolean).pop()?.replace(/^\d{5}\s*/, "") ?? "";
      const datum = new Date().toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" });
      const pdf = briefPdf({
        absender: [me.display_name ?? "", ...meineAdresse.split(/\n|,/).map((x) => x.trim())],
        empfaenger: String(an ?? v.provider ?? v.name).split(/\n|,/).map((x: string) => x.trim()),
        ortDatum: ort ? `${ort}, ${datum}` : datum, betreff, text,
      });
      await logAction(req.userId!, null, "kuendigung_pdf", { name: v.name }, "ok");
      reply.header("Content-Type", "application/pdf");
      reply.header("Content-Disposition", `attachment; filename="${encodeURIComponent(`Kuendigung-${(v.provider || v.name).replace(/[^\w-]+/g, "-")}.pdf`)}"`);
      reply.header("Cache-Control", "private, no-store");
      return reply.send(pdf);
    });

    priv.post("/api/vertraege/:id/gekuendigt", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const row = await asUser(pool, req.userId!, async (c) => {
        const cur = (await c.query("SELECT * FROM contracts WHERE id = $1", [id])).rows[0];
        if (!cur) throw new HttpError(404, "Nicht gefunden");
        const f = naechsteFrist(vDaten(cur));
        await c.query("UPDATE contracts SET status = 'gekuendigt', cancelled_at = now(), ends_on = $2, updated_at = now() WHERE id = $1", [id, f?.laufzeitEnde ?? null]);
        if (cur.reminder_obligation_id) await c.query("UPDATE obligations SET status = 'erledigt', done_at = now() WHERE id = $1 AND status = 'offen'", [cur.reminder_obligation_id]);
        // Nach zwei Wochen nachhaken, ob die Bestätigung da ist. Ohne Bestätigung gilt im Streit nichts.
        await c.query(`INSERT INTO obligations (user_id, kind, title, due_at, life_area_id) VALUES ($1, 'antwort', $2, now() + interval '14 days', $3)`,
          [req.userId, `Kündigungsbestätigung von ${cur.provider || cur.name} da?`, cur.life_area_id]);
        return (await c.query(`${VERTRAG_SQL} WHERE k.id = $1`, [id])).rows[0];
      });
      await logAction(req.userId!, null, "vertrag_gekuendigt", { id, name: row.name, endsOn: row.ends_on }, "ok");
      return mapVertrag(row);
    });

    // ---------- Bank verbinden ----------
    const bank = opts.bank ?? null;
    const bankKey = () => crypto.createHmac("sha256", fileKey()).update("lotse:bank-state").digest();
    const baseUrl = (req: FastifyRequest) => process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") || `${req.headers["x-forwarded-proto"] === "https" ? "https" : req.protocol}://${req.host}`;
    const needBank = () => { if (!bank) throw new HttpError(503, "Bank verbinden ist noch nicht eingerichtet."); return bank; };
    const mapLink = (r: Record<string, any>) => ({
      id: r.id, bank: r.bank_name, country: r.bank_country, validUntil: r.valid_until, lastSyncAt: r.last_sync_at, lastError: r.last_error,
      konten: (r.accounts ?? []).map((a: { iban: string | null; name: string | null }) => ({ iban: maskIban(a.iban), name: a.name })),
      abgelaufen: r.valid_until ? new Date(r.valid_until) < new Date() : false,
    });

    priv.get("/api/bank", async (req) => {
      const rows = await asUser(pool, req.userId!, async (c) => (await c.query("SELECT * FROM bank_links ORDER BY created_at")).rows);
      return { verfuegbar: !!bank, frei: (await freigabeFuer(sys, req.userId!)).frei.includes("bank"), links: rows.map(mapLink) };
    });

    const AUSLAND_LAENDER = ["LT", "NL", "IE", "AT", "BE", "ES", "FR"];
    const DIGITALBANK = /\b(revolut|bunq|n26|wise|vivid|trade republic|openbank|klarna|c24|tomorrow)\b/i;
    priv.get("/api/bank/banken", async (req) => {
      await brauche(req.userId!, "bank");
      const land = ((req.query as Record<string, string>).land ?? "DE").toUpperCase();
      if (!/^[A-Z]{2}$/.test(land)) throw new HttpError(400, "Unbekanntes Land.");
      try {
        const b = needBank();
        const banken = [...await b.banks(land)];
        if (land === "DE") {
          // Digitale Banken mit Sitz im EU-Ausland (z. B. Revolut in Litauen) stehen beim Anbieter unter ihrem Heimatland.
          const extra = await Promise.all(AUSLAND_LAENDER.map((l) => b.banks(l).catch(() => [])));
          const seen = new Set(banken.map((x) => x.name.toLowerCase()));
          for (const x of extra.flat()) if (DIGITALBANK.test(x.name) && !seen.has(x.name.toLowerCase())) { seen.add(x.name.toLowerCase()); banken.push(x); }
        }
        return { banken };
      } catch (err) { if (err instanceof HttpError) throw err; app.log.warn({ err: (err as Error).message }, "Bankliste"); throw new HttpError(502, "Die Bankliste ist gerade nicht erreichbar."); }
    });

    priv.post("/api/bank/verbinden", async (req) => {
      await brauche(req.userId!, "bank");
      const p = needBank();
      const name = str(req.body, "bank", { max: 200 })!;
      const country = (str(req.body, "land", { optional: true, max: 2 }) ?? "DE").toUpperCase();
      const validUntil = new Date(Date.now() + 180 * 86_400_000).toISOString();
      try {
        const r = await p.startAuth({ bank: name, country, state: bankState(bankKey(), req.userId!, name, country), redirectUrl: `${baseUrl(req)}/api/bank/callback`, validUntil });
        return { url: r.url };
      } catch (err) { app.log.warn({ err: (err as Error).message }, "Bank-Login starten"); throw new HttpError(502, "Die Bank ist gerade nicht erreichbar. Versuch es gleich nochmal."); }
    });

    // Rückkehr vom Bank-Login (normale Navigation, darum GET und Weiterleitung zurück in die App)
    priv.get("/api/bank/callback", async (req, reply) => {
      const q = req.query as Record<string, string>;
      const back = (status: string) => reply.redirect(`/#vertraege?bank=${status}`);
      if (!(await freigabeFuer(sys, req.userId!)).frei.includes("bank")) return back("tarif");
      const st = bank && q.state ? checkBankState(bankKey(), q.state, req.userId!) : null;
      if (!bank || !st) return back("abgelaufen");
      if (q.error || !q.code) return back("abgebrochen");
      try {
        const s = await bank.createSession(q.code);
        await asUser(pool, req.userId!, (c) => c.query(
          "INSERT INTO bank_links (user_id, provider, bank_name, bank_country, session_enc, accounts, valid_until) VALUES ($1, $2, $3, $4, $5, $6, $7)",
          [req.userId, bank.name, st.bank.slice(0, 200), st.country.slice(0, 2), encryptFile(Buffer.from(s.sessionId), req.userId!), JSON.stringify(s.accounts), s.validUntil || null],
        ));
        await logAction(req.userId!, null, "bank_verbunden", { konten: s.accounts.length }, "ok");
        return back("ok");
      } catch (err) {
        app.log.warn({ err: (err as Error).message }, "Bank-Sitzung");
        return back("fehler");
      }
    });

    priv.post("/api/bank/:id/abgleich", async (req) => {
      await brauche(req.userId!, "bank");
      const p = needBank();
      const id = uuidParam((req.params as { id: string }).id);
      const { link, bekannt } = await asUser(pool, req.userId!, async (c) => ({
        link: (await c.query("SELECT * FROM bank_links WHERE id = $1", [id])).rows[0],
        bekannt: (await c.query("SELECT name, provider FROM contracts WHERE status <> 'beendet'")).rows.flatMap((r) => [r.name, r.provider].filter(Boolean)),
      }));
      if (!link) throw new HttpError(404, "Nicht gefunden");
      if (link.valid_until && new Date(link.valid_until) < new Date()) throw new HttpError(409, "Die Freigabe deiner Bank ist abgelaufen. Verbinde sie bitte neu.");
      const from = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
      let buchungen: Buchung[] = [];
      try {
        for (const a of link.accounts as { uid: string }[]) buchungen = buchungen.concat(await p.transactions(a.uid, from));
      } catch (err) {
        await asUser(pool, req.userId!, (c) => c.query("UPDATE bank_links SET last_error = $2 WHERE id = $1", [id, (err as Error).message.slice(0, 300)]));
        throw new HttpError(502, "Die Bank hat gerade nicht geantwortet. Versuch es gleich nochmal.");
      }
      await asUser(pool, req.userId!, (c) => c.query("UPDATE bank_links SET last_sync_at = now(), last_error = NULL WHERE id = $1", [id]));
      const vorschlaege = findeWiederkehrende(buchungen, bekannt);
      const daten = buchungen.map((b) => b.datum).sort();
      const funde = await asUser(pool, req.userId!, (c) => saveFunde(c, req.userId!, radarKonto(buchungen, heute())));
      await logAction(req.userId!, null, "bank_abgeglichen", { buchungen: buchungen.length, vorschlaege: vorschlaege.length, funde }, "ok");
      return { buchungen: buchungen.length, von: daten[0] ?? null, bis: daten[daten.length - 1] ?? null, vorschlaege, funde };
    });

    priv.delete("/api/bank/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const link = await asUser(pool, req.userId!, async (c) => (await c.query("DELETE FROM bank_links WHERE id = $1 RETURNING session_enc", [id])).rows[0]);
      if (!link) throw new HttpError(404, "Nicht gefunden");
      // Beim Anbieter widerrufen; klappt das nicht, läuft die Freigabe spätestens zum Ablaufdatum aus
      if (bank) await bank.deleteSession(decryptFile(link.session_enc, req.userId!).toString()).catch((err) => app.log.warn({ err: (err as Error).message }, "Bank-Sitzung widerrufen"));
      await logAction(req.userId!, null, "bank_getrennt", {}, "ok");
      return { ok: true };
    });

    // Kontoauszug: nur im Speicher auswerten, nichts davon wird gespeichert
    priv.post("/api/konto/import", async (req) => {
      await brauche(req.userId!, "radar");
      const file = await req.file();
      if (!file) throw new HttpError(400, "Keine Datei erhalten.");
      const data = await file.toBuffer();
      if (file.file.truncated || data.length > 5 * 1024 * 1024) throw new HttpError(413, "Der Auszug ist zu groß. Nimm höchstens ein Jahr.");
      let buchungen;
      try { buchungen = parseKonto(decodeCsv(data)); } catch (err) { throw new HttpError(400, (err as Error).message); }
      const bekannt = await asUser(pool, req.userId!, async (c) =>
        (await c.query("SELECT name, provider FROM contracts WHERE status <> 'beendet'")).rows.flatMap((r) => [r.name, r.provider].filter(Boolean)));
      const vorschlaege = findeWiederkehrende(buchungen, bekannt);
      const daten = buchungen.map((b) => b.datum).sort();
      const funde = await asUser(pool, req.userId!, (c) => saveFunde(c, req.userId!, radarKonto(buchungen, heute())));
      await logAction(req.userId!, null, "konto_ausgewertet", { buchungen: buchungen.length, vorschlaege: vorschlaege.length, funde }, "ok");
      return { buchungen: buchungen.length, von: daten[0] ?? null, bis: daten[daten.length - 1] ?? null, vorschlaege, funde };
    });

    // ---------- Morgen-Briefing (feste Regeln) ----------
    // Wie Pearl spricht: Auswahl für die Einstellungen, ohne die Anweisungen an die KI
    priv.get("/api/sprechweisen", async () => ({ frage: BEISPIEL_FRAGE, maxEigene: MAX_EIGENE, sprechweisen: SPRECHWEISEN.map(({ anweisung: _a, ...s }) => s) }));
    // Neu bei Unnoise: was sich geändert hat. Gesehen wird beim Öffnen vermerkt.
    priv.get("/api/neuigkeiten", async (req) => {
      const p = (await als(pool, req.userId!).query("SELECT preferences FROM users WHERE id = $1", [req.userId])).rows[0]?.preferences ?? {};
      return { eintraege: NEUIGKEITEN, ungelesen: ungelesen(p.neuGesehen) };
    });
    priv.post("/api/neuigkeiten/gesehen", async (req) => {
      await als(pool, req.userId!).query("UPDATE users SET preferences = preferences || $2::jsonb WHERE id = $1", [req.userId, JSON.stringify({ neuGesehen: NEUIGKEITEN[0].id })]);
      return { ungelesen: 0 };
    });
    // Aktivität: was Pearl, du und deine Begleitung getan haben, als lesbare Sätze, nach Tagen
    priv.get("/api/aktivitaet", async (req) => {
      const rows = await asUser(pool, req.userId!, async (c) =>
        (await c.query("SELECT id, action_kind, detail, result, created_at FROM action_log WHERE created_at >= now() - interval '30 days' ORDER BY id DESC LIMIT 200")).rows,
      );
      return rows.map((a) => ({ id: Number(a.id), art: a.action_kind, ok: a.result === "ok" || a.result === "ausgefuehrt", at: a.created_at, ...aktivitaetText(a.action_kind, a.detail) }));
    });
    // Tägliche Runde: einmal am Tag zusammengestellt, Punkt für Punkt abarbeitbar
    priv.get("/api/tagesrunde", async (req) => holeRunde(pool, req.userId!));
    priv.post("/api/tagesrunde/punkt", async (req) => {
      const b = (req.body ?? {}) as { id?: unknown; status?: unknown };
      if (typeof b.id !== "string" || !["erledigt", "spaeter", "offen"].includes(b.status as string)) throw new HttpError(400, "Punkt oder Status fehlt.");
      const r = await markiere(pool, req.userId!, b.id, b.status as "erledigt" | "spaeter" | "offen");
      if (!r) throw new HttpError(404, "Diesen Punkt gibt es in der Runde von heute nicht.");
      return r;
    });
    // ---------- Richtung ----------
    // In eigenen Worten, wohin sich jemand entwickeln will. Ohne KI gespeichert und sichtbar; mit KI nutzt Pearl sie
    // als leisen Hintergrund (Gespräch, Großes Aufräumen, Tagesfrage). Kein Zieltracker, keine Zahlen.
    priv.get("/api/richtung", async (req) => {
      const { r, frueher, seit } = await asUser(pool, req.userId!, async (c) => {
        const r = await richtungAktuell(c);
        return { r, frueher: await richtungVerlauf(c), seit: r ? richtungSeitSaetze(await richtungSeitZahlen(c, r.seit)) : [] };
      });
      const ki = await kiFuer(req.userId!);
      const spaeter = (await als(pool, req.userId!).query("SELECT preferences->>'richtungSpaeter' AS s FROM users WHERE id = $1", [req.userId])).rows[0]?.s ?? null;
      return { richtung: r, frueher, seit, mitKi: ki !== "schlaeft", beispiele: RICHTUNG_BEISPIELE, spaeter };
    });
    priv.put("/api/richtung", async (req) => {
      const p = richtungPruefe(req.body);
      if ("fehler" in p) throw new HttpError(400, p.fehler);
      const r = await asUser(pool, req.userId!, (c) => richtungSetzen(c, req.userId!, p.text, p.merkmal));
      await logAction(req.userId!, null, r ? "richtung_gesetzt" : "richtung_entfernt", {}, "ok");
      return { richtung: r };
    });
    priv.delete("/api/richtung", async (req) => {
      await asUser(pool, req.userId!, (c) => richtungLoeschen(c));
      await logAction(req.userId!, null, "richtung_geloescht", {}, "ok");
      return { geloescht: true };
    });
    // Karte auf der Übersicht ruhig wegstellen: sie kommt frühestens nach 30 Tagen wieder
    priv.post("/api/richtung/spaeter", async (req) => {
      const { day } = berlin(new Date());
      await als(pool, req.userId!).query("UPDATE users SET preferences = preferences || jsonb_build_object('richtungSpaeter', $2::text) WHERE id = $1", [req.userId, day]);
      return { ok: true };
    });

    // ---------- „Gibt's was Neues?“ und Tagebuch ----------
    // Eine ruhige, freiwillige Frage am Tag. Mit KI geht die Antwort als Gespräch an Pearl (POST /api/chat mit tagesfrage),
    // ohne KI wird sie nur aufgeschrieben. Überspringen ist jederzeit ohne Folgen möglich.
    priv.get("/api/tagesfrage", async (req) => {
      const st = await asUser(pool, req.userId!, (c) => frageStand(c, req.userId!));
      const ki = await kiFuer(req.userId!);
      const wach = ki !== "schlaeft";
      // Kann Pearl die Antwort gerade lesen? Sonst wird ruhig nur aufgeschrieben, ohne Grenz-Satz im Gespräch.
      const mitKi = ki === "platzhalter" || (wach && ((await kannNoch(sys, req.userId!, "tagesfrage")) || (await kannNoch(sys, req.userId!, "gespraech"))));
      const kl = mitKi ? null : await kennenlernenStand(sys, req.userId!);
      const ohneKi = mitKi ? null : !wach || kl?.aktiv ? "pearl" : "limit";
      const richtung = !!(await asUser(pool, req.userId!, (c) => richtungAktuell(c)));
      return { ...st, mitKi, ohneKi, richtung, rhythmen: RHYTHMEN, zeiten: Object.fromEntries(Object.entries(ZEITEN).map(([k, z]) => [k, z.label])) };
    });
    priv.post("/api/tagesfrage", async (req, reply) => {
      const text = str(req.body, "text", { max: 4000 })!.trim();
      if (!text) throw new HttpError(400, "Der Eintrag ist leer.");
      const e = await asUser(pool, req.userId!, (c) => eintragen(c, req.userId!, text));
      reply.code(201);
      return e;
    });
    priv.post("/api/tagesfrage/ueberspringen", async (req) => {
      const { day } = berlin(new Date());
      await als(pool, req.userId!).query("UPDATE users SET preferences = preferences || jsonb_build_object('tagesfrageUebersprungen', $2::text) WHERE id = $1", [req.userId, day]);
      return { ok: true };
    });
    priv.put("/api/tagesfrage/einstellung", async (req) => {
      const aenderung = pruefeAenderung(req.body);
      const r = await als(pool, req.userId!).query(
        "UPDATE users SET preferences = jsonb_set(preferences, '{tagesfrage}', coalesce(preferences->'tagesfrage', '{}'::jsonb) || $2::jsonb) WHERE id = $1 RETURNING preferences",
        [req.userId, JSON.stringify(aenderung)]);
      return frageEinstellung(r.rows[0]?.preferences);
    });
    priv.get("/api/tagebuch", async (req) => ({ eintraege: await tagebuch(pool, req.userId!) }));
    priv.delete("/api/tagebuch/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const n = await asUser(pool, req.userId!, async (c) => (await c.query("DELETE FROM tagebuch WHERE id = $1", [id])).rowCount);
      if (!n) throw new HttpError(404, "Diesen Eintrag gibt es nicht (mehr).");
      return { geloescht: true };
    });
    // ---------- Großes Aufräumen ----------
    // Pearl schaut einmal über alles schon Gelesene, macht sich ein Bild, fragt nach und legt einen Plan vor.
    // Ein Durchlauf ist ein KI-Aufruf auf Kurzfassungen, nichts wird neu gelesen. Ohne KI: Plan aus festen Regeln.
    const KI_MODELL = () => ai.modell || process.env.BEDROCK_MODEL?.trim() || "eu.anthropic.claude-haiku-4-5";
    const aufraeumenWer = async (userId: string) => {
      const u = (await als(pool, userId).query("SELECT display_name, preferences FROM users WHERE id = $1", [userId])).rows[0];
      return { name: u?.display_name ?? null, sie: u?.preferences?.anrede === "sie" };
    };
    /** Kann der nächste Durchlauf die KI nutzen? Wenn nicht, warum (ruhig formuliert). */
    async function aufraeumenKi(userId: string): Promise<{ mitKi: boolean; grund: string | null; heute: { used: number; limit: number } }> {
      const heute = (await usageToday(sys, userId)).aufraeumen;
      if (!ai.aufraeumen || ai.name === "platzhalter") return { mitKi: false, grund: "Gerade ohne KI: ich ordne mit festen Regeln, was sich zählen lässt.", heute };
      if ((await kiFuer(userId)) === "schlaeft") return { mitKi: false, grund: "Im Free-Tarif ordne ich mit festen Regeln. Mit Pearl schaue ich mir auch die Zusammenhänge an.", heute };
      if (heute.used >= heute.limit) return { mitKi: false, grund: "Für heute habe ich genug aufgeräumt. Morgen schaue ich gern wieder mit ganzem Blick.", heute };
      return { mitKi: true, grund: null, heute };
    }
    /** Was die Person in früheren Plänen so lassen wollte (letzte 180 Tage) und der letzte Plan für den Fortschritt. */
    const aufraeumenVorher = async (c: pg.PoolClient) => {
      const soLassen = (await c.query(
        `SELECT DISTINCT s->>'titel' AS titel FROM aufraeumen a, jsonb_array_elements(a.schritte) s
          WHERE a.created_at > now() - interval '180 days' AND s->>'status' = 'nein' LIMIT 40`)).rows.map((r) => r.titel as string);
      const letzter = (await c.query("SELECT zahlen, schritte FROM aufraeumen ORDER BY created_at DESC LIMIT 1")).rows[0] ?? null;
      return { soLassen, letzter, richtung: await richtungAktuell(c) };
    };
    const ladeLauf = (c: pg.PoolClient, id: string) => c.query("SELECT * FROM aufraeumen WHERE id = $1 FOR UPDATE", [id]).then((r) => r.rows[0]);

    priv.get("/api/aufraeumen", async (req) => {
      const uid = req.userId!;
      const ki = await aufraeumenKi(uid);
      const wer = await aufraeumenWer(uid);
      return asUser(pool, uid, async (c) => {
        let r = (await c.query("SELECT * FROM aufraeumen ORDER BY created_at DESC LIMIT 1")).rows[0];
        if (r) {
          const schritte = await aufraeumenAktualisiere(c, r.schritte);
          if (JSON.stringify(schritte) !== JSON.stringify(r.schritte)) r = (await c.query("UPDATE aufraeumen SET schritte = $2 WHERE id = $1 RETURNING *", [r.id, JSON.stringify(schritte)])).rows[0];
        }
        const b = await aufraeumenSammle(c);
        const text = aufraeumenUebersicht(b, aufraeumenRegeln(b));
        const cent = ki.mitKi ? Math.max(0.1, Math.round(schaetzeMikroEur(aufraeumenSystem(wer).length, text.length, KI_MODELL()) / 1000) / 10) : 0;
        return { letzter: r ? alsLauf(r) : null, vorschau: { ...ki, cent, zahlen: aufraeumenZahlen(b) } };
      });
    });

    priv.post("/api/aufraeumen", async (req) => {
      const uid = req.userId!;
      // Von selbst (nach dem Ankommen): nur, wenn es noch nie gelaufen ist
      if ((req.body as { auto?: unknown } | null)?.auto === true) {
        const da = await asUser(pool, uid, async (c) => (await c.query("SELECT * FROM aufraeumen ORDER BY created_at DESC LIMIT 1")).rows[0]);
        if (da) return { lauf: alsLauf(da), grund: null };
      }
      const ki = await aufraeumenKi(uid);
      const wer = await aufraeumenWer(uid);
      const { b, vorher } = await asUser(pool, uid, async (c) => ({ b: await aufraeumenSammle(c), vorher: await aufraeumenVorher(c) }));
      const regel = aufraeumenRegeln(b, new Date(), vorher.soLassen);
      const z = aufraeumenZahlen(b);
      const seit = aufraeumenFortschritt(vorher.letzter, z);
      let ergebnis: ReturnType<typeof leseKi> = null;
      let kosten = 0;
      if (ki.mitKi && (await takeAi(sys, uid, "aufraeumen"))) {
        try {
          const a = await ai.aufraeumen!({ system: aufraeumenSystem(wer), text: aufraeumenUebersicht(b, regel, new Date(), [], { soLassen: vorher.soLassen, seit, richtung: vorher.richtung }), schema: AUFRAEUMEN_SCHEMA as unknown as Record<string, unknown> });
          if (a) { ergebnis = leseKi(a.raw, b); if (a.usage) kosten = kostenMikroEur(a.usage, a.modell); }
        } catch (err) {
          app.log.warn({ err: (err as Error).message }, "Aufräumen mit KI fehlgeschlagen, Plan aus Regeln");
        }
      }
      const schritte = aufraeumenPlan(regel, ergebnis?.schritte ?? []);
      const fragen: AufraeumenFrage[] = (ergebnis?.fragen ?? []).map((f, i) => ({ ...f, nr: i + 1, antwort: null }));
      const row = await asUser(pool, uid, async (c) => (await c.query(
        `INSERT INTO aufraeumen (user_id, mit_ki, bild, zusammenhaenge, fragen, schritte, zahlen, fortschritt, kosten_mikroeur) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
        [uid, !!ergebnis, ergebnis?.bild ?? bildOhneKi(z), JSON.stringify(ergebnis?.zusammenhaenge.length ? ergebnis.zusammenhaenge : zusammenhaengeOhneKi(b)),
          JSON.stringify(fragen), JSON.stringify(schritte), JSON.stringify(z), JSON.stringify(seit), kosten])).rows[0]);
      await logAction(uid, null, "aufraeumen", { title: `Aufgeräumt: ${schritte.length === 1 ? "ein Schritt" : `${schritte.length} Schritte`} im Plan`, mitKi: !!ergebnis, kostenMikroEur: kosten }, "ok");
      return { lauf: alsLauf(row), grund: ergebnis ? null : ki.mitKi ? "Mein genauer Blick hat gerade nicht geklappt. Das hier habe ich mit festen Regeln gefunden." : ki.grund };
    });

    priv.post("/api/aufraeumen/:id/schritt", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const b = (req.body ?? {}) as { nr?: unknown; entscheidung?: unknown; ohne?: unknown };
      const ent = b.entscheidung;
      if (!Number.isInteger(b.nr) || !["ja", "erledigt", "spaeter", "nein", "offen"].includes(ent as string)) throw new HttpError(400, "Schritt oder Entscheidung fehlt.");
      const ohne = new Set(Array.isArray(b.ohne) ? b.ohne.filter((x): x is string => typeof x === "string").slice(0, 50) : []);
      const out = await asUser(pool, req.userId!, async (c) => {
        const r = await ladeLauf(c, id);
        if (!r) throw new HttpError(404, "Dieses Aufräumen gibt es nicht (mehr).");
        const schritte = r.schritte as AufraeumenSchritt[];
        const s = schritte.find((x) => x.nr === b.nr);
        if (!s) throw new HttpError(404, "Diesen Schritt gibt es nicht.");
        let geaendert = 0;
        if (ent === "ja") {
          if (s.art !== "freigabe" || !s.aktion) throw new HttpError(400, "Hier gibt es nichts freizugeben.");
          if (s.status === "erledigt") throw new HttpError(409, "Das ist schon erledigt.");
          geaendert = await aufraeumenAusfuehren(c, s, ohne);
          s.status = "erledigt";
        } else s.status = ent as AufraeumenSchritt["status"];
        const neu = await aufraeumenAktualisiere(c, schritte);
        await c.query("UPDATE aufraeumen SET schritte = $2 WHERE id = $1", [id, JSON.stringify(neu)]);
        return { s, geaendert, neu };
      });
      if (ent === "ja") await logAction(req.userId!, null, "aufraeumen_freigabe", { title: out.s.titel, anzahl: out.geaendert, aktion: out.s.aktion?.typ }, "ok");
      return { schritte: out.neu, geaendert: out.geaendert };
    });

    priv.post("/api/aufraeumen/:id/frage", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const b = (req.body ?? {}) as { nr?: unknown; antwort?: unknown };
      const antwort = typeof b.antwort === "string" ? b.antwort.replace(/\s+/g, " ").trim().slice(0, 200) : b.antwort === null ? null : undefined;
      if (!Number.isInteger(b.nr) || antwort === undefined) throw new HttpError(400, "Frage oder Antwort fehlt.");
      return asUser(pool, req.userId!, async (c) => {
        const r = await ladeLauf(c, id);
        if (!r) throw new HttpError(404, "Dieses Aufräumen gibt es nicht (mehr).");
        const fragen = (r.fragen as AufraeumenFrage[]).map((f) => (f.nr === b.nr ? { ...f, antwort: antwort || null } : f));
        await c.query("UPDATE aufraeumen SET fragen = $2 WHERE id = $1", [id, JSON.stringify(fragen)]);
        return { fragen };
      });
    });

    // Mit den Antworten auf die Rückfragen den Plan nachschärfen: ein weiterer KI-Aufruf, die festen Schritte bleiben, wie sie sind
    priv.post("/api/aufraeumen/:id/anpassen", async (req) => {
      const uid = req.userId!;
      const id = uuidParam((req.params as { id: string }).id);
      const lauf = await asUser(pool, uid, async (c) => (await c.query("SELECT * FROM aufraeumen WHERE id = $1", [id])).rows[0]);
      if (!lauf) throw new HttpError(404, "Dieses Aufräumen gibt es nicht (mehr).");
      const antworten = (lauf.fragen as AufraeumenFrage[]).filter((f) => f.antwort).map((f) => ({ frage: f.frage, antwort: f.antwort! }));
      if (!antworten.length) throw new HttpError(400, "Beantworte erst eine der Fragen.");
      const ki = await aufraeumenKi(uid);
      if (!ki.mitKi) throw new HttpError(429, ki.grund ?? "Gerade geht das nicht.");
      if (!(await takeAi(sys, uid, "aufraeumen"))) throw await kiGrenze(uid, "aufraeumen", "Für heute habe ich genug aufgeräumt. Morgen gern wieder.");
      const wer = await aufraeumenWer(uid);
      const { b, vorher } = await asUser(pool, uid, async (c) => ({ b: await aufraeumenSammle(c), vorher: await aufraeumenVorher(c) }));
      const alt = lauf.schritte as AufraeumenSchritt[];
      const regel = alt.filter((s) => s.quelle === "regel");
      let ergebnis: ReturnType<typeof leseKi> = null, kosten = 0;
      try {
        const a = await ai.aufraeumen!({ system: aufraeumenSystem(wer), text: aufraeumenUebersicht(b, regel, new Date(), antworten, { soLassen: vorher.soLassen, seit: lauf.fortschritt, richtung: vorher.richtung }), schema: AUFRAEUMEN_SCHEMA as unknown as Record<string, unknown> });
        if (a) { ergebnis = leseKi(a.raw, b); if (a.usage) kosten = kostenMikroEur(a.usage, a.modell); }
      } catch (err) {
        app.log.warn({ err: (err as Error).message }, "Aufräumen anpassen fehlgeschlagen");
      }
      if (!ergebnis) throw new HttpError(502, "Das Anpassen hat gerade nicht geklappt. Dein Plan bleibt, wie er ist.");
      // Pearls neue Schritte ersetzen ihre alten; was schon erledigt war, bleibt im Plan stehen
      const fertig = alt.filter((s) => s.quelle === "pearl" && s.status !== "offen");
      const schritte = aufraeumenPlan(regel, [...fertig, ...ergebnis.schritte.filter((n) => !fertig.some((f) => f.titel === n.titel))]);
      const row = await asUser(pool, uid, async (c) => (await c.query(
        `UPDATE aufraeumen SET bild = $2, zusammenhaenge = CASE WHEN jsonb_array_length($3::jsonb) > 0 THEN $3::jsonb ELSE zusammenhaenge END, schritte = $4,
                angepasst_am = now(), mit_ki = true, kosten_mikroeur = kosten_mikroeur + $5 WHERE id = $1 RETURNING *`,
        [id, ergebnis!.bild, JSON.stringify(ergebnis!.zusammenhaenge), JSON.stringify(schritte), kosten])).rows[0]);
      await logAction(uid, null, "aufraeumen_angepasst", { title: "Aufräum-Plan mit deinen Antworten angepasst", kostenMikroEur: kosten }, "ok");
      return { lauf: alsLauf(row) };
    });

    priv.get("/api/briefing", async (req) => {
      const ki = await kiFuer(req.userId!);
      const frei = ki === "schlaeft" ? await freieBriefe(sys, req.userId!) : null;
      const me = await als(pool, req.userId!).query("SELECT display_name, preferences, created_at > now() - interval '7 days' AS neu FROM users WHERE id = $1", [req.userId]);
      const d = await asUser(pool, req.userId!, async (c) => ({
        open: (await c.query(
          `SELECT o.*, a.name AS life_area_name,
                  (SELECT helper_name FROM care_claims cc WHERE cc.obligation_id = o.id ORDER BY cc.created_at DESC LIMIT 1) AS kuemmert,
                  (SELECT note FROM care_claims cc WHERE cc.obligation_id = o.id ORDER BY cc.created_at DESC LIMIT 1) AS kuemmert_notiz,
                  (SELECT dd.source FROM documents dd WHERE dd.id = o.source_document_id) AS source_kind,
                  (SELECT dd.received_at FROM documents dd WHERE dd.id = o.source_document_id) AS quelle_am,
                  (SELECT dd.summary FROM documents dd WHERE dd.id = o.source_document_id) AS worum,
                  COALESCE((SELECT x.name FROM actors x WHERE x.id = o.counterparty),
                           (SELECT x.name FROM documents dd JOIN actors x ON x.id = dd.sender_id WHERE dd.id = o.source_document_id)) AS gegenueber
             FROM obligations o LEFT JOIN life_areas a ON a.id = o.life_area_id
           WHERE o.status = 'offen' ORDER BY o.due_at NULLS LAST`,
        )).rows,
        doneToday: Number((await c.query("SELECT count(*) FROM obligations WHERE status = 'erledigt' AND done_at >= date_trunc('day', now())")).rows[0].count),
        dokumente: Number((await c.query("SELECT count(*) FROM documents")).rows[0].count),
        wartend: Number((await c.query("SELECT count(*) FROM documents WHERE status = 'wartet_auf_ki'")).rows[0].count),
        proposals: (await c.query("SELECT * FROM proposals WHERE status IN ('offen', 'geaendert') ORDER BY created_at")).rows,
        week: (await c.query(
          `SELECT count(*) FILTER (WHERE status = 'erledigt')::int AS erledigt,
                  count(*) FILTER (WHERE status = 'erledigt' AND due_at IS NOT NULL AND done_at <= due_at + interval '1 day')::int AS gehalten
             FROM obligations WHERE done_at >= now() - interval '7 days'`,
        )).rows[0],
        post: (await c.query(
          `SELECT count(*) FILTER (WHERE category IS DISTINCT FROM 'newsletter')::int AS post,
                  count(*) FILTER (WHERE category = 'newsletter')::int AS news
             FROM documents WHERE created_at >= now() - interval '7 days'`,
        )).rows[0],
        news24: Number((await c.query("SELECT count(*) FROM documents WHERE category = 'newsletter' AND created_at >= now() - interval '24 hours'")).rows[0].count),
        // Was Lotse selbst getan hat (nicht, was du selbst angeklickt hast)
        log: (await c.query(
          `SELECT action_kind, detail, created_at FROM action_log
            WHERE created_at >= now() - interval '24 hours' AND (result = 'ok' OR action_kind = 'freigabe_ja')
              AND action_kind IN ('dokument_eingegangen', 'freigabe_ja', 'kennenlernen_aufgabe')
            ORDER BY created_at DESC LIMIT 6`,
        )).rows,
        auto: (await c.query(
          `SELECT title, created_at FROM obligations WHERE source_excerpt IS NOT NULL AND created_at >= now() - interval '24 hours'
              AND id NOT IN (SELECT obligation_id FROM ziel_schritte WHERE obligation_id IS NOT NULL) ORDER BY created_at DESC LIMIT 3`,
        )).rows,
        areas: (await c.query(
          `SELECT a.name,
                  (SELECT count(*)::int FROM obligations o WHERE o.life_area_id = a.id AND o.status = 'offen') AS open,
                  (SELECT count(*)::int FROM actors x WHERE x.life_area_id = a.id) AS kontakte,
                  (SELECT o.title FROM obligations o WHERE o.life_area_id = a.id AND o.status = 'offen' ORDER BY o.due_at NULLS LAST LIMIT 1) AS naechstes
             FROM life_areas a WHERE a.state <> 'ausgeblendet' ORDER BY a.created_at LIMIT 12`,
        )).rows,
      }));
      // Mehrere Schreiben zur selben Sache (Rechnung, Erinnerung, Mahnung) zählen als ein Vorgang: das neueste gilt
      const bund = ueberholt(d.open as OAufgabe[]);
      const items = d.open.filter((o) => !bund.weg.has(o.id)).map((o) => ({ ...mapObligation(o), gegenueber: o.gegenueber ?? null, zusammen: bund.zusammen.get(o.id) ?? 1,
        // Worum es geht, in einem Satz aus dem Schreiben (wie in der Runde), und wann es kam
        worum: o.worum ? (o.worum.length > 220 ? `${o.worum.slice(0, 219).trimEnd()}…` : o.worum) : null,
        quelleAm: o.quelle_am ? new Date(o.quelle_am).toISOString() : null }));
      const red = items.filter((i) => i.urgency === "rot");
      const yellow = items.filter((i) => i.urgency === "gelb");
      const pending = d.proposals.length;
      let headline: string;
      if (red.length === 0 && yellow.length === 0) {
        headline = pending ? `Ein ruhiger Tag. ${pending === 1 ? "Eine Sache braucht" : `${pending} Sachen brauchen`} nur dein Ja.`
          : d.doneToday > 0 ? "Für heute hast du alles geschafft."
          // Noch ungelesene Post: nicht „alles im Griff“ versprechen, was Pearl noch gar nicht kennt
          : d.wartend > 0 ? `Bis jetzt nichts Dringendes. ${d.wartend === 1 ? "Ein Brief ist" : `${d.wartend} Briefe sind`} noch ungelesen.`
          : "Heute ist alles im Griff. Genieß den Tag.";
      } else if (red.length === 1) headline = "Heute ist eine Sache wichtig.";
      else if (red.length > 1) headline = `Heute sind ${red.length} Sachen wichtig.`;
      else headline = `Diese Woche ${yellow.length === 1 ? "steht eine Sache" : `stehen ${yellow.length} Sachen`} an.`;
      const nextGreen = items.find((i) => i.urgency === "gruen" && i.dueAt);

      const erledigt: { text: string; at: string; area?: string | null }[] = [];
      for (const l of d.log) {
        const t = l.detail?.title ?? "";
        if (l.action_kind === "dokument_eingegangen") erledigt.push({ text: `„${t}“ empfangen und abgelegt`, at: l.created_at });
        if (l.action_kind === "freigabe_ja") erledigt.push({ text: `${t}: erledigt nach deinem Ja`, at: l.created_at });
      }
      for (const a of d.auto) erledigt.push({ text: `„${a.title}“ für dich notiert`, at: a.created_at });
      if (d.news24) erledigt.push({ text: `${d.news24} Newsletter und Werbung aussortiert`, at: new Date().toISOString() });
      erledigt.sort((a, b) => +new Date(b.at) - +new Date(a.at));

      const p = d.proposals[0];
      return {
        name: me.rows[0].display_name,
        headline,
        ampel: red.length ? "rot" : yellow.length ? "gelb" : "gruen",
        next: red[0] ?? yellow[0] ?? null,
        later: nextGreen ?? null,
        counts: { rot: red.length, gelb: yellow.length, offen: items.length, erledigtHeute: d.doneToday, freigaben: pending, dokumente: d.dokumente },
        // Die drei Kacheln: braucht dich heute, diese Woche, und was ruhig läuft
        zahlen: { heute: red.length + pending, woche: yellow.length, imGriff: items.length - red.length - yellow.length + d.week.erledigt },
        erledigt: erledigt.slice(0, 5),
        woche: { erledigt: d.week.erledigt, fristenGehalten: d.week.gehalten, post: d.post.post, aussortiert: d.post.news },
        freigabe: p ? { id: p.id, title: p.title, reason: p.reason, actionKind: p.action_kind } : null,
        // Für den breiten Überblick (iPad, Feierabend)
        naechste: items.filter((i) => i.dueAt).slice(0, 6),
        naechsteFrist: items.find((i) => i.dueAt && (i.kind === "frist" || i.kind === "zahlung" || i.kind === "kuendigung")) ?? null,
        bereiche: d.areas.map((a) => ({ name: a.name, offen: a.open, kontakte: a.kontakte, naechstes: a.naechstes })),
        ruhemodus: me.rows[0].preferences?.ruhemodus === true,
        // In der ersten Woche gibt es noch keinen Wochenrückblick
        neu: me.rows[0].neu === true,
        ki,
        // Free: zeigen, was Pearl getan hätte. Gezählt wird ohne KI, nur was wirklich wartet.
        pearlHaette: ki === "schlaeft" ? { briefe: d.wartend, frei } : null,
        ungelesen: d.wartend,
      };
    });

    // Was Lotse über dich weiß, als kurze Zahlen (Kopf im Gespräch)
    priv.get("/api/wissen", async (req) => asUser(pool, req.userId!, async (c) => (await c.query(
      `SELECT (SELECT count(*)::int FROM documents WHERE category IS DISTINCT FROM 'newsletter') AS dokumente,
              (SELECT count(*)::int FROM obligations) AS fristen,
              (SELECT count(*)::int FROM actors) AS kontakte,
              (SELECT count(*)::int FROM life_areas WHERE state <> 'ausgeblendet') AS bereiche`,
    )).rows[0]));

    // Wie frei darf Lotse sein? Stufe ändern, ohne das Intro neu zu machen
    priv.patch("/api/autonomie", async (req) => {
      const tier = (req.body as { tier?: unknown } | null)?.tier;
      if (typeof tier !== "string" || !(TIERS as readonly string[]).includes(tier)) throw new HttpError(400, "Unbekannte Stufe.");
      await als(pool, req.userId!).query("UPDATE users SET autonomy_tier = $2 WHERE id = $1", [req.userId, tier]);
      await logAction(req.userId!, null, "autonomie", { title: `Freiheit: ${tier}` }, "ok");
      return { tier };
    });

    // Wochenrückblick: was in den letzten 7 Tagen passiert ist und was nächste Woche kommt
    priv.get("/api/rueckblick", async (req) => {
      const d = await asUser(pool, req.userId!, async (c) => ({
        erledigt: (await c.query(
          `SELECT o.title, a.name AS area FROM obligations o LEFT JOIN life_areas a ON a.id = o.life_area_id
            WHERE o.status = 'erledigt' AND o.done_at >= now() - interval '7 days' ORDER BY o.done_at DESC`,
        )).rows,
        gehalten: Number((await c.query(
          "SELECT count(*) FROM obligations WHERE status = 'erledigt' AND due_at IS NOT NULL AND done_at >= now() - interval '7 days' AND done_at <= due_at + interval '1 day'",
        )).rows[0].count),
        post: (await c.query(
          `SELECT count(*) FILTER (WHERE category IS DISTINCT FROM 'newsletter')::int AS post, count(*) FILTER (WHERE category = 'newsletter')::int AS news
             FROM documents WHERE created_at >= now() - interval '7 days'`,
        )).rows[0],
        kontakte: Number((await c.query("SELECT count(*) FROM actors WHERE created_at >= now() - interval '7 days'")).rows[0].count),
        wissen: Number((await c.query("SELECT count(*) FROM profile_answers WHERE answer IS NOT NULL AND created_at >= now() - interval '7 days'")).rows[0].count),
        kommt: (await c.query(
          `SELECT o.title, o.due_at, a.name AS area FROM obligations o LEFT JOIN life_areas a ON a.id = o.life_area_id
            WHERE o.status = 'offen' AND o.due_at >= date_trunc('day', now()) AND o.due_at < now() + interval '8 days' ORDER BY o.due_at LIMIT 5`,
        )).rows,
      }));
      const areaCount = new Map<string, number>();
      for (const e of d.erledigt) if (e.area) areaCount.set(e.area, (areaCount.get(e.area) ?? 0) + 1);
      const topArea = [...areaCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      return {
        erledigt: d.erledigt.length,
        beispiele: d.erledigt.slice(0, 4).map((e) => e.title),
        topBereich: topArea,
        fristenGehalten: d.gehalten,
        post: d.post.post,
        aussortiert: d.post.news,
        neueKontakte: d.kontakte,
        neuesWissen: d.wissen,
        naechsteWoche: d.kommt.map((k) => ({ title: k.title, dueAt: new Date(k.due_at).toISOString(), area: k.area })),
      };
    });

    // Kleine Vorlieben (z. B. Töne an/aus)
    priv.patch("/api/vorlieben", async (req) => {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const patch: Record<string, boolean | string | string[]> = {};
      for (const k of ["toene", "haptik", "grossText", "vorlesen", "ruhig", "hinweise"]) if (typeof b[k] === "boolean") patch[k] = b[k] as boolean;
      // Einrichtung: welche Schritte schon angeboten wurden und bis wann die Erinnerung ruht
      if (Array.isArray(b.einrichtungGesehen)) patch.einrichtungGesehen = [...new Set(b.einrichtungGesehen.filter((x): x is string => typeof x === "string" && (EINRICHTUNG as readonly string[]).includes(x)))];
      if (typeof b.einrichtungLeiseBis === "string") {
        const d = new Date(b.einrichtungLeiseBis);
        if (isNaN(d.getTime())) throw new HttpError(400, "Ungültiges Datum.");
        patch.einrichtungLeiseBis = d.toISOString();
      }
      // Aussehen (Looks aus public/looks.js)
      if (b.look !== undefined) {
        if (typeof b.look !== "string" || !["still", "papier", "unnoise", "kontrast", "aurora", "magazin"].includes(b.look)) throw new HttpError(400, "Diesen Look gibt es nicht.");
        patch.look = b.look;
      }
      if (b.netz !== undefined) {
        if (typeof b.netz !== "string" || !["fluss", "wolke", "auto", "2d", "3d"].includes(b.netz)) throw new HttpError(400, "Das Netz gibt es nur als Linien, Cloud, flach oder in 3D.");
        patch.netz = b.netz;
      }
      if (b.sprache !== undefined) {
        if (!findeSprache(b.sprache)) throw new HttpError(400, "Diese Sprache kenne ich noch nicht.");
        patch.sprache = b.sprache as string;
      }
      if (b.sprechweise !== undefined) {
        if (!istSprechweise(b.sprechweise)) throw new HttpError(400, "Diese Sprechweise gibt es nicht.");
        patch.sprechweise = b.sprechweise;
      }
      if (b.sprechweiseText !== undefined) {
        const t = b.sprechweiseText === "" ? "" : eigeneBeschreibung(b.sprechweiseText);
        if (t === null) throw new HttpError(400, `Beschreib es in 3 bis ${MAX_EIGENE} Zeichen.`);
        patch.sprechweiseText = t;
      }
      if (b.erinnern !== undefined) {
        if (b.erinnern !== "bedeutung" && b.erinnern !== "neueste") throw new HttpError(400, "Erinnern geht nach Bedeutung oder nach Reihenfolge.");
        patch.erinnern = b.erinnern;
      }
      if (typeof b.vorschau === "boolean") {
        const admin = (await sys.query("SELECT is_admin FROM users WHERE id = $1", [req.userId])).rows[0]?.is_admin;
        if (!admin) throw new HttpError(403, "Die Vorschau gibt es nur für den Betreiber.");
        patch.vorschau = b.vorschau;
      }
      if (!Object.keys(patch).length) throw new HttpError(400, "Nichts zu ändern.");
      await als(pool, req.userId!).query("UPDATE users SET preferences = preferences || $2::jsonb WHERE id = $1", [req.userId, JSON.stringify(patch)]);
      return patch;
    });

    priv.patch("/api/ruhe", async (req) => {
      const an = (req.body as { an?: unknown } | null)?.an;
      if (typeof an !== "boolean") throw new HttpError(400, "Feld an fehlt");
      await als(pool, req.userId!).query("UPDATE users SET preferences = preferences || jsonb_build_object('ruhemodus', $2::boolean) WHERE id = $1", [req.userId, an]);
      return { ruhemodus: an };
    });

    // ---------- Eingang: Dokumente ----------
    priv.post("/api/documents", async (req, reply) => {
      const file = await req.file();
      if (!file) throw new HttpError(400, "Keine Datei erhalten.");
      if (!ALLOWED_MIME.has(file.mimetype)) throw new HttpError(415, "Bitte ein Foto oder ein PDF hochladen.");
      const data = await file.toBuffer();
      if (file.file.truncated) throw new HttpError(413, "Die Datei ist größer als 20 MB.");
      const id = crypto.randomUUID();
      const userDir = path.join(opts.filesDir, req.userId!);
      fs.mkdirSync(userDir, { recursive: true, mode: 0o700 });
      const storageKey = `${req.userId}/${id}`;
      fs.writeFileSync(path.join(opts.filesDir, storageKey), encryptFile(data, req.userId!), { mode: 0o600 });
      const title = (file.filename || "Dokument").replace(/\.[a-z0-9]+$/i, "").slice(0, 200);
      const row = await asUser(pool, req.userId!, async (c) =>
        (await c.query(
          `INSERT INTO documents (id, user_id, source, title, storage_key, status, mime_type, size_bytes, original_name)
           VALUES ($1, $2, $3, $4, $5, 'wartet_auf_ki', $6, $7, $8) RETURNING id, title, status, received_at`,
          [id, req.userId, file.mimetype === "application/pdf" ? "pdf" : "foto", title, storageKey, file.mimetype, data.length, file.filename?.slice(0, 255) ?? null],
        )).rows[0],
      );
      await logAction(req.userId!, null, "dokument_eingegangen", { id, title }, "ok");
      void app.leser.kick();
      return reply.status(201).send({ id: row.id, title: row.title, status: row.status, receivedAt: row.received_at });
    });

    // Standard: alles außer Newsletter. ?kategorie=newsletter zeigt nur die aussortierten.
    // Suche über alles: Briefe (auch im Text), Verträge, Aufgaben und Fristen
    priv.get("/api/suche", async (req) => {
      const q = str(req.query, "q", { optional: true, max: 200 }) ?? "";
      const ws = begriffe(q);
      if (!ws.length) return { q, treffer: [] };
      const pats = ws.map(muster);
      const r = await asUser(pool, req.userId!, async (c) => ({
        docs: (await c.query(
          `SELECT d.id, d.title, d.summary, d.text_content, d.original_name, d.sender_address, d.received_at, d.category, d.mime_type, a.name AS area, s.name AS sender_name
             FROM documents d LEFT JOIN life_areas a ON a.id = d.life_area_id LEFT JOIN actors s ON s.id = d.sender_id
            WHERE concat_ws(' ', d.title, d.summary, d.text_content, d.original_name, d.sender_address, a.name, s.name) ILIKE ALL($1::text[])
            ORDER BY d.received_at DESC LIMIT 60`, [pats])).rows,
        vertraege: (await c.query(
          `SELECT k.id, k.name, k.provider, k.category, k.customer_number, k.note, k.status, k.amount_cents, k.billing
             FROM contracts k
            WHERE concat_ws(' ', k.name, k.provider, k.category, k.customer_number, k.contact_email, k.note) ILIKE ALL($1::text[])
            LIMIT 30`, [pats])).rows,
        aufgaben: (await c.query(
          `SELECT o.id, o.title, o.kind, o.status, o.due_at, o.amount_cents, o.source_excerpt, o.source_document_id, a.name AS area
             FROM obligations o LEFT JOIN life_areas a ON a.id = o.life_area_id
            WHERE concat_ws(' ', o.title, o.source_excerpt, a.name) ILIKE ALL($1::text[])
            ORDER BY o.status = 'offen' DESC, o.due_at NULLS LAST LIMIT 30`, [pats])).rows,
      }));
      const treffer = [
        ...r.docs.map((d) => {
          const von = d.sender_name ?? d.original_name ?? d.sender_address ?? null;
          return {
            typ: "dokument" as const, id: d.id, titel: d.title || von || "Dokument", von, bereich: d.area,
            datum: new Date(d.received_at).toISOString().slice(0, 10), aussortiert: d.category === "newsletter",
            art: d.mime_type === "message/rfc822" ? "Mail" : d.mime_type === "application/pdf" ? "PDF" : "Brief",
            ausschnitt: ausschnitt(d.summary, ws) ?? ausschnitt(d.text_content, ws),
            punkte: punkte({ titel: d.title, rest: [d.summary, von, d.area, d.text_content] }, ws) - (d.category === "newsletter" ? 3 : 0),
          };
        }),
        ...r.vertraege.map((k) => ({
          typ: "vertrag" as const, id: k.id, titel: k.name, von: k.provider, status: k.status,
          betragCents: k.amount_cents === null ? null : Number(k.amount_cents), takt: k.billing,
          ausschnitt: ausschnitt(k.note, ws) ?? (k.customer_number && ws.some((w) => String(k.customer_number).toLowerCase().includes(w)) ? `Kundennummer ${k.customer_number}` : null),
          punkte: punkte({ titel: `${k.name} ${k.provider ?? ""}`, rest: [k.category, k.note, k.customer_number] }, ws) + 2,
        })),
        ...r.aufgaben.map((o) => ({
          typ: "aufgabe" as const, id: o.id, titel: o.title, art: o.kind, status: o.status, bereich: o.area,
          datum: o.due_at ? isoDay(new Date(o.due_at)) : null, dokument: o.source_document_id,
          betragCents: o.amount_cents === null ? null : Number(o.amount_cents),
          ausschnitt: ausschnitt(o.source_excerpt, ws),
          punkte: punkte({ titel: o.title, rest: [o.source_excerpt, o.area] }, ws) + (o.status === "offen" ? 2 : 0),
        })),
      ].sort((a, b) => b.punkte - a.punkte).slice(0, 50).map(({ punkte: _p, ...t }) => t);
      // Nach Bedeutung: passende Dokumente, in denen das Wort selbst nicht steht. Kommen nach den genauen Treffern.
      if (opts.einbetter && q.trim().length >= 3) {
        const schon = new Set(r.docs.map((d) => d.id as string));
        const aehnlich = await asUser(pool, req.userId!, (c) => aehnlicheDokumente(c, opts.einbetter!, q, 6)).catch((err) => { req.log.warn(`Suche nach Bedeutung: ${(err as Error).message}`); return []; });
        for (const d of aehnlich) {
          if (schon.has(d.id)) continue;
          treffer.push({ typ: "dokument" as const, id: d.id, titel: d.title || d.original_name || "Dokument", von: null, bereich: null,
            datum: new Date(d.received_at).toISOString().slice(0, 10), aussortiert: false,
            art: d.mime_type === "message/rfc822" ? "Mail" : d.mime_type === "application/pdf" ? "PDF" : "Brief",
            ausschnitt: d.summary ? d.summary.slice(0, 160) : null, aehnlich: true } as (typeof treffer)[number]);
        }
      }
      return { q, treffer };
    });

    priv.get("/api/documents", async (req) => {
      const news = (req.query as Record<string, string>).kategorie === "newsletter";
      const rows = await asUser(pool, req.userId!, async (c) =>
        (await c.query(
          `SELECT d.id, d.title, d.status, d.source, d.summary, d.urgency, d.mime_type, d.size_bytes, d.received_at, d.category, d.sender_address, d.unsubscribe_url, d.original_name, d.read_error,
                  a.name AS area, s.name AS sender_name,
                  (SELECT count(*)::int FROM obligations o WHERE o.source_document_id = d.id AND o.status = 'offen') AS open_tasks,
                  (SELECT count(*)::int FROM obligations o WHERE o.source_document_id = d.id AND o.status = 'erledigt') AS done_tasks
             FROM documents d LEFT JOIN life_areas a ON a.id = d.life_area_id LEFT JOIN actors s ON s.id = d.sender_id
            WHERE ${news ? "d.category = 'newsletter'" : "d.category IS DISTINCT FROM 'newsletter'"}
            ORDER BY d.received_at DESC LIMIT 200`,
        )).rows,
      );
      return rows.map((d) => ({
        id: d.id, title: d.title, status: d.status, source: d.source, summary: d.summary, urgency: d.urgency,
        mimeType: d.mime_type, sizeBytes: d.size_bytes === null ? null : Number(d.size_bytes), receivedAt: d.received_at,
        category: d.category, from: d.sender_name ?? d.original_name, senderAddress: d.sender_address, unsubscribeUrl: d.unsubscribe_url,
        area: d.area,
        readError: d.status === "fehler" ? d.read_error ?? "Das konnte ich nicht lesen." : null,
        // Wo steht der Brief? braucht_dich: offene Aufgabe daraus; erledigt: alles daraus erledigt; ungelesen: wartet aufs Lesen; abgelegt: gelesen, nichts zu tun
        zustand: d.category === "newsletter" ? "aussortiert" : d.open_tasks > 0 ? "braucht_dich" : d.done_tasks > 0 ? "erledigt"
          : d.status === "verarbeitet" ? "abgelegt" : d.status === "fehler" ? "nicht_lesbar" : "ungelesen",
      }));
    });

    // Ehrlicher Stand des Eingangs: wie viel da ist, wie viel gelesen ist und wann der Rest drankommt
    priv.get("/api/documents/stand", async (req) => {
      const uid = req.userId!;
      const z = await asUser(pool, uid, async (c) => (await c.query(
        `SELECT count(*) FILTER (WHERE category IS DISTINCT FROM 'newsletter')::int AS gesamt,
                count(*) FILTER (WHERE category IS DISTINCT FROM 'newsletter' AND source = 'mail')::int AS mails,
                count(*) FILTER (WHERE category = 'newsletter')::int AS aussortiert,
                count(*) FILTER (WHERE category IS DISTINCT FROM 'newsletter' AND status = 'verarbeitet')::int AS gelesen,
                count(*) FILTER (WHERE category IS DISTINCT FROM 'newsletter' AND status = 'fehler')::int AS fehler,
                count(*) FILTER (WHERE category IS DISTINCT FROM 'newsletter' AND status NOT IN ('verarbeitet', 'fehler'))::int AS wartet,
                count(*) FILTER (WHERE category IS DISTINCT FROM 'newsletter' AND EXISTS (SELECT 1 FROM obligations o WHERE o.source_document_id = documents.id AND o.status = 'offen'))::int AS braucht,
                (SELECT count(*)::int FROM mail_accounts) AS postfaecher,
                (SELECT max(last_sync_at) FROM mail_accounts) AS abgeholt_am,
                (SELECT min(created_at) FROM mail_accounts) AS verbunden_am
           FROM documents`)).rows[0]);
      const [wach, heute, pl] = await Promise.all([pearlWach(sys, uid), usageToday(sys, uid), probeLesen(sys, uid)]);
      const probeVoll = pl.voll;
      const frei = wach ? null : await freieBriefe(sys, uid);
      const heuteRest = wach ? Math.max(0, heute.lesen.limit - heute.lesen.used) : Math.max(0, frei?.rest ?? 0);
      return {
        ...z, verbunden_am: undefined, abgeholt_am: undefined, verbundenAm: z.verbunden_am, abgeholtAm: z.abgeholt_am, ersterAbrufTage: 30, angezeigt: 200,
        wach, heuteRest, tagesLimit: heute.lesen.limit, probeVoll, probeGrenze: pl.grenze, kennenlernen: pl.kennenlernen,
      };
    });

    // Ankommen: was Pearl beim ersten Kennenlernen schon gelesen und erkannt hat, für den Wartebildschirm
    // Ende des Kennenlernens: was Pearl über dein Leben herausgefunden hat, jede Aussage mit Belegen. Ohne KI-Aufruf.
    priv.get("/api/enthuellung", async (req) => asUser(pool, req.userId!, async (c) => ({
      erkenntnisse: await erkenntnisse(c),
      // Die Bereiche, die Pearl aus deinem Leben gebildet hat, die mit dem meisten zuerst (Gesundheit nennt sie hier nicht)
      bereiche: (await c.query(
        `SELECT a.name FROM life_areas a WHERE a.state IN ('aktiv','vorgeschlagen') AND a.name !~* '(gesundheit|arzt|ärzt|praxis|klinik|therapie|sonstiges)'
          ORDER BY (SELECT count(*) FROM documents d WHERE d.life_area_id = a.id AND d.category IS DISTINCT FROM 'newsletter') DESC, a.created_at LIMIT 12`)).rows.map((r) => r.name as string),
      vorbereitet: await vorbereitet(c, (kind) => ({ zahlung: "Überweisungsdaten liegen bereit", antwort: "Antwort ist vorgeschrieben", kuendigung: "Kündigung ist vorgeschrieben", termin: "Kalendereintrag liegt bereit", frist: "Bitte um mehr Zeit ist vorgeschrieben" } as Record<string, string>)[kind] ?? null),
    })));

    // Ankommen als Gespräch: Was Pearl und du beim Ankommen gesagt habt, wird der Anfang deines Chats.
    // Genau einmal je Konto (preferences.ankommenVerlauf), knapp begrenzt; es sind ohnehin nur deine eigenen Nachrichten.
    priv.post("/api/ankommen/verlauf", async (req) => {
      const roh = (req.body as { nachrichten?: unknown })?.nachrichten;
      const liste = (Array.isArray(roh) ? roh : []).slice(0, 40)
        .map((n) => n && typeof n === "object" ? n as { rolle?: unknown; text?: unknown } : {})
        .filter((n) => (n.rolle === "pearl" || n.rolle === "ich") && typeof n.text === "string" && n.text.trim())
        .map((n) => ({ role: n.rolle === "pearl" ? "assistant" : "user", content: (n.text as string).trim().slice(0, 1500) }));
      const ok = await asUser(pool, req.userId!, async (c) => {
        const schon = (await c.query("SELECT preferences->>'ankommenVerlauf' AS v FROM users WHERE id = $1 FOR UPDATE", [req.userId])).rows[0]?.v;
        if (schon) return false;
        for (const m of liste) await c.query("INSERT INTO chat_messages (user_id, role, content) VALUES ($1, $2, $3)", [req.userId, m.role, m.content]);
        await c.query("UPDATE users SET preferences = preferences || jsonb_build_object('ankommenVerlauf', now()::text) WHERE id = $1", [req.userId]);
        return true;
      });
      return { ok, gespeichert: ok ? liste.length : 0 };
    });

    // Kennenlernen ohne Chaos: Was aus älterer Post vielleicht noch offen ist, fragt Pearl einmal gebündelt.
    // Die wichtigsten drei (Geld und Fristen zuerst, dann das Neueste), dazu wie viele es insgesamt sind.
    priv.get("/api/ankommen/vielleicht-offen", async (req) => asUser(pool, req.userId!, async (c) => {
      const rows = (await c.query(
        `SELECT o.id, o.kind, o.title, o.amount_cents, coalesce(o.source_excerpt, d.summary) AS worum, s.name AS gegenueber,
                o.source_document_id, d.source AS quelle, d.received_at
           FROM obligations o LEFT JOIN documents d ON d.id = o.source_document_id LEFT JOIN actors s ON s.id = o.counterparty
          WHERE o.status = 'vorgemerkt'
            AND NOT EXISTS (SELECT 1 FROM life_areas la WHERE la.id = o.life_area_id AND la.name ~* '(gesundheit|arzt|ärzt|praxis|klinik|therapie)')
          ORDER BY (o.kind IN ('zahlung','frist','antwort')) DESC, d.received_at DESC NULLS LAST LIMIT 3`)).rows;
      const gesamt = (await c.query("SELECT count(*)::int AS n FROM obligations WHERE status = 'vorgemerkt'")).rows[0].n;
      return { gesamt, liste: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, amountCents: r.amount_cents, worum: r.worum, gegenueber: r.gegenueber, sourceDocumentId: r.source_document_id, sourceKind: r.quelle, quelleAm: r.received_at })) };
    }));
    priv.post("/api/ankommen/vielleicht-offen/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const antwort = (req.body as { antwort?: unknown })?.antwort;
      const status = antwort === "offen" ? "offen" : antwort === "erledigt" ? "erledigt" : antwort === "verworfen" ? "verworfen" : null;
      if (!status) throw new HttpError(400, "Antwort muss offen, erledigt oder verworfen sein");
      const row = await asUser(pool, req.userId!, async (c) => (await c.query(
        `UPDATE obligations SET status = $2, aktuell_bestaetigt_am = CASE WHEN $2 = 'offen' THEN now() ELSE aktuell_bestaetigt_am END,
                done_at = CASE WHEN $2 = 'erledigt' THEN now() ELSE done_at END
          WHERE id = $1 AND status = 'vorgemerkt' RETURNING id, status`, [id, status])).rows[0]);
      if (!row) throw new HttpError(404, "Nicht gefunden");
      return row;
    });

    priv.get("/api/ankommen/stand", async (req) => {
      const uid = req.userId!;
      const z = await asUser(pool, uid, async (c) => (await c.query(
        `SELECT count(*) FILTER (WHERE category IS DISTINCT FROM 'newsletter')::int AS post,
                count(*) FILTER (WHERE category = 'newsletter')::int AS aussortiert,
                count(*) FILTER (WHERE category IS DISTINCT FROM 'newsletter' AND status = 'verarbeitet')::int AS gelesen,
                count(*) FILTER (WHERE status = 'wartet_auf_ki')::int AS wartet,
                (SELECT count(*)::int FROM obligations WHERE status = 'offen' AND due_at IS NOT NULL) AS fristen,
                (SELECT count(*)::int FROM obligations WHERE status = 'offen' AND kind = 'antwort') AS antworten,
                (SELECT count(*)::int FROM actors) AS absender,
                (SELECT count(*)::int FROM life_areas WHERE state IN ('aktiv','vorgeschlagen')) AS bereiche,
                (SELECT count(*)::int FROM mail_accounts) AS postfaecher,
                (SELECT coalesce(json_agg(t.title), '[]') FROM (SELECT title FROM obligations WHERE status = 'offen' ORDER BY due_at NULLS LAST LIMIT 3) t) AS beispiele
           FROM documents`)).rows[0]);
      const u = (await sys.query("SELECT calendar_token_hash IS NOT NULL AS kalender, preferences->>'kennengelernt' AS fertig FROM users WHERE id = $1", [uid])).rows[0];
      const [heute, pl, wach] = await Promise.all([usageToday(sys, uid), probeLesen(sys, uid), pearlWach(sys, uid)]);
      // Kennenlern-Kontingent leer (oder alte Testphase voll): der Wartebildschirm meldet fertig
      const probeVoll = pl.voll, kennenlernenVoll = pl.kennenlernen && pl.voll;
      const heuteRest = Math.max(0, heute.lesen.limit - heute.lesen.used);
      // Ziel dieses ersten Schwungs: was heute noch gelesen werden kann
      const ziel = z.gelesen + Math.min(z.wartet, probeVoll ? 0 : heuteRest);
      return {
        ...z, kalender: !!u?.kalender, ziel, heuteRest, kennenlernenVoll,
        fertig: !!u?.fertig || (z.wartet === 0 && (z.postfaecher > 0 ? z.post + z.aussortiert > 0 : z.post > 0)) || (z.wartet > 0 && (heuteRest === 0 || probeVoll || !wach)),
      };
    });

    priv.get("/api/documents/newsletter-count", async (req) => {
      const n = await asUser(pool, req.userId!, async (c) =>
        (await c.query("SELECT count(*)::int AS n FROM documents WHERE category = 'newsletter'")).rows[0].n);
      return { count: n };
    });

    // Umsortieren. Mit merken=true gilt das künftig für alle Mails dieses Absenders.
    priv.patch("/api/documents/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const category = str(req.body, "category", { max: 20 });
      if (category !== "post" && category !== "newsletter") throw new HttpError(400, "Kategorie muss post oder newsletter sein");
      const remember = (req.body as { merken?: unknown }).merken === true;
      const row = await asUser(pool, req.userId!, async (c) => {
        const d = (await c.query("SELECT id, sender_address, category FROM documents WHERE id = $1 FOR UPDATE", [id])).rows[0];
        if (!d) return null;
        if (category === "post") {
          await c.query(
            `UPDATE documents SET category = 'post',
               status = CASE WHEN category = 'newsletter' THEN 'wartet_auf_ki' ELSE status END,
               summary = CASE WHEN category = 'newsletter' THEN NULL ELSE summary END
             WHERE id = $1`, [id]);
        } else {
          await c.query("UPDATE documents SET category = 'newsletter', status = 'verarbeitet', summary = 'Newsletter oder Werbung, von dir aussortiert.' WHERE id = $1", [id]);
        }
        if (remember && d.sender_address) {
          await c.query(
            `INSERT INTO sender_rules (user_id, sender_address, verdict, quelle) VALUES ($1, $2, $3, 'du')
             ON CONFLICT (user_id, sender_address) DO UPDATE SET verdict = EXCLUDED.verdict, quelle = 'du', belege = 0, created_at = now()`,
            [req.userId, d.sender_address, category]);
        }
        await c.query("UPDATE documents SET gesehen_am = COALESCE(gesehen_am, now()) WHERE id = $1", [id]);
        return d;
      });
      if (!row) throw new HttpError(404, "Nicht gefunden");
      return { ok: true, remembered: remember && !!row.sender_address };
    });

    // ---------- Mails durchsehen ----------
    // Jede eingegangene Mail einmal als Karte. Pearl schlägt vor, die Person wischt, Pearl lernt ohne KI daraus.
    const PLATZHALTER_AUS = "Newsletter oder Werbung, von dir aussortiert.";
    const absenderName = (from: string | null, adresse: string | null) =>
      (from ?? "").replace(/\s*<[^>]*>\s*$/, "").replace(/^"|"$/g, "").trim() || adresse || "Unbekannt";
    const ladeRegeln = async (c: pg.PoolClient) => new Map<string, Regel>((await c.query("SELECT sender_address, verdict, quelle, belege FROM sender_rules")).rows
      .map((r) => [r.sender_address, { schluessel: r.sender_address, urteil: r.verdict, quelle: r.quelle, belege: Number(r.belege) }]));
    const gelerntText = (c: pg.PoolClient, g: Gelernt[]) => Promise.all(g.map(async (x) => {
      const name = x.schluessel.startsWith("@") ? null : (await c.query(
        "SELECT original_name FROM documents WHERE sender_address = $1 AND original_name IS NOT NULL ORDER BY received_at DESC LIMIT 1", [x.schluessel])).rows[0]?.original_name;
      const wer = x.schluessel.startsWith("@") ? x.schluessel.slice(1) : absenderName(name, x.schluessel);
      // Sortiert die Person einen Verteiler immer aus, bietet Pearl das Abmelden an. Nur die https-Adresse aus dem
      // List-Unsubscribe-Kopf der Mail, nie ein Link aus dem Text. Öffnen muss die Person selbst, Pearl klickt nichts.
      const abmelden = x.art === "neu" && x.urteil === "newsletter" ? (await c.query(
        `SELECT unsubscribe_url FROM documents WHERE unsubscribe_url LIKE 'https://%' AND ${x.schluessel.startsWith("@") ? "sender_address LIKE '%' || $1" : "sender_address = $1"}
          ORDER BY received_at DESC LIMIT 1`, [x.schluessel])).rows[0]?.unsubscribe_url ?? null : null;
      return { art: x.art, schluessel: x.schluessel, urteil: x.urteil, abmelden,
        text: x.art === "neu" ? regelText({ schluessel: x.schluessel, urteil: x.urteil, name: wer }) : `Bei ${wer} frage ich wieder, du hast es anders entschieden.` };
    }));

    /** Karten für ungesehene Mails, optional nur für eine Adresse (nach einer Entscheidung, damit Vorschläge frisch bleiben). */
    const ladeKarten = async (c: pg.PoolClient, nurAdresse: string | null = null) => {
      const regeln = await ladeRegeln(c);
      const rows = (await c.query(
        `SELECT d.id, d.title, d.summary, d.status, d.urgency, d.received_at, d.category, d.sender_address, d.unsubscribe_url, d.original_name,
                left(d.text_content, 600) AS anfang, d.pruefen_grund, a.name AS area, s.name AS sender_name,
                (SELECT count(*)::int FROM obligations o WHERE o.source_document_id = d.id AND o.status = 'offen') AS offen
           FROM documents d LEFT JOIN life_areas a ON a.id = d.life_area_id LEFT JOIN actors s ON s.id = d.sender_id
          WHERE d.gesehen_am IS NULL AND d.source = 'mail' AND ($1::text IS NULL OR d.sender_address = $1)
          ORDER BY d.received_at DESC LIMIT 1500`, [nurAdresse])).rows;
      const adressen = [...new Set(rows.map((d) => d.sender_address).filter(Boolean))];
      const bisher = new Map<string, Bilanz>((adressen.length ? (await c.query(
        `SELECT sender_address, count(*) FILTER (WHERE wisch = 'behalten')::int AS behalten, count(*) FILTER (WHERE wisch = 'aussortiert')::int AS aussortiert
           FROM documents WHERE wisch IS NOT NULL AND sender_address = ANY($1) GROUP BY sender_address`, [adressen])).rows : [])
        .map((r) => [r.sender_address, { behalten: r.behalten, aussortiert: r.aussortiert, adressen: 1 }]));
      const einzeln = rows.map((d) => {
        const absender = d.sender_name ?? absenderName(d.original_name, d.sender_address);
        const gelesen = d.status === "verarbeitet" && d.summary && !/^Newsletter oder Werbung, /.test(d.summary);
        // Ohne Zusammenfassung zeigt die Karte den Anfang der Mail. Das kostet keine KI.
        const anfang = String(d.anfang ?? "").replace(/^Von: .*\n+/, "").replace(/\s+/g, " ").trim().slice(0, 260);
        return {
          id: d.id as string, titel: d.title, absender, adresse: d.sender_address, receivedAt: d.received_at, bereich: d.area,
          zusammenfassung: gelesen ? d.summary : null, anfang: gelesen ? null : anfang || null,
          liest: d.status === "wartet_auf_ki", abbestellen: d.unsubscribe_url, offen: d.offen,
          vorschlag: vorschlag({ category: d.category, offen: d.offen, urgency: d.urgency, absender, pruefenGrund: d.pruefen_grund },
            regelFuer(regeln, d.sender_address), d.sender_address ? bisher.get(d.sender_address) ?? null : null),
          verteiler: d.category === "newsletter",
        };
      });
      // Verteiler und alles, was Pearl aussortieren würde, kommt je Absender als eine Karte: ein Wisch gilt für alle.
      // Persönliche Mails bleiben einzeln. So wird auch ein großer Import überschaubar.
      const buendel = new Map<string, (typeof einzeln)[number] & { ids: string[]; anzahl: number; betreffe: string[] }>();
      const karten: ((typeof einzeln)[number] & { ids: string[]; anzahl: number; betreffe: string[] })[] = [];
      for (const k of einzeln) {
        const gebuendelt = k.adresse && (k.verteiler || k.vorschlag.wohin === "aussortiert");
        const da = gebuendelt ? buendel.get(k.adresse!) : undefined;
        if (da) { da.ids.push(k.id); da.anzahl++; if (da.betreffe.length < 3) da.betreffe.push(k.titel); continue; }
        const karte = { ...k, ids: [k.id], anzahl: 1, betreffe: [k.titel] };
        if (gebuendelt) buendel.set(k.adresse!, karte);
        karten.push(karte);
      }
      for (const k of karten) if (k.anzahl > 1) k.vorschlag = { ...k.vorschlag, grund: `${k.anzahl} Mails von ${k.absender}. ${k.vorschlag.grund}` };
      return karten;
    };
    const zuSichten = async (c: pg.PoolClient) => (await c.query("SELECT count(*)::int AS n FROM documents WHERE gesehen_am IS NULL AND source = 'mail'")).rows[0].n as number;

    priv.get("/api/durchsehen", async (req) => asUser(pool, req.userId!, async (c) => {
      const karten = await ladeKarten(c);
      return { offen: await zuSichten(c), stapel: karten.length, karten: karten.slice(0, 60) };
    }));
    /** ids aus dem Body (ein Bündel), sonst nur die eine Mail. */
    const wischIds = (id: string, body: unknown): string[] => {
      const roh = (body as { ids?: unknown })?.ids;
      if (!Array.isArray(roh)) return [id];
      if (roh.length > 1500) throw new HttpError(400, "Zu viele Mails auf einmal");
      const ids = [...new Set(roh.map((x) => uuidParam(String(x))))];
      return ids.includes(id) ? ids : [id, ...ids];
    };

    priv.post("/api/durchsehen/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const wohin = (req.body as { wohin?: unknown })?.wohin;
      if (!istWohin(wohin)) throw new HttpError(400, "wohin muss behalten oder aussortiert sein");
      const vorgeschlagen = (req.body as { vorschlag?: unknown })?.vorschlag;
      const ids = wischIds(id, req.body);
      return asUser(pool, req.userId!, async (c) => {
        const adressen = new Set<string>();
        for (const id of ids) {
        const d = (await c.query("SELECT id, category, status, summary, sender_address, wisch FROM documents WHERE id = $1 FOR UPDATE", [id])).rows[0];
        if (!d) throw new HttpError(404, "Nicht gefunden");
        if (d.sender_address) adressen.add(d.sender_address);
        const vorher = d.wisch ? undefined : d.category === "newsletter" ? "newsletter" : "post";
        if (wohin === "aussortiert") {
          // Schon Gelesenes behält seine Zusammenfassung, damit Zurückholen nichts kostet. Ungelesenes liest Pearl gar nicht erst.
          await c.query(
            `UPDATE documents SET category = 'newsletter',
               summary = CASE WHEN status = 'verarbeitet' AND summary IS NOT NULL THEN summary ELSE $2 END,
               status = CASE WHEN status = 'wartet_auf_ki' THEN 'verarbeitet' ELSE status END
             WHERE id = $1`, [id, PLATZHALTER_AUS]);
        } else if (d.category === "newsletter") {
          // Behalten holt eine aussortierte Mail zurück. War sie nie gelesen, liest Pearl sie jetzt.
          await c.query(
            `UPDATE documents SET category = 'post',
               status = CASE WHEN summary IS NULL OR summary LIKE 'Newsletter oder Werbung, %' THEN 'wartet_auf_ki' ELSE status END,
               summary = CASE WHEN summary LIKE 'Newsletter oder Werbung, %' THEN NULL ELSE summary END
             WHERE id = $1`, [id]);
        }
        await c.query(
          `UPDATE documents SET gesehen_am = now(), wisch = $2, wisch_vorschlag = $3, wisch_vorher = COALESCE($4, wisch_vorher) WHERE id = $1`,
          [id, wohin, istWohin(vorgeschlagen) ? vorgeschlagen : null, vorher ?? null]);
        }
        const d = { sender_address: adressen.size === 1 ? [...adressen][0] : null };
        const gelernt: Awaited<ReturnType<typeof gelerntText>> = [];
        for (const a of adressen) gelernt.push(...await gelerntText(c, await lernen(c, req.userId!, a)));
        // Frische Vorschläge für die übrigen Karten desselben Absenders, damit Pearl sofort zeigt, was sie gelernt hat
        const vorschlaege = d.sender_address ? Object.fromEntries((await ladeKarten(c, d.sender_address)).map((k) => [k.id, k.vorschlag])) : {};
        return { ok: true, gelernt, offen: await zuSichten(c), vorschlaege };
      });
    });

    // Rückgängig: die Mail kommt zurück in den Stapel, so wie sie vorher war.
    priv.post("/api/durchsehen/:id/zurueck", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const ids = wischIds(id, req.body);
      return asUser(pool, req.userId!, async (c) => {
        const adressen = new Set<string>();
        for (const id of ids) {
        const d = (await c.query("SELECT id, category, summary, sender_address, wisch, wisch_vorher FROM documents WHERE id = $1 FOR UPDATE", [id])).rows[0];
        if (!d) throw new HttpError(404, "Nicht gefunden");
        if (!d.wisch) continue;
        if (d.sender_address) adressen.add(d.sender_address);
        if (d.wisch_vorher === "post" && d.category === "newsletter") {
          await c.query(
            `UPDATE documents SET category = 'post',
               status = CASE WHEN summary = $2 THEN 'wartet_auf_ki' ELSE status END,
               summary = CASE WHEN summary = $2 THEN NULL ELSE summary END WHERE id = $1`, [id, PLATZHALTER_AUS]);
        } else if (d.wisch_vorher === "newsletter" && d.category !== "newsletter") {
          await c.query(
            `UPDATE documents SET category = 'newsletter', status = CASE WHEN status = 'wartet_auf_ki' THEN 'verarbeitet' ELSE status END,
               summary = COALESCE(summary, 'Newsletter oder Werbung, automatisch aussortiert.') WHERE id = $1`, [id]);
        }
        await c.query("UPDATE documents SET gesehen_am = NULL, wisch = NULL, wisch_vorschlag = NULL, wisch_vorher = NULL WHERE id = $1", [id]);
        }
        const gelernt: Awaited<ReturnType<typeof gelerntText>> = [];
        for (const a of adressen) gelernt.push(...await gelerntText(c, await lernen(c, req.userId!, a)));
        return { ok: true, gelernt };
      });
    });

    // Was Pearl über Absender weiß: von dir gesetzt oder aus dem Wischen gelernt. Alles sichtbar, alles löschbar.
    priv.get("/api/absender-regeln", async (req) => asUser(pool, req.userId!, async (c) => {
      const rows = (await c.query(
        `SELECT r.sender_address, r.verdict, r.quelle, r.belege, r.created_at,
                (SELECT unsubscribe_url FROM documents d WHERE r.verdict = 'newsletter' AND d.unsubscribe_url LIKE 'https://%'
                    AND (d.sender_address = r.sender_address OR (r.sender_address LIKE '@%' AND d.sender_address LIKE '%' || r.sender_address))
                  ORDER BY received_at DESC LIMIT 1) AS abmelden,
                (SELECT original_name FROM documents d WHERE d.sender_address = r.sender_address AND d.original_name IS NOT NULL ORDER BY received_at DESC LIMIT 1) AS name
           FROM sender_rules r ORDER BY r.created_at DESC LIMIT 200`)).rows;
      return rows.map((r) => {
        const name = r.sender_address.startsWith("@") ? null : absenderName(r.name, r.sender_address);
        return { schluessel: r.sender_address, urteil: r.verdict, quelle: r.quelle, belege: Number(r.belege), seit: r.created_at, abmelden: r.abmelden,
          name, text: regelText({ schluessel: r.sender_address, urteil: r.verdict, name }) };
      });
    }));
    priv.delete("/api/absender-regeln", async (req) => {
      const schluessel = String((req.query as Record<string, string>).schluessel ?? "").trim().toLowerCase();
      if (!schluessel || schluessel.length > 320) throw new HttpError(400, "Absender fehlt");
      // Eine gelernte Regel zu löschen heißt: Pearl vergisst das Muster und fängt bei diesem Absender neu an zu zählen.
      const n = await asUser(pool, req.userId!, async (c) => {
        const r = (await c.query("DELETE FROM sender_rules WHERE sender_address = $1 RETURNING quelle", [schluessel])).rows[0];
        if (r?.quelle === "wischen") {
          await c.query(`UPDATE documents SET wisch = NULL, wisch_vorschlag = NULL, wisch_vorher = NULL
                          WHERE wisch IS NOT NULL AND ${schluessel.startsWith("@") ? "sender_address LIKE '%' || $1" : "sender_address = $1"}`, [schluessel]);
        }
        return r ? 1 : 0;
      });
      if (!n) throw new HttpError(404, "Nicht gefunden");
      return { ok: true };
    });

    // Antwort entwerfen: Lotse schreibt, der Nutzer prüft und verschickt selbst. Nichts wird automatisch gesendet.
    priv.post("/api/documents/:id/entwurf", async (req) => {
      const { id } = req.params as { id: string };
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Dokument nicht gefunden.");
      const wunsch = (str(req.body, "wunsch", { max: 500, optional: true }) ?? "").trim();
      const d = await asUser(pool, req.userId!, async (c) => (await c.query(
        `SELECT d.title, d.summary, d.received_at, d.text_content, d.storage_key, d.mime_type, d.sender_address, d.original_name, s.name AS from_name,
                u.display_name, u.preferences
           FROM documents d LEFT JOIN actors s ON s.id = d.sender_id JOIN users u ON u.id = d.user_id WHERE d.id = $1`, [id])).rows[0]);
      if (!d) throw new HttpError(404, "Dokument nicht gefunden.");
      if (ai.name === "platzhalter") throw new HttpError(503, "Antworten entwerfen kann ich, sobald mein KI-Schlüssel da ist.");
      if (!(await pearlWach(sys, req.userId!))) throw new HttpError(402, "Antworten entwerfen kann Pearl, sobald du Pearl gebucht hast.");
      if (!(await takeAi(sys, req.userId!, "entwurf"))) throw await kiGrenze(req.userId!, "entwurf", "Für heute habe ich genug Entwürfe geschrieben. Morgen gern wieder.");
      const file = d.storage_key ? loadFile(opts.filesDir, req.userId!, d.storage_key, d.mime_type) : null;
      let draft;
      try {
        draft = await ai.draft({
          today: new Date().toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" }),
          displayName: d.display_name,
          anrede: d.preferences?.anrede === "sie" ? "sie" : "du",
          doc: { title: d.title, summary: d.summary, from: d.from_name ?? d.original_name, receivedAt: new Date(d.received_at).toISOString().slice(0, 10), text: d.text_content },
          file,
          wunsch,
        });
      } catch (err) {
        app.log.warn({ err: (err as Error).message }, "Entwurf fehlgeschlagen");
        draft = null;
      }
      if (!draft) throw new HttpError(502, "Der Entwurf hat gerade nicht geklappt. Versuch es bitte gleich nochmal.");
      await logAction(req.userId!, null, "entwurf_geschrieben", { id, title: d.title }, "ok");
      return { ...draft, an: d.sender_address ?? null };
    });

    // ---------- Pearl in deiner Sprache ----------
    priv.get("/api/sprachen", async () => SPRACHEN);

    /** Was Pearl zu diesem Brief schon erklärt hat: die Erklärung in der Sprache und alle Rückfragen. */
    // Kurzer Stand eines Dokuments für das Gespräch: gelesen?, worum es geht, wo abgelegt, welche Aufgaben daraus wurden
    priv.get("/api/documents/:id/kurz", async (req) => {
      const { id } = req.params as { id: string };
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Dokument nicht gefunden.");
      const d = await asUser(pool, req.userId!, async (c) => {
        const doc = (await c.query(
          `SELECT d.id, d.status, d.title, d.summary, d.category, d.source, a.name AS bereich, s.name AS von
             FROM documents d LEFT JOIN life_areas a ON a.id = d.life_area_id LEFT JOIN actors s ON s.id = d.sender_id WHERE d.id = $1`, [id])).rows[0];
        if (!doc) return null;
        const aufgaben = (await c.query("SELECT * FROM obligations WHERE source_document_id = $1 AND status = 'offen' ORDER BY due_at NULLS LAST LIMIT 5", [id])).rows;
        return { doc, aufgaben };
      });
      if (!d) throw new HttpError(404, "Dokument nicht gefunden.");
      return {
        id: d.doc.id, gelesen: d.doc.status !== "wartet_auf_ki", status: d.doc.status, title: d.doc.title, summary: d.doc.summary,
        bereich: d.doc.bereich ?? null, von: d.doc.von ?? null, werbung: d.doc.category === "newsletter",
        aufgaben: d.aufgaben.map((o) => mapObligation(o)),
      };
    });

    priv.get("/api/documents/:id/erklaeren", async (req) => {
      const { id } = req.params as { id: string };
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Dokument nicht gefunden.");
      const s = findeSprache((req.query as { sprache?: string }).sprache) ?? findeSprache("einfach")!;
      const rows = await asUser(pool, req.userId!, async (c) => (await c.query(
        "SELECT frage, antwort FROM erklaerungen WHERE document_id = $1 AND sprache = $2 ORDER BY frage IS NOT NULL, id", [id, s.id])).rows);
      const erst = rows.find((r) => r.frage === null);
      return { sprache: s, text: erst?.antwort ?? null, fragen: rows.filter((r) => r.frage !== null).map((r) => ({ frage: r.frage, antwort: r.antwort })) };
    });

    // Erklären: einfache Sprache oder eine andere Sprache. Rückfragen per Text oder Sprache. Verbindlich bleibt das Original.
    priv.post("/api/documents/:id/erklaeren", async (req) => {
      const { id } = req.params as { id: string };
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Dokument nicht gefunden.");
      const b = (req.body ?? {}) as Record<string, unknown>;
      const s = findeSprache(b.sprache ?? "einfach");
      if (!s) throw new HttpError(400, "Diese Sprache kenne ich noch nicht.");
      const frage = (str(req.body, "frage", { max: 500, optional: true }) ?? "").trim() || null;
      const d = await asUser(pool, req.userId!, async (c) => {
        const doc = (await c.query(
          `SELECT d.title, d.summary, d.received_at, d.text_content, d.storage_key, d.mime_type, d.original_name, d.category, s.name AS from_name,
                  u.display_name, u.preferences
             FROM documents d LEFT JOIN actors s ON s.id = d.sender_id JOIN users u ON u.id = d.user_id WHERE d.id = $1`, [id])).rows[0];
        if (!doc) return null;
        const bisher = (await c.query("SELECT frage, antwort FROM erklaerungen WHERE document_id = $1 AND sprache = $2 ORDER BY frage IS NOT NULL, id", [id, s.id])).rows;
        return { ...doc, bisher };
      });
      if (!d) throw new HttpError(404, "Dokument nicht gefunden.");
      const erst = d.bisher.find((r: { frage: string | null }) => r.frage === null);
      // Schon erklärt: sofort zurück, ohne zweiten KI-Aufruf
      if (!frage && erst) return { sprache: s, text: erst.antwort, gespeichert: true };
      if (ai.name === "platzhalter" || !ai.erklaere) throw new HttpError(503, "Erklären kann ich, sobald mein KI-Schlüssel da ist.");
      if (!(await pearlWach(sys, req.userId!))) throw new HttpError(402, "Briefe erklären kann Pearl, sobald du Pearl gebucht hast.");
      if (!(await takeAi(sys, req.userId!, "gespraech"))) throw await kiGrenze(req.userId!, "gespraech", "Für heute habe ich genug erklärt. Morgen gern wieder.");
      const file = d.storage_key ? loadFile(opts.filesDir, req.userId!, d.storage_key, d.mime_type) : null;
      if (!file && !d.text_content) throw new HttpError(422, "Diesen Brief kann ich nicht öffnen. Fotografier ihn bitte nochmal.");
      let text: string | null = null;
      try {
        text = await ai.erklaere({
          today: new Date().toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" }),
          displayName: d.display_name,
          sie: d.preferences?.anrede === "sie",
          sprache: s,
          doc: { title: d.title, summary: d.summary, from: d.from_name ?? d.original_name, receivedAt: new Date(d.received_at).toISOString().slice(0, 10), text: d.text_content },
          file,
          frage,
          verlauf: d.bisher.filter((r: { frage: string | null }) => r.frage !== null).map((r: { frage: string; antwort: string }) => ({ frage: r.frage, antwort: r.antwort })),
        });
      } catch (err) {
        app.log.warn({ err: (err as Error).message }, "Erklären fehlgeschlagen");
      }
      if (!text) throw new HttpError(502, "Das Erklären hat gerade nicht geklappt. Versuch es bitte gleich nochmal.");
      await asUser(pool, req.userId!, (c) => c.query(
        `INSERT INTO erklaerungen (user_id, document_id, sprache, frage, antwort) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (document_id, sprache) WHERE frage IS NULL DO UPDATE SET antwort = EXCLUDED.antwort, created_at = now()`,
        [req.userId, id, s.id, frage, text]));
      await logAction(req.userId!, null, frage ? "brief_nachgefragt" : "brief_erklaert", { id, title: d.title, sprache: s.id }, "ok");
      return { sprache: s, text, gespeichert: false };
    });

    // Nochmal lesen: nach einem Fehler oder wenn die Erklärung nicht passt
    priv.post("/api/documents/:id/lesen", async (req) => {
      const { id } = req.params as { id: string };
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Dokument nicht gefunden.");
      const r = await asUser(pool, req.userId!, (c) =>
        c.query("UPDATE documents SET status = 'wartet_auf_ki', read_attempts = 0, read_error = NULL WHERE id = $1 AND (storage_key IS NOT NULL OR text_content IS NOT NULL) RETURNING id", [id]),
      );
      if (!r.rowCount) throw new HttpError(404, "Dokument nicht gefunden.");
      void app.leser.kick();
      return { status: "wartet_auf_ki", ki: ai.name };
    });

    priv.get("/api/documents/:id/file", async (req, reply) => {
      const id = uuidParam((req.params as { id: string }).id);
      const d = await asUser(pool, req.userId!, async (c) =>
        (await c.query("SELECT storage_key, mime_type, original_name, title, text_content FROM documents WHERE id = $1", [id])).rows[0],
      );
      if (!d) throw new HttpError(404, "Nicht gefunden");
      if (!d.storage_key) {
        // Mails haben keine Datei, nur Text. Als reiner Text ausliefern, nie als HTML.
        reply.header("Content-Type", "text/plain; charset=utf-8");
        reply.header("X-Content-Type-Options", "nosniff");
        reply.header("Cache-Control", "private, no-store");
        return reply.send(`${d.title ?? ""}\n\n${d.text_content ?? ""}`);
      }
      const data = decryptFile(fs.readFileSync(path.join(opts.filesDir, d.storage_key)), req.userId!);
      reply.header("Content-Type", d.mime_type ?? "application/octet-stream");
      reply.header("Content-Disposition", `inline; filename="${encodeURIComponent(d.original_name ?? "dokument")}"`);
      reply.header("Cache-Control", "private, no-store");
      return reply.send(data);
    });

    // ---------- Freigaben ----------
    priv.get("/api/proposals", async (req) => {
      const status = (req.query as Record<string, string>).status ?? "offen";
      const rows = await asUser(pool, req.userId!, async (c) =>
        (await c.query("SELECT * FROM proposals WHERE status = $1 ORDER BY created_at DESC", [status])).rows,
      );
      return rows.map((p) => ({ id: p.id, actionKind: p.action_kind, title: p.title, reason: p.reason, payload: p.payload, status: p.status, createdAt: p.created_at }));
    });

    priv.post("/api/proposals/:id/decision", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const decision = str(req.body, "decision")!;
      if (!["ja", "nein", "aendern"].includes(decision)) throw new HttpError(400, "Unbekannte Entscheidung.");
      const newPayload = (req.body as Record<string, unknown>)?.payload;
      const result = await asUser(pool, req.userId!, async (c) => {
        const p = (await c.query("SELECT * FROM proposals WHERE id = $1 FOR UPDATE", [id])).rows[0];
        if (!p) throw new HttpError(404, "Nicht gefunden");
        if (p.status !== "offen" && p.status !== "geaendert") throw new HttpError(409, "Darüber wurde schon entschieden.");
        if (decision === "nein") {
          await c.query("UPDATE proposals SET status = 'abgelehnt' WHERE id = $1", [id]);
          return { status: "abgelehnt", proposal: p };
        }
        if (decision === "aendern") {
          if (!newPayload || typeof newPayload !== "object") throw new HttpError(400, "Bitte die geänderte Fassung mitschicken.");
          await c.query("UPDATE proposals SET status = 'geaendert', payload = $2 WHERE id = $1", [id, newPayload]);
          return { status: "geaendert", proposal: p };
        }
        await c.query("UPDATE proposals SET status = 'freigegeben', approved_at = now() WHERE id = $1", [id]);
        return { status: "freigegeben", proposal: p };
      });
      await logAction(req.userId!, id, `freigabe_${decision}`, { title: result.proposal.title }, result.status);
      if (result.status === "freigegeben") {
        const executed = await execute(req.userId!, id);
        // Vertrauen wächst im Moment: Nach dem zweiten Ja zu einem Termin von Pearl fragt die App einmal, ob Pearl das künftig selbst darf
        let frage: string | null = null;
        if (executed === "ausgefuehrt" && result.proposal.action_kind === "termin_eintragen" && result.proposal.payload?.von === "pearl") {
          const r = (await als(pool, req.userId!).query(
            `SELECT (preferences->'selbstGefragt'->>'termine') = 'true' AS gefragt, (preferences->'selbst'->>'termine') = 'true' AS selbst,
                    (SELECT count(*)::int FROM proposals WHERE action_kind = 'termin_eintragen' AND status = 'ausgefuehrt' AND payload->>'von' = 'pearl') AS ja
               FROM users WHERE id = $1`, [req.userId])).rows[0];
          if (r && !r.gefragt && !r.selbst && r.ja >= 2) frage = "termine";
        }
        return { status: executed, frage, art: result.proposal.action_kind };
      }
      return { status: result.status };
    });

    /** Was Pearl selbst darf, je Art. Nach außen und Geld gibt es hier bewusst nicht: das bleibt immer bei der Person. */
    priv.put("/api/selbst", async (req) => {
      const b = (req.body ?? {}) as { art?: unknown; an?: unknown };
      if (b.art !== "termine" || typeof b.an !== "boolean") throw new HttpError(400, "Das kann Pearl nicht selbst übernehmen.");
      await als(pool, req.userId!).query(
        `UPDATE users SET preferences = jsonb_set(jsonb_set(preferences, '{selbst}', coalesce(preferences->'selbst', '{}'::jsonb) || jsonb_build_object($2::text, $3::boolean)),
           '{selbstGefragt}', coalesce(preferences->'selbstGefragt', '{}'::jsonb) || jsonb_build_object($2::text, true)) WHERE id = $1`, [req.userId, b.art, b.an]);
      await logAction(req.userId!, null, "selbst_geaendert", { title: b.an ? "Pearl trägt Termine selbst ein" : "Pearl fragt vor Terminen", art: b.art, an: b.an }, "ok");
      return { art: b.art, an: b.an };
    });

    priv.get("/api/actions", async (req) => {
      const rows = await asUser(pool, req.userId!, async (c) =>
        (await c.query("SELECT id, proposal_id, action_kind, detail, result, created_at FROM action_log ORDER BY id DESC LIMIT 100")).rows,
      );
      return rows.map((a) => ({ id: Number(a.id), proposalId: a.proposal_id, actionKind: a.action_kind, detail: a.detail, result: a.result, createdAt: a.created_at }));
    });

    // ---------- Gespräch ----------
    priv.get("/api/chat", async (req) => {
      const q = req.query as { vorhaben?: string; bereich?: string };
      const vf = q.vorhaben ? uuidParam(q.vorhaben) : null, bf = q.bereich ? uuidParam(q.bereich) : null;
      if (vf) await chatMitglied(req.userId!, vf);
      const rows = await asUser(pool, req.userId!, async (c) =>
        (await c.query(
          `SELECT m.id, m.role, m.content, m.sources, m.created_at, m.ablage_vorhaben, m.ablage_bereich, a.name AS bereich_name, m.episode_id,
                  (SELECT count(*)::int FROM obligations o WHERE o.source_chat_id = m.id) AS aufgaben
             FROM chat_messages m LEFT JOIN life_areas a ON a.id = m.ablage_bereich
            WHERE ($1::uuid IS NULL OR m.id IN (SELECT x.id FROM chat_messages x WHERE x.ablage_vorhaben = $1 UNION SELECT (SELECT max(y.id) FROM chat_messages y WHERE y.id < x.id AND y.role = 'user') FROM chat_messages x WHERE x.ablage_vorhaben = $1))
              AND ($2::uuid IS NULL OR m.id IN (SELECT x.id FROM chat_messages x WHERE x.ablage_bereich = $2 UNION SELECT (SELECT max(y.id) FROM chat_messages y WHERE y.id < x.id AND y.role = 'user') FROM chat_messages x WHERE x.ablage_bereich = $2))
            ORDER BY m.id DESC LIMIT 100`, [vf, bf])).rows,
      );
      const vids = [...new Set(rows.map((m) => m.ablage_vorhaben).filter(Boolean))];
      const titel = new Map<string, string>(vids.length ? (await als(pool, req.userId!).query(
        "SELECT v.id, v.titel FROM vorhaben v JOIN vorhaben_teilnehmer t ON t.vorhaben_id = v.id AND t.user_id = $2 WHERE v.id = ANY($1::uuid[])", [vids, req.userId])).rows.map((r) => [r.id, r.titel]) : []);
      return rows.reverse().map((m) => ({ id: Number(m.id), role: m.role, content: m.content, sources: m.sources, createdAt: m.created_at,
        ablage: chatAblage(m, titel), episode: m.episode_id ?? null }));
    });

    // ---------- Kapitel: abgeschlossene Abschnitte des einen Gesprächs, zum Zuklappen im Chat und Wiederfinden in der Cloud ----------
    const KAPITEL_SQL = `SELECT e.id, e.thema, e.beginn, e.ende, count(m.id)::int AS anzahl,
        (SELECT a.name FROM chat_messages x JOIN life_areas a ON a.id = x.ablage_bereich WHERE x.episode_id = e.id GROUP BY a.name ORDER BY count(*) DESC LIMIT 1) AS bereich,
        (SELECT left(x.content, 80) FROM chat_messages x WHERE x.episode_id = e.id AND x.role = 'user' ORDER BY x.id LIMIT 1) AS erste
      FROM episoden e JOIN chat_messages m ON m.episode_id = e.id`;
    const kapitelZeile = (k: Record<string, unknown>) => ({ id: k.id, thema: (k.thema as string | null) ?? null, erste: k.erste ?? null, beginn: k.beginn, ende: k.ende, anzahl: k.anzahl, bereich: k.bereich ?? null });
    // Pearl behält im Blick: was Pearl gerade beobachtet und wann sie sich wieder meldet. Feste Regeln, keine KI.
    priv.get("/api/im-blick", async (req) => {
      const d = await asUser(pool, req.userId!, (c) => blickDaten(c, Number(process.env.MAIL_SYNC_MINUTES ?? 10) || 10));
      const jetzt = new Date();
      return { zeilen: blickZeilen(d, jetzt), meldung: naechsteMeldung(d, jetzt) };
    });
    // Routinen aus dem Gespräch: ansehen, pausieren, löschen. Angelegt werden sie nur von Pearl im Gespräch.
    priv.get("/api/routinen", async (req) => asUser(pool, req.userId!, async (c) =>
      (await c.query("SELECT id, titel, nachricht, rhythmus, tag, uhrzeit::text AS uhrzeit, naechste_am, letzte_am, aktiv FROM routinen ORDER BY aktiv DESC, naechste_am")).rows
        .map((r) => ({ ...r, uhrzeit: uhr(r.uhrzeit), regel: routineRegelText({ rhythmus: r.rhythmus, tag: r.tag, uhrzeit: uhr(r.uhrzeit) }) }))));
    priv.patch("/api/routinen/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const aktiv = (req.body as { aktiv?: unknown } | null)?.aktiv;
      if (typeof aktiv !== "boolean") throw new HttpError(400, "aktiv fehlt.");
      return asUser(pool, req.userId!, async (c) => {
        const r = (await c.query("SELECT rhythmus, tag, uhrzeit::text AS uhrzeit FROM routinen WHERE id = $1", [id])).rows[0];
        if (!r) throw new HttpError(404, "Diese Routine gibt es nicht.");
        // Weiter nach einer Pause: ab jetzt, nichts nachholen
        const naechste = naechsterZeitpunkt({ rhythmus: r.rhythmus, tag: r.tag, uhrzeit: uhr(r.uhrzeit) }, new Date());
        await c.query("UPDATE routinen SET aktiv = $2, naechste_am = $3 WHERE id = $1", [id, aktiv, naechste]);
        return { ok: true };
      });
    });
    priv.delete("/api/routinen/:id", async (req) => asUser(pool, req.userId!, async (c) => {
      const r = await c.query("DELETE FROM routinen WHERE id = $1", [uuidParam((req.params as { id: string }).id)]);
      if (!r.rowCount) throw new HttpError(404, "Diese Routine gibt es nicht.");
      return { ok: true };
    }));
    priv.get("/api/kapitel", async (req) => asUser(pool, req.userId!, async (c) =>
      (await c.query(`${KAPITEL_SQL} GROUP BY e.id HAVING count(m.id) >= 2 ORDER BY e.ende DESC LIMIT 60`)).rows.map(kapitelZeile)));
    priv.get("/api/kapitel/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      return asUser(pool, req.userId!, async (c) => {
        const k = (await c.query(`${KAPITEL_SQL} WHERE e.id = $1 GROUP BY e.id`, [id])).rows[0];
        if (!k) throw new HttpError(404, "Dieses Kapitel gibt es nicht mehr.");
        const msgs = (await c.query("SELECT id, role, content, sources, created_at FROM chat_messages WHERE episode_id = $1 ORDER BY id LIMIT 300", [id])).rows;
        return { ...kapitelZeile(k), nachrichten: msgs.map((m) => ({ id: Number(m.id), role: m.role, content: m.content, sources: m.sources, createdAt: m.created_at })) };
      });
    });

    /** Wohin eine Antwort einsortiert ist, so wie der Chip sie zeigt. */
    function chatAblage(m: { ablage_vorhaben: string | null; ablage_bereich: string | null; bereich_name?: string | null; aufgaben?: number }, titel: Map<string, string>) {
      if (m.ablage_vorhaben && titel.has(m.ablage_vorhaben)) return { art: "vorhaben", id: m.ablage_vorhaben, name: titel.get(m.ablage_vorhaben)!, aufgaben: m.aufgaben ?? 0 };
      if (m.ablage_bereich && m.bereich_name) return { art: "bereich", id: m.ablage_bereich, name: m.bereich_name, aufgaben: m.aufgaben ?? 0 };
      return null;
    }
    async function chatMitglied(userId: string, vid: string) {
      const r = await als(pool, userId).query("SELECT 1 FROM vorhaben_teilnehmer WHERE vorhaben_id = $1 AND user_id = $2", [vid, userId]);
      if (!r.rowCount) throw new HttpError(404, "Dieses Vorhaben gibt es für dich nicht.");
    }
    /** Alle Orte, an denen Gespräche liegen können: eigene Bereiche und Vorhaben, bei denen die Person mitmacht. */
    async function ablageOrte(userId: string) {
      const bereiche = await asUser(pool, userId, async (c) =>
        (await c.query("SELECT id, name, grundart FROM life_areas WHERE state NOT IN ('ausgeblendet','abgeschlossen') ORDER BY name")).rows);
      const vorhaben = (await als(pool, userId).query(
        `SELECT v.id, v.titel FROM vorhaben v JOIN vorhaben_teilnehmer t ON t.vorhaben_id = v.id AND t.user_id = $1
          WHERE v.archiviert_at IS NULL ORDER BY v.start_am NULLS LAST, v.created_at LIMIT 12`, [userId])).rows;
      return [
        ...vorhaben.map((v, i) => ({ code: `V${i + 1}`, art: "vorhaben" as const, id: v.id as string, name: v.titel as string, grundart: null })),
        ...bereiche.map((b, i) => ({ code: `B${i + 1}`, art: "bereich" as const, id: b.id as string, name: b.name as string, grundart: (b.grundart ?? null) as Grundart | null })),
      ];
    }

    priv.get("/api/ablage-orte", async (req) => (await ablageOrte(req.userId!)).map(({ art, id, name, grundart }) => ({ art, id, name, grundart: grundart ?? null })));

    // Gespräch umsortieren: die Antwort und die daraus notierten Aufgaben ziehen mit
    priv.patch("/api/chat/:id/ablage", async (req) => {
      const mid = Number((req.params as { id: string }).id);
      if (!Number.isSafeInteger(mid) || mid <= 0) throw new HttpError(400, "Unbekannte Nachricht.");
      const ziel = (req.body as { ziel?: unknown } | null)?.ziel ?? null;
      let vid: string | null = null, bid: string | null = null;
      if (ziel !== null) {
        const m = typeof ziel === "string" ? ziel.match(/^(vorhaben|bereich):(.+)$/) : null;
        if (!m) throw new HttpError(400, "Unbekannter Ablageort.");
        if (m[1] === "vorhaben") { vid = uuidParam(m[2]); await chatMitglied(req.userId!, vid); } else bid = uuidParam(m[2]);
      }
      const r = await asUser(pool, req.userId!, async (c) => {
        const alt = (await c.query("SELECT role, ablage_bereich, created_at FROM chat_messages WHERE id = $1", [mid])).rows[0];
        if (!alt || alt.role !== "assistant") throw new HttpError(404, "Diese Nachricht gibt es nicht.");
        if (bid && !(await c.query("SELECT 1 FROM life_areas WHERE id = $1", [bid])).rowCount) throw new HttpError(404, "Diesen Bereich gibt es nicht.");
        await c.query("UPDATE chat_messages SET ablage_vorhaben = $2, ablage_bereich = $3 WHERE id = $1", [mid, vid, bid]);
        const obl = (await c.query("UPDATE obligations SET life_area_id = $2 WHERE source_chat_id = $1 RETURNING id", [mid, bid])).rows.map((x) => x.id as string);
        // Ein Bereich, den Pearl nur für dieses Gespräch angelegt hat und der jetzt leer ist, verschwindet wieder
        if (alt.ablage_bereich && alt.ablage_bereich !== bid) {
          await c.query(
            `DELETE FROM life_areas a WHERE a.id = $1 AND a.created_by = 'jarvis' AND a.created_at >= $2::timestamptz - interval '1 minute'
               AND NOT EXISTS (SELECT 1 FROM chat_messages x WHERE x.ablage_bereich = a.id)
               AND NOT EXISTS (SELECT 1 FROM obligations x WHERE x.life_area_id = a.id)
               AND NOT EXISTS (SELECT 1 FROM documents x WHERE x.life_area_id = a.id)
               AND NOT EXISTS (SELECT 1 FROM actors x WHERE x.life_area_id = a.id)`, [alt.ablage_bereich, alt.created_at]);
        }
        const name = bid ? (await c.query("SELECT name FROM life_areas WHERE id = $1", [bid])).rows[0].name as string : null;
        return { obl, name };
      });
      if (r.obl.length) {
        await als(pool, req.userId!).query("DELETE FROM vorhaben_hinweise WHERE user_id = $1 AND obligation_id = ANY($2::uuid[])", [req.userId, r.obl]);
        if (vid) for (const oid of r.obl) await als(pool, req.userId!).query("INSERT INTO vorhaben_hinweise (vorhaben_id, user_id, obligation_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [vid, req.userId, oid]);
      }
      const vname = vid ? (await als(pool, req.userId!).query("SELECT titel FROM vorhaben WHERE id = $1", [vid])).rows[0]?.titel as string : null;
      return { ablage: vid ? { art: "vorhaben", id: vid, name: vname, aufgaben: r.obl.length } : bid ? { art: "bereich", id: bid, name: r.name, aufgaben: r.obl.length } : null };
    });

    // Mit Anhang (Bild oder PDF, nur für diese Antwort, wird nicht gespeichert) darf der Körper größer sein
    priv.post("/api/chat", { bodyLimit: 9 * 1024 * 1024 }, async (req) => {
      const anhang = leseChatAnhang((req.body as { anhang?: unknown } | null)?.anhang);
      const message = (str(req.body, "message", { max: 4000, optional: !!anhang }) ?? "").trim() || (anhang ? "Schau dir das bitte an." : "");
      if (!message) throw new HttpError(400, "Die Nachricht ist leer.");
      // Antwort auf „Gibt's was Neues?“: steht zusätzlich im Tagebuch, Pearl bekommt eigene Regeln dafür
      const tagesfrage = (req.body as { tagesfrage?: unknown } | null)?.tagesfrage === true;
      // Aus der Übersicht geschrieben: welche Sache dort gerade gezeigt wird, damit Pearl sich darauf beziehen kann
      const bezugRoh = (req.body as { bezug?: unknown } | null)?.bezug;
      const bezug = typeof bezugRoh === "string" && /^[0-9a-f-]{36}$/i.test(bezugRoh) ? bezugRoh : null;
      const ctx = await asUser(pool, req.userId!, async (c) => {
        // Gespräche als Erlebnisse: jede Nachricht gehört zu einer Episode (reine Zuordnung, ohne KI)
        const episode = await episodeFuer(c, req.userId!);
        const frageId = Number((await c.query("INSERT INTO chat_messages (user_id, role, content, episode_id) VALUES ($1, 'user', $2, $3) RETURNING id", [req.userId, message, episode])).rows[0].id);
        const prefs = (await c.query("SELECT preferences FROM users WHERE id = $1", [req.userId])).rows[0]?.preferences ?? {};
        // Erinnern nach Bedeutung (Schalter): passende und neueste Erinnerungen, dazu die Essenz früherer Gespräche. Sonst die neuesten 80.
        const erinnert = erinnernNachBedeutung(prefs) ? await erinnern(c, opts.einbetter, message, episode) : null;
        const gedaechtnis = erinnert?.gedaechtnis ?? (await c.query(
          "SELECT id, text, privat, created_at FROM gedaechtnis WHERE ersetzt_am IS NULL ORDER BY created_at DESC LIMIT 80")).rows;
        const fruehere = erinnert?.fruehere ?? [];
        const obligations = (await c.query(
          `SELECT o.*, a.name AS area, s.name AS from_name FROM obligations o
             LEFT JOIN life_areas a ON a.id = o.life_area_id LEFT JOIN actors s ON s.id = o.counterparty
            ORDER BY o.status = 'offen' DESC, o.due_at NULLS LAST LIMIT 100`)).rows;
        const documents = (await c.query(
          `SELECT d.id, d.title, d.summary, d.received_at, a.name AS area, s.name AS from_name, d.original_name FROM documents d
             LEFT JOIN life_areas a ON a.id = d.life_area_id LEFT JOIN actors s ON s.id = d.sender_id
            WHERE d.category IS DISTINCT FROM 'newsletter' ORDER BY d.received_at DESC LIMIT 50`)).rows;
        // Ältere Briefe, nach denen gefragt wird (etwa „Was hat die AOK geschrieben?“), auch wenn sie nicht mehr unter den neuesten 50 sind
        const ws = begriffe(message).filter((w) => w.length >= 3).slice(0, 4);
        if (ws.length) {
          const bekannt = new Set(documents.map((d) => d.id));
          const bedingung = ws.map((_, i) => `d.title ILIKE $${i + 1} OR d.summary ILIKE $${i + 1} OR s.name ILIKE $${i + 1}`).join(" OR ");
          const passend = (await c.query(
            `SELECT d.id, d.title, d.summary, d.received_at, a.name AS area, s.name AS from_name, d.original_name FROM documents d
               LEFT JOIN life_areas a ON a.id = d.life_area_id LEFT JOIN actors s ON s.id = d.sender_id
              WHERE d.category IS DISTINCT FROM 'newsletter' AND (${bedingung})
              ORDER BY d.received_at DESC LIMIT 30`, ws.map(muster))).rows;
          const besten = passend.filter((d) => !bekannt.has(d.id))
            .map((d) => ({ d, p: punkte({ titel: d.title, rest: [d.summary, d.from_name] }, ws) })).sort((x, y) => y.p - x.p).slice(0, 8).map((x) => x.d);
          documents.push(...besten);
        }
        const history = (await c.query("SELECT role, content FROM chat_messages ORDER BY id DESC LIMIT 21")).rows.reverse().slice(0, -1);
        const known = (await c.query("SELECT topic, answer, private FROM profile_answers WHERE answer IS NOT NULL ORDER BY created_at DESC LIMIT 60")).rows;
        const actors = (await c.query("SELECT ac.name, ac.kind, a.name AS area FROM actors ac LEFT JOIN life_areas a ON a.id = ac.life_area_id ORDER BY ac.created_at DESC LIMIT 60")).rows;
        const areas = (await c.query("SELECT name FROM life_areas WHERE state <> 'ausgeblendet' ORDER BY name")).rows.map((r) => r.name as string);
        const me = (await c.query("SELECT display_name, preferences FROM users WHERE id = $1", [req.userId])).rows[0];
        const anstehend = await anstehendFuerGespraech(c, new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }));
        return { obligations, documents, history, known, actors, areas, me, gedaechtnis, fruehere, frageId, episode, anstehend };
      });
      const now = new Date();
      // Geteiltes Gedächtnis: nur Vorhaben, bei denen diese Person mitmacht, und nur was im Vorhaben selbst steht
      const vh = (await als(pool, req.userId!).query(
        `SELECT v.id, v.titel, v.typ, v.start_am, v.ende_am, (SELECT count(*)::int FROM vorhaben_teilnehmer x WHERE x.vorhaben_id = v.id) AS leute
           FROM vorhaben v JOIN vorhaben_teilnehmer t ON t.vorhaben_id = v.id AND t.user_id = $1
          WHERE v.archiviert_at IS NULL ORDER BY v.start_am NULLS LAST LIMIT 5`, [req.userId])).rows;
      const schritte = vh.length ? (await als(pool, req.userId!).query(
        `SELECT vorhaben_id, titel, faellig, zustaendig FROM vorhaben_schritte WHERE vorhaben_id = ANY($1) AND erledigt_at IS NULL ORDER BY faellig NULLS LAST, sort LIMIT 60`,
        [vh.map((v) => v.id)])).rows : [];
      const tag = (d: Date | null) => (d ? isoDay(new Date(d)) : null);
      const chatVorhaben = vh.map((v) => ({
        titel: v.titel, art: VORHABEN_TYPEN[v.typ as VorhabenTyp] ?? v.typ, leute: v.leute,
        zeitraum: v.start_am ? `${tag(v.start_am)}${v.ende_am ? ` bis ${tag(v.ende_am)}` : ""}` : null,
        schritte: schritte.filter((x) => x.vorhaben_id === v.id).slice(0, 12).map((x) => ({
          titel: x.titel, faellig: tag(x.faellig), bei: (x.zustaendig === req.userId ? "dir" : x.zustaendig ? "jemand anderem" : "offen") as "dir" | "jemand anderem" | "offen" })),
      }));
      const orte = await ablageOrte(req.userId!);
      const chatVorhabenIds = new Set(orte.filter((o) => o.art === "vorhaben").map((o) => o.id));
      // Einmal am Tag darf Pearl beiläufig nachfragen (Netz wächst im Gespräch statt über Fragekarten)
      const heuteBerlin = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
      const chatCtx = {
        displayName: ctx.me.display_name,
        anrede: (ctx.me.preferences?.anrede === "sie" ? "sie" : "du") as "du" | "sie",
        today: now.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" }),
        obligations: ctx.obligations.map((o) => ({
          id: o.id, title: o.title, due_at: o.due_at ? new Date(o.due_at).toISOString().slice(0, 10) : null, status: o.status,
          urgency: urgencyFor(o.due_at ? new Date(o.due_at) : null, now, o.status), kind: o.kind,
          amount_cents: o.amount_cents === null ? null : Number(o.amount_cents), area: o.area, from: o.from_name, excerpt: o.source_excerpt,
        })),
        documents: ctx.documents.map((d) => ({ id: d.id, title: d.title, summary: d.summary, received_at: new Date(d.received_at).toISOString().slice(0, 10), from: d.from_name ?? d.original_name, area: d.area })),
        known: ctx.known.map((k) => ({ topic: k.topic, answer: k.answer, private: !!k.private })),
        actors: ctx.actors.map((a) => ({ name: a.name, kind: a.kind, area: a.area })),
        areas: ctx.areas,
        vorhaben: chatVorhaben,
        ziele: await zieleFuerPearl(pool, req.userId!).catch(() => []),
        richtung: await asUser(pool, req.userId!, (c) => richtungAktuell(c)).catch(() => null),
        gedaechtnis: ctx.gedaechtnis.map((g, i) => ({ code: `G${i + 1}`, id: g.id as string, text: g.text as string, privat: !!g.privat, seit: isoDay(new Date(g.created_at)) })),
        fruehere: ctx.fruehere,
        ablageOrte: orte,
        history: ctx.history,
        message,
        sprache: typeof ctx.me.preferences?.sprache === "string" ? ctx.me.preferences.sprache : null,
        sprechweise: istSprechweise(ctx.me.preferences?.sprechweise) ? ctx.me.preferences.sprechweise : null,
        sprechweiseText: typeof ctx.me.preferences?.sprechweiseText === "string" ? ctx.me.preferences.sprechweiseText : null,
        nachfragen: ctx.me.preferences?.nachgefragtAm !== heuteBerlin,
        anstehend: ctx.anstehend,
        tagesfrage,
        bezug: bezug && ctx.obligations.some((o) => o.id === bezug) ? bezug : null,
        ...(anhang ? { anhang } : {}),
      };
      let reply;
      // Free: ein kleines Gesprächs-Kontingent im Monat läuft über die KI wie bei allen, erst danach die Antwort ohne KI
      const freiReden = ai.name !== "platzhalter" && !(await pearlWach(sys, req.userId!)) ? await freieGespraeche(sys, req.userId!).catch(() => null) : null;
      if (ai.name !== "platzhalter" && !(await pearlWach(sys, req.userId!)) && !(freiReden && freiReden.rest > 0 && !tagesfrage)) {
        // Ohne KI keine Antwort, aber kein toter Punkt: zeigen, wo etwas zur Frage steht
        const treffer = trefferOhneKi(message, chatCtx.obligations, chatCtx.documents);
        const frei = await freieBriefe(sys, req.userId!).catch(() => null);
        const wartend = Number((await als(pool, req.userId!).query("SELECT count(*) AS n FROM documents WHERE status = 'wartet_auf_ki'")).rows[0]?.n ?? 0);
        // Was ohne KI geht: der Lesestand dieses Monats, in einem ruhigen Satz
        const lesestand = frei && frei.limit > 0
          ? (frei.rest > 0
            ? ` Diesen Monat lese ich dir noch ${frei.rest === 1 ? "einen wichtigen Brief" : `${frei.rest} wichtige Briefe`}, die wichtigsten zuerst.`
            : wartend > 0 ? ` Meine ${frei.limit} Briefe für diesen Monat habe ich gelesen, ${wartend === 1 ? "einer wartet" : `${wartend} warten`} sicher abgelegt.` : "")
          : "";
        const naechste = chatCtx.obligations.filter((o) => o.status === "offen").sort((a, b) => (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999")).slice(0, 2);
        reply = treffer.length
          ? { text: `Ohne KI kann ich dir zeigen, wo das steht.${lesestand} Mit Pearl lese ich alles und sage dir, was zu tun ist.`, sources: treffer, provider: "schlaeft" }
          : naechste.length
            ? { text: `Frei antworten kann ich ohne KI nicht. Als Nächstes steht das hier an.${lesestand} Mit Pearl antworte ich dir auf alles.`, sources: naechste.map((o) => ({ kind: "frist" as const, id: o.id, title: o.title })), provider: "schlaeft" }
            : { text: `${SCHLAEFT}${lesestand}`, sources: [], provider: "schlaeft" };
      } else if (ai.name !== "platzhalter" && !((tagesfrage && (await takeAi(sys, req.userId!, "tagesfrage"))) || (await takeAi(sys, req.userId!, "gespraech")))) {
        // Die Tagesfrage hat eine eigene Zählart (eine am Tag), erst danach zählt sie als normales Gespräch
        const kl = await kennenlernenStand(sys, req.userId!);
        reply = (kl.aktiv && (kl.kostenVoll || kl.genutzt.gespraech >= kl.grenzen.gespraech)) || !(await pearlWach(sys, req.userId!)) ? { text: `Die Gespräche aus dem Kennenlernen haben wir geführt. ${SCHLAEFT}`, sources: [], provider: "schlaeft" } : { text: (await imSparmodus(sys, req.userId!))
          ? "Diesen Monat war viel los. Für heute habe ich mein Gesprächslimit erreicht, und bis zum Monatsende antworte ich etwas sparsamer. Ab dem 1. bin ich wieder ganz da. Fristen, Kalender und deine Dokumente siehst du wie gewohnt."
          : "Für heute habe ich mein Gesprächslimit erreicht. Ab Mitternacht bin ich wieder da. Fristen, Kalender und deine Dokumente siehst du wie gewohnt.", sources: [], provider: ai.name };
      } else {
        try {
          // Pearls Werkzeuge: jedes läuft für sich als genau diese Person (RLS), Vorschläge landen bei den Freigaben
          const werkzeug = async (name: string, input: unknown) =>
            asUser(pool, req.userId!, (c) => fuehreAus(c, req.userId!, name, input, heute(), opts.einbetter));
          // Drosselung oder kurze Störung: zweimal mit Pause nachfassen, bevor Pearl aufgibt. Sonst bekommt gerade am ersten Tag,
          // wenn viel gelesen wird, fast jede Frage „Ich komme nicht an meine KI heran“.
          for (let versuch = 0; ; versuch++) {
            try { reply = await ai.chat(chatCtx, tagesfrage || brauchtWerkzeuge(message) ? werkzeug : undefined); break; }
            catch (err) {
              const st = (err as { status?: number }).status;
              const voruebergehend = st === undefined || st === 429 || st === 408 || st === 529 || st >= 500;
              if (!voruebergehend || versuch >= CHAT_WIEDERHOLUNGEN.length) throw err;
              await new Promise((ok) => setTimeout(ok, CHAT_WIEDERHOLUNGEN[versuch]));
            }
          }
        } catch (err) {
          app.log.warn({ err: (err as Error).message, status: (err as { status?: number }).status }, "Gespräch: KI nicht erreichbar");
          // Nicht beantwortet: der Aufruf zählt nicht gegen das Kontingent
          await aiZurueck(sys, req.userId!, tagesfrage ? "tagesfrage" : "gespraech").catch(() => {});
          reply = { text: "Ich komme gerade nicht an meine KI heran. Versuch es bitte in ein paar Minuten nochmal.", sources: [], provider: ai.name };
        }
      }
      // Einsortieren: Pearl hat das Thema in derselben Antwort erkannt. Nur mit echter KI, nie im Free-Tarif.
      const vorschlag: AblageVorschlag | null = reply.provider === "claude" ? (reply as ChatReply).ablage ?? null : null;
      const benutzt = reply.provider === "claude" ? (reply as ChatReply).werkzeuge ?? [] : [];
      const vorschlaege = reply.provider === "claude" ? (reply as ChatReply).vorschlaege ?? [] : [];
      if (benutzt.length) app.log.info({ werkzeuge: benutzt.map((w) => `${w.name}${w.ok ? "" : "!"}`) }, "Gespräch: Pearl hat nachgesehen");
      for (const v of vorschlaege) await logAction(req.userId!, v.id, "vorschlag_von_pearl", { title: v.titel }, "offen");
      const merken = reply.provider === "claude" ? (reply as ChatReply).merken ?? [] : [];
      if (tagesfrage) await asUser(pool, req.userId!, (c) => eintragen(c, req.userId!, message, { chatId: ctx.frageId, mitKi: reply.provider === "claude" }));
      if (chatCtx.nachfragen && reply.provider === "claude" && /\?\s*$/.test(reply.text)) {
        await als(pool, req.userId!).query("UPDATE users SET preferences = preferences || $2::jsonb WHERE id = $1", [req.userId, JSON.stringify({ nachgefragtAm: heuteBerlin })]);
      }
      // Kapitel: beginnt mit dieser Nachricht ein neues Thema, bekommt sie (und die Antwort) eine eigene Episode. Thema setzt Pearl gleich mit.
      const kapitel = reply.provider === "claude" ? (reply as ChatReply).kapitel ?? null : null;
      let geteilt = false;
      if (kapitel) await asUser(pool, req.userId!, async (c) => {
        const davor = Number((await c.query("SELECT count(*)::int AS n FROM chat_messages WHERE episode_id = $1 AND id < $2", [ctx.episode, ctx.frageId])).rows[0].n);
        if (kapitel.neu && davor >= 2) {
          const neu = (await c.query("INSERT INTO episoden (user_id, beginn, ende, thema) VALUES ($1, now(), now(), $2) RETURNING id", [req.userId, kapitel.thema])).rows[0].id as string;
          await c.query("UPDATE chat_messages SET episode_id = $2 WHERE id = $1", [ctx.frageId, neu]);
          ctx.episode = neu; geteilt = true;
        } else await c.query("UPDATE episoden SET thema = coalesce(thema, $2) WHERE id = $1", [ctx.episode, kapitel.thema]);
      });
      const saved = await asUser(pool, req.userId!, async (c) => {
        let vid: string | null = null, bid: string | null = null, name: string | null = null, neu = false;
        if (vorschlag?.art === "vorhaben" && chatVorhabenIds.has(vorschlag.id!)) { vid = vorschlag.id; name = vorschlag.name; }
        else if (vorschlag?.art === "bereich" && (await c.query("SELECT 1 FROM life_areas WHERE id = $1", [vorschlag.id])).rowCount) { bid = vorschlag.id; name = vorschlag.name; }
        else if (vorschlag?.art === "neu") {
          const da = (await c.query("SELECT id, name FROM life_areas WHERE lower(name) = lower($1) LIMIT 1", [vorschlag.name])).rows[0];
          if (da) { bid = da.id; name = da.name; }
          else { bid = (await c.query("INSERT INTO life_areas (user_id, name, grundart, created_by) VALUES ($1, $2, $3, 'jarvis') RETURNING id", [req.userId, vorschlag.name, vorschlag.grundart ?? null])).rows[0].id; name = vorschlag.name; neu = true; }
        }
        const row = (await c.query(
          "INSERT INTO chat_messages (user_id, role, content, sources, ablage_vorhaben, ablage_bereich, episode_id) VALUES ($1, 'assistant', $2, $3, $4, $5, $6) RETURNING id, created_at",
          [req.userId, reply.text, JSON.stringify(reply.sources), vid, bid, ctx.episode])).rows[0];
        const obl: string[] = [];
        if (vid || bid) {
          const schon = new Set((await c.query("SELECT lower(title) AS t FROM obligations WHERE status = 'offen'")).rows.map((x) => x.t as string));
          for (const a of vorschlag!.aufgaben) {
            if (schon.has(a.titel.toLowerCase())) continue;
            schon.add(a.titel.toLowerCase());
            obl.push((await c.query(
              "INSERT INTO obligations (user_id, kind, title, due_at, life_area_id, source_chat_id, source_excerpt) VALUES ($1, 'sonstiges', $2, $3, $4, $5, $6) RETURNING id",
              [req.userId, a.titel, a.faellig ? new Date(`${a.faellig}T09:00:00Z`) : null, bid, row.id, `Aus deinem Gespräch mit Pearl: „${message.slice(0, 140)}“`])).rows[0].id);
          }
        }
        // Gedächtnis: neue Erinnerungen mit Quelle (diese Nachricht), Veraltetes bleibt als Verlauf stehen
        const gemerkt: { id: string; text: string; privat: boolean; ersetzt: boolean }[] = [];
        for (const m of merken) {
          const id = (await c.query(
            "INSERT INTO gedaechtnis (user_id, text, life_area_id, quelle, quelle_chat_id, privat) VALUES ($1, $2, $3, 'gespraech', $4, $5) RETURNING id",
            [req.userId, m.text, bid, ctx.frageId, m.privat])).rows[0].id as string;
          const ersetzt = m.ersetzt ? !!(await c.query("UPDATE gedaechtnis SET ersetzt_am = now(), ersetzt_durch = $2 WHERE id = $1 AND ersetzt_am IS NULL", [m.ersetzt, id])).rowCount : false;
          gemerkt.push({ id, text: m.text, privat: m.privat, ersetzt });
        }
        // Anstehendes: Pearl fragt am Abend des Tages von selbst nach, wie es war
        if (reply.provider === "claude") await anstehendMerken(c, req.userId!, leseAnstehend((reply as ChatReply).anstehend, heuteBerlin), ctx.frageId);
        const grundart = bid ? ((await c.query("SELECT grundart FROM life_areas WHERE id = $1", [bid])).rows[0]?.grundart ?? null) as Grundart | null : null;
        return { ...row, ablage: vid || bid ? { art: vid ? "vorhaben" : "bereich", id: (vid ?? bid)!, name: name!, neu, grundart, aufgaben: obl.length } : null, obl, vid, gemerkt };
      });
      // Private Verknüpfung erst nach dem Commit. In geteilte Schritte schreibt Pearl nie.
      if (saved.vid) for (const oid of saved.obl) await als(pool, req.userId!).query("INSERT INTO vorhaben_hinweise (vorhaben_id, user_id, obligation_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [saved.vid, req.userId, oid]);
      return { id: Number(saved.id), role: "assistant", content: reply.text, sources: reply.sources, createdAt: saved.created_at, ki: reply.provider, ablage: saved.ablage, gemerkt: saved.gemerkt,
        nachgesehen: [...new Set(benutzt.filter((w) => w.ok && w.name !== "termin_vorschlagen").map((w) => w.name))], vorschlaege,
        ...(anhang ? { anhangAblegen: reply.provider === "claude" && (reply as ChatReply).anhangAblegen === true } : {}),
        episode: ctx.episode, kapitel: kapitel ? { thema: kapitel.thema, neu: geteilt } : null, frageId: ctx.frageId,
        oeffnen: reply.provider === "claude" ? (reply as ChatReply).oeffnen ?? null : null };
    });

    // ---------- Gedächtnis: was Pearl über dich weiß ----------
    const gedaechtnisZeile = (g: Record<string, unknown>) => ({
      id: g.id, text: g.text, privat: g.privat, quelle: g.quelle, bereich: g.bereich ?? null, seit: g.created_at,
      ersetztAm: g.ersetzt_am ?? null, zitat: g.zitat ?? null,
    });
    priv.get("/api/gedaechtnis", async (req) => asUser(pool, req.userId!, async (c) => {
      const rows = (await c.query(
        `SELECT g.*, a.name AS bereich, left(m.content, 160) AS zitat FROM gedaechtnis g
           LEFT JOIN life_areas a ON a.id = g.life_area_id LEFT JOIN chat_messages m ON m.id = g.quelle_chat_id
          ORDER BY g.ersetzt_am IS NOT NULL, g.created_at DESC LIMIT 300`)).rows;
      const prefs = (await c.query("SELECT preferences FROM users WHERE id = $1", [req.userId])).rows[0]?.preferences;
      return { aktuell: rows.filter((r) => !r.ersetzt_am).map(gedaechtnisZeile), frueher: rows.filter((r) => r.ersetzt_am).slice(0, 50).map(gedaechtnisZeile), erinnern: erinnernNachBedeutung(prefs) ? "bedeutung" : "neueste" };
    }));
    priv.post("/api/gedaechtnis", async (req, reply) => {
      const text = str(req.body, "text", { max: 300 })!.trim();
      if (!text) throw new HttpError(400, "Bitte schreib, was Pearl wissen soll.");
      const privat = (req.body as { privat?: unknown })?.privat === true;
      const row = await asUser(pool, req.userId!, async (c) => (await c.query(
        "INSERT INTO gedaechtnis (user_id, text, quelle, privat) VALUES ($1, $2, 'du', $3) RETURNING *", [req.userId, text, privat])).rows[0]);
      reply.code(201);
      return gedaechtnisZeile(row);
    });
    priv.patch("/api/gedaechtnis/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const body = (req.body ?? {}) as { text?: unknown; privat?: unknown };
      const text = typeof body.text === "string" ? body.text.trim().slice(0, 300) : null;
      if (text === "") throw new HttpError(400, "Leer geht nicht. Zum Entfernen bitte löschen.");
      return asUser(pool, req.userId!, async (c) => {
        const alt = (await c.query("SELECT * FROM gedaechtnis WHERE id = $1 AND ersetzt_am IS NULL", [id])).rows[0];
        if (!alt) throw new HttpError(404, "Diese Erinnerung gibt es nicht (mehr).");
        const privat = typeof body.privat === "boolean" ? body.privat : alt.privat;
        if (text && text !== alt.text) {
          // Korrektur durch die Person: neue Zeile, die alte bleibt als Verlauf
          const neu = (await c.query(
            "INSERT INTO gedaechtnis (user_id, text, life_area_id, quelle, privat) VALUES ($1, $2, $3, 'du', $4) RETURNING *", [req.userId, text, alt.life_area_id, privat])).rows[0];
          await c.query("UPDATE gedaechtnis SET ersetzt_am = now(), ersetzt_durch = $2 WHERE id = $1", [id, neu.id]);
          return gedaechtnisZeile(neu);
        }
        return gedaechtnisZeile((await c.query("UPDATE gedaechtnis SET privat = $2 WHERE id = $1 RETURNING *", [id, privat])).rows[0]);
      });
    });
    priv.delete("/api/gedaechtnis/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      // Löschen heißt wirklich weg, samt Verlauf dieser Erinnerung
      const n = await asUser(pool, req.userId!, async (c) => (await c.query(
        `WITH RECURSIVE kette AS (SELECT id FROM gedaechtnis WHERE id = $1 UNION SELECT g.id FROM gedaechtnis g JOIN kette k ON g.ersetzt_durch = k.id)
         DELETE FROM gedaechtnis WHERE id IN (SELECT id FROM kette)`, [id])).rowCount);
      if (!n) throw new HttpError(404, "Diese Erinnerung gibt es nicht (mehr).");
      return { geloescht: n };
    });

    zieleRoutes(priv, { pool, server: sys, ai, log: logAction, warn: (m, err) => app.log.warn({ err: (err as Error | undefined)?.message }, m) });
    sendenRoutes(priv, { pool, server: sys, sender: opts.postfachSender ?? null, log: logAction, warn: (m, err) => app.log.warn({ err: (err as Error | undefined)?.message }, m) });

    priv.get("/api/ki-nutzung", async (req) => ({ ki: await kiFuer(req.userId!), heute: await usageToday(sys, req.userId!), sparmodus: await imSparmodus(sys, req.userId!) }));

    // KI-Check für den Betreiber: einmal kurz anklopfen, ohne Nutzerdaten
    priv.post("/api/ki-check", async (req) => {
      await requireAdmin(req.userId!);
      if (ai.name !== "platzhalter" && !(await takeAi(sys, req.userId!, "gespraech"))) throw new HttpError(429, "Für heute ist das Limit erreicht.");
      const started = Date.now();
      const r = await ai.ping();
      return { ...r, ki: ai.name, ms: Date.now() - started };
    });

    // KI-Kosten für den Betreiber: Budget, Verlauf und wer wie viel nutzt (diesen Monat)
    priv.get("/api/admin/ki-kosten", async (req) => {
      await requireAdmin(req.userId!);
      const now = new Date();
      const tag = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
      const b = budgets(), a = await ausgaben(sys, now);
      const summe = `count(DISTINCT a.user_id)::int AS personen, coalesce(sum(a.calls), 0)::int AS aufrufe, coalesce(sum(a.input_tokens + a.cache_read_tokens + a.cache_write_tokens), 0)::bigint AS ein,
        coalesce(sum(a.output_tokens), 0)::bigint AS aus, coalesce(sum(a.kosten_mikroeur), 0)::bigint AS kosten`;
      const zeile = (r: any) => ({ aufrufe: r.aufrufe, tokensEin: Number(r.ein), tokensAus: Number(r.aus), eur: eurAusMikro(r.kosten) });
      const arten = (await sys.query(`SELECT a.kind, ${summe} FROM ai_usage a WHERE a.day >= date_trunc('month', $1::date) GROUP BY a.kind ORDER BY kosten DESC`, [tag])).rows;
      const tage = (await sys.query(`SELECT a.day::text AS tag, ${summe} FROM ai_usage a WHERE a.day > $1::date - 30 GROUP BY a.day ORDER BY a.day`, [tag])).rows;
      const nutzer = (await sys.query(
        `SELECT u.email, u.plan, u.is_admin, (u.plan = 'free' AND NOT u.is_admin AND u.probe_bis > now()) AS probe, u.kennenlernen, ${summe}
           FROM ai_usage a JOIN users u ON u.id = a.user_id WHERE a.day >= date_trunc('month', $1::date)
          GROUP BY u.id ORDER BY kosten DESC, aufrufe DESC LIMIT 100`, [tag])).rows;
      return {
        modell: ai.name === "claude" ? preisliste((ai as { transport?: { modell: string } }).transport?.modell ?? "").modell : null,
        budget: {
          tag: { eur: eurAusMikro(a.tag), limit: b.tag },
          monat: { eur: eurAusMikro(a.monat), limit: b.monat },
          free: { eur: eurAusMikro(a.free), limit: b.free },
        },
        arten: arten.map((r) => ({ art: r.kind, ...zeile(r) })),
        tage: tage.map((r) => ({ tag: r.tag, ...zeile(r) })),
        nutzer: nutzer.map((r) => ({ email: r.email, tarif: r.is_admin ? "betreiber" : r.probe ? (r.kennenlernen ? "kennenlernen" : "probe") : r.plan, ...zeile(r) })),
      };
    });

    // Plattenplatz für den Betreiber
    priv.get("/api/admin/platz", async (req) => {
      await requireAdmin(req.userId!);
      return await platz(opts.filesDir);
    });

    // Tarif setzen, solange es noch keine Bezahlung in der App gibt: nur der Betreiber
    priv.patch("/api/admin/plan", async (req) => {
      await requireAdmin(req.userId!);
      const email = str(req.body, "email", { max: 200 })!.trim().toLowerCase();
      const { plan } = (req.body ?? {}) as { plan?: unknown };
      if (!isPlan(plan)) throw new HttpError(400, "Unbekannter Tarif.");
      const r = await sys.query("UPDATE users SET plan = $2 WHERE lower(email) = $1 RETURNING id", [email, plan]);
      if (!r.rowCount) throw new HttpError(404, "Kein Konto mit dieser Adresse.");
      await logAction(r.rows[0].id, null, "tarif_geaendert", { plan }, "ok");
      return { ok: true, plan };
    });

    // ---------- Faire Plätze ----------
    // Hinter dem Schalter FAIRE_PLAETZE=1, standardmäßig aus: ohne ihn gibt es die Routen nicht, und die Tarifkarte zeigt nichts.
    const fairOderWeg = () => { if (!faireAn()) throw new HttpError(404, "Nicht gefunden."); };
    // Studienrabatt vormerken. Den Nachweis prüft später ein Dienst wie UNiDAYS, wir sammeln keine Ausweise.
    priv.post("/api/studi/vormerken", async (req) => {
      fairOderWeg();
      await sys.query("UPDATE users SET studi_vorgemerkt = coalesce(studi_vorgemerkt, now()) WHERE id = $1", [req.userId]);
      await logAction(req.userId!, null, "studi_vorgemerkt", {}, "ok");
      return { ok: true, vorgemerkt: true };
    });
    priv.delete("/api/studi/vormerken", async (req) => {
      fairOderWeg();
      await sys.query("UPDATE users SET studi_vorgemerkt = NULL WHERE id = $1", [req.userId]);
      return { ok: true, vorgemerkt: false };
    });

    // Freie Plätze: vergibt nur der Betreiber, auf Bestätigung einer Partnerorganisation. Gespeichert wird nur die Organisation.
    priv.get("/api/admin/freie-plaetze", async (req) => {
      fairOderWeg();
      await requireAdmin(req.userId!);
      const liste = (await sys.query("SELECT email, freier_platz_partner AS partner, freier_platz_seit AS seit FROM users WHERE freier_platz_partner IS NOT NULL ORDER BY freier_platz_seit")).rows;
      const studi = Number((await sys.query("SELECT count(*) AS n FROM users WHERE studi_vorgemerkt IS NOT NULL")).rows[0].n);
      return { kontingent: await freiePlaetze(sys), liste, studiVorgemerkt: studi };
    });
    priv.put("/api/admin/freier-platz", async (req) => {
      fairOderWeg();
      await requireAdmin(req.userId!);
      const email = str(req.body, "email", { max: 200 })!.trim().toLowerCase();
      const partner = str(req.body, "partner", { max: 120 })!.trim();
      if (partner.length < 2) throw new HttpError(400, "Bitte die Partnerorganisation angeben.");
      const u = (await sys.query("SELECT id, freier_platz_partner, abo_id, abo_status FROM users WHERE lower(email) = $1", [email])).rows[0];
      if (!u) throw new HttpError(404, "Kein Konto mit dieser Adresse.");
      if (u.abo_id && ["active", "trialing", "past_due", "incomplete"].includes(u.abo_status)) throw new HttpError(409, "Dieses Konto hat ein laufendes Abo. Bitte erst dort kündigen.");
      if (!u.freier_platz_partner && (await freiePlaetze(sys)).frei < 1) throw new HttpError(409, "Gerade ist kein freier Platz übrig.");
      await sys.query("UPDATE users SET plan = $2, freier_platz_partner = $3, freier_platz_seit = coalesce(freier_platz_seit, now()) WHERE id = $1", [u.id, FREIER_PLATZ_PLAN, partner]);
      await logAction(u.id, null, "freier_platz_vergeben", { partner }, "ok");
      return { ok: true, kontingent: await freiePlaetze(sys) };
    });
    priv.delete("/api/admin/freier-platz", async (req) => {
      fairOderWeg();
      await requireAdmin(req.userId!);
      const email = str(req.body, "email", { max: 200 })!.trim().toLowerCase();
      const r = await sys.query("UPDATE users SET plan = CASE WHEN abo_id IS NULL THEN 'free' ELSE plan END, freier_platz_partner = NULL, freier_platz_seit = NULL WHERE lower(email) = $1 AND freier_platz_partner IS NOT NULL RETURNING id", [email]);
      if (!r.rowCount) throw new HttpError(404, "Kein freier Platz mit dieser Adresse.");
      await logAction(r.rows[0].id, null, "freier_platz_beendet", {}, "ok");
      return { ok: true, kontingent: await freiePlaetze(sys) };
    });

    // ---------- Bezahlen ----------
    const appBase = (req: FastifyRequest) => process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") || `${req.protocol}://${req.host}`;
    async function stripeKunde(userId: string): Promise<{ customerId: string; probeBis: Date | null; aboAktiv: boolean }> {
      // Wer im Kennenlernen bucht, zahlt ab sofort (keine Gratistage). Nur alte Testphasen und Beta-Codes laufen erst aus.
      const u = (await sys.query("SELECT email, display_name, CASE WHEN kennenlernen THEN NULL ELSE probe_bis END AS probe_bis, stripe_customer_id, abo_id, abo_status FROM users WHERE id = $1", [userId])).rows[0];
      let customerId: string = u.stripe_customer_id;
      if (!customerId) {
        customerId = await opts.zahlung!.kunde({ userId, email: u.email, name: u.display_name });
        await sys.query("UPDATE users SET stripe_customer_id = coalesce(stripe_customer_id, $2) WHERE id = $1", [userId, customerId]);
      }
      return { customerId, probeBis: u.probe_bis, aboAktiv: !!u.abo_id && ["active", "trialing", "past_due", "incomplete"].includes(u.abo_status) };
    }

    // Tarif buchen: führt zu Stripe Checkout. Wer schon ein Abo hat, wechselt im Kundenportal.
    priv.post("/api/abo/checkout", async (req) => {
      if (!opts.zahlung) throw new HttpError(503, "Buchen geht hier, sobald Pearl startet.");
      const { plan, intervall = "monat" } = (req.body ?? {}) as { plan?: unknown; intervall?: unknown };
      if (!isBezahlPlan(plan)) throw new HttpError(400, "Unbekannter Tarif.");
      if (!isIntervall(intervall)) throw new HttpError(400, "Pearl gibt es zurzeit nur monatlich.");
      if (faireAn() && (await sys.query("SELECT freier_platz_partner FROM users WHERE id = $1", [req.userId])).rows[0]?.freier_platz_partner) throw new HttpError(409, "Du hast einen freien Platz, da gibt es nichts zu buchen.");
      const k = await stripeKunde(req.userId!);
      const base = appBase(req);
      if (k.aboAktiv) return { url: (await opts.zahlung.portal({ customerId: k.customerId, returnUrl: `${base}/#mehr` })).url, portal: true };
      const r = await opts.zahlung.checkout({
        userId: req.userId!, customerId: k.customerId, plan, intervall,
        partnerCode: (await partnerStand(req.userId!))?.code ?? null,
        trialEnd: k.probeBis,
        successUrl: `${base}/?abo=danke#mehr`, cancelUrl: `${base}/#mehr`,
      });
      await logAction(req.userId!, null, "checkout_gestartet", { plan, intervall }, "ok");
      return { url: r.url, portal: false };
    });

    // Kundenportal: Tarif wechseln, Zahlungsart, Rechnungen, kündigen
    priv.post("/api/abo/portal", async (req) => {
      if (!opts.zahlung) throw new HttpError(503, "Bezahlen ist nicht eingerichtet.");
      const u = (await sys.query("SELECT stripe_customer_id FROM users WHERE id = $1", [req.userId])).rows[0];
      if (!u?.stripe_customer_id) throw new HttpError(404, "Du hast noch kein Abo.");
      return { url: (await opts.zahlung.portal({ customerId: u.stripe_customer_id, returnUrl: `${appBase(req)}/#mehr` })).url };
    });

    // ---------- Creator-Code ----------
    // Wer über welchen Creator kam. Ändern geht nur, solange noch kein Abo gebucht wurde.
    async function partnerStand(userId: string) {
      const r = (await sys.query("SELECT p.code, p.name, u.abo_id FROM users u JOIN partner p ON p.id = u.partner_id WHERE u.id = $1", [userId])).rows[0];
      return r ? { code: r.code as string, name: r.name as string, rabatt: PARTNER_RABATT, monate: PARTNER_MONATE, fest: !!r.abo_id } : null;
    }
    priv.put("/api/partner/code", async (req) => {
      const code = str(req.body, "code", { max: 40 })!;
      throttle(`partnercode|${req.userId}`);
      const u = (await sys.query("SELECT abo_id FROM users WHERE id = $1", [req.userId])).rows[0];
      if (u?.abo_id) throw new HttpError(409, "Einen Creator-Code kannst du nur vor der ersten Buchung eintragen.");
      const p = await partnerZuCode(sys, code);
      if (!p) throw new HttpError(404, "Diesen Creator-Code kennen wir nicht.");
      await sys.query("UPDATE users SET partner_id = $2, partner_seit = now() WHERE id = $1", [req.userId, p.id]);
      await logAction(req.userId!, null, "creator_code_eingetragen", { code: p.code }, "ok");
      return { partner: await partnerStand(req.userId!) };
    });
    priv.delete("/api/partner/code", async (req) => {
      const r = await sys.query("UPDATE users SET partner_id = NULL, partner_seit = NULL WHERE id = $1 AND abo_id IS NULL RETURNING id", [req.userId]);
      if (!r.rowCount) throw new HttpError(409, "Nach der ersten Buchung bleibt der Creator-Code fest.");
      return { partner: null };
    });

    // Betreiber: Partner anlegen, Zahlen sehen, auszahlen, pausieren
    priv.post("/api/admin/partner", async (req) => {
      await requireAdmin(req.userId!);
      const code = normCode(str(req.body, "code", { max: 40 })!);
      if (!istPartnerCode(code)) throw new HttpError(400, "Der Code braucht 3 bis 20 Buchstaben oder Ziffern und darf nicht mit BETA beginnen.");
      const name = str(req.body, "name", { max: 80 })!.trim();
      const kontakt = str(req.body, "kontakt", { optional: true, max: 200 })?.trim() || null;
      const notiz = str(req.body, "notiz", { optional: true, max: 500 })?.trim() || null;
      const b = (req.body ?? {}) as Record<string, unknown>;
      const betaPlaetze = Number(b.betaPlaetze ?? 0), betaWelle = b.betaWelle === undefined || b.betaWelle === null || b.betaWelle === "" ? null : Number(b.betaWelle);
      if (!Number.isInteger(betaPlaetze) || betaPlaetze < 0 || betaPlaetze > 1000) throw new HttpError(400, "Beta-Plätze zwischen 0 und 1000.");
      if (betaWelle !== null && (!Number.isInteger(betaWelle) || betaWelle < 0 || betaWelle > 20)) throw new HttpError(400, "Welle muss zwischen 0 und 20 liegen.");
      const token = neuerEinblick();
      const r = await sys.query("INSERT INTO partner (code, name, kontakt, notiz, einblick_hash, beta_plaetze, beta_welle) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (code) DO NOTHING RETURNING id",
        [code, name, kontakt, notiz, einblickHash(token), betaPlaetze, betaWelle]);
      if (!r.rowCount) throw new HttpError(409, "Diesen Code gibt es schon.");
      await logAction(req.userId!, null, "partner_angelegt", { code }, "ok");
      // Den Einblick-Link gibt es nur in dieser Antwort
      return { id: r.rows[0].id, code, einblick: `${appBase(req)}/#partner/${token}` };
    });
    priv.get("/api/admin/partner", async (req) => {
      await requireAdmin(req.userId!);
      const rows = (await sys.query("SELECT id, code, name, kontakt, notiz, beta_plaetze, beta_welle, vertrag_am, pausiert_at, created_at FROM partner ORDER BY created_at")).rows;
      return { partner: await Promise.all(rows.map(async (p) => ({ id: p.id, code: p.code, name: p.name, kontakt: p.kontakt, notiz: p.notiz, betaPlaetze: p.beta_plaetze, betaWelle: p.beta_welle,
        vertragAm: p.vertrag_am ? isoDay(p.vertrag_am) : null, pausiert: !!p.pausiert_at, ...(await partnerZahlen(sys, p.id)) }))) };
    });
    priv.patch("/api/admin/partner/:id", async (req) => {
      await requireAdmin(req.userId!);
      const id = uuidParam((req.params as { id: string }).id);
      const b = (req.body ?? {}) as Record<string, unknown>;
      if (b.betaPlaetze !== undefined && (!Number.isInteger(b.betaPlaetze) || Number(b.betaPlaetze) < 0 || Number(b.betaPlaetze) > 1000)) throw new HttpError(400, "Beta-Plätze zwischen 0 und 1000.");
      if (b.vertragAm !== undefined && b.vertragAm !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(b.vertragAm))) throw new HttpError(400, "Datum bitte als JJJJ-MM-TT.");
      const r = await sys.query(
        `UPDATE partner SET beta_plaetze = coalesce($2, beta_plaetze),
           vertrag_am = CASE WHEN $3::boolean THEN $4::date ELSE vertrag_am END,
           pausiert_at = CASE WHEN $5::boolean IS NULL THEN pausiert_at WHEN $5 THEN coalesce(pausiert_at, now()) ELSE NULL END
         WHERE id = $1 RETURNING id`,
        [id, b.betaPlaetze ?? null, b.vertragAm !== undefined, b.vertragAm ?? null, typeof b.pausiert === "boolean" ? b.pausiert : null]);
      if (!r.rowCount) throw new HttpError(404, "Nicht gefunden");
      return { ok: true };
    });
    // Alles Fällige als ausgezahlt markieren (Überweisung mit Gutschrift läuft außerhalb der App)
    priv.post("/api/admin/partner/:id/auszahlung", async (req) => {
      await requireAdmin(req.userId!);
      const id = uuidParam((req.params as { id: string }).id);
      const ref = str(req.body, "referenz", { max: 120 })!.trim();
      const r = (await sys.query(
        `UPDATE partner_provisionen SET ausgezahlt_at = now(), auszahlung_ref = $2
          WHERE partner_id = $1 AND ausgezahlt_at IS NULL AND storniert_at IS NULL AND faellig_ab <= now()
          RETURNING provision_cent`, [id, ref])).rows;
      const summe = r.reduce((a, x) => a + Number(x.provision_cent), 0);
      await logAction(req.userId!, null, "partner_ausgezahlt", { partner: id, cent: summe, referenz: ref }, "ok");
      return { zahlungen: r.length, summeCent: summe };
    });
    // Rückerstattung: Provision einer Rechnung zurücknehmen, solange sie nicht ausgezahlt ist
    priv.post("/api/admin/partner/storno", async (req) => {
      await requireAdmin(req.userId!);
      const inv = str(req.body, "rechnung", { max: 80 })!.trim();
      const r = await sys.query("UPDATE partner_provisionen SET storniert_at = now() WHERE stripe_invoice = $1 AND storniert_at IS NULL AND ausgezahlt_at IS NULL RETURNING id", [inv]);
      if (!r.rowCount) throw new HttpError(409, "Keine offene Provision zu dieser Rechnung.");
      return { ok: true };
    });

    // Kündigungsbutton (§ 312k BGB): „Verträge hier kündigen“ → Bestätigungsseite → „Jetzt kündigen“.
    // Gekündigt wird ordentlich zum Ende der bezahlten Zeit; danach Free, Daten bleiben.
    priv.post("/api/abo/kuendigen", async (req) => {
      if (!opts.zahlung) throw new HttpError(503, "Bezahlen ist nicht eingerichtet.");
      const r = await kuendigeAbo({ userId: req.userId! }, null, null, "app");
      if (!r.gefunden) throw new HttpError(404, "Du hast kein laufendes Abo.");
      return { ok: true, eingang: r.eingang.toISOString(), bis: r.bis?.toISOString() ?? null, email: r.email, mail: r.mail };
    });

    // ---------- Beta 1 ----------
    // Die eine Frage, die gerade dran ist (oder null). Nur für Beta-Tester.
    priv.get("/api/beta/frage", async (req) => asUser(pool, req.userId!, async (c) => {
      const frage = await naechsteFrage(c, req.userId!);
      // Seit dem Preiskonzept vom 13.12.2026 gibt es keinen Gründerpreis mehr, also auch keinen Hinweis auf den Gründerplatz
      const g = (await c.query("SELECT beta_welle, beta_seit FROM users WHERE id = $1 AND beta_welle IS NOT NULL", [req.userId])).rows[0];
      // tester: ab Tag 1 bis Woche 5 ein leiser Weg für Rückmeldungen in Jetzt
      return { frage, gruenderplatz: false, tester: !!g && betaTag(new Date(g.beta_seit)) >= 1 && betaTag(new Date(g.beta_seit)) <= 35 };
    }));

    priv.post("/api/beta/antwort", async (req) => {
      const frage = str(req.body, "frage", { max: 40 })!;
      const antwort = str(req.body, "antwort", { max: 2000 })!;
      const kommentar = str(req.body, "kommentar", { optional: true, max: 2000 })?.trim() || null;
      const bezugRaw = str(req.body, "bezug", { optional: true, max: 40 });
      const bezug = bezugRaw ? uuidParam(bezugRaw) : null;
      if (!FRAGE_IDS.has(frage) || !pruefeAntwort(frage, antwort)) throw new HttpError(400, "Diese Antwort passt nicht zur Frage.");
      if ((frage === "brief") !== !!bezug) throw new HttpError(400, "Diese Antwort passt nicht zur Frage.");
      await asUser(pool, req.userId!, async (c) => {
        const u = (await c.query("SELECT beta_welle FROM users WHERE id = $1", [req.userId])).rows[0];
        if (u?.beta_welle == null) throw new HttpError(403, "Die Fragen gibt es nur in der Beta.");
        await c.query("INSERT INTO beta_antworten (user_id, frage, bezug, antwort, kommentar) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING", [req.userId, frage, bezug, antwort.trim(), kommentar]);
      });
      return { ok: true };
    });

    // Rückmeldung: ein freier Satz an den Betreiber, für alle. Der Betreiber bekommt eine Mitteilung.
    priv.post("/api/rueckmeldung", async (req) => {
      const text = str(req.body, "text", { max: 2000 })!.trim();
      const ort = str(req.body, "ort", { optional: true, max: 40 })?.trim() || null;
      if (!text) throw new HttpError(400, "Schreib einfach einen Satz.");
      throttle(`rueckmeldung|${req.userId}`);
      await asUser(pool, req.userId!, (c) => c.query("INSERT INTO rueckmeldungen (user_id, text, ort) VALUES ($1, $2, $3)", [req.userId, text, ort]));
      if (opts.push) {
        const u = (await sys.query("SELECT display_name, email FROM users WHERE id = $1", [req.userId])).rows[0];
        const wer = ((u?.display_name || u?.email?.split("@")[0] || "Jemand") as string).split(/\s+/)[0];
        const admins = (await sys.query("SELECT id FROM users WHERE is_admin AND id <> $1", [req.userId])).rows;
        for (const a of admins) sendToUser(sys, a.id, { title: "Neue Rückmeldung", body: `${wer}: ${text.length > 120 ? `${text.slice(0, 117)}…` : text}`, url: "/#beta", tag: "rueckmeldung" }, opts.push).catch(() => {});
      }
      return { ok: true };
    });
    priv.get("/api/admin/rueckmeldungen", async (req) => {
      await requireAdmin(req.userId!);
      const rows = (await sys.query(
        `SELECT r.id, r.text, r.ort, r.created_at, u.display_name, u.email, u.beta_welle FROM rueckmeldungen r JOIN users u ON u.id = r.user_id ORDER BY r.created_at DESC LIMIT 100`)).rows;
      return { rueckmeldungen: rows.map((r) => ({ id: r.id, text: r.text, ort: r.ort, at: r.created_at, name: r.display_name ?? null, email: r.email, welle: r.beta_welle })) };
    });

    // Pearl vormerken (früher Gründerplatz): ohne Zahlung, nur als Zeichen. Beta-Tester und Betreiber.
    const RESERVIERBAR = ["pearl"] as const;
    async function reservierungStand(userId: string) {
      const u = (await sys.query("SELECT beta_welle, is_admin FROM users WHERE id = $1", [userId])).rows[0];
      const r = await asUser(pool, userId, async (c) => (await c.query("SELECT plan, updated_at FROM beta_reservierungen")).rows[0]);
      return {
        darf: u?.beta_welle != null || !!u?.is_admin,
        plan: r?.plan ?? null, seit: r?.updated_at ?? null,
        plaene: plaene().filter((p) => (RESERVIERBAR as readonly string[]).includes(p.id)).map((p) => ({ id: p.id, name: p.name, text: p.text, preis: p.preis, jahrespreis: p.jahrespreis })),
      };
    }
    priv.get("/api/beta/reservierung", async (req) => reservierungStand(req.userId!));
    priv.put("/api/beta/reservierung", async (req) => {
      const plan = str(req.body, "plan", { max: 20 })!;
      if (!(RESERVIERBAR as readonly string[]).includes(plan)) throw new HttpError(400, "Unbekannte Stufe.");
      if (!(await reservierungStand(req.userId!)).darf) throw new HttpError(403, "Vormerken gibt es gerade nur in der Beta.");
      await asUser(pool, req.userId!, (c) => c.query(
        "INSERT INTO beta_reservierungen (user_id, plan) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET plan = EXCLUDED.plan, updated_at = now()", [req.userId, plan]));
      await logAction(req.userId!, null, "gruenderplatz_reserviert", { plan }, "ok");
      return reservierungStand(req.userId!);
    });
    priv.delete("/api/beta/reservierung", async (req) => {
      await asUser(pool, req.userId!, (c) => c.query("DELETE FROM beta_reservierungen"));
      await logAction(req.userId!, null, "gruenderplatz_zurueckgezogen", {}, "ok");
      return reservierungStand(req.userId!);
    });

    // Betreiber: Codes anlegen (Klartext nur in dieser Antwort), auflisten, sperren; Wochenzahlen
    priv.post("/api/admin/beta/codes", async (req) => {
      await requireAdmin(req.userId!);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const welle = Number(b.welle), anzahl = Number(b.anzahl ?? 1), gueltigTage = Number(b.gueltigTage ?? 21), pearlTage = Number(b.pearlTage ?? 30);
      if (!Number.isInteger(welle) || welle < 0 || welle > 20) throw new HttpError(400, "Welle muss zwischen 0 und 20 liegen.");
      if (!Number.isInteger(anzahl) || anzahl < 1 || anzahl > 50) throw new HttpError(400, "Höchstens 50 Codes auf einmal.");
      if (!Number.isInteger(gueltigTage) || gueltigTage < 1 || gueltigTage > 90) throw new HttpError(400, "Gültigkeit zwischen 1 und 90 Tagen.");
      if (!Number.isInteger(pearlTage) || pearlTage < 1 || pearlTage > 120) throw new HttpError(400, "Pearl-Zeit zwischen 1 und 120 Tagen.");
      const notizen = Array.isArray(b.notizen) ? b.notizen.map((n) => String(n ?? "").trim().slice(0, 80)) : [];
      const codes: { id: string; code: string; notiz: string | null }[] = [];
      for (let i = 0; i < anzahl; i++) {
        const code = neuerBetaCode();
        const notiz = notizen[i] || null;
        const r = await sys.query("INSERT INTO beta_codes (code_hash, welle, notiz, pearl_tage, expires_at) VALUES ($1, $2, $3, $4, now() + make_interval(days => $5)) RETURNING id",
          [betaCodeHash(code), welle, notiz, pearlTage, gueltigTage]);
        codes.push({ id: r.rows[0].id, code, notiz });
      }
      await logAction(req.userId!, null, "beta_codes_angelegt", { welle, anzahl }, "ok");
      return { codes };
    });
    priv.get("/api/admin/beta/codes", async (req) => {
      await requireAdmin(req.userId!);
      const rows = (await sys.query(
        `SELECT b.id, b.welle, b.notiz, b.pearl_tage, b.expires_at, b.revoked_at, b.used_at, u.email FROM beta_codes b LEFT JOIN users u ON u.id = b.used_by ORDER BY b.welle, b.created_at`)).rows;
      return { codes: rows.map((r) => ({ id: r.id, welle: r.welle, notiz: r.notiz, pearlTage: r.pearl_tage, bis: r.expires_at, email: r.email ?? null,
        status: r.revoked_at ? "gesperrt" : r.used_at ? "eingeloest" : new Date(r.expires_at) < new Date() ? "abgelaufen" : "offen" })) };
    });
    priv.delete("/api/admin/beta/codes/:id", async (req) => {
      await requireAdmin(req.userId!);
      const id = uuidParam((req.params as { id: string }).id);
      const r = await sys.query("UPDATE beta_codes SET revoked_at = now() WHERE id = $1 AND used_at IS NULL AND revoked_at IS NULL RETURNING id", [id]);
      if (!r.rowCount) throw new HttpError(409, "Der Code ist schon eingelöst oder gesperrt.");
      return { ok: true };
    });
    priv.get("/api/admin/beta/woche", async (req) => {
      await requireAdmin(req.userId!);
      const w = (req.query as { welle?: string }).welle;
      const welle = w === undefined || w === "" ? null : Number(w);
      if (welle !== null && (!Number.isInteger(welle) || welle < 0 || welle > 20)) throw new HttpError(400, "Unbekannte Welle.");
      return wochenzahlen(sys, welle);
    });

    // ---------- Postfächer ----------
    priv.get("/api/mail-accounts", async (req) => {
      const rows = await asUser(pool, req.userId!, async (c) =>
        (await c.query("SELECT id, provider, email, last_sync_at, last_error, created_at FROM mail_accounts ORDER BY created_at")).rows,
      );
      return rows.map((a) => ({ id: a.id, provider: a.provider, email: a.email, lastSyncAt: a.last_sync_at, lastError: a.last_error }));
    });

    priv.post("/api/mail-accounts", async (req, reply) => {
      await brauche(req.userId!, "postfach");
      if (!opts.mail) throw new HttpError(503, "Postfächer sind gerade nicht verfügbar.");
      const email = str(req.body, "email", { max: 200 })!.trim().toLowerCase();
      if (!/^[^@\s]+@(icloud|me|mac)\.com$/.test(email)) throw new HttpError(400, "Bitte eine iCloud-Adresse (@icloud.com, @me.com oder @mac.com) angeben.");
      const appPassword = str(req.body, "appPassword", { max: 100 })!.replace(/\s/g, "");
      const creds = { host: ICLOUD.host, port: ICLOUD.port, username: email, password: appPassword };
      try {
        await opts.mail.verify(creds);
      } catch {
        throw new HttpError(400, "Die Anmeldung bei iCloud hat nicht geklappt. Bitte prüfe die Adresse und das App-Passwort.");
      }
      const row = await asUser(pool, req.userId!, async (c) =>
        (await c.query(
          `INSERT INTO mail_accounts (user_id, provider, email, host, port, username, secret_enc)
           VALUES ($1, 'icloud', $2, $3, $4, $2, $5)
           ON CONFLICT (user_id, email) DO UPDATE SET secret_enc = EXCLUDED.secret_enc, last_error = NULL
           RETURNING id, email`,
          [req.userId, email, ICLOUD.host, ICLOUD.port, sealSecret(appPassword, req.userId!)],
        )).rows[0],
      );
      await logAction(req.userId!, null, "postfach_verbunden", { title: `Postfach ${email} verbunden` }, "ok");
      const fetcher = opts.mail;
      // Erster Abruf gleich, in mehreren Schüben bis die letzten 30 Tage da sind (je Schub höchstens 200), dann sofort lesen:
      // So hat Pearl nach wenigen Minuten ein erstes Bild, statt auf den nächsten Takt zu warten.
      void (async () => {
        for (let i = 0; i < 6; i++) if ((await syncAccount(sys, req.userId!, row.id, fetcher)) < 200) break;
        // Durchsehen ist für Neues gedacht: Ältere Post ordnet Pearl selbst (und das Große Aufräumen), statt 700 Karten zum Wischen
        await asUser(pool, req.userId!, (c) => c.query("UPDATE documents SET gesehen_am = now() WHERE source = 'mail' AND gesehen_am IS NULL AND received_at < now() - interval '3 days'"));
        void app.leser.kick();
      })().catch((err) => app.log.warn({ err: err.message }, "Erster Abruf fehlgeschlagen"));
      return reply.status(201).send({ id: row.id, email: row.email });
    });

    priv.post("/api/mail-accounts/:id/sync", async (req) => {
      await brauche(req.userId!, "postfach");
      if (!opts.mail) throw new HttpError(503, "Postfächer sind gerade nicht verfügbar.");
      const id = uuidParam((req.params as { id: string }).id);
      const exists = await asUser(pool, req.userId!, async (c) => (await c.query("SELECT 1 FROM mail_accounts WHERE id = $1", [id])).rowCount);
      if (!exists) throw new HttpError(404, "Nicht gefunden");
      try {
        return { neu: await syncAccount(sys, req.userId!, id, opts.mail) };
      } catch {
        throw new HttpError(502, "Das Postfach war gerade nicht erreichbar. Ich versuche es später noch einmal.");
      }
    });

    priv.delete("/api/mail-accounts/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const row = await asUser(pool, req.userId!, async (c) => (await c.query("DELETE FROM mail_accounts WHERE id = $1 RETURNING email", [id])).rows[0]);
      if (!row) throw new HttpError(404, "Nicht gefunden");
      await logAction(req.userId!, null, "postfach_getrennt", { title: `Postfach ${row.email} getrennt` }, "ok");
      return { ok: true };
    });



    // ---------- Push-Mitteilungen ----------
    priv.get("/api/push", async (req) => {
      const vapid = await getVapid(sys);
      const r = await asUser(pool, req.userId!, async (c) => ({
        devices: (await c.query("SELECT count(*)::int AS n FROM push_subscriptions")).rows[0].n,
      }));
      const u = (await als(pool, req.userId!).query("SELECT push_morning FROM users WHERE id = $1", [req.userId])).rows[0];
      return { publicKey: vapid.publicKey, devices: r.devices, morning: u.push_morning };
    });

    priv.post("/api/push/subscribe", async (req) => {
      const b = req.body as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
      const endpoint = typeof b?.endpoint === "string" ? b.endpoint : "";
      const p256dh = typeof b?.keys?.p256dh === "string" ? b.keys.p256dh : "";
      const auth = typeof b?.keys?.auth === "string" ? b.keys.auth : "";
      if (!isAllowedEndpoint(endpoint) || endpoint.length > 1000) throw new HttpError(400, "Dieses Gerät kann keine Mitteilungen empfangen.");
      if (!/^[A-Za-z0-9_-]{20,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{10,100}$/.test(auth)) throw new HttpError(400, "Ungültige Geräte-Schlüssel.");
      // Ein Gerät gehört immer dem, der zuletzt darauf angemeldet ist
      await sys.query(
        `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent`,
        [req.userId, endpoint, p256dh, auth, String(req.headers["user-agent"] ?? "").slice(0, 300)],
      );
      return { ok: true };
    });

    priv.post("/api/push/unsubscribe", async (req) => {
      const endpoint = str(req.body, "endpoint", { optional: true, max: 1000 });
      await asUser(pool, req.userId!, (c) =>
        endpoint ? c.query("DELETE FROM push_subscriptions WHERE endpoint = $1", [endpoint]) : c.query("DELETE FROM push_subscriptions"));
      return { ok: true };
    });

    priv.patch("/api/push", async (req) => {
      const morning = (req.body as { morning?: unknown } | null)?.morning;
      if (typeof morning !== "boolean") throw new HttpError(400, "Feld morning fehlt");
      await als(pool, req.userId!).query("UPDATE users SET push_morning = $2 WHERE id = $1", [req.userId, morning]);
      return { ok: true };
    });

    priv.post("/api/push/test", async (req) => {
      if (!opts.push) throw new HttpError(503, "Mitteilungen sind auf diesem Server nicht eingerichtet.");
      const n = await sendToUser(sys, req.userId!, { title: "Pearl", body: "So sehen Mitteilungen von mir aus. Ich melde mich nur, wenn etwas wichtig ist.", url: "/#jetzt", tag: "test" }, opts.push);
      if (!n) throw new HttpError(502, "Das hat nicht geklappt. Schalte Mitteilungen bitte noch einmal aus und ein.");
      return { sent: n };
    });

    // ---------- Onboarding ----------
    priv.get("/api/onboarding", async (req) => ({ catalog: CATALOG, questions: QUESTIONS, tiers: TIERS, ki: (await kiFuer(req.userId!)) === "claude", introMax: INTRO_MAX }));

    priv.post("/api/onboarding", async (req) => {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length < 80).slice(0, 100) : []);
      const tier = typeof b.tier === "string" && (TIERS as readonly string[]).includes(b.tier) ? b.tier : "versteht";
      const displayName = str(b, "displayName", { optional: true, max: 80 })?.trim() || null;
      const anrede = b.anrede === "sie" ? "sie" : "du";
      const ruhe = b.ruhe === "viel" ? "viel" : b.ruhe === "wenig" ? "wenig" : "normal";
      const anliegen = str(b, "anliegen", { optional: true, max: 2000 })?.trim() || null;
      const areas = resolveAreas(list(b.situations), list(b.eigene));
      const ans = resolveAnswers(list(b.situations), (b.antworten && typeof b.antworten === "object" ? b.antworten : {}) as Record<string, unknown>);
      const created = await asUser(pool, req.userId!, async (c) => {
        const areaIds = new Map<string, string>();
        for (const name of areas) {
          const existing = (await c.query("SELECT id FROM life_areas WHERE lower(name) = lower($1) LIMIT 1", [name])).rows[0];
          areaIds.set(name, existing?.id ?? (await c.query("INSERT INTO life_areas (user_id, name, created_by) VALUES ($1, $2, 'nutzer') RETURNING id", [req.userId, name])).rows[0].id);
        }
        let tasks = 0;
        for (const t of ans.tasks) {
          if ((await c.query("SELECT 1 FROM obligations WHERE status = 'offen' AND lower(title) = lower($1)", [t.title])).rowCount) continue;
          await c.query("INSERT INTO obligations (user_id, kind, title, due_at, life_area_id) VALUES ($1, $2, $3, $4, $5)",
            [req.userId, t.kind, t.title, t.dueAt, areaIds.get(t.area) ?? null]);
          tasks++;
        }
        for (const a of ans.actors) {
          if ((await c.query("SELECT 1 FROM actors WHERE lower(name) = lower($1)", [a.name])).rowCount) continue;
          await c.query("INSERT INTO actors (user_id, kind, name, life_area_id) VALUES ($1, $2, $3, $4)", [req.userId, a.kind, a.name, areaIds.get(a.area) ?? null]);
        }
        // Was den Nutzer beschäftigt, landet im Gespräch: Dort greift die KI es auf
        if (anliegen) {
          await c.query("INSERT INTO chat_messages (user_id, role, content) VALUES ($1, 'user', $2)", [req.userId, `Was mich gerade beschäftigt: ${anliegen}`]);
        }
        await c.query(
          `UPDATE users SET autonomy_tier = $2, display_name = COALESCE($3, display_name),
             preferences = preferences || jsonb_build_object('onboarded', true, 'anrede', $4::text, 'meldungen', $5::text, 'lebenslagen', $6::jsonb, 'antworten', COALESCE(preferences->'antworten', '{}'::jsonb) || $7::jsonb)
           WHERE id = $1`,
          [req.userId, tier, displayName, anrede, ruhe, JSON.stringify(list(b.situations)), JSON.stringify(ans.context)],
        );
        await c.query(
          "INSERT INTO action_log (user_id, action_kind, detail, result) VALUES ($1, 'onboarding', $2, 'ok')",
          [req.userId, { title: `Eingerichtet: ${areas.length} Lebensbereiche`, areas }],
        );
        return { areas: areas.length, tasks };
      });
      return created;
    });

    priv.get("/api/life-areas", async (req) => {
      return asUser(pool, req.userId!, async (c) => (await c.query(
        `SELECT a.id, a.name, a.state,
                (SELECT count(*)::int FROM obligations o WHERE o.life_area_id = a.id AND o.status = 'offen') AS open
           FROM life_areas a WHERE a.state <> 'ausgeblendet' ORDER BY a.created_at`,
      )).rows);
    });


    // ---------- Kennenlernen ----------
    // Mit KI formuliert Lotse die Fragen selbst; ohne KI (oder wenn sie ausfällt) übernimmt der Fragebaum.
    const publicCard = (c: Card | null) => c && { id: c.id, topic: c.topic, text: c.text, type: c.type, options: c.options ?? null, placeholder: c.placeholder ?? null };
    const kiKey = () => crypto.createHmac("sha256", fileKey()).update("lotse:ki-frage").digest();
    const signQuestion = (userId: string, id: string, q: AskQuestion) =>
      crypto.createHmac("sha256", kiKey()).update(JSON.stringify([userId, id, q.text, q.type, q.topic, q.options])).digest("base64url");
    const kiCard = (userId: string, q: AskQuestion) => {
      const id = `ki-${crypto.randomBytes(9).toString("base64url")}`;
      return { id, topic: q.topic, text: q.text, type: q.type, options: q.options.length ? q.options : null, placeholder: q.placeholder || null, sig: signQuestion(userId, id, q) };
    };
    const modusOf = (v: unknown): AskContext["modus"] => (v === "intro" ? "intro" : "kennenlernen");

    async function askAi(userId: string, modus: AskContext["modus"], thema: string | null, schritt: number, last: AskContext["last"]): Promise<AskTurn | null> {
      if (ai.name !== "claude") return null;
      // Über dem Tageslimit übernimmt der Fragebaum, das Gespräch geht trotzdem weiter
      if (!(await takeAi(sys, userId, "kennenlernen"))) return null;
      const data = await asUser(pool, userId, async (c) => ({
        me: (await c.query("SELECT display_name, preferences FROM users WHERE id = $1", [userId])).rows[0],
        known: (await c.query("SELECT topic, question, answer FROM profile_answers WHERE answer IS NOT NULL ORDER BY created_at DESC LIMIT 40")).rows,
        areas: (await c.query("SELECT name FROM life_areas WHERE state <> 'ausgeblendet' ORDER BY created_at LIMIT 30")).rows.map((r) => r.name),
        actors: (await c.query("SELECT name FROM actors ORDER BY created_at DESC LIMIT 30")).rows.map((r) => r.name),
        abgedeckt: Object.fromEntries((await c.query("SELECT topic, count(*)::int AS n FROM profile_answers WHERE answer IS NOT NULL GROUP BY topic")).rows.map((r) => [r.topic, r.n])),
        gesperrt: await gesperrteThemen(c),
      }));
      try {
        return await ai.ask({
          modus, thema, schritt, last,
          displayName: data.me?.display_name ?? null,
          anrede: data.me?.preferences?.anrede === "sie" ? "sie" : "du",
          today: new Date().toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", weekday: "long", day: "numeric", month: "long", year: "numeric" }),
          known: data.known, areas: data.areas, actors: data.actors, abgedeckt: data.abgedeckt, gesperrt: data.gesperrt,
        });
      } catch (err) {
        app.log.warn({ err: (err as Error).message }, "KI-Frage fehlgeschlagen, Fragebaum übernimmt");
        return null;
      }
    }

    // ---------- Gemeinsamer Haushalt (WG, Paar) ----------
    // Alles im Namen der Person (als): Postgres zeigt nur Haushalte, in denen sie Mitglied ist.
    // Mit Server-Rechten (sys) laufen nur Gründen, Beitreten per Code, Auflösen leerer Haushalte und Mitteilungen.
    const haushaltCode = (c: string) => sha256(`haushalt:${c.toUpperCase().replace(/[^A-Z0-9]/g, "")}`);
    const vorname = (n: string) => n.split(/\s+/)[0] || n;
    /** Welcher Haushalt ist gemeint? Ausdrücklich per id (nur wenn Mitglied), sonst der erste. */
    async function hhVon(userId: string, wunsch?: unknown): Promise<string | null> {
      if (wunsch !== undefined && wunsch !== null && wunsch !== "") {
        const id = uuidParam(String(wunsch));
        return (await als(pool, userId).query("SELECT haushalt_id FROM haushalt_mitglieder WHERE user_id = $1 AND haushalt_id = $2", [userId, id])).rows[0]?.haushalt_id ?? null;
      }
      return (await als(pool, userId).query("SELECT haushalt_id FROM haushalt_mitglieder WHERE user_id = $1 ORDER BY joined_at LIMIT 1", [userId])).rows[0]?.haushalt_id ?? null;
    }
    const hhWunsch = (req: FastifyRequest) => ((req.body ?? {}) as Record<string, unknown>).haushalt ?? (req.query as Record<string, unknown>).haushalt;
    async function hhPflicht(userId: string, wunsch?: unknown): Promise<string> {
      const h = await hhVon(userId, wunsch);
      if (!h) throw new HttpError(404, "Diesen Haushalt gibt es für dich nicht.");
      return h;
    }
    /** Für Posten und Aufgaben: der Haushalt der Zeile, aber nur wenn ich drin bin. */
    async function hhDerZeile(userId: string, table: "haushalt_posten" | "haushalt_aufgaben", id: string): Promise<string> {
      const r = (await als(pool, userId).query(`SELECT t.haushalt_id FROM ${table} t JOIN haushalt_mitglieder m ON m.haushalt_id = t.haushalt_id AND m.user_id = $2 WHERE t.id = $1`, [id, userId])).rows[0];
      if (!r) throw new HttpError(404, "Nicht gefunden");
      return r.haushalt_id;
    }
    async function hhMitglieder(userId: string, hid: string) {
      return (await als(pool, userId).query("SELECT id, display_name, email FROM lotse_haushalt_leute($1)", [hid])).rows.map((r) => ({ id: r.id as string, name: vorname((r.display_name || r.email.split("@")[0]) as string) }));
    }
    const hhAufgabe = (r: Record<string, any>) => ({
      id: r.id, titel: r.titel, faellig: r.faellig ? isoDay(new Date(r.faellig)) : null, wiederholung: r.wiederholung,
      zustaendig: r.zustaendig, erledigt: !!r.erledigt_at, erledigtAt: r.erledigt_at, erledigtVon: r.erledigt_von,
    });
    async function hhLage(userId: string, wunsch?: unknown) {
      const hid = await hhVon(userId, wunsch);
      const db = als(pool, userId);
      const alle = (await db.query("SELECT h.id, h.name, h.art FROM haushalt_mitglieder m JOIN haushalte h ON h.id = m.haushalt_id WHERE m.user_id = $1 ORDER BY m.joined_at", [userId])).rows;
      if (!hid) return { haushalt: null, alle };
      const [h, mitglieder, posten, aufgaben] = await Promise.all([
        db.query("SELECT id, name, art FROM haushalte WHERE id = $1", [hid]),
        hhMitglieder(userId, hid),
        db.query("SELECT * FROM haushalt_posten WHERE haushalt_id = $1 ORDER BY created_at", [hid]),
        db.query("SELECT * FROM haushalt_aufgaben WHERE haushalt_id = $1 AND (erledigt_at IS NULL OR erledigt_at > now() - interval '14 days') ORDER BY erledigt_at IS NOT NULL, faellig NULLS LAST, created_at", [hid]),
      ]);
      const ids = mitglieder.map((m) => m.id);
      const p = posten.rows.map((r) => ({
        id: r.id, titel: r.titel, anbieter: r.anbieter, betragCents: Number(r.betrag_cents), takt: r.takt as HhTakt,
        proMonatCents: hhProMonat(Number(r.betrag_cents), r.takt), bezahltVon: r.bezahlt_von, ausVertrag: !!r.contract_id,
      }));
      const a = hhAnteile(ids, p);
      return {
        haushalt: { id: h.rows[0].id, name: h.rows[0].name, art: h.rows[0].art },
        alle,
        ich: userId,
        mitglieder: mitglieder.map((m) => ({ ...m, ich: m.id === userId })),
        posten: p,
        summeCents: p.reduce((x, y) => x + y.proMonatCents, 0),
        anteile: a,
        ausgleich: hhAusgleich(a),
        aufgaben: aufgaben.rows.map(hhAufgabe),
      };
    }

    priv.get("/api/haushalt", async (req) => hhLage(req.userId!, (req.query as Record<string, unknown>).haushalt));

    priv.post("/api/haushalt", async (req, reply) => {
      const name = str(req.body, "name", { optional: true, max: 60 })?.trim() || "Unser Haushalt";
      const artIn = ((req.body ?? {}) as Record<string, unknown>).art;
      const art = artIn === undefined ? "wg" : String(artIn);
      if (!["wg", "paar", "familie"].includes(art)) throw new HttpError(400, "Unbekannte Art von Haushalt");
      if (Number((await als(pool, req.userId!).query("SELECT count(*) FROM haushalt_mitglieder WHERE user_id = $1", [req.userId])).rows[0].count) >= 5) throw new HttpError(400, "Mehr als 5 Haushalte gehen nicht.");
      const c = await sys.connect();
      let hid: string;
      try {
        await c.query("BEGIN");
        hid = (await c.query("INSERT INTO haushalte (name, art) VALUES ($1, $2) RETURNING id", [name, art])).rows[0].id;
        await c.query("INSERT INTO haushalt_mitglieder (haushalt_id, user_id) VALUES ($1, $2)", [hid, req.userId]);
        await c.query("COMMIT");
      } catch (err) { await c.query("ROLLBACK").catch(() => {}); throw err; } finally { c.release(); }
      await logAction(req.userId!, null, "haushalt_gegruendet", { title: name }, "ok");
      return reply.status(201).send(await hhLage(req.userId!, hid));
    });

    priv.patch("/api/haushalt", async (req) => {
      const hid = await hhPflicht(req.userId!, hhWunsch(req));
      const name = str(req.body, "name", { max: 60 })!.trim();
      if (!name) throw new HttpError(400, "Wie soll der Haushalt heißen?");
      await als(pool, req.userId!).query("UPDATE haushalte SET name = $2 WHERE id = $1", [hid, name]);
      return hhLage(req.userId!, hid);
    });

    priv.post("/api/haushalt/einladung", async (req) => {
      const hid = await hhPflicht(req.userId!, hhWunsch(req));
      const offen = Number((await als(pool, req.userId!).query("SELECT count(*) FROM haushalt_einladungen WHERE haushalt_id = $1 AND used_at IS NULL AND expires_at > now()", [hid])).rows[0].count);
      if (offen >= 5) throw new HttpError(429, "Es gibt schon mehrere offene Einladungen.");
      if ((await hhMitglieder(req.userId!, hid)).length >= 8) throw new HttpError(400, "Ein Haushalt hat höchstens 8 Personen.");
      const code = neuerCode();
      const r = (await als(pool, req.userId!).query("INSERT INTO haushalt_einladungen (haushalt_id, created_by, code_hash, expires_at) VALUES ($1, $2, $3, now() + interval '7 days') RETURNING expires_at", [hid, req.userId, haushaltCode(code)])).rows[0];
      await logAction(req.userId!, null, "haushalt_eingeladen", {}, "ok");
      return { code: `${code.slice(0, 4)}-${code.slice(4)}`, expiresAt: r.expires_at };
    });

    priv.post("/api/haushalt/beitreten", async (req) => {
      throttle(`haushalt:${req.userId}`);
      const code = str(req.body, "code", { max: 20 })!;
      if (Number((await als(pool, req.userId!).query("SELECT count(*) FROM haushalt_mitglieder WHERE user_id = $1", [req.userId])).rows[0].count) >= 5) throw new HttpError(400, "Mehr als 5 Haushalte gehen nicht.");
      const c = await sys.connect();
      let hid: string;
      try {
        await c.query("BEGIN");
        const inv = (await c.query("UPDATE haushalt_einladungen SET used_at = now() WHERE code_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING haushalt_id", [haushaltCode(code)])).rows[0];
        if (!inv) throw new HttpError(404, "Diesen Code kenne ich nicht, oder er ist abgelaufen. Lass dir einen neuen geben.");
        hid = inv.haushalt_id;
        if ((await c.query("SELECT 1 FROM haushalt_mitglieder WHERE haushalt_id = $1 AND user_id = $2", [hid, req.userId])).rowCount) throw new HttpError(409, "Du bist schon in diesem Haushalt.");
        if (Number((await c.query("SELECT count(*) FROM haushalt_mitglieder WHERE haushalt_id = $1", [hid])).rows[0].count) >= 8) throw new HttpError(400, "Der Haushalt ist voll.");
        await c.query("INSERT INTO haushalt_mitglieder (haushalt_id, user_id) VALUES ($1, $2)", [hid, req.userId]);
        await c.query("COMMIT");
      } catch (err) { await c.query("ROLLBACK").catch(() => {}); throw err; } finally { c.release(); }
      const ich = vorname(await userName(req.userId!));
      for (const m of await hhMitglieder(req.userId!, hid)) {
        if (m.id === req.userId) continue;
        await logAction(m.id, null, "haushalt_beigetreten", { title: ich }, "ok");
        if (opts.push) sendToUser(sys, m.id, { title: "Pearl", body: `${ich} ist jetzt in eurem Haushalt.`, url: "/#haushalt", tag: "haushalt" }, opts.push).catch(() => {});
      }
      return hhLage(req.userId!, hid!);
    });

    priv.post("/api/haushalt/verlassen", async (req) => {
      const hid = await hhPflicht(req.userId!, hhWunsch(req));
      // Offene Aufgaben dieser Person sind wieder frei (solange sie noch Mitglied ist), dann austreten
      await als(pool, req.userId!).query("UPDATE haushalt_aufgaben SET zustaendig = NULL WHERE haushalt_id = $1 AND zustaendig = $2 AND erledigt_at IS NULL", [hid, req.userId]);
      await als(pool, req.userId!).query("DELETE FROM haushalt_mitglieder WHERE haushalt_id = $1 AND user_id = $2", [hid, req.userId]);
      // Leerer Haushalt verschwindet ganz (Server-Aufgabe: die Person sieht ihn jetzt nicht mehr)
      await sys.query("DELETE FROM haushalte h WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM haushalt_mitglieder m WHERE m.haushalt_id = h.id)", [hid]);
      await logAction(req.userId!, null, "haushalt_verlassen", {}, "ok");
      return hhLage(req.userId!);
    });

    function hhPostenInput(b: Record<string, unknown>, partial: boolean) {
      const out: { titel?: string; anbieter?: string | null; betragCents?: number; takt?: HhTakt; bezahltVon?: string | null } = {};
      if (!partial || b.titel !== undefined) { out.titel = str(b, "titel", { max: 120 })!.trim(); if (!out.titel) throw new HttpError(400, "Wofür ist der Betrag?"); }
      if (b.anbieter !== undefined) out.anbieter = b.anbieter === null ? null : str(b, "anbieter", { optional: true, max: 120 })?.trim() || null;
      if (!partial || b.betragCents !== undefined) {
        if (!Number.isInteger(b.betragCents) || (b.betragCents as number) <= 0 || (b.betragCents as number) > 10_000_000) throw new HttpError(400, "Der Betrag passt nicht.");
        out.betragCents = b.betragCents as number;
      }
      if (b.takt !== undefined) { if (!HH_TAKTE.includes(b.takt as HhTakt)) throw new HttpError(400, "Der Takt passt nicht."); out.takt = b.takt as HhTakt; }
      if (b.bezahltVon !== undefined) out.bezahltVon = b.bezahltVon === null ? null : uuidParam(String(b.bezahltVon));
      return out;
    }

    priv.post("/api/haushalt/posten", async (req, reply) => {
      const hid = await hhPflicht(req.userId!, hhWunsch(req));
      const b = (req.body ?? {}) as Record<string, unknown>;
      const ids = (await hhMitglieder(req.userId!, hid)).map((m) => m.id);
      let v: ReturnType<typeof hhPostenInput>, contractId: string | null = null;
      if (b.vertragId !== undefined) {
        // Eigenen Vertrag teilen: Name und Betrag werden übernommen, der Vertrag selbst bleibt privat
        contractId = uuidParam(String(b.vertragId));
        const k = await asUser(pool, req.userId!, async (c) => (await c.query("SELECT name, provider, amount_cents, billing FROM contracts WHERE id = $1", [contractId])).rows[0]);
        if (!k) throw new HttpError(404, "Diesen Vertrag gibt es nicht.");
        if (!k.amount_cents) throw new HttpError(400, "Der Vertrag hat noch keinen Betrag.");
        v = { titel: k.name, anbieter: k.provider, betragCents: Number(k.amount_cents), takt: HH_TAKTE.includes(k.billing) ? k.billing : "monat", bezahltVon: req.userId! };
      } else {
        v = hhPostenInput(b, false);
        if (v.bezahltVon === undefined) v.bezahltVon = req.userId!;
      }
      if (v.bezahltVon && !ids.includes(v.bezahltVon)) throw new HttpError(400, "Diese Person ist nicht im Haushalt.");
      await als(pool, req.userId!).query(
        "INSERT INTO haushalt_posten (haushalt_id, titel, anbieter, betrag_cents, takt, bezahlt_von, contract_id, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        [hid, v.titel, v.anbieter ?? null, v.betragCents, v.takt ?? "monat", v.bezahltVon, contractId, req.userId]);
      return reply.status(201).send(await hhLage(req.userId!, hid));
    });

    priv.patch("/api/haushalt/posten/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const hid = await hhDerZeile(req.userId!, "haushalt_posten", id);
      const db = als(pool, req.userId!);
      const cur = (await db.query("SELECT * FROM haushalt_posten WHERE id = $1 AND haushalt_id = $2", [id, hid])).rows[0];
      if (!cur) throw new HttpError(404, "Nicht gefunden");
      const v = hhPostenInput((req.body ?? {}) as Record<string, unknown>, true);
      if (v.bezahltVon && !(await hhMitglieder(req.userId!, hid)).some((m) => m.id === v.bezahltVon)) throw new HttpError(400, "Diese Person ist nicht im Haushalt.");
      await db.query("UPDATE haushalt_posten SET titel = $2, anbieter = $3, betrag_cents = $4, takt = $5, bezahlt_von = $6 WHERE id = $1",
        [id, v.titel ?? cur.titel, v.anbieter === undefined ? cur.anbieter : v.anbieter, v.betragCents ?? cur.betrag_cents, v.takt ?? cur.takt, v.bezahltVon === undefined ? cur.bezahlt_von : v.bezahltVon]);
      return hhLage(req.userId!, hid);
    });

    priv.delete("/api/haushalt/posten/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const hid = await hhDerZeile(req.userId!, "haushalt_posten", id);
      await als(pool, req.userId!).query("DELETE FROM haushalt_posten WHERE id = $1 AND haushalt_id = $2", [id, hid]);
      return hhLage(req.userId!, hid);
    });

    async function hhZuteilen(hid: string, von: string, an: string | null, titel: string) {
      if (!an || an === von || !opts.push) return;
      const wer = vorname(await userName(von));
      sendToUser(sys, an, { title: "Pearl", body: `${wer}: „${titel}“ ist bei dir.`, url: "/#haushalt", tag: `haushalt-${hid}` }, opts.push).catch(() => {});
    }

    priv.post("/api/haushalt/aufgaben", async (req, reply) => {
      const hid = await hhPflicht(req.userId!, hhWunsch(req));
      const b = (req.body ?? {}) as Record<string, unknown>;
      const titel = str(b, "titel", { max: 120 })!.trim();
      if (!titel) throw new HttpError(400, "Was steht an?");
      const faellig = b.faellig === undefined || b.faellig === null || b.faellig === "" ? null : String(b.faellig);
      if (faellig && !/^\d{4}-\d{2}-\d{2}$/.test(faellig)) throw new HttpError(400, "Das Datum passt nicht.");
      const w = b.wiederholung === undefined || b.wiederholung === null || b.wiederholung === "" ? null : String(b.wiederholung);
      if (w && !HH_WIEDERHOLUNGEN.includes(w as HhWiederholung)) throw new HttpError(400, "Die Wiederholung passt nicht.");
      const ids = (await hhMitglieder(req.userId!, hid)).map((m) => m.id);
      const zustaendig = b.zustaendig === undefined ? (w ? req.userId! : null) : b.zustaendig === null ? null : uuidParam(String(b.zustaendig));
      if (zustaendig && !ids.includes(zustaendig)) throw new HttpError(400, "Diese Person ist nicht im Haushalt.");
      await als(pool, req.userId!).query("INSERT INTO haushalt_aufgaben (haushalt_id, titel, faellig, wiederholung, zustaendig, created_by) VALUES ($1, $2, $3, $4, $5, $6)",
        [hid, titel, faellig ?? (w ? heute() : null), w, zustaendig, req.userId]);
      await hhZuteilen(hid, req.userId!, zustaendig, titel);
      return reply.status(201).send(await hhLage(req.userId!, hid));
    });

    priv.patch("/api/haushalt/aufgaben/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const hid = await hhDerZeile(req.userId!, "haushalt_aufgaben", id);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const db = als(pool, req.userId!);
      const cur = (await db.query("SELECT * FROM haushalt_aufgaben WHERE id = $1 AND haushalt_id = $2", [id, hid])).rows[0];
      if (!cur) throw new HttpError(404, "Nicht gefunden");
      const ids = (await hhMitglieder(req.userId!, hid)).map((m) => m.id);
      if (b.zustaendig !== undefined) {
        const z = b.zustaendig === null ? null : uuidParam(String(b.zustaendig));
        if (z && !ids.includes(z)) throw new HttpError(400, "Diese Person ist nicht im Haushalt.");
        await db.query("UPDATE haushalt_aufgaben SET zustaendig = $2 WHERE id = $1", [id, z]);
        if (z !== cur.zustaendig) await hhZuteilen(hid, req.userId!, z, cur.titel);
      }
      if (b.erledigt === true && !cur.erledigt_at) {
        await db.query("UPDATE haushalt_aufgaben SET erledigt_at = now(), erledigt_von = $2 WHERE id = $1", [id, req.userId]);
        if (cur.wiederholung) {
          // Reihum: die nächste Runde geht an die nächste Person
          const faellig = cur.faellig ? isoDay(new Date(cur.faellig)) : null;
          const dran = hhNaechsteDran(ids, cur.zustaendig ?? req.userId!);
          await db.query("INSERT INTO haushalt_aufgaben (haushalt_id, titel, faellig, wiederholung, zustaendig, created_by) VALUES ($1, $2, $3, $4, $5, $6)",
            [hid, cur.titel, hhNaechsterTermin(faellig, cur.wiederholung, heute()), cur.wiederholung, dran, cur.created_by]);
          await hhZuteilen(hid, req.userId!, dran, cur.titel);
        }
      } else if (b.erledigt === false && cur.erledigt_at) {
        await db.query("UPDATE haushalt_aufgaben SET erledigt_at = NULL, erledigt_von = NULL WHERE id = $1", [id]);
      }
      return hhLage(req.userId!, hid);
    });

    priv.delete("/api/haushalt/aufgaben/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const hid = await hhDerZeile(req.userId!, "haushalt_aufgaben", id);
      await als(pool, req.userId!).query("DELETE FROM haushalt_aufgaben WHERE id = $1 AND haushalt_id = $2", [id, hid]);
      return hhLage(req.userId!, hid);
    });

    // ---------- Gemeinsame Vorhaben ----------
    // Wie beim Haushalt: alles im Namen der Person (als), Postgres prüft die Teilnahme.
    // Server-Rechte (sys) nur für Anlegen, Beitreten per Link, Auflösen leerer Vorhaben und Mitteilungen.
    async function vMitglied(userId: string, vid: string) {
      const r = (await als(pool, userId).query("SELECT t.rolle FROM vorhaben_teilnehmer t JOIN vorhaben v ON v.id = t.vorhaben_id WHERE t.vorhaben_id = $1 AND t.user_id = $2", [vid, userId])).rows[0];
      if (!r) throw new HttpError(404, "Dieses Vorhaben gibt es für dich nicht.");
      return r.rolle as "anleger" | "mitglied";
    }
    async function vDerZeile(userId: string, table: "vorhaben_schritte" | "vorhaben_kosten", id: string): Promise<string> {
      const r = (await als(pool, userId).query(`SELECT x.vorhaben_id FROM ${table} x JOIN vorhaben_teilnehmer t ON t.vorhaben_id = x.vorhaben_id AND t.user_id = $2 WHERE x.id = $1`, [id, userId])).rows[0];
      if (!r) throw new HttpError(404, "Nicht gefunden");
      return r.vorhaben_id;
    }
    const vDatum = (b: Record<string, unknown>, k: string): string | null | undefined => {
      if (b[k] === undefined) return undefined;
      if (b[k] === null || b[k] === "") return null;
      const v = String(b[k]);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(new Date(v).getTime())) throw new HttpError(400, "Das Datum passt nicht.");
      return v;
    };
    /** Pearls private Hinweise für eine Person: aus ihren eigenen Verträgen und dem Tresor, nur in ihren eigenen Aufgaben. */
    async function vHinweiseAnlegen(userId: string, vid: string) {
      const v = (await als(pool, userId).query("SELECT * FROM vorhaben WHERE id = $1", [vid])).rows[0];
      if (!v) return 0;
      const start = v.start_am ? isoDay(new Date(v.start_am)) : null, ende = v.ende_am ? isoDay(new Date(v.ende_am)) : null;
      const neu = await asUser(pool, userId, async (c) => {
        const eigen = {
          vertraege: (await c.query("SELECT name, provider, category FROM contracts WHERE status = 'aktiv'")).rows,
          tresor: (await c.query("SELECT art, titel, fuer, ablauf FROM tresor")).rows.map((t) => ({ ...t, ablauf: t.ablauf ? isoDay(new Date(t.ablauf)) : null })),
        };
        const schon = new Set((await c.query("SELECT o.title FROM obligations o WHERE o.status = 'offen'")).rows.map((r) => String(r.title).toLowerCase()));
        const ids: string[] = [];
        for (const h of vorhabenHinweise(v.typ, start, ende, eigen, heute())) {
          if (schon.has(h.titel.toLowerCase())) continue;
          ids.push((await c.query("INSERT INTO obligations (user_id, kind, title, due_at, source_excerpt) VALUES ($1, $2, $3, $4, $5) RETURNING id",
            [userId, h.kind, h.titel, new Date(`${h.faellig}T09:00:00Z`), `${h.text} (Aus dem Vorhaben „${v.titel}“)`])).rows[0].id);
        }
        return ids;
      });
      // Erst nach dem Commit verknüpfen: die Fristen gehören sonst noch nicht sichtbar zur Datenbank
      for (const oid of neu) await als(pool, userId).query("INSERT INTO vorhaben_hinweise (vorhaben_id, user_id, obligation_id) VALUES ($1, $2, $3)", [vid, userId, oid]);
      return neu.length;
    }
    async function vLage(userId: string, vid: string) {
      await vMitglied(userId, vid);
      const db = als(pool, userId);
      const [v, leute, schritte, kosten] = await Promise.all([
        db.query("SELECT * FROM vorhaben WHERE id = $1", [vid]),
        db.query("SELECT id, rolle, display_name, email FROM lotse_vorhaben_leute($1)", [vid]),
        db.query("SELECT * FROM vorhaben_schritte WHERE vorhaben_id = $1 ORDER BY erledigt_at IS NOT NULL, faellig NULLS LAST, sort, created_at", [vid]),
        db.query("SELECT * FROM vorhaben_kosten WHERE vorhaben_id = $1 ORDER BY created_at", [vid]),
      ]);
      const r = v.rows[0];
      const mitglieder = leute.rows.map((m) => ({ id: m.id as string, name: vorname((m.display_name || m.email.split("@")[0]) as string), rolle: m.rolle, ich: m.id === userId }));
      const k = kosten.rows.map((x) => ({ id: x.id, titel: x.titel, betragCents: Number(x.betrag_cents), bezahltVon: x.bezahlt_von }));
      const a = hhAnteile(mitglieder.map((m) => m.id), k.map((x) => ({ betragCents: x.betragCents, takt: "monat" as const, bezahltVon: x.bezahltVon })));
      // Meine privaten Hinweise zu diesem Vorhaben (nur ich sehe sie)
      const hids = (await db.query("SELECT obligation_id FROM vorhaben_hinweise WHERE vorhaben_id = $1 AND user_id = $2", [vid, userId])).rows.map((x) => x.obligation_id);
      const meine = hids.length ? await asUser(pool, userId, async (c) => (await c.query(
        "SELECT id, title, due_at, status, source_excerpt FROM obligations WHERE id = ANY($1::uuid[]) ORDER BY status = 'offen' DESC, due_at", [hids])).rows) : [];
      // Wie viele meiner Gespräche mit Pearl hier einsortiert sind (nur ich sehe sie)
      const gespraeche = await asUser(pool, userId, async (c) => Number((await c.query("SELECT count(*) FROM chat_messages WHERE ablage_vorhaben = $1", [vid])).rows[0].count));
      return {
        vorhaben: { id: r.id, typ: r.typ, typName: VORHABEN_TYPEN[r.typ as VorhabenTyp], titel: r.titel, ort: r.ort,
          start: r.start_am ? isoDay(new Date(r.start_am)) : null, ende: r.ende_am ? isoDay(new Date(r.ende_am)) : null, archiviert: !!r.archiviert_at },
        ich: userId,
        gespraeche,
        mitglieder,
        schritte: schritte.rows.map((x) => ({ id: x.id, titel: x.titel, faellig: x.faellig ? isoDay(new Date(x.faellig)) : null, zustaendig: x.zustaendig, erledigt: !!x.erledigt_at, erledigtVon: x.erledigt_von })),
        kosten: k,
        summeCents: k.reduce((s, x) => s + x.betragCents, 0),
        anteile: a,
        ausgleich: hhAusgleich(a),
        meineHinweise: meine.map((o) => ({ id: o.id, titel: o.title, faellig: o.due_at ? isoDay(new Date(o.due_at)) : null, erledigt: o.status !== "offen", text: o.source_excerpt })),
      };
    }

    priv.get("/api/vorhaben", async (req) => {
      const rows = (await als(pool, req.userId!).query(
        `SELECT v.*, t.rolle, (SELECT count(*)::int FROM vorhaben_teilnehmer x WHERE x.vorhaben_id = v.id) AS leute,
                (SELECT count(*)::int FROM vorhaben_schritte s WHERE s.vorhaben_id = v.id AND s.erledigt_at IS NULL) AS offen,
                (SELECT min(s.faellig) FROM vorhaben_schritte s WHERE s.vorhaben_id = v.id AND s.erledigt_at IS NULL AND (s.zustaendig IS NULL OR s.zustaendig = $1)) AS naechstes
           FROM vorhaben v JOIN vorhaben_teilnehmer t ON t.vorhaben_id = v.id AND t.user_id = $1
          ORDER BY v.archiviert_at IS NOT NULL, v.start_am NULLS LAST, v.created_at`, [req.userId])).rows;
      return {
        vorhaben: rows.map((r) => ({ id: r.id, typ: r.typ, typName: VORHABEN_TYPEN[r.typ as VorhabenTyp], titel: r.titel, ort: r.ort,
          start: r.start_am ? isoDay(new Date(r.start_am)) : null, ende: r.ende_am ? isoDay(new Date(r.ende_am)) : null,
          archiviert: !!r.archiviert_at, anleger: r.rolle === "anleger", leute: r.leute, offen: r.offen, naechstes: r.naechstes ? isoDay(new Date(r.naechstes)) : null })),
        typen: VORHABEN_TYPEN,
      };
    });

    priv.post("/api/vorhaben", async (req, reply) => {
      const b = (req.body ?? {}) as Record<string, unknown>;
      if (!isVorhabenTyp(b.typ)) throw new HttpError(400, "Was für ein Vorhaben ist es?");
      const titel = str(b, "titel", { optional: true, max: 120 })?.trim() || VORHABEN_TYPEN[b.typ];
      const ort = str(b, "ort", { optional: true, max: 120 })?.trim() || null;
      const start = vDatum(b, "start") ?? null, ende = vDatum(b, "ende") ?? null;
      if (start && ende && ende < start) throw new HttpError(400, "Das Ende liegt vor dem Anfang.");
      const aktiv = Number((await als(pool, req.userId!).query("SELECT count(*) FROM vorhaben v JOIN vorhaben_teilnehmer t ON t.vorhaben_id = v.id WHERE t.user_id = $1 AND v.archiviert_at IS NULL", [req.userId])).rows[0].count);
      if (aktiv >= 20) throw new HttpError(400, "Du hast schon viele offene Vorhaben. Schließ erst eins ab.");
      const c = await sys.connect();
      let vid: string;
      try {
        await c.query("BEGIN");
        vid = (await c.query("INSERT INTO vorhaben (typ, titel, ort, start_am, ende_am, created_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id", [b.typ, titel, ort, start, ende, req.userId])).rows[0].id;
        await c.query("INSERT INTO vorhaben_teilnehmer (vorhaben_id, user_id, rolle) VALUES ($1, $2, 'anleger')", [vid, req.userId]);
        let i = 0;
        for (const s of vorhabenVorlage(b.typ, start, ende, heute()))
          await c.query("INSERT INTO vorhaben_schritte (vorhaben_id, titel, faellig, sort, created_by) VALUES ($1, $2, $3, $4, $5)", [vid, s.titel, s.faellig, i++, req.userId]);
        await c.query("COMMIT");
      } catch (err) { await c.query("ROLLBACK").catch(() => {}); throw err; } finally { c.release(); }
      await vHinweiseAnlegen(req.userId!, vid);
      await logAction(req.userId!, null, "vorhaben_angelegt", { title: titel }, "ok");
      return reply.status(201).send(await vLage(req.userId!, vid));
    });

    priv.get("/api/vorhaben/:id", async (req) => vLage(req.userId!, uuidParam((req.params as { id: string }).id)));

    priv.patch("/api/vorhaben/:id", async (req) => {
      const vid = uuidParam((req.params as { id: string }).id);
      await vMitglied(req.userId!, vid);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const db = als(pool, req.userId!);
      const cur = (await db.query("SELECT * FROM vorhaben WHERE id = $1", [vid])).rows[0];
      const titel = b.titel === undefined ? cur.titel : (str(b, "titel", { max: 120 })!.trim() || cur.titel);
      const ort = b.ort === undefined ? cur.ort : (b.ort === null ? null : str(b, "ort", { optional: true, max: 120 })?.trim() || null);
      const s = vDatum(b, "start"), e = vDatum(b, "ende");
      const start = s === undefined ? cur.start_am : s, ende = e === undefined ? cur.ende_am : e;
      const arch = b.archiviert === true ? new Date() : b.archiviert === false ? null : cur.archiviert_at;
      await db.query("UPDATE vorhaben SET titel = $2, ort = $3, start_am = $4, ende_am = $5, archiviert_at = $6 WHERE id = $1", [vid, titel, ort, start, ende, arch]);
      return vLage(req.userId!, vid);
    });

    priv.post("/api/vorhaben/:id/einladung", async (req) => {
      const vid = uuidParam((req.params as { id: string }).id);
      await vMitglied(req.userId!, vid);
      const db = als(pool, req.userId!);
      if (Number((await db.query("SELECT count(*) FROM vorhaben_teilnehmer WHERE vorhaben_id = $1", [vid])).rows[0].count) >= 12) throw new HttpError(400, "Ein Vorhaben hat höchstens 12 Leute.");
      const code = vorhabenLinkCode(crypto.randomBytes(16));
      await db.query("UPDATE vorhaben_einladungen SET revoked_at = now() WHERE vorhaben_id = $1 AND revoked_at IS NULL", [vid]);
      const r = (await db.query("INSERT INTO vorhaben_einladungen (vorhaben_id, created_by, code_hash, expires_at) VALUES ($1, $2, $3, now() + interval '14 days') RETURNING expires_at", [vid, req.userId, vorhabenCodeHash(code)])).rows[0];
      const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") || `${req.protocol}://${req.host}`;
      await logAction(req.userId!, null, "vorhaben_eingeladen", {}, "ok");
      return { code, link: `${base}/#v/${code}`, expiresAt: r.expires_at };
    });

    priv.delete("/api/vorhaben/:id/einladung", async (req) => {
      const vid = uuidParam((req.params as { id: string }).id);
      await vMitglied(req.userId!, vid);
      await als(pool, req.userId!).query("UPDATE vorhaben_einladungen SET revoked_at = now() WHERE vorhaben_id = $1 AND revoked_at IS NULL", [vid]);
      return { ok: true };
    });

    priv.post("/api/vorhaben/beitreten", async (req) => {
      throttle(`vorhaben:${req.userId}`);
      const code = str(req.body, "code", { max: 40 })!;
      const inv = (await sys.query("SELECT vorhaben_id FROM vorhaben_einladungen WHERE code_hash = $1 AND revoked_at IS NULL AND expires_at > now()", [vorhabenCodeHash(code)])).rows[0];
      if (!inv) throw new HttpError(404, "Dieser Link ist abgelaufen oder wurde zurückgezogen. Lass dir einen neuen schicken.");
      const vid = inv.vorhaben_id as string;
      if (Number((await sys.query("SELECT count(*) FROM vorhaben_teilnehmer WHERE vorhaben_id = $1", [vid])).rows[0].count) >= 12) throw new HttpError(400, "Das Vorhaben ist voll.");
      const neu = (await sys.query("INSERT INTO vorhaben_teilnehmer (vorhaben_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING user_id", [vid, req.userId])).rowCount;
      if (neu) {
        await vHinweiseAnlegen(req.userId!, vid);
        const ich = vorname(await userName(req.userId!));
        const titel = (await sys.query("SELECT titel FROM vorhaben WHERE id = $1", [vid])).rows[0].titel;
        for (const m of (await sys.query("SELECT user_id FROM vorhaben_teilnehmer WHERE vorhaben_id = $1 AND user_id <> $2", [vid, req.userId])).rows) {
          if (opts.push) sendToUser(sys, m.user_id, { title: "Pearl", body: `${ich} ist jetzt bei „${titel}“ dabei.`, url: `/#vorhaben/${vid}`, tag: `vorhaben-${vid}` }, opts.push).catch(() => {});
        }
      }
      return vLage(req.userId!, vid);
    });

    /** Nach einer Registrierung über den Link: Hinweise nachholen (beim Registrieren gab es noch keine eigenen Daten). */
    priv.post("/api/vorhaben/:id/hinweise", async (req) => {
      const vid = uuidParam((req.params as { id: string }).id);
      await vMitglied(req.userId!, vid);
      const n = await vHinweiseAnlegen(req.userId!, vid);
      return { neu: n, ...(await vLage(req.userId!, vid)) };
    });

    priv.post("/api/vorhaben/:id/verlassen", async (req) => {
      const vid = uuidParam((req.params as { id: string }).id);
      await vMitglied(req.userId!, vid);
      const db = als(pool, req.userId!);
      // Erst aufräumen, solange ich noch dabei bin, dann austreten
      await db.query("UPDATE vorhaben_schritte SET zustaendig = NULL WHERE vorhaben_id = $1 AND zustaendig = $2 AND erledigt_at IS NULL", [vid, req.userId]);
      // Meine privaten Hinweise dazu verwerfen, sofern noch offen
      const ids = (await db.query("DELETE FROM vorhaben_hinweise WHERE vorhaben_id = $1 AND user_id = $2 RETURNING obligation_id", [vid, req.userId])).rows.map((r) => r.obligation_id);
      await db.query("DELETE FROM vorhaben_teilnehmer WHERE vorhaben_id = $1 AND user_id = $2", [vid, req.userId]);
      if (ids.length) await asUser(pool, req.userId!, (c) => c.query("UPDATE obligations SET status = 'verworfen' WHERE id = ANY($1::uuid[]) AND status = 'offen'", [ids]));
      // Ist niemand mehr dabei, verschwindet das Vorhaben samt Album
      const weg = (await sys.query("SELECT f.storage_key FROM vorhaben_fotos f WHERE f.vorhaben_id = $1 AND NOT EXISTS (SELECT 1 FROM vorhaben_teilnehmer t WHERE t.vorhaben_id = $1)", [vid])).rows;
      for (const f of weg) fs.rmSync(path.join(opts.filesDir, f.storage_key), { force: true });
      await sys.query("DELETE FROM vorhaben v WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM vorhaben_teilnehmer t WHERE t.vorhaben_id = v.id)", [vid]);
      return { ok: true };
    });

    priv.post("/api/vorhaben/:id/schritte", async (req, reply) => {
      const vid = uuidParam((req.params as { id: string }).id);
      await vMitglied(req.userId!, vid);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const titel = str(b, "titel", { max: 160 })!.trim();
      if (!titel) throw new HttpError(400, "Was steht an?");
      const faellig = vDatum(b, "faellig") ?? null;
      const z = b.zustaendig === undefined || b.zustaendig === null ? null : uuidParam(String(b.zustaendig));
      if (z) await vMitglied(z, vid).catch(() => { throw new HttpError(400, "Diese Person ist nicht dabei."); });
      await als(pool, req.userId!).query("INSERT INTO vorhaben_schritte (vorhaben_id, titel, faellig, zustaendig, sort, created_by) VALUES ($1, $2, $3, $4, 1000, $5)", [vid, titel, faellig, z, req.userId]);
      return reply.status(201).send(await vLage(req.userId!, vid));
    });

    priv.patch("/api/vorhaben/schritte/:sid", async (req) => {
      const sid = uuidParam((req.params as { sid: string }).sid);
      const vid = await vDerZeile(req.userId!, "vorhaben_schritte", sid);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const db = als(pool, req.userId!);
      const cur = (await db.query("SELECT * FROM vorhaben_schritte WHERE id = $1", [sid])).rows[0];
      if (b.zustaendig !== undefined) {
        const z = b.zustaendig === null ? null : uuidParam(String(b.zustaendig));
        if (z) await vMitglied(z, vid).catch(() => { throw new HttpError(400, "Diese Person ist nicht dabei."); });
        await db.query("UPDATE vorhaben_schritte SET zustaendig = $2 WHERE id = $1", [sid, z]);
        if (z && z !== req.userId && z !== cur.zustaendig && opts.push) {
          const wer = vorname(await userName(req.userId!));
          sendToUser(sys, z, { title: "Pearl", body: `${wer}: „${cur.titel}“ ist bei dir.`, url: `/#vorhaben/${vid}`, tag: `vorhaben-${vid}` }, opts.push).catch(() => {});
        }
      }
      const f = vDatum(b, "faellig");
      if (f !== undefined) await db.query("UPDATE vorhaben_schritte SET faellig = $2 WHERE id = $1", [sid, f]);
      if (b.titel !== undefined) { const t = str(b, "titel", { max: 160 })!.trim(); if (t) await db.query("UPDATE vorhaben_schritte SET titel = $2 WHERE id = $1", [sid, t]); }
      if (b.erledigt === true) await db.query("UPDATE vorhaben_schritte SET erledigt_at = coalesce(erledigt_at, now()), erledigt_von = coalesce(erledigt_von, $2) WHERE id = $1", [sid, req.userId]);
      if (b.erledigt === false) await db.query("UPDATE vorhaben_schritte SET erledigt_at = NULL, erledigt_von = NULL WHERE id = $1", [sid]);
      return vLage(req.userId!, vid);
    });

    priv.delete("/api/vorhaben/schritte/:sid", async (req) => {
      const sid = uuidParam((req.params as { sid: string }).sid);
      const vid = await vDerZeile(req.userId!, "vorhaben_schritte", sid);
      await als(pool, req.userId!).query("DELETE FROM vorhaben_schritte WHERE id = $1", [sid]);
      return vLage(req.userId!, vid);
    });

    priv.post("/api/vorhaben/:id/kosten", async (req, reply) => {
      const vid = uuidParam((req.params as { id: string }).id);
      await vMitglied(req.userId!, vid);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const titel = str(b, "titel", { max: 120 })!.trim();
      if (!titel) throw new HttpError(400, "Wofür war es?");
      if (!Number.isInteger(b.betragCents) || (b.betragCents as number) <= 0 || (b.betragCents as number) > 10_000_000) throw new HttpError(400, "Der Betrag passt nicht.");
      const von = b.bezahltVon === undefined || b.bezahltVon === null ? req.userId! : uuidParam(String(b.bezahltVon));
      await vMitglied(von, vid).catch(() => { throw new HttpError(400, "Diese Person ist nicht dabei."); });
      await als(pool, req.userId!).query("INSERT INTO vorhaben_kosten (vorhaben_id, titel, betrag_cents, bezahlt_von) VALUES ($1, $2, $3, $4)", [vid, titel, b.betragCents, von]);
      return reply.status(201).send(await vLage(req.userId!, vid));
    });

    priv.delete("/api/vorhaben/kosten/:kid", async (req) => {
      const kid = uuidParam((req.params as { kid: string }).kid);
      const vid = await vDerZeile(req.userId!, "vorhaben_kosten", kid);
      await als(pool, req.userId!).query("DELETE FROM vorhaben_kosten WHERE id = $1", [kid]);
      return vLage(req.userId!, vid);
    });

    // ---------- Album im Vorhaben: nur für die, die dabei sind, verschlüsselt und an das Vorhaben gebunden ----------
    const FOTO_MIME = new Set(["image/jpeg", "image/png", "image/heic", "image/webp"]);
    const fotoAad = (vid: string) => `vorhaben:${vid}`;
    priv.get("/api/vorhaben/:id/fotos", async (req) => {
      const vid = uuidParam((req.params as { id: string }).id);
      await vMitglied(req.userId!, vid);
      const rows = (await als(pool, req.userId!).query("SELECT id, von, created_at FROM vorhaben_fotos WHERE vorhaben_id = $1 ORDER BY created_at DESC LIMIT 300", [vid])).rows;
      return { fotos: rows.map((r) => ({ id: r.id, vonMir: r.von === req.userId, am: r.created_at })) };
    });
    priv.post("/api/vorhaben/:id/fotos", async (req, reply) => {
      const vid = uuidParam((req.params as { id: string }).id);
      await vMitglied(req.userId!, vid);
      const db = als(pool, req.userId!);
      if (Number((await db.query("SELECT count(*) FROM vorhaben_fotos WHERE vorhaben_id = $1", [vid])).rows[0].count) >= 300) throw new HttpError(400, "Das Album ist voll.");
      const file = await req.file();
      if (!file) throw new HttpError(400, "Keine Datei erhalten.");
      if (!FOTO_MIME.has(file.mimetype)) throw new HttpError(415, "Bitte ein Foto hochladen.");
      const data = await file.toBuffer();
      if (file.file.truncated) throw new HttpError(413, "Das Foto ist größer als 20 MB.");
      fs.mkdirSync(path.join(opts.filesDir, "vorhaben"), { recursive: true, mode: 0o700 });
      const storageKey = `vorhaben/${vid}-${crypto.randomUUID()}`;
      fs.writeFileSync(path.join(opts.filesDir, storageKey), encryptFile(data, fotoAad(vid)), { mode: 0o600 });
      const r = (await db.query("INSERT INTO vorhaben_fotos (vorhaben_id, von, storage_key, mime_type, size_bytes) VALUES ($1, $2, $3, $4, $5) RETURNING id",
        [vid, req.userId, storageKey, file.mimetype, data.length])).rows[0];
      return reply.status(201).send({ id: r.id });
    });
    priv.get("/api/vorhaben/fotos/:fid", async (req, reply) => {
      const fid = uuidParam((req.params as { fid: string }).fid);
      const r = (await als(pool, req.userId!).query("SELECT vorhaben_id, storage_key, mime_type FROM vorhaben_fotos WHERE id = $1", [fid])).rows[0];
      if (!r) throw new HttpError(404, "Nicht gefunden");
      const data = decryptFile(fs.readFileSync(path.join(opts.filesDir, r.storage_key)), fotoAad(r.vorhaben_id));
      return reply.header("Content-Type", r.mime_type).header("X-Content-Type-Options", "nosniff").header("Cache-Control", "private, max-age=3600")
        .header("Content-Disposition", "inline").send(data);
    });
    priv.delete("/api/vorhaben/fotos/:fid", async (req) => {
      const fid = uuidParam((req.params as { fid: string }).fid);
      const db = als(pool, req.userId!);
      const r = (await db.query("SELECT vorhaben_id, von, storage_key FROM vorhaben_fotos WHERE id = $1", [fid])).rows[0];
      if (!r) throw new HttpError(404, "Nicht gefunden");
      if (r.von !== req.userId && (await vMitglied(req.userId!, r.vorhaben_id)) !== "anleger") throw new HttpError(403, "Löschen kann nur, wer das Foto hochgeladen hat.");
      await db.query("DELETE FROM vorhaben_fotos WHERE id = $1", [fid]);
      fs.rmSync(path.join(opts.filesDir, r.storage_key), { force: true });
      return { ok: true };
    });

    // ---------- Dokumenten-Tresor ----------
    const mapTresor = (r: Record<string, any>, today: string) => {
      const ablauf = r.ablauf ? isoDay(new Date(r.ablauf)) : null;
      const z = zustand(r.art, ablauf, today);
      return { id: r.id, art: r.art, artName: TRESOR_ARTEN[r.art as TresorArt].name, titel: r.titel, fuer: r.fuer, ablauf, notiz: r.notiz,
        datei: !!r.storage_key, mimeType: r.mime_type, zustand: z.zustand, tage: z.tage, tipp: TRESOR_ARTEN[r.art as TresorArt].tipp || null };
    };
    function tresorInput(body: unknown, partial: boolean) {
      const b = (body ?? {}) as Record<string, unknown>;
      const out: { art?: TresorArt; titel?: string; fuer?: string | null; ablauf?: string | null; notiz?: string | null } = {};
      if (!partial || b.art !== undefined) { if (!isTresorArt(b.art)) throw new HttpError(400, "Welche Art von Dokument ist es?"); out.art = b.art; }
      if (b.titel !== undefined) out.titel = str(b, "titel", { optional: true, max: 120 })?.trim() || undefined;
      if (b.fuer !== undefined) out.fuer = b.fuer === null ? null : str(b, "fuer", { optional: true, max: 60 })?.trim() || null;
      if (b.notiz !== undefined) out.notiz = b.notiz === null ? null : str(b, "notiz", { optional: true, max: 500 })?.trim() || null;
      if (b.ablauf !== undefined) {
        if (b.ablauf === null || b.ablauf === "") out.ablauf = null;
        else if (typeof b.ablauf === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.ablauf) && !Number.isNaN(new Date(b.ablauf).getTime())) out.ablauf = b.ablauf;
        else throw new HttpError(400, "Das Ablaufdatum passt nicht.");
      }
      return out;
    }
    /** Hält die Erinnerung passend zum Ablaufdatum. */
    async function syncTresor(c: pg.PoolClient, userId: string, r: Record<string, any>) {
      const today = heute();
      const ablauf = r.ablauf ? (typeof r.ablauf === "string" ? r.ablauf : isoDay(new Date(r.ablauf))) : null;
      const want = erinnerung(r.art, r.titel, r.fuer, ablauf, today);
      const cur = r.obligation_id ? (await c.query("SELECT id, status FROM obligations WHERE id = $1", [r.obligation_id])).rows[0] : null;
      if (!want) {
        if (cur?.status === "offen") await c.query("UPDATE obligations SET status = 'verworfen' WHERE id = $1", [cur.id]);
        return;
      }
      const due = new Date(`${want.due}T09:00:00Z`);
      if (cur?.status === "offen") {
        await c.query("UPDATE obligations SET title = $2, due_at = $3, source_excerpt = $4 WHERE id = $1", [cur.id, want.title, due, want.excerpt]);
      } else {
        const oid = (await c.query("INSERT INTO obligations (user_id, kind, title, due_at, source_excerpt) VALUES ($1, 'frist', $2, $3, $4) RETURNING id", [userId, want.title, due, want.excerpt])).rows[0].id;
        await c.query("UPDATE tresor SET obligation_id = $2 WHERE id = $1", [r.id, oid]);
      }
    }

    priv.get("/api/tresor", async (req) => {
      const today = heute();
      const rows = await asUser(pool, req.userId!, async (c) => (await c.query("SELECT * FROM tresor ORDER BY ablauf NULLS LAST, created_at")).rows);
      const items = rows.map((r) => mapTresor(r, today));
      return {
        items,
        fehlt: tresorFehlt(rows.map((r) => r.art)).map((a) => ({ art: a, name: TRESOR_ARTEN[a].name })),
        arten: Object.entries(TRESOR_ARTEN).map(([k, v]) => ({ art: k, name: v.name })),
        bald: items.filter((i) => i.zustand === "bald" || i.zustand === "abgelaufen").length,
      };
    });

    priv.post("/api/tresor", async (req, reply) => {
      const v = tresorInput(req.body, false);
      const row = await asUser(pool, req.userId!, async (c) => {
        const r = (await c.query("INSERT INTO tresor (user_id, art, titel, fuer, ablauf, notiz) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *",
          [req.userId, v.art, v.titel ?? TRESOR_ARTEN[v.art!].name, v.fuer ?? null, v.ablauf ?? null, v.notiz ?? null])).rows[0];
        await syncTresor(c, req.userId!, r);
        return (await c.query("SELECT * FROM tresor WHERE id = $1", [r.id])).rows[0];
      });
      await logAction(req.userId!, null, "tresor_angelegt", { art: row.art }, "ok");
      return reply.status(201).send(mapTresor(row, heute()));
    });

    priv.patch("/api/tresor/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const v = tresorInput(req.body, true);
      const row = await asUser(pool, req.userId!, async (c) => {
        const cur = (await c.query("SELECT * FROM tresor WHERE id = $1", [id])).rows[0];
        if (!cur) throw new HttpError(404, "Nicht gefunden");
        const next = { ...cur, ...Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) };
        const r = (await c.query("UPDATE tresor SET art = $2, titel = $3, fuer = $4, ablauf = $5, notiz = $6, updated_at = now() WHERE id = $1 RETURNING *",
          [id, next.art, next.titel, next.fuer, next.ablauf, next.notiz])).rows[0];
        await syncTresor(c, req.userId!, r);
        return (await c.query("SELECT * FROM tresor WHERE id = $1", [id])).rows[0];
      });
      return mapTresor(row, heute());
    });

    priv.delete("/api/tresor/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const key = await asUser(pool, req.userId!, async (c) => {
        const r = (await c.query("DELETE FROM tresor WHERE id = $1 RETURNING storage_key, obligation_id", [id])).rows[0];
        if (!r) throw new HttpError(404, "Nicht gefunden");
        if (r.obligation_id) await c.query("UPDATE obligations SET status = 'verworfen' WHERE id = $1 AND status = 'offen'", [r.obligation_id]);
        return r.storage_key as string | null;
      });
      if (key) fs.rmSync(path.join(opts.filesDir, key), { force: true });
      await logAction(req.userId!, null, "tresor_geloescht", {}, "ok");
      return { ok: true };
    });

    // Foto oder PDF dazu: verschlüsselt, geht nie an die KI, erscheint nicht im Eingang
    priv.post("/api/tresor/:id/datei", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const exists = await asUser(pool, req.userId!, async (c) => (await c.query("SELECT storage_key FROM tresor WHERE id = $1", [id])).rows[0]);
      if (!exists) throw new HttpError(404, "Nicht gefunden");
      const file = await req.file();
      if (!file) throw new HttpError(400, "Keine Datei erhalten.");
      if (!ALLOWED_MIME.has(file.mimetype)) throw new HttpError(415, "Bitte ein Foto oder ein PDF hochladen.");
      const data = await file.toBuffer();
      if (file.file.truncated) throw new HttpError(413, "Die Datei ist größer als 20 MB.");
      fs.mkdirSync(path.join(opts.filesDir, req.userId!), { recursive: true, mode: 0o700 });
      const storageKey = `${req.userId}/tresor-${crypto.randomUUID()}`;
      fs.writeFileSync(path.join(opts.filesDir, storageKey), encryptFile(data, req.userId!), { mode: 0o600 });
      await asUser(pool, req.userId!, (c) => c.query("UPDATE tresor SET storage_key = $2, mime_type = $3, size_bytes = $4, updated_at = now() WHERE id = $1", [id, storageKey, file.mimetype, data.length]));
      if (exists.storage_key) fs.rmSync(path.join(opts.filesDir, exists.storage_key), { force: true });
      return { ok: true };
    });

    priv.get("/api/tresor/:id/datei", async (req, reply) => {
      const id = uuidParam((req.params as { id: string }).id);
      const r = await asUser(pool, req.userId!, async (c) => (await c.query("SELECT storage_key, mime_type FROM tresor WHERE id = $1", [id])).rows[0]);
      if (!r?.storage_key) throw new HttpError(404, "Nicht gefunden");
      const data = decryptFile(fs.readFileSync(path.join(opts.filesDir, r.storage_key)), req.userId!);
      await logAction(req.userId!, null, "tresor_angesehen", { id }, "ok");
      return reply.header("Content-Type", r.mime_type ?? "application/octet-stream").header("X-Content-Type-Options", "nosniff")
        .header("Cache-Control", "private, no-store").header("Content-Disposition", "inline").send(data);
    });

    // ---------- Einwilligungen (Art. 9 DSGVO) ----------
    async function einwilligungAktiv(c: pg.PoolClient, art: string): Promise<boolean> {
      const r = await c.query("SELECT widerrufen_at FROM einwilligungen WHERE art = $1 ORDER BY erteilt_at DESC LIMIT 1", [art]);
      return !!r.rows[0] && r.rows[0].widerrufen_at === null;
    }
    async function gesperrteThemen(c: pg.PoolClient): Promise<string[]> {
      const out: string[] = [];
      for (const [thema, art] of Object.entries(EINWILLIGUNG_THEMEN)) if (!(await einwilligungAktiv(c, art))) out.push(thema);
      return out;
    }

    priv.get("/api/einwilligungen", async (req) => {
      return asUser(pool, req.userId!, async (c) => {
        const r = (await c.query("SELECT erteilt_at, widerrufen_at, fassung FROM einwilligungen WHERE art = 'gesundheit' ORDER BY erteilt_at DESC LIMIT 1")).rows[0];
        return { gesundheit: { aktiv: !!r && r.widerrufen_at === null, seit: r && r.widerrufen_at === null ? r.erteilt_at : null, text: EINWILLIGUNG_GESUNDHEIT.text, fassung: EINWILLIGUNG_GESUNDHEIT.fassung,
          aktuell: !!r && r.widerrufen_at === null && r.fassung === EINWILLIGUNG_GESUNDHEIT.fassung } };
      });
    });

    priv.post("/api/einwilligungen/gesundheit", async (req) => {
      if ((req.body as { einwilligen?: unknown } | undefined)?.einwilligen !== true) throw new HttpError(400, "Die Einwilligung muss ausdrücklich erteilt werden.");
      await asUser(pool, req.userId!, async (c) => {
        // Schon erteilt, und zwar zum aktuellen Wortlaut? Dann nichts tun. Sonst gilt ab jetzt der neue Wortlaut.
        const r = (await c.query("SELECT widerrufen_at, fassung FROM einwilligungen WHERE art = 'gesundheit' ORDER BY erteilt_at DESC LIMIT 1")).rows[0];
        if (r && r.widerrufen_at === null && r.fassung === EINWILLIGUNG_GESUNDHEIT.fassung) return;
        await c.query("INSERT INTO einwilligungen (user_id, art, fassung, text) VALUES ($1, 'gesundheit', $2, $3)", [req.userId, EINWILLIGUNG_GESUNDHEIT.fassung, EINWILLIGUNG_GESUNDHEIT.text]);
      });
      await logAction(req.userId!, null, "einwilligung_erteilt", { art: "gesundheit", fassung: EINWILLIGUNG_GESUNDHEIT.fassung }, "ok");
      return { ok: true };
    });

    priv.delete("/api/einwilligungen/gesundheit", async (req) => {
      const geloescht = await asUser(pool, req.userId!, async (c) => {
        await c.query("UPDATE einwilligungen SET widerrufen_at = now() WHERE art = 'gesundheit' AND widerrufen_at IS NULL");
        // Mit dem Widerruf fallen die Gesundheitsantworten weg, und mit ihnen die Ziele zu Fitness, Ernährung und Gesundheit
        await zieleKoerperLoeschen(c);
        return (await c.query("DELETE FROM profile_answers WHERE topic = ANY($1::text[])", [Object.keys(EINWILLIGUNG_THEMEN).filter((t) => EINWILLIGUNG_THEMEN[t] === "gesundheit")])).rowCount ?? 0;
      });
      await logAction(req.userId!, null, "einwilligung_widerrufen", { art: "gesundheit", antwortenGeloescht: geloescht }, "ok");
      return { ok: true, geloescht };
    });

    priv.get("/api/kennenlernen", async (req) => {
      const q = req.query as Record<string, string>;
      const modus = modusOf(q.modus);
      const thema = q.thema || null;
      const { answers, gesperrt } = await asUser(pool, req.userId!, async (c) => ({
        answers: (await c.query("SELECT question_id, answer, topic FROM profile_answers")).rows,
        gesperrt: await gesperrteThemen(c),
      }));
      if (thema && gesperrt.includes(thema)) return { ki: false, card: null, einwilligung: EINWILLIGUNG_THEMEN[thema], progress: progress(answers, gesperrt) };
      const turn = await askAi(req.userId!, modus, thema, 0, null);
      if (turn?.next && !gesperrt.includes(turn.next.topic)) return { ki: true, card: kiCard(req.userId!, turn.next), progress: progress(answers, gesperrt) };
      if (modus === "intro") return { ki: false, card: null, progress: progress(answers, gesperrt) };
      return { ki: false, card: publicCard(nextCard(answers, { topic: thema ?? undefined, gesperrt })), progress: progress(answers, gesperrt) };
    });

    priv.post("/api/kennenlernen/:id", async (req) => {
      const id = (req.params as { id: string }).id;
      const b = (req.body ?? {}) as { answer?: unknown; skip?: unknown; thema?: unknown; modus?: unknown; schritt?: unknown; frage?: Record<string, unknown> };
      const modus = modusOf(b.modus);
      const thema = typeof b.thema === "string" && b.thema ? b.thema.slice(0, 40) : null;
      const schritt = Math.max(0, Math.min(50, Number.isInteger(b.schritt) ? (b.schritt as number) : 0)) + 1;
      const skip = b.skip === true;

      // Die Frage: entweder eine feste Karte oder eine von der KI gestellte (vom Server signiert)
      let card: Card | undefined = CARDS.find((c) => c.id === id);
      if (!card && /^ki-[A-Za-z0-9_-]{12}$/.test(id)) {
        const f = b.frage ?? {};
        const q: AskQuestion = {
          text: typeof f.text === "string" ? f.text : "",
          type: (["text", "choice", "yesno", "month"].includes(f.type as string) ? f.type : "text") as AskQuestion["type"],
          topic: typeof f.topic === "string" ? f.topic : "",
          options: Array.isArray(f.options) ? f.options.filter((o): o is string => typeof o === "string") : [],
          placeholder: "",
        };
        const sig = typeof f.sig === "string" ? f.sig : "";
        const want = signQuestion(req.userId!, id, q);
        if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) throw new HttpError(400, "Diese Frage kenne ich nicht.");
        card = { id, topic: q.topic, text: q.text, type: q.type, options: q.options.length ? q.options : undefined };
      }
      if (!card) throw new HttpError(404, "Diese Frage gibt es nicht.");
      const gesperrt = await asUser(pool, req.userId!, gesperrteThemen);
      if (gesperrt.includes(card.topic)) throw new HttpError(403, "Für Fragen zu diesem Thema brauche ich erst deine Einwilligung.");
      const isKi = id.startsWith("ki-");
      const answer = skip ? null : normalizeAnswer(card, typeof b.answer === "string" ? b.answer : "");
      if (!skip && answer === null) throw new HttpError(400, "Die Antwort passt nicht zur Frage.");

      // Erst die KI fragen (außerhalb der Transaktion), dann alles in einem Rutsch speichern
      const turn = await askAi(req.userId!, modus, thema, schritt, { question: card.text, answer });
      const ex = isKi && answer !== null ? turn?.extract ?? null : null;

      const result = await asUser(pool, req.userId!, async (c) => {
        const answers = (await c.query("SELECT question_id, answer, topic FROM profile_answers")).rows;
        const isOpen = !answers.some((a) => a.question_id === id);
        const effect: { area?: string; actor?: string; task?: string } = {};
        let areaId: string | null = null;
        const areaName = isKi ? ex?.area ?? null : areaFor(card!, answer);
        if (answer !== null && areaName) {
          const found = (await c.query("SELECT id FROM life_areas WHERE lower(name) = lower($1) LIMIT 1", [areaName])).rows[0];
          areaId = found?.id ?? null;
          if (!areaId) {
            areaId = (await c.query("INSERT INTO life_areas (user_id, name, created_by) VALUES ($1, $2, $3) RETURNING id", [req.userId, areaName, isKi ? "jarvis" : "nutzer"])).rows[0].id;
            effect.area = areaName;
          }
        }
        // Neue Antwort auf eine alte Frage: die alte Antwort bleibt als Verlauf im Gedächtnis, statt zu verschwinden
        const vorher = (await c.query("SELECT question, answer, private, life_area_id FROM profile_answers WHERE question_id = $1", [id])).rows[0];
        if (vorher?.answer && answer !== null && vorher.answer !== answer) {
          await c.query(
            "INSERT INTO gedaechtnis (user_id, text, life_area_id, quelle, privat, ersetzt_am) VALUES ($1, $2, $3, 'kennenlernen', $4, now())",
            [req.userId, `${vorher.question} ${vorher.answer}`.slice(0, 300), vorher.life_area_id, !!vorher.private]);
        }
        await c.query(
          `INSERT INTO profile_answers (user_id, question_id, topic, question, answer, life_area_id, source, label, private) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (user_id, question_id) DO UPDATE SET answer = EXCLUDED.answer, question = EXCLUDED.question, life_area_id = EXCLUDED.life_area_id,
             label = EXCLUDED.label, private = EXCLUDED.private, created_at = now()`,
          [req.userId, id, card!.topic, card!.text, answer, areaId, isKi ? "ki" : "baum", ex?.label ?? null, isKi ? ex?.private ?? true : !!card!.private],
        );
        const addActor = async (name: string, kind: string) => {
          if (name.length > 120 || (await c.query("SELECT 1 FROM actors WHERE lower(name) = lower($1)", [name])).rowCount) return;
          await c.query("INSERT INTO actors (user_id, kind, name, life_area_id) VALUES ($1, $2, $3, $4)", [req.userId, kind, name, areaId]);
          effect.actor = name;
        };
        const addTask = async (kind: string, title: string, due: string | null) => {
          if ((await c.query("SELECT 1 FROM obligations WHERE status = 'offen' AND lower(title) = lower($1)", [title])).rowCount) return;
          await c.query("INSERT INTO obligations (user_id, kind, title, due_at, life_area_id, source_excerpt) VALUES ($1, $2, $3, $4, $5, $6)",
            [req.userId, kind, title, due, areaId, `Aus dem Kennenlernen: ${card!.text}`]);
          effect.task = title;
        };
        if (answer !== null && isOpen && isKi && ex) {
          if (ex.actor) await addActor(ex.actor.name, ex.actor.kind);
          if (ex.task) await addTask(ex.task.kind, ex.task.title, ex.task.due);
        } else if (answer !== null && isOpen && !isKi) {
          if (card!.actor && card!.type === "text") await addActor(answer, card!.actor);
          let title: string | null = null, due: string | null = null;
          if (card!.task && card!.type === "month") { title = card!.task.title; due = `${answer}-01`; }
          else if (card!.task && card!.type === "yesno" && answer === card!.task.when) title = card!.task.title;
          else if (card!.task && card!.type === "text") title = card!.task.title;
          if (title) {
            // Geburtstag & Co.: den Namen aus der Vorfrage in den Titel holen
            if (card!.after) {
              const parent = answers.find((a) => a.question_id === card!.after!.q)?.answer;
              if (parent && CARDS.find((x) => x.id === card!.after!.q)?.type === "text") title = `${title}: ${parent}`;
            }
            await addTask(card!.task!.kind, title, due);
          }
        }
        answers.push({ question_id: id, answer, topic: card!.topic });
        return { effect, answers };
      });

      const progressNow = progress(result.answers, gesperrt);
      if (turn) {
        const kiNext = turn.next && !gesperrt.includes(turn.next.topic) ? kiCard(req.userId!, turn.next) : null;
        return { ki: true, effect: result.effect, reaction: turn.reaction || null, card: kiNext, progress: progressNow };
      }
      // Ohne KI: im Intro endet das Gespräch, im Du-Tab geht es mit dem Fragebaum weiter
      const next = modus === "intro" ? null : nextCard(result.answers, { lastId: id, topic: thema ?? undefined, gesperrt });
      return { ki: false, effect: result.effect, reaction: null, card: publicCard(next), progress: progressNow };
    });

    // ---------- Netz des Lebens ----------
    // ---------- Pearl-Karte und Verbinden ----------
    // Die Karte zählt nur Bereiche und Mengen, im Namen der jeweiligen Person (asUser), nie Inhalte.
    // Verbindungen sehen und lösen beide Seiten selbst (als); Anlegen per Code und Zusagen eines Termins macht der Server.
    const PRIVAT_KARTEN = CARDS.filter((x) => x.private).map((x) => x.id);
    async function kartenBereiche(userId: string): Promise<PkBereich[]> {
      const rows = (await als(pool, userId).query(
        `SELECT a.name, a.grundart,
            (SELECT count(*) FROM actors x WHERE x.life_area_id = a.id)
          + (SELECT count(*) FROM obligations x WHERE x.life_area_id = a.id AND x.status = 'offen')
          + (SELECT count(*) FROM documents x WHERE x.life_area_id = a.id AND x.category IS DISTINCT FROM 'newsletter')
          + (SELECT count(*) FROM profile_answers x WHERE x.life_area_id = a.id AND x.answer IS NOT NULL AND NOT x.private AND NOT (x.question_id = ANY($1)))
          + (SELECT count(*) FROM gedaechtnis x WHERE x.life_area_id = a.id AND x.ersetzt_am IS NULL AND NOT x.privat) AS n,
            (SELECT count(*) FROM profile_answers x WHERE x.life_area_id = a.id AND x.answer IS NOT NULL AND (x.private OR x.question_id = ANY($1)))
          + (SELECT count(*) FROM gedaechtnis x WHERE x.life_area_id = a.id AND x.ersetzt_am IS NULL AND x.privat) AS p
           FROM life_areas a WHERE a.state <> 'ausgeblendet' ORDER BY a.created_at`, [PRIVAT_KARTEN])).rows;
      // Ein Bereich, in dem das meiste privat ist, kommt ganz von der Karte (etwa eine Partnerschaft)
      return rows.map((r) => ({ name: r.name, grundart: r.grundart ?? null, n: Number(r.n), privat: pkImmerPrivat(r.grundart ?? null) || Number(r.p) > Number(r.n) }));
    }
    async function karteVon(userId: string) {
      const u = (await sys.query("SELECT display_name, email, preferences FROM users WHERE id = $1", [userId])).rows[0];
      const e = pkEinstellungen(u?.preferences?.karte);
      return { e, karte: pkOeffentlich(vorname(u?.display_name || u?.email?.split("@")[0] || "Jemand"), await kartenBereiche(userId), e) };
    }
    async function verbindung(userId: string, id: string) {
      const r = (await als(pool, userId).query("SELECT * FROM pearl_verbindungen WHERE id = $1", [id])).rows[0];
      if (!r) throw new HttpError(404, "Diese Verbindung gibt es nicht mehr.");
      const ichA = r.a === userId;
      return { id: r.id as string, ander: (ichA ? r.b : r.a) as string, ichKalender: !!(ichA ? r.a_kalender : r.b_kalender), sieKalender: !!(ichA ? r.b_kalender : r.a_kalender), seit: r.created_at, ichA };
    }

    priv.get("/api/karte", async (req) => {
      const me = (await als(pool, req.userId!).query("SELECT display_name, email, preferences FROM users WHERE id = $1", [req.userId])).rows[0];
      const vs = (await als(pool, req.userId!).query("SELECT id, a, b, created_at FROM pearl_verbindungen ORDER BY created_at DESC LIMIT 100")).rows;
      const leute = await Promise.all(vs.map(async (v) => {
        const ander = v.a === req.userId ? v.b : v.a;
        const offen = Number((await als(pool, req.userId!).query("SELECT count(*) FROM pearl_vorschlaege WHERE verbindung_id = $1 AND status = 'offen' AND von <> $2", [v.id, req.userId])).rows[0].count);
        return { id: v.id, seit: v.created_at, offen, karte: (await karteVon(ander)).karte };
      }));
      return {
        titel: vorname(me.display_name || me.email.split("@")[0]),
        bereiche: await kartenBereiche(req.userId!),
        einstellungen: pkEinstellungen(me.preferences?.karte),
        verbindungen: leute,
      };
    });

    priv.put("/api/karte", async (req) => {
      const e = pkEinstellungen(req.body);
      await als(pool, req.userId!).query("UPDATE users SET preferences = preferences || jsonb_build_object('karte', $2::jsonb) WHERE id = $1", [req.userId, JSON.stringify(e)]);
      return { einstellungen: e };
    });

    /** Neuer Code zum Zeigen. Ein Code je Person, der alte gilt dann nicht mehr. */
    priv.post("/api/karte/code", async (req) => {
      throttle(`pkcode:${req.userId}`);
      const code = pkNeuerCode();
      const r = (await als(pool, req.userId!).query(
        `INSERT INTO pearl_codes (user_id, code_hash, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3))
         ON CONFLICT (user_id) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at RETURNING expires_at`,
        [req.userId, pkCodeHash(code), PK_CODE_MINUTEN])).rows[0];
      const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") || `${req.protocol}://${req.host}`;
      return { code, link: `${base}/#pk/${pkNormCode(code)}`, bis: r.expires_at };
    });

    async function codeBesitzer(code: string): Promise<string> {
      if (!pkIstCode(code)) throw new HttpError(400, "Der Code hat sechs Zeichen, zum Beispiel K7Q 4MD.");
      const r = (await sys.query("SELECT user_id FROM pearl_codes WHERE code_hash = $1 AND expires_at > now()", [pkCodeHash(code)])).rows[0];
      if (!r) throw new HttpError(404, "Diesen Code gibt es nicht oder er ist abgelaufen. Lass dir die Karte nochmal zeigen.");
      return r.user_id;
    }

    /** Vorschau: wessen Karte ist das? */
    priv.get("/api/karte/code/:code", async (req) => {
      throttle(`pkblick:${req.userId}`);
      const owner = await codeBesitzer((req.params as { code: string }).code);
      if (owner === req.userId) return { selbst: true };
      const schon = (await sys.query("SELECT id FROM pearl_verbindungen WHERE least(a, b) = least($1::uuid, $2::uuid) AND greatest(a, b) = greatest($1::uuid, $2::uuid)", [owner, req.userId])).rows[0];
      return { karte: (await karteVon(owner)).karte, verbunden: schon?.id ?? null };
    });

    priv.post("/api/karte/verbinden", async (req, reply) => {
      throttle(`pkblick:${req.userId}`);
      const owner = await codeBesitzer(str(req.body, "code", { max: 20 })!);
      if (owner === req.userId) throw new HttpError(400, "Das ist dein eigener Code.");
      const n = Number((await als(pool, req.userId!).query("SELECT count(*) FROM pearl_verbindungen")).rows[0].count);
      if (n >= 100) throw new HttpError(400, "Du hast schon sehr viele Verbindungen. Löse erst eine.");
      const r = (await sys.query(
        `INSERT INTO pearl_verbindungen (a, b) VALUES ($1, $2) ON CONFLICT ((least(a, b)), (greatest(a, b))) DO NOTHING RETURNING id`, [owner, req.userId])).rows[0];
      const id = r?.id ?? (await sys.query("SELECT id FROM pearl_verbindungen WHERE least(a, b) = least($1::uuid, $2::uuid) AND greatest(a, b) = greatest($1::uuid, $2::uuid)", [owner, req.userId])).rows[0].id;
      if (r) {
        await logAction(req.userId!, null, "pearl_verbunden", {}, "ok");
        if (opts.push) sendToUser(sys, owner, { title: "Pearl", body: `${vorname(await userName(req.userId!))} ist jetzt mit dir verbunden.`, url: `/#karte/p/${id}`, tag: `pk-${id}` }, opts.push).catch(() => {});
      }
      return reply.status(r ? 201 : 200).send({ id });
    });

    priv.get("/api/karte/p/:id", async (req) => {
      const v = await verbindung(req.userId!, uuidParam((req.params as { id: string }).id));
      const { karte } = await karteVon(v.ander);
      const gemeinsam = (await als(pool, req.userId!).query(
        `SELECT v.id, v.titel, v.start_am FROM vorhaben v JOIN vorhaben_teilnehmer t ON t.vorhaben_id = v.id AND t.user_id = $1
          WHERE v.archiviert_at IS NULL AND EXISTS (SELECT 1 FROM lotse_vorhaben_leute(v.id) l WHERE l.id = $2) ORDER BY v.start_am NULLS LAST LIMIT 20`, [req.userId, v.ander])).rows;
      const vorschlaege = (await als(pool, req.userId!).query("SELECT id, von, titel, beginn, ende, status FROM pearl_vorschlaege WHERE verbindung_id = $1 AND (status = 'offen' OR beginn > now()) ORDER BY beginn LIMIT 20", [v.id])).rows;
      return {
        id: v.id, karte, seit: v.seit, ichKalender: v.ichKalender, sieKalender: v.sieKalender,
        gemeinsam: gemeinsam.map((g) => ({ id: g.id, titel: g.titel, start: g.start_am ? isoDay(new Date(g.start_am)) : null })),
        vorschlaege: vorschlaege.map((x) => ({ id: x.id, vonMir: x.von === req.userId, titel: x.titel, beginn: x.beginn, ende: x.ende, status: x.status })),
      };
    });

    priv.patch("/api/karte/p/:id", async (req) => {
      const v = await verbindung(req.userId!, uuidParam((req.params as { id: string }).id));
      const b = (req.body ?? {}) as Record<string, unknown>;
      if (typeof b.kalender !== "boolean") throw new HttpError(400, "Was soll sich ändern?");
      await als(pool, req.userId!).query(`UPDATE pearl_verbindungen SET ${v.ichA ? "a_kalender" : "b_kalender"} = $2 WHERE id = $1`, [v.id, b.kalender]);
      return { ichKalender: b.kalender };
    });

    priv.delete("/api/karte/p/:id", async (req) => {
      const v = await verbindung(req.userId!, uuidParam((req.params as { id: string }).id));
      await als(pool, req.userId!).query("DELETE FROM pearl_verbindungen WHERE id = $1", [v.id]);
      await logAction(req.userId!, null, "pearl_geloest", {}, "ok");
      return { ok: true };
    });

    /** Gemeinsam freie Zeiten: nur wenn beide ihren Kalender freigegeben haben. Es fließen nur Zeitpunkte, keine Titel. */
    priv.get("/api/karte/p/:id/frei", async (req) => {
      const v = await verbindung(req.userId!, uuidParam((req.params as { id: string }).id));
      if (!v.ichKalender || !v.sieKalender) return { fenster: [], gesperrt: !v.ichKalender ? "ich" : "sie" };
      const termine = async (uid: string) => (await als(pool, uid).query(
        "SELECT due_at FROM obligations WHERE user_id = $1 AND kind = 'termin' AND status = 'offen' AND due_at BETWEEN now() - interval '2 hours' AND now() + interval '8 days'", [uid])).rows
        .map((r) => ({ beginn: new Date(r.due_at) }));
      const vorgeschlagen = (await als(pool, req.userId!).query("SELECT beginn, ende FROM pearl_vorschlaege WHERE verbindung_id = $1 AND status <> 'abgelehnt' AND beginn > now()", [v.id])).rows
        .map((r) => ({ beginn: new Date(r.beginn), ende: new Date(r.ende) }));
      const belegt = [...await termine(req.userId!), ...await termine(v.ander), ...vorgeschlagen];
      return { fenster: pkFreieFenster(belegt, new Date()), gesperrt: null };
    });

    priv.post("/api/karte/p/:id/vorschlag", async (req, reply) => {
      const v = await verbindung(req.userId!, uuidParam((req.params as { id: string }).id));
      if (!v.ichKalender || !v.sieKalender) throw new HttpError(400, "Dafür müsst ihr beide frei oder belegt freigeben.");
      const b = (req.body ?? {}) as Record<string, unknown>;
      const beginn = new Date(String(b.beginn)), ende = new Date(String(b.ende));
      if (Number.isNaN(beginn.getTime()) || Number.isNaN(ende.getTime()) || ende <= beginn || ende.getTime() - beginn.getTime() > 12 * 3600000 || beginn.getTime() < Date.now()) throw new HttpError(400, "Die Zeit passt nicht.");
      const titel = str(b, "titel", { optional: true, max: 80 })?.trim() || "Treffen";
      const offen = Number((await als(pool, req.userId!).query("SELECT count(*) FROM pearl_vorschlaege WHERE verbindung_id = $1 AND status = 'offen'", [v.id])).rows[0].count);
      if (offen >= 10) throw new HttpError(400, "Es sind schon viele Vorschläge offen.");
      await als(pool, req.userId!).query("INSERT INTO pearl_vorschlaege (verbindung_id, von, titel, beginn, ende) VALUES ($1, $2, $3, $4, $5)", [v.id, req.userId, titel, beginn, ende]);
      if (opts.push) {
        const wann = beginn.toLocaleString("de-DE", { timeZone: "Europe/Berlin", weekday: "long", hour: "2-digit", minute: "2-digit" });
        sendToUser(sys, v.ander, { title: "Pearl", body: `${vorname(await userName(req.userId!))} schlägt ${wann} Uhr vor: ${titel}.`, url: `/#karte/p/${v.id}`, tag: `pk-${v.id}` }, opts.push).catch(() => {});
      }
      return reply.status(201).send({ ok: true });
    });

    /** Zusagen oder absagen. Beim Zusagen steht der Termin danach bei beiden im Kalender. */
    priv.post("/api/karte/vorschlag/:vid", async (req) => {
      const vid = uuidParam((req.params as { vid: string }).vid);
      const x = (await als(pool, req.userId!).query("SELECT * FROM pearl_vorschlaege WHERE id = $1", [vid])).rows[0];
      if (!x) throw new HttpError(404, "Diesen Vorschlag gibt es nicht mehr.");
      if (x.von === req.userId) throw new HttpError(400, "Den Vorschlag hast du selbst gemacht.");
      if (x.status !== "offen") return { status: x.status };
      const ja = ((req.body ?? {}) as Record<string, unknown>).zusagen === true;
      const v = await verbindung(req.userId!, x.verbindung_id);
      await als(pool, req.userId!).query("UPDATE pearl_vorschlaege SET status = $2 WHERE id = $1", [vid, ja ? "zugesagt" : "abgelehnt"]);
      const [ich, sie] = [vorname(await userName(req.userId!)), vorname(await userName(v.ander))];
      if (ja) {
        await als(pool, req.userId!).query("INSERT INTO obligations (user_id, kind, title, due_at) VALUES ($1, 'termin', $2, $3)", [req.userId, `${x.titel} mit ${sie}`, x.beginn]);
        await als(pool, v.ander).query("INSERT INTO obligations (user_id, kind, title, due_at) VALUES ($1, 'termin', $2, $3)", [v.ander, `${x.titel} mit ${ich}`, x.beginn]);
      }
      if (opts.push) sendToUser(sys, v.ander, { title: "Pearl", body: ja ? `${ich} hat zugesagt: ${x.titel}. Steht in eurem Kalender.` : `${ich} kann zu dem Zeitpunkt nicht.`, url: `/#karte/p/${v.id}`, tag: `pk-${v.id}` }, opts.push).catch(() => {});
      return { status: ja ? "zugesagt" : "abgelehnt" };
    });

    /** Gemeinsames Vorhaben direkt mit der verbundenen Person anlegen, ohne Einladungslink. */
    priv.post("/api/karte/p/:id/vorhaben", async (req, reply) => {
      const v = await verbindung(req.userId!, uuidParam((req.params as { id: string }).id));
      const b = (req.body ?? {}) as Record<string, unknown>;
      const typ = isVorhabenTyp(b.typ) ? b.typ : "sonstiges";
      const titel = str(b, "titel", { optional: true, max: 120 })?.trim() || VORHABEN_TYPEN[typ];
      const c = await sys.connect();
      let vid: string;
      try {
        await c.query("BEGIN");
        vid = (await c.query("INSERT INTO vorhaben (typ, titel, created_by) VALUES ($1, $2, $3) RETURNING id", [typ, titel, req.userId])).rows[0].id;
        await c.query("INSERT INTO vorhaben_teilnehmer (vorhaben_id, user_id, rolle) VALUES ($1, $2, 'anleger'), ($1, $3, 'mitglied')", [vid, req.userId, v.ander]);
        let i = 0;
        for (const s of vorhabenVorlage(typ, null, null, heute()))
          await c.query("INSERT INTO vorhaben_schritte (vorhaben_id, titel, faellig, sort, created_by) VALUES ($1, $2, $3, $4, $5)", [vid, s.titel, s.faellig, i++, req.userId]);
        await c.query("COMMIT");
      } catch (err) { await c.query("ROLLBACK").catch(() => {}); throw err; } finally { c.release(); }
      await logAction(req.userId!, null, "vorhaben_angelegt", { title: titel }, "ok");
      if (opts.push) sendToUser(sys, v.ander, { title: "Pearl", body: `${vorname(await userName(req.userId!))} hat „${titel}“ mit dir angelegt.`, url: `/#vorhaben/${vid}`, tag: `vorhaben-${vid}` }, opts.push).catch(() => {});
      return reply.status(201).send({ id: vid });
    });

    // ---------- Freigegebener Bereich: was Verbundene sehen dürfen ----------
    async function freigabeVon(userId: string) {
      const u = (await sys.query("SELECT display_name, email, preferences FROM users WHERE id = $1", [userId])).rows[0];
      return { name: vorname(u?.display_name || u?.email?.split("@")[0] || "Jemand"), f: pkFreigabe(u?.preferences?.freigabe) };
    }
    const berlinTag = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
    /** Die nächsten fünf Tage, je Tag die freien Fenster. Es fließen nur Zeitpunkte, nie Titel. */
    async function freieTage(userId: string) {
      const belegt = (await als(pool, userId).query(
        "SELECT due_at FROM obligations WHERE user_id = $1 AND kind = 'termin' AND status = 'offen' AND due_at BETWEEN now() - interval '2 hours' AND now() + interval '6 days'", [userId])).rows
        .map((r) => ({ beginn: new Date(r.due_at) }));
      const fenster = pkFreieFenster(belegt, new Date(), 5, 15);
      return Array.from({ length: 5 }, (_, i) => {
        const tag = berlinTag(new Date(Date.now() + i * 86400000));
        return { tag, frei: fenster.filter((f) => berlinTag(new Date(f.beginn)) === tag) };
      });
    }
    /** Was jemand mit mir teilt. Nur über eine bestehende Verbindung und nur, was freigegeben ist. */
    async function freigegebenFuer(ichId: string, v: { id: string; ander: string }) {
      const { name, f } = await freigabeVon(v.ander);
      if (!pkDarfSehen(f, v.id)) return { name, zeit: null, arbeit: null, wuensche: null, empfehlungen: null, gut: null, frag: false, f };
      const wuensche = f.wuensche ? (await sys.query(
        "SELECT w.id, w.titel, g.von FROM pearl_wuensche w LEFT JOIN pearl_wunsch_vergeben g ON g.wunsch_id = w.id WHERE w.user_id = $1 ORDER BY w.created_at LIMIT 30", [v.ander])).rows
        .map((w) => ({ id: w.id as string, titel: w.titel as string, vergeben: !!w.von, vonMir: w.von === ichId })) : null;
      return {
        name, f,
        zeit: f.zeit ? await freieTage(v.ander) : null,
        arbeit: f.arbeit.an && f.arbeit.text ? f.arbeit.text : null,
        wuensche,
        empfehlungen: f.empfehlungen.an && f.empfehlungen.liste.length ? f.empfehlungen.liste : null,
        gut: f.gut.an && f.gut.liste.length ? f.gut.liste : null,
        frag: f.frag,
      };
    }

    priv.get("/api/freigabe", async (req) => {
      const db = als(pool, req.userId!);
      const u = (await db.query("SELECT preferences FROM users WHERE id = $1", [req.userId])).rows[0];
      const wuensche = (await db.query("SELECT id, titel, quelle FROM pearl_wuensche WHERE user_id = $1 ORDER BY created_at", [req.userId])).rows;
      const vs = (await db.query("SELECT id, a, b FROM pearl_verbindungen ORDER BY created_at LIMIT 100")).rows;
      const leute = await Promise.all(vs.map(async (v) => ({ id: v.id, name: (await freigabeVon(v.a === req.userId ? v.b : v.a)).name })));
      return { freigabe: pkFreigabe(u?.preferences?.freigabe), wuensche, verbindungen: leute };
    });

    priv.put("/api/freigabe", async (req) => {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const db = als(pool, req.userId!);
      const alt = pkFreigabe((await db.query("SELECT preferences FROM users WHERE id = $1", [req.userId])).rows[0]?.preferences?.freigabe);
      const neu = pkFreigabe({ ...alt, ...b,
        arbeit: { ...alt.arbeit, ...(b.arbeit && typeof b.arbeit === "object" ? b.arbeit : {}) },
        empfehlungen: { ...alt.empfehlungen, ...(b.empfehlungen && typeof b.empfehlungen === "object" ? b.empfehlungen : {}) },
        gut: { ...alt.gut, ...(b.gut && typeof b.gut === "object" ? b.gut : {}) } });
      await db.query("UPDATE users SET preferences = coalesce(preferences, '{}'::jsonb) || jsonb_build_object('freigabe', $2::jsonb) WHERE id = $1", [req.userId, JSON.stringify(neu)]);
      return { freigabe: neu };
    });

    priv.post("/api/freigabe/wuensche", async (req, reply) => {
      const titel = str((req.body ?? {}) as Record<string, unknown>, "titel", { max: 80 })!.replace(/\s+/g, " ").trim();
      if (!titel) throw new HttpError(400, "Was wünschst du dir?");
      const db = als(pool, req.userId!);
      if (Number((await db.query("SELECT count(*) FROM pearl_wuensche WHERE user_id = $1", [req.userId])).rows[0].count) >= 30) throw new HttpError(400, "Die Wunschliste ist voll.");
      const w = (await db.query("INSERT INTO pearl_wuensche (user_id, titel) VALUES ($1, $2) RETURNING id, titel, quelle", [req.userId, titel])).rows[0];
      return reply.status(201).send(w);
    });

    priv.delete("/api/freigabe/wuensche/:wid", async (req) => {
      const wid = uuidParam((req.params as { wid: string }).wid);
      await als(pool, req.userId!).query("DELETE FROM pearl_wuensche WHERE id = $1", [wid]);
      return { ok: true };
    });

    priv.get("/api/karte/p/:id/freigegeben", async (req) => {
      const v = await verbindung(req.userId!, uuidParam((req.params as { id: string }).id));
      const { f: _f, ...rest } = await freigegebenFuer(req.userId!, v);
      return rest;
    });

    // Einen Wunsch verschenken oder freigeben. Die Person mit der Wunschliste erfährt nie, wer.
    priv.post("/api/karte/p/:id/wunsch/:wid", async (req) => {
      const v = await verbindung(req.userId!, uuidParam((req.params as { id: string }).id));
      const wid = uuidParam((req.params as { wid: string }).wid);
      const { f } = await freigabeVon(v.ander);
      const w = (await sys.query("SELECT w.id, g.von FROM pearl_wuensche w LEFT JOIN pearl_wunsch_vergeben g ON g.wunsch_id = w.id WHERE w.id = $1 AND w.user_id = $2", [wid, v.ander])).rows[0];
      if (!w || !f.wuensche || !pkDarfSehen(f, v.id)) throw new HttpError(404, "Diesen Wunsch gibt es nicht.");
      const vergeben = ((req.body ?? {}) as { vergeben?: unknown }).vergeben !== false;
      if (vergeben) {
        if (w.von && w.von !== req.userId) throw new HttpError(409, "Den schenkt schon jemand.");
        await sys.query("INSERT INTO pearl_wunsch_vergeben (wunsch_id, von) VALUES ($1, $2) ON CONFLICT DO NOTHING", [wid, req.userId]);
      } else await als(pool, req.userId!).query("DELETE FROM pearl_wunsch_vergeben WHERE wunsch_id = $1", [wid]);
      return { vergeben, vonMir: vergeben };
    });

    // Frag meine Pearl: antwortet nur aus dem, was freigegeben ist. Die KI-Kosten trägt, wer fragt.
    priv.post("/api/karte/p/:id/frage", async (req) => {
      const v = await verbindung(req.userId!, uuidParam((req.params as { id: string }).id));
      const frage = str((req.body ?? {}) as Record<string, unknown>, "frage", { max: 300 })!.trim();
      if (!frage) throw new HttpError(400, "Was möchtest du wissen?");
      const g = await freigegebenFuer(req.userId!, v);
      if (!g.frag) throw new HttpError(403, `${g.name} hat das Fragen nicht freigegeben.`);
      if (ai.name === "platzhalter" || !ai.frag) throw new HttpError(503, "Fragen geht, sobald mein KI-Schlüssel da ist.");
      if (!(await takeAi(sys, req.userId!, "gespraech"))) throw new HttpError(429, "Für heute ist genug gefragt. Morgen gern wieder.");
      const teile: string[] = [];
      if (g.arbeit) teile.push(`Arbeitet gerade an: ${g.arbeit}`);
      if (g.wuensche?.length) teile.push(`Wunschliste: ${g.wuensche.filter((w) => !w.vergeben).map((w) => w.titel).join("; ") || "alles schon vergeben"}`);
      if (g.empfehlungen) teile.push(`Empfiehlt: ${g.empfehlungen.join("; ")}`);
      if (g.gut) teile.push(`Gut zu wissen: ${g.gut.join("; ")}`);
      if (g.zeit) teile.push(`Freie Zeiten (nur frei oder belegt): ${g.zeit.filter((t) => t.frei.length).map((t) => t.tag).join(", ") || "in den nächsten Tagen keine"}`);
      let antwort: string | null = null;
      try { antwort = await ai.frag(pkFragPrompt(g.name, teile, frage)); } catch (err) { app.log.warn({ err: (err as Error).message }, "Frag meine Pearl fehlgeschlagen"); }
      if (!antwort) throw new HttpError(502, "Das hat gerade nicht geklappt. Versuch es gleich nochmal.");
      await logAction(req.userId!, null, "pearl_gefragt", {}, "ok");
      return { antwort };
    });

    priv.get("/api/netz", async (req) => {
      const netz: { nodes: Record<string, unknown>[]; links: { a: string; b: string; w?: number; quer?: string }[] } = await asUser(pool, req.userId!, async (c) => {
        const me = (await c.query("SELECT display_name, email FROM users WHERE id = $1", [req.userId])).rows[0];
        const areas = (await c.query(
          "SELECT a.id, a.name, a.grundart, (SELECT count(*)::int FROM chat_messages m WHERE m.ablage_bereich = a.id AND m.role = 'assistant') AS gespraeche FROM life_areas a WHERE a.state <> 'ausgeblendet' ORDER BY a.created_at")).rows;
        const actors = (await c.query("SELECT id, name, kind, life_area_id FROM actors ORDER BY created_at LIMIT 150")).rows;
        const obs = (await c.query("SELECT id, title, kind, due_at, status, life_area_id, counterparty, source_document_id, created_at FROM obligations WHERE status = 'offen' ORDER BY due_at NULLS LAST LIMIT 150")).rows;
        const docs = (await c.query("SELECT id, title, life_area_id, sender_id, received_at FROM documents WHERE category IS DISTINCT FROM 'newsletter' ORDER BY received_at DESC LIMIT 60")).rows;
        const facts = (await c.query(
          "SELECT question_id, topic, answer, life_area_id, source, label, private, created_at FROM profile_answers WHERE answer IS NOT NULL ORDER BY created_at DESC LIMIT 200",
        )).rows;
        const gemerkt = (await c.query("SELECT id, text, privat, life_area_id, created_at FROM gedaechtnis WHERE ersetzt_am IS NULL ORDER BY created_at DESC LIMIT 120")).rows;
        // Wichtiges, das man selten anfasst: laufende Verträge und Dokumente im Tresor (ohne Gesundheitskarte)
        const vertraege = (await c.query("SELECT id, name, life_area_id, source_document_id, created_at FROM contracts WHERE status <> 'beendet' ORDER BY created_at LIMIT 40")).rows;
        const tresor = (await c.query("SELECT id, titel, created_at FROM tresor WHERE art <> 'gesundheitskarte' ORDER BY created_at LIMIT 20")).rows;
        // Pearls Antworten der letzten Monate: worauf sie sich gestützt hat (Nutzung und was zusammengehört)
        const antworten = (await c.query(
          "SELECT sources, created_at FROM chat_messages WHERE role = 'assistant' AND jsonb_array_length(sources) > 0 AND created_at > now() - interval '180 days' ORDER BY id DESC LIMIT 400")).rows;
        const priv = new Set(CARDS.filter((x) => x.private).map((x) => x.id));
        const nodes: { id: string; type: string; label: string; group?: string; urgency?: string; grundart?: string | null; gespraeche?: number }[] = [
          { id: "me", type: "ich", label: me.display_name || "Ich" },
        ];
        const links: { a: string; b: string }[] = [];
        const areaKey = (id: string | null) => (id && areas.some((a) => a.id === id) ? `a:${id}` : "me");
        // Gespräche je Bereich werden im Netz zur Wolke um den Bereich
        for (const a of areas) { nodes.push({ id: `a:${a.id}`, type: "bereich", label: a.name, grundart: a.grundart ?? null, gespraeche: a.gespraeche }); links.push({ a: "me", b: `a:${a.id}` }); }
        for (const x of actors) { nodes.push({ id: `p:${x.id}`, type: x.kind === "person" ? "person" : "organisation", label: x.name }); links.push({ a: areaKey(x.life_area_id), b: `p:${x.id}` }); }
        const now = new Date();
        for (const o of obs) {
          nodes.push({ id: `o:${o.id}`, type: "aufgabe", label: o.title, urgency: urgencyFor(o.due_at ? new Date(o.due_at) : null, now) });
          links.push({ a: o.counterparty ? `p:${o.counterparty}` : areaKey(o.life_area_id), b: `o:${o.id}` });
        }
        for (const d of docs) {
          nodes.push({ id: `d:${d.id}`, type: "post", label: d.title ?? "Dokument" });
          links.push({ a: d.sender_id ? `p:${d.sender_id}` : areaKey(d.life_area_id), b: `d:${d.id}` });
        }
        for (const o of obs) if (o.source_document_id && docs.some((d) => d.id === o.source_document_id)) links.push({ a: `d:${o.source_document_id}`, b: `o:${o.id}` });
        for (const f of facts) {
          if (f.source === "ki") {
            // KI-Antworten: nur was die KI als neues Wissen beschriftet hat; Sensibles nur als Thema
            if (!f.label) continue;
            nodes.push({ id: `f:${f.question_id}`, type: "wissen", label: (f.private ? f.topic : f.label).slice(0, 40), group: f.topic });
            links.push({ a: areaKey(f.life_area_id), b: `f:${f.question_id}` });
            continue;
          }
          const card = CARDS.find((x) => x.id === f.question_id);
          if (!card || card.actor) continue; // Kontakte sind schon eigene Punkte
          const label = priv.has(f.question_id) || card.type === "yesno" || card.type === "month" ? card.topic : f.answer;
          nodes.push({ id: `f:${f.question_id}`, type: "wissen", label: label.slice(0, 40), group: card.topic });
          links.push({ a: areaKey(f.life_area_id), b: `f:${f.question_id}` });
        }
        // Gedächtnis aus dem Gespräch: Privates nur als „Privat“, nie mit Inhalt
        for (const g of gemerkt) {
          nodes.push({ id: `g:${g.id}`, type: "wissen", label: g.privat ? "Privat" : String(g.text).slice(0, 40), group: "Gedächtnis" });
          links.push({ a: areaKey(g.life_area_id), b: `g:${g.id}` });
        }
        for (const v of vertraege) {
          nodes.push({ id: `v:${v.id}`, type: "vertrag", label: String(v.name).slice(0, 40) });
          links.push({ a: v.source_document_id && docs.some((d) => d.id === v.source_document_id) ? `d:${v.source_document_id}` : areaKey(v.life_area_id), b: `v:${v.id}` });
        }
        for (const t of tresor) { nodes.push({ id: `t:${t.id}`, type: "vertrag", label: String(t.titel).slice(0, 40) }); links.push({ a: "me", b: `t:${t.id}` }); }
        const ids = new Set(nodes.map((n) => n.id));
        const struktur = links.filter((l) => ids.has(l.a) && ids.has(l.b));

        // ---------- Wie ein Gehirn (nur die Funktionsweise): Aktivität verblasst, Wichtigkeit bleibt ----------
        const beleg = (s: { kind?: string; id?: string }) => (s?.kind === "dokument" ? `d:${s.id}` : s?.kind === "frist" ? `o:${s.id}` : null);
        const spuren: Spur[] = [];
        const am = (x: unknown) => new Date(x as string);
        for (const d of docs) spuren.push({ id: `d:${d.id}`, am: am(d.received_at), gewicht: 1 });
        for (const o of obs) spuren.push({ id: `o:${o.id}`, am: am(o.created_at), gewicht: 1 });
        for (const f of facts) spuren.push({ id: `f:${f.question_id}`, am: am(f.created_at), gewicht: 0.8 });
        for (const g of gemerkt) spuren.push({ id: `g:${g.id}`, am: am(g.created_at), gewicht: 1 });
        for (const v of vertraege) spuren.push({ id: `v:${v.id}`, am: am(v.created_at), gewicht: 0.6 });
        for (const t of tresor) spuren.push({ id: `t:${t.id}`, am: am(t.created_at), gewicht: 0.6 });
        const belegListen: { ids: string[]; am: Date }[] = [];
        for (const a of antworten) {
          const bs = (Array.isArray(a.sources) ? a.sources : []).map(beleg).filter((x: string | null): x is string => !!x && ids.has(x));
          for (const b of bs) spuren.push({ id: b, am: am(a.created_at), gewicht: 0.7 });
          if (bs.length > 1) belegListen.push({ ids: bs, am: am(a.created_at) });
        }
        const akt = aktivitaet(spuren);
        const wichtig = new Map<string, number>();
        for (const o of obs) wichtig.set(`o:${o.id}`, fristWichtig({ id: o.id, kind: o.kind, urgency: urgencyFor(o.due_at ? new Date(o.due_at) : null, now) }));
        for (const o of obs) if (o.source_document_id) wichtig.set(`d:${o.source_document_id}`, Math.max(wichtig.get(`d:${o.source_document_id}`) ?? 0, 0.8));
        for (const v of vertraege) { wichtig.set(`v:${v.id}`, 1); if (v.source_document_id) wichtig.set(`d:${v.source_document_id}`, 1); }
        for (const t of tresor) wichtig.set(`t:${t.id}`, 1);
        for (const n of nodes as Record<string, unknown>[]) {
          if (["ich", "bereich", "person", "organisation"].includes(n.type as string)) continue;
          n.aktiv = akt.get(n.id as string) ?? 0;
          if (wichtig.has(n.id as string)) n.wichtig = wichtig.get(n.id as string);
        }
        // Gerade gefragt: die Belege von Pearls letzter Antwort (wenn sie keine zwei Stunden her ist) senden Signale
        const letzte = antworten[0];
        if (letzte && Date.now() - am(letzte.created_at).getTime() < 2 * 3600_000) {
          for (const s of letzte.sources ?? []) { const b = beleg(s); const n = b ? (nodes as Record<string, unknown>[]).find((x) => x.id === b) : null; if (n) n.jetzt = true; }
        }
        // Querlinien: was in derselben Antwort vorkommt, und Dokumente mit ähnlicher Bedeutung (Vektoren der Suche)
        const docIds = docs.map((d) => d.id);
        const paare = docIds.length > 1 ? (await c.query(
          `SELECT x.id AS a, y.id AS b, 1 - (x.embedding <=> y.embedding) AS naehe FROM documents x JOIN documents y ON x.id < y.id
            WHERE x.id = ANY($1::uuid[]) AND y.id = ANY($1::uuid[]) AND x.embedding IS NOT NULL AND y.embedding IS NOT NULL
              AND x.embedding_modell IS NOT DISTINCT FROM y.embedding_modell AND (x.sender_id IS DISTINCT FROM y.sender_id OR x.sender_id IS NULL)`, [docIds])).rows : [];
        const quer = ausduennen([
          ...zusammen(belegListen),
          ...aehnlich(paare.map((p) => ({ a: `d:${p.a}`, b: `d:${p.b}`, naehe: Number(p.naehe) })), MIN_NAEHE),
        ], struktur, ids);
        return { nodes, links: [...struktur, ...quer] };
      });
      // Verbundene Pearls: eine eigene kleine Wolke in ihren Farben, ohne Inhalte. Verbunden ist sie nur über das, was ihr teilt.
      const vs = (await als(pool, req.userId!).query("SELECT id, a, b FROM pearl_verbindungen ORDER BY created_at LIMIT 30")).rows;
      for (const v of vs) {
        const ander = v.a === req.userId ? v.b : v.a, { karte } = await karteVon(ander), pid = `pearl:${v.id}`;
        netz.nodes.push({ id: pid, type: "pearl", label: karte.titel, verbindung: v.id, farben: karte.bereiche.map((b) => ({ name: b.name, grundart: b.grundart ?? null, n: b.n })) });
        const geteilt = (await als(pool, req.userId!).query(
          `SELECT v.id, v.titel FROM vorhaben v JOIN vorhaben_teilnehmer t ON t.vorhaben_id = v.id AND t.user_id = $1
            WHERE v.archiviert_at IS NULL AND EXISTS (SELECT 1 FROM lotse_vorhaben_leute(v.id) l WHERE l.id = $2) LIMIT 12`, [req.userId, ander])).rows;
        const termine = (await als(pool, req.userId!).query("SELECT id, titel FROM pearl_vorschlaege WHERE verbindung_id = $1 AND status = 'zugesagt' AND beginn > now() ORDER BY beginn LIMIT 8", [v.id])).rows;
        for (const g of geteilt) { const id = `gv:${g.id}`; if (!netz.nodes.some((n) => n.id === id)) { netz.nodes.push({ id, type: "geteilt", label: g.titel }); netz.links.push({ a: "me", b: id }); } netz.links.push({ a: pid, b: id }); }
        for (const t of termine) { const id = `gt:${t.id}`; netz.nodes.push({ id, type: "geteilt", label: t.titel }); netz.links.push({ a: "me", b: id }, { a: pid, b: id }); }
      }
      return netz;
    });

    // ---------- Einrichtung: was zu verbinden ist, zugeschnitten auf den Tarif ----------
    priv.get("/api/einrichtung", async (req) => {
      const fg = await freigabeFuer(sys, req.userId!);
      const st = await asUser(pool, req.userId!, async (c) => ({
        push: (await c.query("SELECT count(*)::int AS n FROM push_subscriptions")).rows[0].n > 0,
        postfach: (await c.query("SELECT count(*)::int AS n FROM mail_accounts")).rows[0].n > 0,
        bank: (await c.query("SELECT count(*)::int AS n FROM bank_links")).rows[0].n > 0,
        u: (await c.query("SELECT calendar_token_hash IS NOT NULL AS kalender, preferences FROM users WHERE id = $1", [req.userId])).rows[0],
      }));
      const schritte = [
        { id: "push", verfuegbar: true, erledigt: st.push },
        { id: "kalender", verfuegbar: true, erledigt: !!st.u.kalender },
        ...(fg.frei.includes("postfach") ? [{ id: "postfach", verfuegbar: !!opts.mail, erledigt: st.postfach }] : []),
        ...(fg.frei.includes("bank") ? [{ id: "bank", verfuegbar: !!opts.bank, erledigt: st.bank }] : []),
      ];
      const prefs = st.u.preferences ?? {};
      const gesehen: string[] = Array.isArray(prefs.einrichtungGesehen) ? prefs.einrichtungGesehen : [];
      const offen = schritte.filter((x) => x.verfuegbar && !x.erledigt).map((x) => x.id);
      return {
        schritte, offen,
        // Neu freigeschaltet (z. B. nach einem Tarifwechsel) und noch nie angeboten
        neu: offen.filter((id) => !gesehen.includes(id)),
        leiseBis: typeof prefs.einrichtungLeiseBis === "string" ? prefs.einrichtungLeiseBis : null,
        gesperrt: fg.gesperrt, testphase: fg.offen,
      };
    });

    priv.get("/api/calendar", async (req) => {
      const r = await als(pool, req.userId!).query("SELECT calendar_token_hash IS NOT NULL AS active FROM users WHERE id = $1", [req.userId]);
      // Was im Abo steht: offene Fristen und Termine ab heute, mit Herkunft. Herausgenommene bleiben sichtbar, damit man sie zurückholen kann.
      const eintraege = (await asUser(pool, req.userId!, async (c) => (await c.query(
        `SELECT o.id, o.kind, o.title, o.due_at, o.amount_cents, o.im_kalender, d.id AS doc_id, d.source, coalesce(s.name, d.original_name) AS von
           FROM obligations o LEFT JOIN documents d ON d.id = o.source_document_id LEFT JOIN actors s ON s.id = d.sender_id
          WHERE o.status = 'offen' AND o.due_at IS NOT NULL AND o.due_at >= date_trunc('day', now())
          ORDER BY o.due_at LIMIT 200`)).rows)).map((o) => ({
        id: o.id, kind: o.kind, title: o.title, dueAt: o.due_at, amountCents: o.amount_cents === null ? null : Number(o.amount_cents),
        imKalender: o.im_kalender, docId: o.doc_id, quelle: o.doc_id ? (o.source === "mail" ? "Mail" : "Brief") : null,
        von: o.von ? String(o.von).replace(/\s*<[^>]*>\s*$/, "").replace(/^"|"$/g, "") : null,
      }));
      return { active: r.rows[0].active, eintraege };
    });

    // Einen Eintrag aus dem Kalender-Abo nehmen oder zurückholen. Die Aufgabe selbst bleibt.
    priv.patch("/api/calendar/eintrag/:id", async (req) => {
      const id = uuidParam((req.params as { id: string }).id);
      const an = (req.body as { imKalender?: unknown } | null)?.imKalender;
      if (typeof an !== "boolean") throw new HttpError(400, "imKalender muss true oder false sein");
      const r = await asUser(pool, req.userId!, (c) => c.query("UPDATE obligations SET im_kalender = $2 WHERE id = $1 RETURNING id", [id, an]));
      if (!r.rowCount) throw new HttpError(404, "Nicht gefunden");
      return { ok: true, imKalender: an };
    });

    // Neuer geheimer Abo-Link. Der alte hört sofort auf zu funktionieren. Nur jetzt sichtbar.
    priv.post("/api/calendar/token", async (req) => {
      const token = newToken();
      await als(pool, req.userId!).query("UPDATE users SET calendar_token_hash = $2 WHERE id = $1", [req.userId, sha256(token)]);
      const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") || `${req.protocol}://${req.host}`;
      const url = `${base}/kalender/${token}.ics`;
      await logAction(req.userId!, null, "kalender_link", { title: "Kalender-Abo-Link erstellt" }, "ok");
      return { url, webcal: url.replace(/^https?:/, "webcal:") };
    });

    priv.delete("/api/calendar/token", async (req) => {
      await als(pool, req.userId!).query("UPDATE users SET calendar_token_hash = NULL WHERE id = $1", [req.userId]);
      await logAction(req.userId!, null, "kalender_link", { title: "Kalender-Abo beendet" }, "ok");
      return { ok: true };
    });

    priv.get("/api/backup", async (req) => {
      await requireAdmin(req.userId!);
      const cfg = (await sys.query("SELECT created_at, last_download_at FROM backup_config WHERE id = 1")).rows[0];
      return { configured: !!cfg, createdAt: cfg?.created_at ?? null, lastDownloadAt: cfg?.last_download_at ?? null };
    });

    // Erzeugt Wiederherstellungscode und Kurzbefehl-Schlüssel. Beides wird nur dieses eine Mal angezeigt.
    // Wer das Backup neu einrichtet, bekommt danach eine Komplettsicherung aller Konten: nur mit Passwort und Code, und alle Betreiber erfahren es.
    priv.post("/api/backup/setup", async (req) => {
      await requireAdmin(req.userId!);
      await confirmIdentity(req);
      const replace = (req.body as { replace?: unknown } | null)?.replace === true;
      const exists = (await sys.query("SELECT 1 FROM backup_config WHERE id = 1")).rowCount;
      if (exists && !replace) throw new HttpError(409, "Backup ist schon eingerichtet. Neu einrichten ersetzt den alten Code.");
      const { recoveryCode, publicKey } = newRecoveryKeys();
      const token = newToken();
      await sys.query(
        `INSERT INTO backup_config (id, public_key, token_hash, created_by) VALUES (1, $1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET public_key = EXCLUDED.public_key, token_hash = EXCLUDED.token_hash,
           created_by = EXCLUDED.created_by, created_at = now(), last_download_at = NULL`,
        [publicKey, sha256(token), req.userId],
      );
      await logAction(req.userId!, null, "backup_eingerichtet", { title: replace ? "Backup neu eingerichtet" : "Backup eingerichtet" }, "ok");
      app.log.warn({ event: "backup_eingerichtet", replace }, "Backup wurde (neu) eingerichtet");
      if (opts.push) {
        const admins = (await sys.query("SELECT id FROM users WHERE is_admin")).rows;
        for (const a of admins) sendToUser(sys, a.id, { title: "Backup neu eingerichtet", body: "Das Backup wurde gerade neu eingerichtet. Warst du das nicht, ändere sofort dein Passwort.", url: "/#mehr", tag: "backup" }, opts.push).catch(() => {});
      }
      const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") || `${req.protocol}://${req.host}`;
      return { recoveryCode, token, downloadUrl: `${base}/api/backup/download` };
    });
  });

  async function logAction(userId: string, proposalId: string | null, kind: string, detail: object, result: string) {
    await asUser(pool, userId, (c) =>
      c.query("INSERT INTO action_log (user_id, proposal_id, action_kind, detail, result) VALUES ($1, $2, $3, $4, $5)", [userId, proposalId, kind, detail, result]),
    );
  }

  /**
   * Führt eine Freigabe aus. Ohne Status 'freigegeben' und gesetztes approved_at passiert nichts:
   * Das ist das Freigabe-Token. Versand nach außen ist im MVP noch nicht verbunden.
   */
  async function execute(userId: string, proposalId: string): Promise<string> {
    return asUser(pool, userId, async (c) => {
      const p = (await c.query("SELECT * FROM proposals WHERE id = $1 FOR UPDATE", [proposalId])).rows[0];
      if (!p || p.status !== "freigegeben" || !p.approved_at) return "nicht_freigegeben";
      let status = "freigegeben";
      let result = "wartet_auf_versand";
      if (p.action_kind === "ablegen") {
        status = "ausgefuehrt"; result = "ok";
      } else if (p.action_kind === "termin_eintragen" && p.payload?.title) {
        await c.query("INSERT INTO obligations (user_id, kind, title, due_at) VALUES ($1, 'termin', $2, $3)", [userId, p.payload.title, p.payload.dueAt ?? null]);
        status = "ausgefuehrt"; result = "ok";
      }
      await c.query("UPDATE proposals SET status = $2 WHERE id = $1", [proposalId, status]);
      await c.query("INSERT INTO action_log (user_id, proposal_id, action_kind, detail, result) VALUES ($1, $2, $3, $4, $5)", [userId, proposalId, p.action_kind, { title: p.title }, result]);
      return status;
    });
  }

  return app;
}
