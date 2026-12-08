/**
 * podman-compose 1.3 setzt Standardwerte wie ${AWS_REGION:-eu-central-1} nicht ein, wenn die Variable
 * nicht in der .env steht: Im Container kommt dann der wörtliche Text an. Das reparieren wir beim Start:
 * ${NAME:-wert} wird zu „wert“, ${NAME} oder ${NAME:-} gilt als nicht gesetzt.
 * Muss als erstes Modul geladen werden.
 */
const ROH = /^\$\{[A-Za-z_][A-Za-z0-9_]*(?::?-(.*))?\}$/s;

export function bereinigeEnv(env: NodeJS.ProcessEnv): string[] {
  const repariert: string[] = [];
  for (const [k, v] of Object.entries(env)) {
    const m = v?.match(ROH);
    if (!m) continue;
    repariert.push(k);
    if (m[1]) env[k] = m[1];
    else delete env[k];
  }
  return repariert;
}

const repariert = bereinigeEnv(process.env);
if (repariert.length) console.warn(`Umgebung: ${repariert.length} nicht ersetzte Compose-Platzhalter repariert (${repariert.join(", ")}).`);
