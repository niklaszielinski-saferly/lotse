/**
 * Kennzahlen fürs Saferly-Dashboard: Pearl meldet stündlich eine Zeile je Berliner Tag an das Supabase-Projekt „unnoise“
 * (Tabelle kennzahlen.pearl_tag). Nur Zählwerte: keine Namen, keine Mailadressen, keine Inhalte, keine IDs.
 *
 * Herausgerechnet werden Betreiber-Konten (is_admin) und alle Adressen aus KENNZAHLEN_OHNE
 * (Komma-Liste, ganze Adressen oder „@domain“), z. B. das eigene Konto und Testkonten. Die KI-Kosten gibt es zusätzlich
 * für alle Konten, weil das die echte Rechnung ist.
 *
 * Geschrieben wird über die Funktion public.pearl_kennzahlen_melden (HTTPS, Port 443). Sie prüft einen eigenen Schlüssel
 * (KENNZAHLEN_SCHLUESSEL) und darf nur in diese eine Tabelle schreiben. Fehlt eine Einstellung, tut der Takt nichts.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";

export interface KennzahlenZeile {
  datum: string;
  app_version: string | null;
  konten: number;
  konten_neu: number;
  konten_neu_7t: number;
  aktiv_tag: number;
  aktiv_7t: number;
  aktiv_30t: number;
  ankommen_fertig: number;
  kennenlernen_laeuft: number;
  postfach_verbunden: number;
  zahlende: number;
  zahlende_kuendigen: number;
  freie_plaetze: number;
  nachrichten_tag: number;
  ki_kosten_eur_tag: number;
  ki_kosten_eur_tag_alle: number;
  ki_kosten_eur_monat_alle: number;
  ausgenommen: number;
  /** Konten je Herkunft aus dem Registrierungslink (?von=...), ohne = kein Hinweis im Link */
  herkunft: Record<string, number>;
}

/** Zerlegt KENNZAHLEN_OHNE in ganze Adressen und Domains (klein geschrieben). */
export function ausnahmen(roh = process.env.KENNZAHLEN_OHNE ?? ""): { adressen: string[]; domains: string[] } {
  const teile = roh.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  return { adressen: teile.filter((t) => !t.startsWith("@")), domains: teile.filter((t) => t.startsWith("@")) };
}

let versionCache: string | null | undefined;
function appVersion(): string | null {
  if (versionCache !== undefined) return versionCache;
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    versionCache = String(JSON.parse(fs.readFileSync(path.resolve(here, "../package.json"), "utf8")).version ?? "").slice(0, 20) || null;
  } catch {
    versionCache = null;
  }
  return versionCache;
}

/**
 * Rechnet die Zeile für den Berliner Tag von `now` (Stand jetzt). Läuft mit der Server-Rolle, weil es über alle Konten zählt.
 * Aktiv = an dem Tag die App geöffnet (Sitzung gesehen) oder Pearl geschrieben.
 */
