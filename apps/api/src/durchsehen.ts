import type pg from "pg";

/**
 * Mails durchsehen: jede eingegangene Mail kommt einmal als Karte. Nach rechts behalten, nach links aussortieren.
 * Pearl schlägt je Karte vor, wohin sie gehört, und lernt aus den Entscheidungen. Das Lernen braucht keine KI:
 * es zählt nur, wie oft jemand Mails eines Absenders (oder einer ganzen Domain) behalten oder aussortiert hat.
 * Ab ein paar gleichen Entscheidungen wird daraus eine sichtbare Regel, die man jederzeit löschen kann.
 * Aussortieren löscht nie etwas, es verschiebt nur nach „Aussortiert“.
 */
export type Wohin = "behalten" | "aussortiert";
export const istWohin = (x: unknown): x is Wohin => x === "behalten" || x === "aussortiert";

/** Ab so vielen gleichen Entscheidungen ohne Gegenbeispiel merkt sich Pearl einen Absender. */
export const AB_ABSENDER = 3;
/** Für eine ganze Domain braucht es mehr, und mindestens zwei verschiedene Adressen. */
export const AB_DOMAIN = 4;
/** Bei diesen Domains schreiben Menschen privat, da wäre eine Domain-Regel falsch. */
const FREEMAIL = new Set([
  "gmail.com", "googlemail.com", "icloud.com", "me.com", "mac.com", "outlook.com", "outlook.de", "hotmail.com", "hotmail.de", "live.com", "live.de",
  "yahoo.com", "yahoo.de", "web.de", "gmx.de", "gmx.net", "gmx.at", "gmx.ch", "t-online.de", "posteo.de", "posteo.net", "mailbox.org", "proton.me",
  "protonmail.com", "aol.com", "freenet.de", "arcor.de", "online.de", "magenta.de", "vodafone.de", "1und1.de", "ionos.de", "tutanota.com", "tuta.io",
]);

export const domainVon = (adresse: string | null | undefined): string | null => {
  const d = adresse?.split("@")[1]?.trim().toLowerCase();
  return d && d.includes(".") ? d : null;
};
/** Schlüssel einer Domain-Regel in sender_rules, oder null bei Freemail-Domains. */
export const domainSchluessel = (adresse: string | null | undefined): string | null => {
  const d = domainVon(adresse);
  return d && !FREEMAIL.has(d) ? `@${d}` : null;
};

export interface Regel { schluessel: string; urteil: "post" | "newsletter"; quelle: "du" | "wischen"; belege: number }
export interface Bilanz { behalten: number; aussortiert: number; adressen: number }

/** Passende Regel für eine Adresse: zuerst die Adresse selbst, dann ihre Domain. */
export function regelFuer(regeln: Map<string, Regel>, adresse: string | null | undefined): Regel | null {
  if (!adresse) return null;
  return regeln.get(adresse.toLowerCase()) ?? (domainSchluessel(adresse) ? regeln.get(domainSchluessel(adresse)!) ?? null : null);
}

export interface Vorschlag { wohin: Wohin; grund: string }

/**
 * Pearls Vorschlag für eine Karte. Reihenfolge: eine Regel (von dir oder gelernt), dann was die Person bei diesem
 * Absender bisher gemacht hat, dann ob die Mail über einen Verteiler kam, dann ob daraus etwas zu tun ist.
 */
/** Gründe, aus denen das Lesen alte Post ausdrücklich zum Durchsehen legt, statt sie zu melden. */
export const PRUEFEN_GRUND: Record<string, string> = {
  alt_ohne_frist: "Schon älter. Darin steht vielleicht etwas zu tun, aber ohne Datum. Ist das noch aktuell?",
  alt_dringend: "Schon älter, klang damals dringend. Ist das noch aktuell?",
};

export function vorschlag(d: { category: string | null; offen: number; urgency: string | null; absender: string; pruefenGrund?: string | null },
  regel: Regel | null, bisher: Bilanz | null): Vorschlag {
  if (regel) {
    const wohin: Wohin = regel.urteil === "newsletter" ? "aussortiert" : "behalten";
    const wer = regel.schluessel.startsWith("@") ? `von ${regel.schluessel.slice(1)}` : `von ${d.absender}`;
    return { wohin, grund: regel.quelle === "du"
      ? `Du hast festgelegt, dass Mails ${wer} ${wohin === "aussortiert" ? "aussortiert werden" : "wichtig sind"}.`
      : `Mails ${wer} hast du ${regel.belege}-mal ${wohin === "aussortiert" ? "aussortiert" : "behalten"}.` };
  }
  if (bisher && bisher.behalten + bisher.aussortiert > 0) {
    const wohin: Wohin = bisher.aussortiert > bisher.behalten ? "aussortiert" : "behalten";
    const n = wohin === "aussortiert" ? bisher.aussortiert : bisher.behalten;
    return { wohin, grund: `Von ${d.absender} hast du bisher ${n === 1 ? "eine Mail" : `${n} Mails`} ${wohin === "aussortiert" ? "aussortiert" : "behalten"}.` };
  }
  if (d.pruefenGrund) return { wohin: "behalten", grund: PRUEFEN_GRUND[d.pruefenGrund] ?? "Da bin ich unsicher, ob das noch zählt." };
  if (d.offen > 0) return { wohin: "behalten", grund: d.offen === 1 ? "Darin steht etwas, das du tun musst." : `Darin stehen ${d.offen} Dinge, die du tun musst.` };
  if (d.category === "newsletter") return { wohin: "aussortiert", grund: "Kam über einen Verteiler, sieht nach Newsletter oder Werbung aus." };
  if (d.urgency === "rot") return { wohin: "behalten", grund: "Wirkt dringend." };
  return { wohin: "behalten", grund: "Sieht nach einer persönlichen oder wichtigen Mail aus." };
}

