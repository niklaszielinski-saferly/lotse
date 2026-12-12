/**
 * Ziele und Wünsche: anlegen, Fortschritt eintragen, kleine Schritte, und auf Wunsch ein Plan von Pearl.
 * Alles privat (Row Level Security). Schritte mit Datum werden zu Aufgaben, damit sie in Jetzt, Fokus und Kalender auftauchen.
 */
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { asUser } from "./db.js";
import type { AiProvider } from "./ai.js";
import { takeAi } from "./budget.js";
import { pearlWach } from "./plan.js";
import { heute } from "./vertraege.js";
import { EINWILLIGUNG_GESUNDHEIT } from "./kennenlernen.js";
import { ALTE_BEREICHE, ARTEN, fuerPearl, isArt, stand, zielwertAus, type Art, type ZielPlan } from "./ziele.js";
import { GRUNDARTEN, isGrundart, type Grundart } from "./bereiche.js";

export interface ZieleDeps {
  pool: pg.Pool;
  /** Server-Rolle für Tarif- und Budgetprüfung über Personen hinweg; fehlt sie, gilt pool. */
  server?: pg.Pool;
  ai: AiProvider;
  log: (userId: string, proposalId: string | null, kind: string, detail: object, result: string) => Promise<void>;
  warn: (m: string, err?: unknown) => void;
}

const fehler = (status: number, msg: string) => Object.assign(new Error(msg), { statusCode: status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown) => { if (typeof v !== "string" || !UUID.test(v)) throw fehler(404, "Nicht gefunden"); return v; };
const isoDay = (d: Date | string) => typeof d === "string" ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const istTag = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime());

function text(b: Record<string, unknown>, key: string, max: number, pflicht = false): string | null | undefined {
  const v = b[key];
  if (v === undefined) { if (pflicht) throw fehler(400, "Wie heißt dein Ziel?"); return undefined; }
  if (v === null || v === "") { if (pflicht) throw fehler(400, "Wie heißt dein Ziel?"); return null; }
  if (typeof v !== "string") throw fehler(400, `Feld ${key} muss Text sein`);
  const t = v.replace(/\s+/g, " ").trim();
  if (t.length > max) throw fehler(400, "Das ist zu lang.");
  if (!t && pflicht) throw fehler(400, "Wie heißt dein Ziel?");
  return t || null;
}
function datum(b: Record<string, unknown>, key: string): string | null | undefined {
  const v = b[key];
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (!istTag(v)) throw fehler(400, "Das Datum passt nicht.");
  return v;
}
function wert(art: Art, v: unknown): number | null {
  try { return zielwertAus(art, v); } catch (e) { throw fehler(400, (e as Error).message); }
}

type Zeile = Record<string, any>;

/** Ziele zu Fitness, Ernährung und Gesundheit nur mit Einwilligung zum aktuellen Wortlaut. */
async function koerperErlaubt(c: pg.PoolClient): Promise<boolean> {
  const r = (await c.query("SELECT widerrufen_at, fassung FROM einwilligungen WHERE art = 'gesundheit' ORDER BY erteilt_at DESC LIMIT 1")).rows[0];
  return !!r && r.widerrufen_at === null && r.fassung === EINWILLIGUNG_GESUNDHEIT.fassung;
}
/**
 * Ein Bereichssystem: Ziele hängen an den eigenen Lebensbereichen. Angenommen wird die id eines eigenen Bereichs,
 * eine Grundart (dann der erste eigene Bereich dieser Art, sonst ein neuer) oder ein alter Schlüssel.
 */
