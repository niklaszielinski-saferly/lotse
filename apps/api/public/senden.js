// Pearl sendet selbst und hält nach.
// Die Person sieht Empfänger, Betreff und den ganzen Text und gibt genau diese eine Nachricht frei. Pearl sendet aus dem
// verbundenen Postfach, behält den Vorgang im Blick und meldet sich im Chat: Antwort da, keine Antwort, Frist rückt näher.
// Nur mit Schalter am Konto. Geld bewegt Pearl nie. Ruhig gehalten: keine Effekte, keine Wertung.

let stand = null;
/** Ob Pearl für dieses Konto selbst senden darf. Einmal je Sitzung gefragt. */
export async function sendenStand(api) {
  if (stand) return stand;
  try { stand = await api("/api/senden"); } catch { stand = { an: false }; }
  return stand;
}

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const I_SENDEN = svg('<path d="M4 12l16-8-6 16-2.5-6.5z"/><path d="M11.5 13.5L20 4"/>');
const datum = (s) => s ? new Date(s).toLocaleDateString("de-DE", { day: "numeric", month: "long" }) : "";

/**
 * Die Freigabe: ein Blatt von unten mit allem, was rausgeht. Löst mit true auf, wenn die Person „Jetzt senden“ tippt.
 * Es gibt keinen Weg, ohne dieses Blatt zu senden.
 */
export function freigabeBlatt(ctx, { an, betreff, text, postfach, nachfrage = false }) {
  const { esc, haptic } = ctx;
  return new Promise((fertig) => {
    const d = document.createElement("div");
    d.className = "ss-hinter";
    d.innerHTML = `<div class="ss-blatt" role="dialog" aria-modal="true" aria-labelledby="ssTitel">
      <div class="ss-griff" aria-hidden="true"></div>
      <div class="ss-titel" id="ssTitel">${nachfrage ? "Einmal nachfragen?" : "Soll ich das so senden?"}</div>
      <p class="muted ss-von">Aus deinem Postfach ${esc(postfach ?? "")}</p>
      <div class="ss-kopf"><div><span class="muted small">An</span><b>${esc(an)}</b></div><div><span class="muted small">Betreff</span><b>${esc(betreff)}</b></div></div>
      <div class="ss-text">${esc(text)}</div>
      <p class="muted small ss-notiz">${nachfrage
        ? "Ich sende genau diesen Text als Antwort auf deine erste Mail, mit ihr im Anhang. Danach frage ich nicht noch einmal nach."
        : "Ich sende genau diesen Text, nichts anderes. Danach behalte ich es im Blick: Kommt eine Antwort, sage ich dir Bescheid. Kommt keine, frage ich dich, ob ich einmal nachfassen soll."}</p>
      <div class="decide"><button id="ssNein">Doch nicht</button><button class="primary" id="ssJa">${I_SENDEN}Jetzt senden</button></div>
    </div>`;
    document.body.appendChild(d);
    requestAnimationFrame(() => d.classList.add("auf"));
    const zu = (ja) => { d.classList.remove("auf"); setTimeout(() => d.remove(), 260); fertig(ja); };
    d.querySelector("#ssNein").onclick = () => { haptic?.(); zu(false); };
    d.querySelector("#ssJa").onclick = (e) => { haptic?.(); e.currentTarget.disabled = true; zu(true); };
    d.onclick = (e) => { if (e.target === d) zu(false); };
    d.querySelector("#ssJa").focus();
  });
}

/** Ein zufälliger Schlüssel je Freigabe: zweimal tippen sendet nie zweimal. */
export const neuerSchluessel = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * Im Chat: Pearl sagt zuerst, was aus dem geworden ist, was sie gesendet hat, eins nach dem anderen, mit Antwort-Knöpfen
 * wie überall im Gespräch. Kostet keine KI. Gibt true zurück, wenn es etwas zu sagen gab; dann ruft es am Ende weiter() auf.
 * Bekommt die Helfer des Gesprächs: sag(text), antworten([{ text, haupt, sag, tun }]), weiter().
 */
