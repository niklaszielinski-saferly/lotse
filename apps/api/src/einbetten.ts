import type pg from "pg";
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";

/**
 * Suche nach Bedeutung: jedes Dokument bekommt einen Vektor (1024 Zahlen), der beschreibt, worum es geht.
 * So findet „Kaution“ auch den Brief, in dem nur „Mietsicherheit“ steht. Läuft über Bedrock in Frankfurt,
 * wie Pearl selbst. Ohne Zugang bleibt alles wie bisher: dann sucht Unnoise nur nach Wörtern.
 */
export type EinbettArt = "dokument" | "suche";
export interface Einbetter {
  readonly modell: string;
  einbetten(texte: string[], art: EinbettArt): Promise<number[][]>;
}

export const DIMENSIONEN = 1024;
/** Bedrock-Cohere lehnt Texte über 2048 Zeichen ab (Schema-Grenze, truncate hilft da nicht). Für alle Modelle gleich gekürzt. */
export const MAX_ZEICHEN = 2048;
const kuerze = (t: string) => (t.length > MAX_ZEICHEN ? t.slice(0, MAX_ZEICHEN) : t);
/** Ab dieser Nähe (Kosinus, 0 bis 1) gilt ein Dokument als inhaltlich passend. Darunter lieber nichts zeigen.
 *  Probesuchen am 13.12.2026 mit echten Daten: passende Treffer um 0.5, schwache um 0.4. */
export const MIN_NAEHE = 0.42;

export class BedrockEinbetter implements Einbetter {
  private client: BedrockRuntimeClient;
  constructor(readonly modell = "cohere.embed-multilingual-v3", region = "eu-central-1") {
    this.client = new BedrockRuntimeClient({ region, maxAttempts: 4 });
  }
  private async rufe(body: unknown): Promise<Record<string, unknown>> {
    const r = await this.client.send(new InvokeModelCommand({ modelId: this.modell, contentType: "application/json", accept: "application/json", body: JSON.stringify(body) }));
    return JSON.parse(new TextDecoder().decode(r.body));
  }
  async einbetten(roh: string[], art: EinbettArt): Promise<number[][]> {
    if (!roh.length) return [];
    const texte = roh.map(kuerze);
    if (this.modell.startsWith("cohere.")) {
      const out: number[][] = [];
      // Cohere nimmt bis zu 96 Texte je Aufruf
      for (let i = 0; i < texte.length; i += 96) {
        const r = await this.rufe({ texts: texte.slice(i, i + 96), input_type: art === "suche" ? "search_query" : "search_document", truncate: "END" });
        out.push(...(r.embeddings as number[][]));
      }
      return out;
    }
    // Titan: ein Text je Aufruf
    const out: number[][] = [];
    for (const t of texte) out.push((await this.rufe({ inputText: t, dimensions: DIMENSIONEN, normalize: true })).embedding as number[]);
    return out;
  }
}

/** Nur mit AWS-Zugang und nur in der EU. EINBETTEN=aus schaltet es ab. */
export function createEinbetter(env: NodeJS.ProcessEnv = process.env): Einbetter | null {
  if (env.EINBETTEN?.trim().toLowerCase() === "aus") return null;
  if (env.KI_PROVIDER?.trim().toLowerCase() === "anthropic") return null;
  const aws = !!(env.AWS_BEARER_TOKEN_BEDROCK?.trim() || (env.AWS_ACCESS_KEY_ID?.trim() && env.AWS_SECRET_ACCESS_KEY?.trim()));
  const region = env.AWS_REGION?.trim() || "eu-central-1";
  if (!aws || !region.startsWith("eu-")) return null;
  return new BedrockEinbetter(env.EMBED_MODELL?.trim() || "cohere.embed-multilingual-v3", region);
}

export const vektor = (v: number[]) => `[${v.map((x) => (Number.isFinite(x) ? x : 0)).join(",")}]`;

/** Was von einem Dokument in den Vektor eingeht: Titel, Absender, Erklärung und der Anfang des Textes. */
export function dokumentText(d: { title?: string | null; original_name?: string | null; von?: string | null; summary?: string | null; text_content?: string | null }): string {
  return [d.title || d.original_name, d.von ? `Von ${d.von}` : null, d.summary, d.text_content?.slice(0, MAX_ZEICHEN)]
    .filter(Boolean).join("\n").slice(0, MAX_ZEICHEN);
}

/**
 * Takt: Dokumente ohne Vektor nachholen, neueste zuerst. Läuft mit dem Server-Pool über alle Personen;
 * der Text geht nur an Bedrock in Frankfurt und kommt als Zahlen zurück.
 */
export async function einbettenRunde(server: pg.Pool, e: Einbetter, limit = 48): Promise<number> {
  const rows = (await server.query(
    `SELECT d.id, d.title, d.original_name, d.summary, d.text_content, s.name AS von
       FROM documents d LEFT JOIN actors s ON s.id = d.sender_id
      WHERE (d.embedding IS NULL OR d.embedding_modell IS DISTINCT FROM $2)
        AND d.status IS DISTINCT FROM 'wartet_auf_ki' AND d.category IS DISTINCT FROM 'newsletter'
        AND (d.summary IS NOT NULL OR d.text_content IS NOT NULL)
      ORDER BY d.created_at DESC LIMIT $1`, [limit, e.modell],
  )).rows;
  if (!rows.length) return 0;
  let vektoren: (number[] | null)[];
  try {
    vektoren = await e.einbetten(rows.map(dokumentText), "dokument");
  } catch (err) {
    // Ein Text, den das Modell ablehnt, soll nicht alle anderen aufhalten: dann einzeln, Fehler überspringen
    if ((err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode !== 400 && (err as { name?: string }).name !== "ValidationException") throw err;
    vektoren = [];
    for (const r of rows) vektoren.push(await e.einbetten([dokumentText(r)], "dokument").then((v) => v[0] ?? null, () => null));
  }
  let n = 0;
  for (let i = 0; i < rows.length; i++) {
    const v = vektoren[i];
    if (!v || v.length !== DIMENSIONEN) continue;
    await server.query("UPDATE documents SET embedding = $2::vector, embedding_modell = $3 WHERE id = $1", [rows[i].id, vektor(v), e.modell]);
    n++;
  }
  return n;
}

export interface AehnlichesDokument { id: string; title: string | null; original_name: string | null; summary: string | null; mime_type: string | null; received_at: Date; naehe: number }

/** Dokumente, die inhaltlich zur Frage passen. c läuft als die Person (RLS), sonst sähe man fremde Dokumente. */
export async function aehnlicheDokumente(c: pg.PoolClient, e: Einbetter, frage: string, k = 5): Promise<AehnlichesDokument[]> {
  const q = frage.trim().slice(0, 500); // weit unter MAX_ZEICHEN
  if (!q) return [];
  const [v] = await e.einbetten([q], "suche");
  if (!v || v.length !== DIMENSIONEN) return [];
  const rows = (await c.query(
    `SELECT id, title, original_name, summary, mime_type, received_at, 1 - (embedding <=> $1::vector) AS naehe
       FROM documents WHERE embedding IS NOT NULL AND embedding_modell = $2 AND category IS DISTINCT FROM 'newsletter'
      ORDER BY embedding <=> $1::vector LIMIT $3`, [vektor(v), e.modell, k],
  )).rows;
  return rows.map((r) => ({ ...r, naehe: Number(r.naehe) })).filter((r) => r.naehe >= MIN_NAEHE);
}
