/**
 * Warteschlange in Postgres (Tabelle warteschlange, Migration 037).
 *
 * - einreihen(): legt Arbeit an; mit schluessel nie doppelt (ON CONFLICT DO NOTHING).
 * - Arbeiter: holt fällige Arbeit mit FOR UPDATE SKIP LOCKED, sperrt sie für eine Weile und führt sie aus.
 *   Mehrere Instanzen nehmen sich nie dieselbe Zeile. Stürzt der Prozess ab, wird die Sperre nach Ablauf wieder frei.
 * - Fehler: versuche + 1, nächster Versuch nach 1, 2, 4, 8 … Minuten (höchstens eine Stunde); nach max_versuche bleibt
 *   die Zeile mit fehler stehen und taucht beim Betreiber auf.
 * - Takte: wiederkehrende Arbeit (Post abholen, Mitteilungen …) wird je Zeitfenster genau einmal eingereiht.
 *
 * Läuft über die Server-Rolle (lotse_server). Was eine Person betrifft, macht der Handler selbst mit asUser.
 */
import type pg from "pg";

export interface Auftrag { id: number; art: string; user_id: string | null; nutzlast: Record<string, unknown>; versuche: number; max_versuche: number }
export type Handler = (a: Auftrag) => Promise<void>;
export interface Takt { art: string; alleMinuten: number; nutzlast?: Record<string, unknown> }

/** Legt Arbeit an. Gibt die id zurück, oder null, wenn es den Schlüssel schon gibt. */
export async function einreihen(db: pg.Pool | pg.PoolClient, art: string, o: { userId?: string | null; nutzlast?: object; schluessel?: string; faelligAm?: Date; maxVersuche?: number } = {}): Promise<number | null> {
  const r = await db.query(
    `INSERT INTO warteschlange (art, user_id, nutzlast, schluessel, faellig_am, max_versuche) VALUES ($1, $2, $3, $4, coalesce($5, now()), $6)
     ON CONFLICT (schluessel) DO NOTHING RETURNING id`,
    [art, o.userId ?? null, o.nutzlast ?? {}, o.schluessel ?? null, o.faelligAm ?? null, o.maxVersuche ?? 5]);
  return r.rows[0] ? Number(r.rows[0].id) : null;
}

/** Zeitfenster für einen Takt, z. B. alle 10 Minuten: 2026-12-13T10:10 */
export function fenster(now: Date, minuten: number): string {
  const ms = minuten * 60_000;
  return new Date(Math.floor(now.getTime() / ms) * ms).toISOString().slice(0, 16);
}
/** Wartezeit vor dem nächsten Versuch: 1, 2, 4, 8 … Minuten, höchstens 60 */
export const pauseNach = (versuche: number) => Math.min(60, 2 ** Math.max(0, versuche - 1)) * 60_000;

export class Warteschlange {
  private handler = new Map<string, Handler>();
  private laeuft = false;
  private timer: NodeJS.Timeout | null = null;
  constructor(private db: pg.Pool, private log: (m: string) => void = () => {}, private o: { sperreMinuten?: number; takte?: Takt[] } = {}) {}

  bei(art: string, h: Handler) { this.handler.set(art, h); return this; }

  /** Reiht für jeden Takt die Arbeit des aktuellen Zeitfensters ein (mehrfach aufrufen schadet nicht). */
  async takte(now = new Date()) {
    for (const t of this.o.takte ?? []) await einreihen(this.db, t.art, { schluessel: `takt:${t.art}:${fenster(now, t.alleMinuten)}`, nutzlast: t.nutzlast, maxVersuche: 1 });
  }

  /** Nimmt einen fälligen Auftrag und sperrt ihn. null = nichts zu tun. */
  async nimm(now = new Date()): Promise<Auftrag | null> {
    const arten = [...this.handler.keys()];
    if (!arten.length) return null;
    const r = await this.db.query(
      `UPDATE warteschlange SET gesperrt_bis = $2::timestamptz + make_interval(mins => $3), begonnen_am = $2, versuche = versuche + 1
        WHERE id = (SELECT id FROM warteschlange
                     WHERE erledigt_am IS NULL AND faellig_am <= $2 AND versuche < max_versuche AND art = ANY($1)
                       AND (gesperrt_bis IS NULL OR gesperrt_bis < $2)
                     ORDER BY faellig_am, id FOR UPDATE SKIP LOCKED LIMIT 1)
        RETURNING id, art, user_id, nutzlast, versuche, max_versuche`, [arten, now, this.o.sperreMinuten ?? 10]);
    const a = r.rows[0];
    return a ? { ...a, id: Number(a.id) } : null;
  }

  /** Arbeitet alles Fällige ab, nacheinander. Gibt zurück, wie viele Aufträge gelaufen sind. */
  async runde(now = () => new Date()): Promise<number> {
    if (this.laeuft) return 0;
    this.laeuft = true;
    let n = 0;
    try {
      await this.takte(now());
      for (let a = await this.nimm(now()); a; a = await this.nimm(now())) {
        n++;
        try {
          await this.handler.get(a.art)!(a);
          await this.db.query("UPDATE warteschlange SET erledigt_am = now(), gesperrt_bis = NULL, fehler = NULL WHERE id = $1", [a.id]);
        } catch (err) {
          const msg = (err as Error).message?.slice(0, 500) ?? "Fehler";
          const naechster = new Date(now().getTime() + pauseNach(a.versuche));
          await this.db.query("UPDATE warteschlange SET gesperrt_bis = NULL, fehler = $2, faellig_am = $3 WHERE id = $1", [a.id, msg, naechster]);
          this.log(`Warteschlange: ${a.art} #${a.id} fehlgeschlagen (Versuch ${a.versuche}/${a.max_versuche}): ${msg}`);
        }
      }
    } finally {
      this.laeuft = false;
    }
    return n;
  }

  /**
   * Beim Start: Sperren von Aufträgen lösen, die ein vorheriger (beendeter) Prozess hielt. Sonst bleibt ein beim Ausrollen
   * unterbrochener Abruf bis zum Ablauf seiner Sperre liegen (und zählt als verbrauchter Versuch). Es läuft immer nur ein Server, darum ist das sicher.
   */
  async sperrenLoesen(): Promise<number> {
    const r = await this.db.query("UPDATE warteschlange SET gesperrt_bis = NULL, versuche = GREATEST(versuche - 1, 0) WHERE erledigt_am IS NULL AND gesperrt_bis > now()");
    return r.rowCount ?? 0;
  }

  /** Startet den Arbeiter: alle sekunden Sekunden eine Runde. */
  start(sekunden = 30) {
    void this.sperrenLoesen().then((n) => { if (n) this.log(`Warteschlange: ${n} Sperre(n) vom letzten Lauf gelöst`); }).catch(() => {});
    const tick = () => { this.runde().catch((e) => this.log(`Warteschlange: Runde abgebrochen: ${(e as Error).message}`)); };
    this.timer = setInterval(tick, sekunden * 1000);
    this.timer.unref();
    setTimeout(tick, 10_000).unref();
  }
  stop() { if (this.timer) clearInterval(this.timer); }

  /** Aufräumen: Erledigtes nach 14 Tagen löschen, damit die Tabelle klein bleibt. */
  async aufraeumen() {
    return (await this.db.query("DELETE FROM warteschlange WHERE erledigt_am < now() - interval '14 days'")).rowCount ?? 0;
  }
}