export async function kennzahlenRechnen(db: pg.Pool, now = new Date(), ohne = ausnahmen()): Promise<KennzahlenZeile> {
  const r = (await db.query(
    `WITH g AS (
       SELECT (($1::timestamptz) AT TIME ZONE 'Europe/Berlin')::date AS tag
     ), b AS (
       SELECT tag,
              (tag::timestamp AT TIME ZONE 'Europe/Berlin') AS beginn,
              ((tag + 1)::timestamp AT TIME ZONE 'Europe/Berlin') AS ende,
              ((tag - 6)::timestamp AT TIME ZONE 'Europe/Berlin') AS beginn7,
              ((tag - 29)::timestamp AT TIME ZONE 'Europe/Berlin') AS beginn30
         FROM g
     ), alle AS (
       SELECT u.*, (u.is_admin OR lower(u.email) = ANY($2::text[]) OR EXISTS (SELECT 1 FROM unnest($3::text[]) d WHERE lower(u.email) LIKE '%' || d)) AS raus
         FROM users u, b WHERE u.created_at < b.ende
     ), k AS (
       SELECT a.*,
              (SELECT max(s.last_seen) FROM sessions s WHERE s.user_id = a.id) AS gesehen,
              (SELECT max(c.created_at) FROM chat_messages c, b WHERE c.user_id = a.id AND c.role = 'user' AND c.created_at < b.ende) AS geschrieben
         FROM alle a WHERE NOT a.raus
     ), z AS (
       SELECT k.*, greatest(k.gesehen, k.geschrieben) AS zuletzt FROM k
     )
     SELECT b.tag::text AS datum,
       (SELECT count(*) FROM z)::int AS konten,
       (SELECT count(*) FROM z WHERE z.created_at >= b.beginn)::int AS konten_neu,
       (SELECT count(*) FROM z WHERE z.created_at >= b.beginn7)::int AS konten_neu_7t,
       (SELECT count(*) FROM z WHERE z.zuletzt >= b.beginn)::int AS aktiv_tag,
       (SELECT count(*) FROM z WHERE z.zuletzt >= b.beginn7)::int AS aktiv_7t,
       (SELECT count(*) FROM z WHERE z.zuletzt >= b.beginn30)::int AS aktiv_30t,
       (SELECT count(*) FROM z WHERE coalesce((z.preferences->>'onboarded')::boolean, false))::int AS ankommen_fertig,
       (SELECT count(*) FROM z WHERE z.plan = 'free' AND z.kennenlernen AND z.probe_bis > $1::timestamptz)::int AS kennenlernen_laeuft,
       (SELECT count(*) FROM z WHERE EXISTS (SELECT 1 FROM mail_accounts m WHERE m.user_id = z.id))::int AS postfach_verbunden,
       (SELECT count(*) FROM z WHERE z.abo_id IS NOT NULL AND z.abo_status IN ('active', 'past_due'))::int AS zahlende,
       (SELECT count(*) FROM z WHERE z.abo_id IS NOT NULL AND z.abo_status IN ('active', 'past_due') AND z.abo_kuendigt)::int AS zahlende_kuendigen,
       (SELECT count(*) FROM z WHERE z.plan = 'pearl' AND z.abo_id IS NULL)::int AS freie_plaetze,
       (SELECT count(*) FROM chat_messages c JOIN z ON z.id = c.user_id WHERE c.role = 'user' AND c.created_at >= b.beginn AND c.created_at < b.ende)::int AS nachrichten_tag,
       (SELECT coalesce(sum(a.kosten_mikroeur), 0) FROM ai_usage a JOIN z ON z.id = a.user_id WHERE a.day = b.tag)::bigint AS kosten_tag,
       (SELECT coalesce(sum(a.kosten_mikroeur), 0) FROM ai_usage a WHERE a.day = b.tag)::bigint AS kosten_tag_alle,
       (SELECT coalesce(sum(a.kosten_mikroeur), 0) FROM ai_usage a WHERE a.day >= date_trunc('month', b.tag)::date AND a.day <= b.tag)::bigint AS kosten_monat_alle,
       (SELECT count(*) FROM alle WHERE alle.raus)::int AS ausgenommen,
       (SELECT coalesce(jsonb_object_agg(h.quelle, h.n), '{}'::jsonb) FROM (SELECT coalesce(z.herkunft, 'ohne') AS quelle, count(*)::int AS n FROM z GROUP BY 1) h) AS herkunft
     FROM b`,
    [now, ohne.adressen, ohne.domains],
  )).rows[0];
  const eur = (mikro: unknown) => Math.round(Number(mikro ?? 0) / 1e4) / 100;
  return {
    datum: r.datum,
    app_version: appVersion(),
    konten: r.konten,
    konten_neu: r.konten_neu,
    konten_neu_7t: r.konten_neu_7t,
    aktiv_tag: r.aktiv_tag,
    aktiv_7t: r.aktiv_7t,
    aktiv_30t: r.aktiv_30t,
    ankommen_fertig: r.ankommen_fertig,
    kennenlernen_laeuft: r.kennenlernen_laeuft,
    postfach_verbunden: r.postfach_verbunden,
    zahlende: r.zahlende,
    zahlende_kuendigen: r.zahlende_kuendigen,
    freie_plaetze: r.freie_plaetze,
    nachrichten_tag: r.nachrichten_tag,
    ki_kosten_eur_tag: eur(r.kosten_tag),
    ki_kosten_eur_tag_alle: eur(r.kosten_tag_alle),
    ki_kosten_eur_monat_alle: eur(r.kosten_monat_alle),
    ausgenommen: r.ausgenommen,
    herkunft: r.herkunft ?? {},
  };
}

export interface KennzahlenZiel { url: string; key: string; schluessel: string }

/** Supabase-Projekt „unnoise“. Beides ist öffentlich (publishable), deshalb als Standard im Code: podman-compose setzt Standardwerte nicht immer ein. */
export const KENNZAHLEN_URL_STANDARD = "https://nlhmgahksmilpxlfptgi.supabase.co";
export const KENNZAHLEN_KEY_STANDARD = "sb_publishable_BsyV8hUZKY2vTFwIZ0Sqww_Osf7PfIL";

/** Ziel aus der Umgebung, oder null, wenn etwas fehlt (dann meldet Pearl nichts). */
export function kennzahlenZiel(env = process.env): KennzahlenZiel | null {
  const url = (env.KENNZAHLEN_URL?.trim() || KENNZAHLEN_URL_STANDARD).replace(/\/+$/, "");
  const key = env.KENNZAHLEN_KEY?.trim() || KENNZAHLEN_KEY_STANDARD;
  const schluessel = env.KENNZAHLEN_SCHLUESSEL?.trim();
  if (!url || !key || !schluessel || !/^https:\/\//.test(url)) return null;
  return { url, key, schluessel };
}

/** Schickt die Zeile an Supabase. Wirft bei Fehlern (die Warteschlange protokolliert sie). */
export async function kennzahlenMelden(ziel: KennzahlenZiel, zeile: KennzahlenZeile, f: typeof fetch = fetch): Promise<void> {
  const res = await f(`${ziel.url}/rest/v1/rpc/pearl_kennzahlen_melden`, {
    method: "POST",
    headers: { apikey: ziel.key, "content-type": "application/json" },
    body: JSON.stringify({ schluessel: ziel.schluessel, zeile }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Kennzahlen: Supabase antwortet ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
}

/** Ein Takt: rechnen und melden. Ohne vollständige Einstellungen still nichts. */
export async function kennzahlenRun(db: pg.Pool, log: (m: string) => void = () => {}, now = new Date(), ziel = kennzahlenZiel()): Promise<boolean> {
  if (!ziel) return false;
  const zeile = await kennzahlenRechnen(db, now);
  await kennzahlenMelden(ziel, zeile);
  log(`Kennzahlen gemeldet für ${zeile.datum}: ${zeile.konten} Konten, ${zeile.aktiv_7t} aktiv in 7 Tagen, ${zeile.zahlende} zahlend`);
  return true;
}