/** Bilanz aus den bisherigen Wisch-Entscheidungen für eine Adresse und ihre Domain. */
async function bilanz(c: pg.PoolClient, adresse: string): Promise<{ adresse: Bilanz; domain: Bilanz | null }> {
  const zaehle = async (where: string, param: string) => {
    const r = (await c.query(
      `SELECT count(*) FILTER (WHERE wisch = 'behalten')::int AS behalten, count(*) FILTER (WHERE wisch = 'aussortiert')::int AS aussortiert,
              count(DISTINCT sender_address)::int AS adressen
         FROM documents WHERE wisch IS NOT NULL AND ${where}`, [param])).rows[0];
    return { behalten: r.behalten, aussortiert: r.aussortiert, adressen: r.adressen } as Bilanz;
  };
  const dom = domainSchluessel(adresse);
  return {
    adresse: await zaehle("sender_address = $1", adresse),
    domain: dom ? await zaehle("sender_address LIKE '%' || $1", dom) : null,
  };
}

/** Eine Bilanz wird zur Regel, wenn sie lang genug und eindeutig ist. */
export function urteil(b: Bilanz, ab: number, mindestAdressen = 1): "post" | "newsletter" | null {
  if (b.adressen < mindestAdressen) return null;
  if (b.aussortiert >= ab && b.behalten === 0) return "newsletter";
  if (b.behalten >= ab && b.aussortiert === 0) return "post";
  return null;
}

export interface Gelernt { art: "neu" | "vergessen"; schluessel: string; urteil: "post" | "newsletter"; belege: number }

/**
 * Gleicht die gelernten Regeln für eine Adresse und ihre Domain mit den Entscheidungen ab.
 * Legt neue an, passt Zahlen an und löscht gelernte Regeln, sobald die Person anders entschieden hat.
 * Regeln, die die Person selbst gesetzt hat (quelle du), rührt das nie an.
 */
export async function lernen(c: pg.PoolClient, userId: string, adresse: string | null): Promise<Gelernt[]> {
  if (!adresse) return [];
  const b = await bilanz(c, adresse);
  const ziele: [string, Bilanz, "post" | "newsletter" | null][] = [[adresse, b.adresse, urteil(b.adresse, AB_ABSENDER)]];
  const dom = domainSchluessel(adresse);
  if (dom && b.domain) ziele.push([dom, b.domain, urteil(b.domain, AB_DOMAIN, 2)]);
  const ergebnis: Gelernt[] = [];
  for (const [schluessel, bil, u] of ziele) {
    const alt = (await c.query("SELECT verdict, quelle FROM sender_rules WHERE sender_address = $1", [schluessel])).rows[0];
    if (alt?.quelle === "du") continue;
    const belege = u === "newsletter" ? bil.aussortiert : bil.behalten;
    if (u) {
      await c.query(
        `INSERT INTO sender_rules (user_id, sender_address, verdict, quelle, belege) VALUES ($1, $2, $3, 'wischen', $4)
         ON CONFLICT (user_id, sender_address) DO UPDATE SET verdict = EXCLUDED.verdict, belege = EXCLUDED.belege,
           created_at = CASE WHEN sender_rules.verdict = EXCLUDED.verdict THEN sender_rules.created_at ELSE now() END`,
        [userId, schluessel, u, belege]);
      if (!alt || alt.verdict !== u) ergebnis.push({ art: "neu", schluessel, urteil: u, belege });
    } else if (alt) {
      await c.query("DELETE FROM sender_rules WHERE sender_address = $1 AND quelle = 'wischen'", [schluessel]);
      ergebnis.push({ art: "vergessen", schluessel, urteil: alt.verdict, belege: 0 });
    }
  }
  // Eine Domain-Regel macht die gleichlautenden Adress-Regeln darunter überflüssig, die zeigen wir nicht doppelt.
  return ergebnis.filter((g) => !(g.art === "neu" && !g.schluessel.startsWith("@") && ergebnis.some((x) => x.art === "neu" && x.schluessel.startsWith("@") && x.urteil === g.urteil)));
}

/** Ein Satz, wie Pearl eine Regel beschreibt. */
export function regelText(r: { schluessel: string; urteil: "post" | "newsletter"; name?: string | null }): string {
  const wer = r.schluessel.startsWith("@") ? `alles von ${r.schluessel.slice(1)}` : `Mails von ${r.name || r.schluessel}`;
  return r.urteil === "newsletter" ? `${wer[0].toUpperCase()}${wer.slice(1)} sortiere ich gleich aus.` : `${wer[0].toUpperCase()}${wer.slice(1)} bleibt immer im Eingang.`;
}