async function bereichAus(c: pg.PoolClient, userId: string, v: unknown): Promise<{ id: string; grundart: Grundart | null } | null | undefined> {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v !== "string") throw fehler(400, "Den Bereich kenne ich nicht.");
  if (UUID.test(v)) {
    const r = (await c.query("SELECT id, grundart FROM life_areas WHERE id = $1", [v])).rows[0];
    if (!r) throw fehler(400, "Den Bereich kenne ich nicht.");
    return { id: r.id, grundart: r.grundart };
  }
  const g = isGrundart(v) ? v : ALTE_BEREICHE[v];
  if (!g) throw fehler(400, "Den Bereich kenne ich nicht.");
  const da = (await c.query("SELECT id FROM life_areas WHERE grundart = $1 AND state <> 'ausgeblendet' ORDER BY created_at LIMIT 1", [g])).rows[0];
  if (da) return { id: da.id, grundart: g };
  const neu = (await c.query("INSERT INTO life_areas (user_id, name, grundart, created_by) VALUES ($1, $2, $3, 'nutzer') RETURNING id", [userId, GRUNDARTEN[g], g])).rows[0];
  return { id: neu.id, grundart: g };
}
/** Gesundheitsdaten (Art. 9 DSGVO): Ziele in einem Bereich der Grundart Gesundheit, oder alte Ziele mit 'koerper'. */
const GESUNDHEIT_SQL = "(z.bereich = 'koerper' OR z.life_area_id IN (SELECT id FROM life_areas WHERE grundart = 'gesundheit'))";
/** Beim Widerruf der Einwilligung: Ziele zu Fitness, Ernährung und Gesundheit samt Erinnerungen löschen. */
export async function zieleKoerperLoeschen(c: pg.PoolClient): Promise<number> {
  await c.query(`UPDATE obligations SET status = 'verworfen' WHERE status = 'offen' AND id IN
    (SELECT s.obligation_id FROM ziel_schritte s JOIN ziele z ON z.id = s.ziel_id WHERE ${GESUNDHEIT_SQL} AND s.obligation_id IS NOT NULL)`);
  return (await c.query(`DELETE FROM ziele z WHERE ${GESUNDHEIT_SQL}`)).rowCount ?? 0;
}

