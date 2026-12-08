/**
 * Bank verbinden (PSD2-Kontoinformationen) über Enable Banking.
 * Lotse speichert nur die verschlüsselte Sitzung und die Kontoliste, nie die Buchungen:
 * Beim Abgleich werden sie geholt, ausgewertet und wieder vergessen.
 */
import crypto from "node:crypto";
import type { Buchung } from "./konto.js";

export interface Bank { name: string; country: string; logo: string | null }
export interface BankKonto { uid: string; iban: string | null; name: string | null }
export interface BankSitzung { sessionId: string; accounts: BankKonto[]; validUntil: string }

export interface BankProvider {
  readonly name: string;
  banks(country: string): Promise<Bank[]>;
  startAuth(o: { bank: string; country: string; state: string; redirectUrl: string; validUntil: string }): Promise<{ url: string }>;
  createSession(code: string): Promise<BankSitzung>;
  transactions(accountUid: string, dateFrom: string): Promise<Buchung[]>;
  deleteSession(sessionId: string): Promise<void>;
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** RS256-JWT für die Enable-Banking-API (kid = App-ID, höchstens 24 h gültig). */
export function enableBankingJwt(appId: string, privateKeyPem: string, now = Math.floor(Date.now() / 1000)): string {
  const head = b64url(JSON.stringify({ typ: "JWT", alg: "RS256", kid: appId }));
  const body = b64url(JSON.stringify({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp: now + 3600 }));
  const sig = crypto.sign("RSA-SHA256", Buffer.from(`${head}.${body}`), privateKeyPem);
  return `${head}.${body}.${b64url(sig)}`;
}

/** Eine Buchung aus der API in unser Format (Abbuchungen negativ). */
export function mapTransaction(t: Record<string, any>): Buchung | null {
  const datum = String(t.booking_date ?? t.value_date ?? t.transaction_date ?? "").slice(0, 10);
  const amount = Number(t.transaction_amount?.amount);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || !Number.isFinite(amount)) return null;
  const debit = t.credit_debit_indicator === "DBIT";
  const cents = Math.round(Math.abs(amount) * 100) * (debit ? -1 : 1);
  const party = debit ? t.creditor : t.debtor;
  const zweck = Array.isArray(t.remittance_information) ? t.remittance_information.join(" ") : String(t.remittance_information ?? "");
  return { datum, name: String(party?.name ?? "").trim(), zweck: zweck.trim(), cents };
}

export class EnableBanking implements BankProvider {
  readonly name = "enablebanking";
  private cache = new Map<string, { at: number; banks: Bank[] }>();
  constructor(private appId: string, private keyPem: string, private base = "https://api.enablebanking.com", private fetcher: typeof fetch = fetch) {}

  static fromEnv(env = process.env): EnableBanking | null {
    const id = env.ENABLEBANKING_APP_ID?.trim();
    const key = env.ENABLEBANKING_KEY_B64?.trim();
    if (!id || !key) return null;
    return new EnableBanking(id, Buffer.from(key, "base64").toString("utf8"));
  }

  private async call(method: string, path: string, body?: unknown): Promise<any> {
    const r = await this.fetcher(`${this.base}${path}`, {
      method,
      headers: { authorization: `Bearer ${enableBankingJwt(this.appId, this.keyPem)}`, "content-type": "application/json", accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await r.text();
    const data = text ? JSON.parse(text) : null;
    if (!r.ok) throw new Error(`Bank-Schnittstelle ${r.status}: ${data?.message ?? data?.error ?? "unbekannter Fehler"}`.slice(0, 300));
    return data;
  }

  async banks(country: string): Promise<Bank[]> {
    const hit = this.cache.get(country);
    if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.banks;
    const r = await this.call("GET", `/aspsps?country=${encodeURIComponent(country)}&psu_type=personal&service=AIS`);
    const banks = (r.aspsps ?? []).map((a: any) => ({ name: String(a.name), country: String(a.country), logo: typeof a.logo === "string" ? a.logo : null }));
    this.cache.set(country, { at: Date.now(), banks });
    return banks;
  }

  async startAuth(o: { bank: string; country: string; state: string; redirectUrl: string; validUntil: string }) {
    const r = await this.call("POST", "/auth", {
      access: { valid_until: o.validUntil, balances: false, transactions: true },
      aspsp: { name: o.bank, country: o.country },
      state: o.state, redirect_url: o.redirectUrl, psu_type: "personal", language: "de",
    });
    return { url: String(r.url) };
  }

  async createSession(code: string): Promise<BankSitzung> {
    const r = await this.call("POST", "/sessions", { code });
    return {
      sessionId: String(r.session_id),
      accounts: (r.accounts ?? []).map((a: any) => ({ uid: String(a.uid), iban: a.account_id?.iban ?? null, name: a.name ?? a.product ?? null })),
      validUntil: String(r.access?.valid_until ?? ""),
    };
  }

  async transactions(accountUid: string, dateFrom: string): Promise<Buchung[]> {
    const out: Buchung[] = [];
    let key: string | undefined;
    for (let page = 0; page < 50; page++) {
      const q = new URLSearchParams({ date_from: dateFrom, ...(key ? { continuation_key: key } : {}) });
      const r = await this.call("GET", `/accounts/${encodeURIComponent(accountUid)}/transactions?${q}`);
      for (const t of r.transactions ?? []) { const b = mapTransaction(t); if (b) out.push(b); }
      key = r.continuation_key || undefined;
      if (!key) break;
    }
    return out;
  }

  async deleteSession(sessionId: string) {
    await this.call("DELETE", `/sessions/${encodeURIComponent(sessionId)}`);
  }
}

/** state im Bank-Login: an Nutzer und Bank gebunden, 30 Minuten gültig, signiert. */
export function bankState(key: Buffer, userId: string, bank: string, country: string, now = Date.now()): string {
  const body = JSON.stringify({ u: userId, e: now + 30 * 60_000, n: crypto.randomBytes(8).toString("hex"), b: bank, c: country });
  return `${b64url(body)}.${b64url(crypto.createHmac("sha256", key).update(body).digest())}`;
}
export function checkBankState(key: Buffer, state: string, userId: string, now = Date.now()): { bank: string; country: string } | null {
  const [b, s] = state.split(".");
  if (!b || !s) return null;
  const body = Buffer.from(b, "base64url").toString();
  const want = b64url(crypto.createHmac("sha256", key).update(body).digest());
  if (want.length !== s.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
  try {
    const o = JSON.parse(body);
    return o.u === userId && Number(o.e) > now ? { bank: String(o.b), country: String(o.c) } : null;
  } catch { return null; }
}

export const maskIban = (iban: string | null) => iban ? `${iban.slice(0, 4)} •••• ${iban.slice(-4)}` : null;