export async function nachhalten(ctx, { sag, antworten, weiter }) {
  const { api } = ctx;
  const st = await sendenStand(api);
  if (!st.an) return false;
  let liste = [];
  try { liste = (await api("/api/sendungen/meldungen")).meldungen; } catch { return false; }
  if (!liste.length) return false;
  const gesehen = (s, erledigt = false) => api(`/api/sendungen/${s.id}/gesehen`, { method: "POST", body: erledigt ? { erledigt: true } : {} }).catch(() => {});
  let i = 0;
  const naechste = () => {
    if (i >= liste.length) return weiter();
    const m = liste[i++];
    const s = m.sendung;
    sag(m.satz);
    if (m.art === "antwort") return antworten([
      ...(s.antwortDokument ? [{ text: "Antwort ansehen", haupt: true, sag: false, tun: async () => { window.open(`/api/documents/${s.antwortDokument}/file`, "_blank"); await gesehen(s); naechste(); } }] : []),
      { text: "Erledigt", haupt: !s.antwortDokument, tun: async () => { await gesehen(s, true); ctx.chime?.("erledigt"); sag("Gut, dann ist das abgeschlossen."); naechste(); } },
      { text: "Später", tun: () => { sag("Klar, die Antwort liegt in der Akte."); naechste(); } },
    ]);
    if (m.art === "nachfassen") return antworten([
      { text: "Entwurf ansehen", haupt: true, sag: false, tun: async () => {
        if (!(await freigabeBlatt(ctx, { an: s.an, betreff: m.entwurf.betreff, text: m.entwurf.text, postfach: st.postfach, nachfrage: true }))) { sag("Gut, dann warte ich noch."); return naechste(); }
        try { await api(`/api/sendungen/${s.id}/nachfassen`, { method: "POST", body: m.entwurf }); }
        catch (err) { sag(err.message); return naechste(); }
        ctx.chime?.("erledigt");
        sag(`Ist raus. Ich sage dir Bescheid, sobald ${s.gegenueber || "jemand"} antwortet.`);
        naechste();
      } },
      { text: "Noch warten", tun: async () => { await gesehen(s); sag("Gut, ich frage in ein paar Tagen nochmal."); naechste(); } },
      { text: "Hat sich erledigt", tun: async () => { await gesehen(s, true); sag("Dann lege ich es ab."); naechste(); } },
    ]);
    if (m.art === "frist" && s.obligationId) return antworten([
      { text: "Aufgabe ansehen", haupt: true, sag: false, tun: () => ctx.go(`handeln/${s.obligationId}`) },
      { text: "Weiter", tun: () => naechste() },
    ]);
    naechste();
  };
  naechste();
  return true;
}

/** In der Akte: was Pearl an dieses Gegenüber gesendet hat und wo es steht. */
export async function sendungenInAkte(el, o, ctx) {
  if (!el) return;
  const st = await sendenStand(ctx.api);
  if (!st.an) return;
  let alle = [];
  try { alle = (await ctx.api("/api/sendungen")).sendungen; } catch { return; }
  const passt = (k) => k && (k === o.key || k.startsWith(`${o.key} `) || o.key.startsWith(`${k} `));
  const hier = alle.filter((s) => passt(s.key));
  if (!hier.length) return;
  const { esc } = ctx;
  const punkt = (s) => ({ gesendet: "wartet", beantwortet: "da", erledigt: "fertig", fehler: "fehler" }[s.status] ?? "wartet");
  el.innerHTML = `<h2 class="plain bsek"><span>Von Pearl gesendet</span><span class="muted">${hier.length}</span></h2>
    <div class="card ak-verlauf ss-akte">${hier.map((s) => `<div class="ak-schritt"><span class="ss-punkt ${punkt(s)}" aria-hidden="true"></span><span class="grow">
      <span class="muted small">${esc(s.gesendetAm ? datum(s.gesendetAm) : "")} · ${esc(s.was.replace(/^./, (c) => c.toUpperCase()))}</span><b>${esc(s.betreff)}</b><span class="muted small">${esc(s.satz)}</span>
      ${s.antwortDokument ? `<button class="srcchip" data-antwort="${esc(s.antwortDokument)}">Antwort ansehen</button>` : ""}</span></div>`).join("")}</div>`;
  el.querySelectorAll("[data-antwort]").forEach((b) => b.onclick = () => { ctx.haptic(); window.open(`/api/documents/${b.dataset.antwort}/file`, "_blank"); });
}