export function zieleRoutes(priv: FastifyInstance, d: ZieleDeps) {
  const { pool, ai } = d;
  const sys = d.server ?? pool;

  /** Alles laden und ausrechnen. Ein Schritt gilt auch als erledigt, wenn seine Aufgabe in Jetzt abgehakt wurde. */
  async function laden(c: pg.PoolClient, userId: string, nurAktiv = false) {
    const ziele = (await c.query(`SELECT z.*, a.name AS bereich_name, a.grundart AS bereich_grundart FROM ziele z LEFT JOIN life_areas a ON a.id = z.life_area_id
      ${nurAktiv ? "WHERE z.archiviert_at IS NULL" : ""} ORDER BY z.archiviert_at NULLS FIRST, z.erreicht_at NULLS FIRST, z.created_at`)).rows;
    // Zur Auswahl: die eigenen Bereiche, dazu die Grundarten, für die es noch keinen eigenen Bereich gibt
    const eigene = (await c.query("SELECT id, name, grundart FROM life_areas WHERE state NOT IN ('ausgeblendet','abgeschlossen') ORDER BY created_at")).rows;
    const ids = ziele.map((z) => z.id);
    const schritte = ids.length ? (await c.query(
      `SELECT s.*, o.status AS o_status FROM ziel_schritte s LEFT JOIN obligations o ON o.id = s.obligation_id
        WHERE s.ziel_id = ANY($1) ORDER BY s.sort, s.created_at`, [ids])).rows : [];
    const eintraege = ids.length ? (await c.query("SELECT * FROM ziel_eintraege WHERE ziel_id = ANY($1) ORDER BY am DESC, created_at DESC", [ids])).rows : [];
    // Geld-Radar: zurückgeholtes Geld, das noch auf keinem Ziel liegt
    const radar = (await c.query(
      `SELECT f.id, f.titel, f.gespart_cents, f.erledigt_at FROM geld_funde f
        WHERE f.status = 'erledigt' AND f.gespart_cents > 0
          AND NOT EXISTS (SELECT 1 FROM ziel_eintraege e WHERE e.quelle = 'radar' AND e.quelle_id = f.id)
        ORDER BY f.erledigt_at DESC LIMIT 10`)).rows;
    const bereiche = [
      ...eigene.map((a) => ({ bereich: a.id as string, name: a.name as string, grundart: (a.grundart ?? null) as Grundart | null })),
      ...(Object.keys(GRUNDARTEN) as Grundart[]).filter((g) => !eigene.some((a) => a.grundart === g)).map((g) => ({ bereich: g as string, name: GRUNDARTEN[g] as string, grundart: g as Grundart | null })),
    ];
    return { ziele, schritte, eintraege, radar, bereiche };
  }

  function abbilden(z: Zeile, alle: { schritte: Zeile[]; eintraege: Zeile[]; radar: Zeile[] }, today: string) {
    const e = alle.eintraege.filter((x) => x.ziel_id === z.id).map((x) => ({ id: x.id as string, wert: Number(x.wert), am: isoDay(x.am), notiz: x.notiz as string | null, quelle: x.quelle as string }));
    const start = isoDay(new Date(z.created_at));
    const s = stand({ art: z.art, zielwert: z.zielwert === null ? null : Number(z.zielwert), bis: z.bis ? isoDay(z.bis) : null, start, erreicht: !!z.erreicht_at }, e, today, z.einheit);
    const schritte = alle.schritte.filter((x) => x.ziel_id === z.id).map((x) => ({
      id: x.id as string, titel: x.titel as string, faellig: x.faellig ? isoDay(x.faellig) : null,
      erledigt: !!x.erledigt_at || x.o_status === "erledigt",
    }));
    const naechster = schritte.find((x) => !x.erledigt) ?? null;
    return {
      id: z.id as string, art: z.art as Art, artName: ARTEN[z.art as Art].name, bereich: (z.life_area_id ?? null) as string | null, bereichName: (z.bereich_name ?? null) as string | null, bereichArt: (z.bereich_grundart ?? null) as Grundart | null, titel: z.titel as string, warum: z.warum as string | null,
      zielwert: z.zielwert === null ? null : Number(z.zielwert), einheit: z.einheit as string | null, bis: z.bis ? isoDay(z.bis) : null,
      pearlNotiz: z.pearl_notiz as string | null, erreicht: !!z.erreicht_at, archiviert: !!z.archiviert_at, start,
      stand: s, schritte, naechster, eintraege: e.slice(0, 20),
      // Nur bei aktiven Sparzielen: Geld aus dem Radar, das nach dem Start zurückkam
      radar: z.art === "sparen" && !z.erreicht_at && !z.archiviert_at
        ? alle.radar.filter((f) => new Date(f.erledigt_at) >= new Date(z.created_at)).map((f) => ({ id: f.id as string, titel: f.titel as string, cents: Number(f.gespart_cents) }))
        : [],
    };
  }

  async function antwort(userId: string) {
    const today = heute();
    const { alle, koerper } = await asUser(pool, userId, async (c) => ({ alle: await laden(c, userId), koerper: await koerperErlaubt(c) }));
    const ziele = alle.ziele.map((z) => abbilden(z, alle, today));
    const vor7 = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
    return {
      ziele,
      arten: Object.entries(ARTEN).map(([k, v]) => ({ art: k, ...v })),
      bereiche: alle.bereiche,
      einwilligung: { koerper, text: EINWILLIGUNG_GESUNDHEIT.text },
      woche: { eintraege: alle.eintraege.filter((x) => isoDay(x.am) > vor7).length, erreicht: alle.ziele.filter((z) => z.erreicht_at && new Date(z.erreicht_at) > new Date(Date.now() - 7 * 86_400_000)).length },
    };
  }

  async function eigenesZiel(c: pg.PoolClient, id: string) {
    const z = (await c.query("SELECT * FROM ziele WHERE id = $1", [id])).rows[0];
    if (!z) throw fehler(404, "Nicht gefunden");
    return z;
  }

  /** Schritt mit Datum: als Aufgabe ablegen, damit er in Jetzt und im Kalender auftaucht. */
  async function schrittAnlegen(c: pg.PoolClient, userId: string, z: Zeile, titel: string, faellig: string | null, sort: number) {
    let oid: string | null = null;
    if (faellig) oid = (await c.query(
      "INSERT INTO obligations (user_id, kind, title, due_at, source_excerpt) VALUES ($1, 'sonstiges', $2, $3, $4) RETURNING id",
      [userId, titel, new Date(`${faellig}T09:00:00Z`), `Ein Schritt zu deinem Ziel „${z.titel}“`])).rows[0].id;
    await c.query("INSERT INTO ziel_schritte (user_id, ziel_id, titel, faellig, sort, obligation_id) VALUES ($1, $2, $3, $4, $5, $6)", [userId, z.id, titel, faellig, sort, oid]);
  }
  const offeneAufgabenWeg = (c: pg.PoolClient, where: string, id: string) =>
    c.query(`UPDATE obligations SET status = 'verworfen' WHERE status = 'offen' AND id IN (SELECT obligation_id FROM ziel_schritte WHERE ${where} = $1 AND obligation_id IS NOT NULL)`, [id]);

  priv.get("/api/ziele", async (req) => antwort(req.userId!));

  priv.post("/api/ziele", async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const art = b.art ?? "wunsch";
    if (!isArt(art)) throw fehler(400, "Was für ein Ziel ist es?");
    const titel = text(b, "titel", 120, true)!;
    const warum = text(b, "warum", 300) ?? null;
    const zw = wert(art, b.zielwert);
    if ((art === "sparen" || art === "zahl") && !zw) throw fehler(400, art === "sparen" ? "Wie viel willst du zusammenbekommen?" : "Welche Zahl willst du erreichen?");
    const einheit = art === "zahl" ? text(b, "einheit", 20) ?? null : null;
    const bis = datum(b, "bis") ?? null;
    const id = await asUser(pool, req.userId!, async (c) => {
      const bereich = (await bereichAus(c, req.userId!, b.bereich)) ?? null;
      if (bereich?.grundart === "gesundheit" && !(await koerperErlaubt(c))) throw fehler(403, "Für Ziele zu Fitness, Ernährung und Gesundheit brauche ich erst dein ausdrückliches Okay.");
      const n = Number((await c.query("SELECT count(*) FROM ziele WHERE archiviert_at IS NULL")).rows[0].count);
      if (n >= 30) throw fehler(400, "Du hast schon 30 offene Ziele und Wünsche. Schließ erst ein paar ab.");
      return (await c.query("INSERT INTO ziele (user_id, art, life_area_id, titel, warum, zielwert, einheit, bis) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id",
        [req.userId, art, bereich?.id ?? null, titel, warum, zw, einheit, bis])).rows[0].id as string;
    });
    await d.log(req.userId!, null, art === "wunsch" ? "wunsch_angelegt" : "ziel_angelegt", { art }, "ok");
    return reply.status(201).send({ id, ...(await antwort(req.userId!)) });
  });

  priv.patch("/api/ziele/:id", async (req) => {
    const id = uuid((req.params as { id: string }).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    await asUser(pool, req.userId!, async (c) => {
      const z = await eigenesZiel(c, id);
      const art: Art = b.art !== undefined ? (isArt(b.art) ? b.art : (() => { throw fehler(400, "Was für ein Ziel ist es?"); })()) : z.art;
      const titel = b.titel !== undefined ? text(b, "titel", 120, true)! : z.titel;
      const warum = b.warum !== undefined ? text(b, "warum", 300) ?? null : z.warum;
      const zielwert = b.zielwert !== undefined ? wert(art, b.zielwert) : art === z.art ? z.zielwert : wert(art, null);
      const einheit = art !== "zahl" ? null : b.einheit !== undefined ? text(b, "einheit", 20) ?? null : z.einheit;
      const bis = b.bis !== undefined ? datum(b, "bis") ?? null : z.bis;
      const neuerBereich = await bereichAus(c, req.userId!, b.bereich);
      const bereichId: string | null = neuerBereich === undefined ? z.life_area_id : neuerBereich?.id ?? null;
      if ((art === "sparen" || art === "zahl") && !zielwert) throw fehler(400, art === "sparen" ? "Wie viel willst du zusammenbekommen?" : "Welche Zahl willst du erreichen?");
      const warGesundheit = z.bereich === "koerper" || (z.life_area_id && (await c.query("SELECT 1 FROM life_areas WHERE id = $1 AND grundart = 'gesundheit'", [z.life_area_id])).rowCount);
      if (neuerBereich?.grundart === "gesundheit" && !warGesundheit && !(await koerperErlaubt(c))) throw fehler(403, "Für Ziele zu Fitness, Ernährung und Gesundheit brauche ich erst dein ausdrückliches Okay.");
      const erreicht = typeof b.erreicht === "boolean" ? (b.erreicht ? z.erreicht_at ?? new Date() : null) : z.erreicht_at;
      const archiviert = typeof b.archiviert === "boolean" ? (b.archiviert ? z.archiviert_at ?? new Date() : null) : z.archiviert_at;
      await c.query("UPDATE ziele SET art = $2, titel = $3, warum = $4, zielwert = $5, einheit = $6, bis = $7, erreicht_at = $8, archiviert_at = $9, life_area_id = $10, bereich = CASE WHEN $10::uuid IS NOT DISTINCT FROM life_area_id THEN bereich END, updated_at = now() WHERE id = $1",
        [id, art, titel, warum, zielwert, einheit, bis, erreicht, archiviert, bereichId]);
      // Abgeschlossen: offene Erinnerungen räumen wir weg, damit nichts mehr drängelt
      if (archiviert || erreicht) await offeneAufgabenWeg(c, "ziel_id", id);
    });
    if (b.erreicht === true) await d.log(req.userId!, null, "ziel_erreicht", {}, "ok");
    return antwort(req.userId!);
  });

  priv.delete("/api/ziele/:id", async (req) => {
    const id = uuid((req.params as { id: string }).id);
    await asUser(pool, req.userId!, async (c) => {
      await eigenesZiel(c, id);
      await offeneAufgabenWeg(c, "ziel_id", id);
      await c.query("DELETE FROM ziele WHERE id = $1", [id]);
    });
    return antwort(req.userId!);
  });

  // ---------- Fortschritt ----------
  priv.post("/api/ziele/:id/eintraege", async (req, reply) => {
    const id = uuid((req.params as { id: string }).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const am = datum(b, "am") ?? heute();
    if (am > heute()) throw fehler(400, "Das liegt in der Zukunft.");
    const notiz = text(b, "notiz", 200) ?? null;
    await asUser(pool, req.userId!, async (c) => {
      const z = await eigenesZiel(c, id);
      if (z.art === "wunsch" || z.art === "meilenstein") throw fehler(400, "Hier gibt es nichts zu zählen. Hak lieber einen Schritt ab.");
      let w = 1;
      if (z.art !== "gewohnheit") {
        const n = typeof b.wert === "number" ? b.wert : Number(String(b.wert ?? "").replace(/\./g, "").replace(",", "."));
        if (!Number.isFinite(n) || n === 0 || Math.abs(n) > 1e9) throw fehler(400, "Wie viel?");
        w = z.art === "sparen" ? Math.round(n * 100) : n; // Minus geht: auch Entnahmen sind ehrlich
      }
      await c.query("INSERT INTO ziel_eintraege (user_id, ziel_id, wert, am, notiz) VALUES ($1, $2, $3, $4, $5)", [req.userId, id, w, am, notiz]);
    });
    return reply.status(201).send(await antwort(req.userId!));
  });

  priv.delete("/api/ziele/eintraege/:id", async (req) => {
    const id = uuid((req.params as { id: string }).id);
    await asUser(pool, req.userId!, async (c) => {
      const r = await c.query("DELETE FROM ziel_eintraege WHERE id = $1", [id]);
      if (!r.rowCount) throw fehler(404, "Nicht gefunden");
    });
    return antwort(req.userId!);
  });

  /** Geld aus dem Geld-Radar aufs Sparziel legen. Jeder Fund zählt nur einmal. */
  priv.post("/api/ziele/:id/radar", async (req, reply) => {
    const id = uuid((req.params as { id: string }).id);
    const fund = uuid((req.body as Record<string, unknown> | null)?.fundId);
    await asUser(pool, req.userId!, async (c) => {
      const z = await eigenesZiel(c, id);
      if (z.art !== "sparen") throw fehler(400, "Das geht nur bei Sparzielen.");
      const f = (await c.query("SELECT titel, gespart_cents FROM geld_funde WHERE id = $1 AND status = 'erledigt' AND gespart_cents > 0", [fund])).rows[0];
      if (!f) throw fehler(404, "Nicht gefunden");
      const r = await c.query(
        `INSERT INTO ziel_eintraege (user_id, ziel_id, wert, notiz, quelle, quelle_id)
         SELECT $1, $2, $3, $4, 'radar', $5 WHERE NOT EXISTS (SELECT 1 FROM ziel_eintraege WHERE quelle = 'radar' AND quelle_id = $5)`,
        [req.userId, id, Number(f.gespart_cents), `Vom Geld-Radar: ${f.titel}`.slice(0, 200), fund]);
      if (!r.rowCount) throw fehler(409, "Das liegt schon auf einem Ziel.");
    });
    return reply.status(201).send(await antwort(req.userId!));
  });

  // ---------- Schritte ----------
  priv.post("/api/ziele/:id/schritte", async (req, reply) => {
    const id = uuid((req.params as { id: string }).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const titel = text(b, "titel", 160);
    if (!titel) throw fehler(400, "Was ist der Schritt?");
    const faellig = datum(b, "faellig") ?? null;
    await asUser(pool, req.userId!, async (c) => {
      const z = await eigenesZiel(c, id);
      const n = Number((await c.query("SELECT count(*) FROM ziel_schritte WHERE ziel_id = $1", [id])).rows[0].count);
      if (n >= 40) throw fehler(400, "Das sind schon sehr viele Schritte.");
      await schrittAnlegen(c, req.userId!, z, titel, faellig, n);
    });
    return reply.status(201).send(await antwort(req.userId!));
  });

  priv.patch("/api/ziele/schritte/:id", async (req) => {
    const id = uuid((req.params as { id: string }).id);
    const erledigt = (req.body as Record<string, unknown> | null)?.erledigt;
    if (typeof erledigt !== "boolean") throw fehler(400, "Erledigt oder nicht?");
    await asUser(pool, req.userId!, async (c) => {
      const s = (await c.query("UPDATE ziel_schritte SET erledigt_at = $2 WHERE id = $1 RETURNING obligation_id", [id, erledigt ? new Date() : null])).rows[0];
      if (!s) throw fehler(404, "Nicht gefunden");
      if (s.obligation_id) await c.query(
        erledigt ? "UPDATE obligations SET status = 'erledigt', done_at = now() WHERE id = $1 AND status = 'offen'"
          : "UPDATE obligations SET status = 'offen', done_at = NULL WHERE id = $1 AND status = 'erledigt'", [s.obligation_id]);
    });
    return antwort(req.userId!);
  });

  priv.delete("/api/ziele/schritte/:id", async (req) => {
    const id = uuid((req.params as { id: string }).id);
    await asUser(pool, req.userId!, async (c) => {
      await offeneAufgabenWeg(c, "id", id);
      const r = await c.query("DELETE FROM ziel_schritte WHERE id = $1", [id]);
      if (!r.rowCount) throw fehler(404, "Nicht gefunden");
    });
    return antwort(req.userId!);
  });

  // ---------- Pearl macht einen Plan ----------
  /** Nur ein Vorschlag, gespeichert wird erst mit „Annehmen“. Ein kurzer KI-Aufruf, zählt zum Gesprächslimit. */
  priv.post("/api/ziele/:id/plan", async (req) => {
    const id = uuid((req.params as { id: string }).id);
    const { z, andere, anrede } = await asUser(pool, req.userId!, async (c) => ({
      z: await eigenesZiel(c, id),
      andere: (await c.query("SELECT titel FROM ziele WHERE id <> $1 AND archiviert_at IS NULL AND erreicht_at IS NULL AND art <> 'wunsch' LIMIT 5", [id])).rows.map((r) => r.titel as string),
      anrede: ((await c.query("SELECT preferences FROM users WHERE id = $1", [req.userId])).rows[0]?.preferences?.anrede === "sie" ? "sie" : "du") as "du" | "sie",
    }));
    if (ai.name === "platzhalter" || !ai.plan) return { plan: null, grund: "aus" };
    if (!(await pearlWach(sys, req.userId!))) return { plan: null, grund: "schlaeft" };
    if (!(await takeAi(sys, req.userId!, "gespraech"))) return { plan: null, grund: "limit" };
    try {
      const plan = await ai.plan({ today: heute(), anrede, wunsch: z.titel, warum: z.warum, andere });
      return plan ? { plan } : { plan: null, grund: "leer" };
    } catch (err) {
      d.warn("Ziel-Plan: KI nicht erreichbar", err);
      return { plan: null, grund: "fehler" };
    }
  });

  /** Plan übernehmen (von Pearl oder selbst ausgefüllt). Alles wird wie eine normale Eingabe geprüft. */
  priv.post("/api/ziele/:id/plan/annehmen", async (req) => {
    const id = uuid((req.params as { id: string }).id);
    const p = ((req.body as Record<string, unknown> | null)?.plan ?? {}) as Record<string, unknown>;
    const art = p.art;
    if (!isArt(art) || art === "wunsch") throw fehler(400, "Was für ein Ziel ist es?");
    const titel = text(p, "titel", 120, true)!;
    // zielwert kommt hier schon in der Einheit des Ziels (Sparen: Cent)
    const zw = art === "meilenstein" ? null : art === "sparen" ? wert(art, typeof p.zielwert === "number" ? p.zielwert / 100 : p.zielwert) : wert(art, p.zielwert);
    if ((art === "sparen" || art === "zahl") && !zw) throw fehler(400, art === "sparen" ? "Wie viel willst du zusammenbekommen?" : "Welche Zahl willst du erreichen?");
    const einheit = art === "zahl" ? text(p, "einheit", 20) ?? null : null;
    const bis = datum(p, "bis") ?? null;
    const satz = text(p, "satz", 400) ?? null;
    const schritte = (Array.isArray(p.schritte) ? p.schritte : []).slice(0, 6).map((s) => {
      const o = (s ?? {}) as Record<string, unknown>;
      return { titel: text(o, "titel", 160), faellig: datum(o, "faellig") ?? null };
    }).filter((s): s is { titel: string; faellig: string | null } => !!s.titel);
    await asUser(pool, req.userId!, async (c) => {
      const z = await eigenesZiel(c, id);
      await c.query("UPDATE ziele SET art = $2, titel = $3, zielwert = $4, einheit = $5, bis = $6, pearl_notiz = $7, updated_at = now() WHERE id = $1",
        [id, art, titel, zw, einheit, bis, satz]);
      const n = Number((await c.query("SELECT count(*) FROM ziel_schritte WHERE ziel_id = $1", [id])).rows[0].count);
      for (const [i, s] of schritte.entries()) await schrittAnlegen(c, req.userId!, { ...z, titel }, s.titel, s.faellig, n + i);
    });
    await d.log(req.userId!, null, "ziel_plan_angenommen", { art, schritte: schritte.length }, "ok");
    return antwort(req.userId!);
  });
}

/** Für das Gespräch: Pearl kennt Ziele und Wünsche, als je eine kurze Zeile. */
export async function zieleFuerPearl(pool: pg.Pool, userId: string): Promise<string[]> {
  const today = heute();
  return asUser(pool, userId, async (c) => {
    const ziele = (await c.query(`SELECT z.*, a.name AS bereich_name FROM ziele z LEFT JOIN life_areas a ON a.id = z.life_area_id
      WHERE z.archiviert_at IS NULL ORDER BY z.erreicht_at NULLS FIRST, z.created_at LIMIT 12`)).rows;
    if (!ziele.length) return [];
    const ids = ziele.map((z) => z.id);
    const e = (await c.query("SELECT ziel_id, wert, am FROM ziel_eintraege WHERE ziel_id = ANY($1)", [ids])).rows;
    const s = (await c.query(
      `SELECT DISTINCT ON (s.ziel_id) s.ziel_id, s.titel FROM ziel_schritte s LEFT JOIN obligations o ON o.id = s.obligation_id
        WHERE s.ziel_id = ANY($1) AND s.erledigt_at IS NULL AND (o.status IS NULL OR o.status <> 'erledigt') ORDER BY s.ziel_id, s.sort, s.created_at`, [ids])).rows;
    return ziele.map((z) => {
      const st = stand({ art: z.art, zielwert: z.zielwert === null ? null : Number(z.zielwert), bis: z.bis ? isoDay(z.bis) : null, start: isoDay(new Date(z.created_at)), erreicht: !!z.erreicht_at },
        e.filter((x) => x.ziel_id === z.id).map((x) => ({ wert: Number(x.wert), am: isoDay(x.am) })), today, z.einheit);
      return fuerPearl({ titel: z.titel, art: z.art, bereich: z.bereich_name ?? null, warum: z.warum, bis: z.bis ? isoDay(z.bis) : null }, st, s.find((x) => x.ziel_id === z.id)?.titel ?? null);
    });
  });
}

export type { ZielPlan };
