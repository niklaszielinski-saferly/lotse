/**
 * Einmalige Bereinigung (mit Niklas abgestimmt): Fristen, die nach den neuen Regeln nie entstanden wären.
 *  1. Abgelaufen aus älterer Post: Die Mail war beim Lesen schon mindestens 3 Tage alt und die Frist da schon vorbei.
 *     Solche Aufgaben werden als erledigt abgelegt (nicht gelöscht).
 *  2. Geschätzt: Das Datum steht weder im Text noch in der Fundstelle. Das Datum fällt weg, die Aufgabe bleibt.
 * Nicht angefasst: Aufgaben, die die Person als „steht noch an“ bestätigt hat, Aufgaben ohne Quelldokument,
 * Schreiben ohne Text (Fotos) und Konten, deren Kennenlernen noch läuft.
 *
 *   DATABASE_URL=... npx tsx src/fristen-bereinigen.ts          Probelauf, ändert nichts
 *   DATABASE_URL=... BEREINIGEN_OK=1 npx tsx src/fristen-bereinigen.ts
 *
 * Ausgabe nur mit Zahlen je Konto (gekürzte Kennung), ohne Namen, Titel oder Inhalte.
 */
import { createServerPool } from "./db.js";
import { fristBelegt } from "./frist.js";

const schreiben = process.env.BEREINIGEN_OK === "1";
const pool = createServerPool();
const c = await pool.connect();
try {
  await c.query("BEGIN");
  const rows = (await c.query(
    `SELECT o.id, o.user_id, to_char(o.due_at AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS due, o.source_excerpt,
            d.text_content, d.received_at,
            (d.received_at < o.created_at - interval '3 days' AND o.due_at < date_trunc('day', o.created_at AT TIME ZONE 'Europe/Berlin') AT TIME ZONE 'Europe/Berlin') AS alt_abgelaufen
       FROM obligations o
       JOIN documents d ON d.id = o.source_document_id
       JOIN users u ON u.id = o.user_id
      WHERE o.status = 'offen' AND o.due_at IS NOT NULL AND o.aktuell_bestaetigt_am IS NULL
        AND u.preferences->>'kennengelernt' IS NOT NULL
      FOR UPDATE OF o`,
  )).rows as { id: string; user_id: string; due: string; source_excerpt: string | null; text_content: string | null; received_at: Date | null; alt_abgelaufen: boolean | null }[];

  const ablegen: string[] = [], ohneDatum: string[] = [];
  const jeKonto = new Map<string, { abgelegt: number; ohneDatum: number }>();
  for (const r of rows) {
    const k = jeKonto.get(r.user_id) ?? { abgelegt: 0, ohneDatum: 0 };
    jeKonto.set(r.user_id, k);
    if (r.alt_abgelaufen) { ablegen.push(r.id); k.abgelegt++; continue; }
    const text = [r.text_content, r.source_excerpt];
    if (!text.some((t) => t && t.trim())) continue;
    if (!fristBelegt(r.due, text, r.received_at ?? new Date())) { ohneDatum.push(r.id); k.ohneDatum++; }
  }

  console.log(`Geprüft: ${rows.length} offene Fristen aus Schreiben`);
  console.log(`Abgelaufen aus älterer Post, als erledigt ablegen: ${ablegen.length}`);
  console.log(`Datum steht nicht im Schreiben, Datum entfernen: ${ohneDatum.length}`);
  for (const [u, k] of jeKonto) if (k.abgelegt || k.ohneDatum) console.log(`  Konto ${u.slice(0, 8)}: ${k.abgelegt} abgelegt, ${k.ohneDatum} ohne Datum`);

  if (!schreiben) { await c.query("ROLLBACK"); console.log("Probelauf: nichts geändert. Zum Ausführen BEREINIGEN_OK=1 setzen."); }
  else {
    if (ablegen.length) await c.query("UPDATE obligations SET status = 'erledigt', done_at = now() WHERE id = ANY($1::uuid[])", [ablegen]);
    if (ohneDatum.length) await c.query("UPDATE obligations SET due_at = NULL WHERE id = ANY($1::uuid[])", [ohneDatum]);
    const wem = new Map(rows.map((r) => [r.id, r.user_id]));
    for (const [u, k] of jeKonto) if (k.abgelegt || k.ohneDatum) {
      await c.query("INSERT INTO action_log (user_id, action_kind, detail, result) VALUES ($1, 'fristen_bereinigt', $2, 'ok')",
        [u, { abgelegt: ablegen.filter((id) => wem.get(id) === u), ohneDatum: ohneDatum.filter((id) => wem.get(id) === u).map((id) => ({ id, warFaellig: rows.find((r) => r.id === id)!.due })) }]);
    }
    await c.query("COMMIT");
    console.log("Ausgeführt.");
  }
} catch (e) {
  await c.query("ROLLBACK").catch(() => {});
  throw e;
} finally {
  c.release();
  await pool.end();
}
