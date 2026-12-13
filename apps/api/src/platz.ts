/**
 * Plattenplatz im Blick: Ab 70 % Belegung warnt der Server den Betreiber,
 * höchstens einmal am Tag per Mitteilung, und zeigt es unter „Mehr“.
 * Gemessen wird dort, wo die Briefdateien liegen.
 */
import fs from "node:fs";
import type pg from "pg";
import { berlin, sendToUser, type PushSender } from "./push.js";

export const PLATZ_GRENZE = 70;

export interface Platz { prozent: number; freiGb: number; gesamtGb: number; warnung: boolean }

export async function platz(dir: string): Promise<Platz> {
  const s = await fs.promises.statfs(dir);
  const gesamt = s.blocks * s.bsize;
  const frei = s.bavail * s.bsize;
  const prozent = gesamt > 0 ? Math.round((1 - frei / gesamt) * 100) : 0;
  return { prozent, freiGb: Math.round(frei / 1e8) / 10, gesamtGb: Math.round(gesamt / 1e8) / 10, warnung: prozent >= PLATZ_GRENZE };
}

/** Prüft den Platz und schreibt den Betreibern, wenn es eng wird. Gibt zurück, ob gewarnt wurde. */
export async function platzRun(
  pool: pg.Pool, dir: string, sender: PushSender | undefined, now = new Date(), log: (m: string) => void = () => {},
  messen: (d: string) => Promise<Platz> = platz,
): Promise<boolean> {
  const p = await messen(dir);
  if (!p.warnung) return false;
  const tag = berlin(now).day;
  const r = await pool.query(
    `INSERT INTO app_settings (key, value) VALUES ('platz_warnung', $1)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value WHERE app_settings.value <> EXCLUDED.value RETURNING key`, [tag]);
  if (!r.rowCount) return false; // heute schon gewarnt
  log(`Platz wird knapp: ${p.prozent} % belegt, noch ${p.freiGb} GB frei.`);
  if (sender) {
    const admins = (await pool.query("SELECT id FROM users WHERE is_admin")).rows;
    for (const a of admins) {
      await sendToUser(pool, a.id, {
        title: "Server wird voll",
        body: `${p.prozent} % des Speichers sind belegt, noch ${p.freiGb} GB frei. Zeit, die Platte zu vergrößern oder Briefe auszulagern.`,
        url: "/#mehr", tag: "platz",
      }, sender).catch(() => 0);
    }
  }
  return true;
}
