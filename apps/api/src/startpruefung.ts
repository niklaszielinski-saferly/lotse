/**
 * Prüft vor dem Start, ob die Umgebung für den Betrieb taugt. In Produktion bricht der Start bei
 * fehlenden Pflichtwerten ab, statt still mit Platzhaltern zu laufen. Sonst gibt es nur Warnungen.
 */
export interface Pruefung { fehler: string[]; warnungen: string[] }

export function pruefeUmgebung(env: NodeJS.ProcessEnv): Pruefung {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  const prod = env.NODE_ENV === "production";
  const pflicht = (bedingung: boolean, text: string) => { if (!bedingung) (prod ? fehler : warnungen).push(text); };

  pflicht(!!env.DATABASE_URL?.trim(), "DATABASE_URL fehlt.");
  pflicht(/^[0-9a-f]{64}$/i.test(env.FILES_KEY?.trim() ?? ""), "FILES_KEY fehlt oder ist kein 32-Byte-Hexwert (openssl rand -hex 32).");
  if (prod && !/^https:\/\/[^/]+/.test(env.PUBLIC_BASE_URL?.trim() ?? "")) warnungen.push("PUBLIC_BASE_URL fehlt oder beginnt nicht mit https://. Links in Mails und Kalender zeigen dann ins Leere.");

  if (prod) {
    if ((env.KI_PROVIDER?.trim().toLowerCase() || "bedrock") !== "bedrock") {
      warnungen.push(`KI_PROVIDER=${env.KI_PROVIDER} gilt in Produktion nicht. Die KI läuft nur über Bedrock in der EU.`);
    }
    if (env.ANTHROPIC_API_KEY?.trim()) warnungen.push("ANTHROPIC_API_KEY ist gesetzt, wird in Produktion aber nie benutzt. Bitte aus der .env entfernen.");
    if (!(env.AWS_BEARER_TOKEN_BEDROCK?.trim() || (env.AWS_ACCESS_KEY_ID?.trim() && env.AWS_SECRET_ACCESS_KEY?.trim()))) {
      warnungen.push("Kein Bedrock-Zugang gesetzt. Pearl bleibt aus.");
    }
    if (env.STRIPE_SECRET_KEY?.trim().startsWith("sk_test_")) warnungen.push("STRIPE_SECRET_KEY ist ein Testschlüssel.");
  }
  return { fehler, warnungen };
}
