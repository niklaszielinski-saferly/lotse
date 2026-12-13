// Pearl sendet selbst und hält nach.
// Die Person sieht Empfänger, Betreff und den ganzen Text und gibt genau diese eine Nachricht frei. Pearl sendet aus dem
// verbundenen Postfach, behält den Vorgang im Blick und meldet sich im Gespräch: Antwort da, keine Antwort, Frist rückt näher.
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

/** Kleine Karte zu einer Sendung im Gespräch, mit eigenen Knöpfen. */
function karte(ctx, m, wieder) {
  const { esc, api, haptic, chime } = ctx;
  const s = m.sendung;
  const d = document.createElement("section");
  d.className = "card pg-karte ss-karte";
  const kopf = `<div class="row spread"><span class="ss-marke">${I_SENDEN}${esc(s.was.replace(/^./, (c) => c.toUpperCase()))}</span><span class="muted small">${esc(s.gesendetAm ? `gesendet am ${datum(s.gesendetAm)}` : "")}</span></div>
    <h3>${esc(s.gegenueber || s.an)}</h3><p class="muted">${esc(s.betreff)}</p>`;
  if (m.art === "antwort") {
    d.innerHTML = `${kopf}<div class="ss-antwort"><span class="muted small">Antwort vom ${esc(datum(s.antwortAm))}</span><b>${esc(s.antwortTitel || "Antwort")}</b></div>
      <div class="decide">${s.antwortDokument ? `<button class="primary" data-lesen>Antwort ansehen</button>` : ""}<button data-ok>Erledigt</button></div>`;
    d.querySelector("[data-lesen]")?.addEventListener("click", async () => { haptic(); window.open(`/api/documents/${s.antwortDokument}/file`, "_blank"); try { await api(`/api/sendungen/${s.id}/gesehen`, { method: "POST", body: {} }); } catch {} });
    d.querySelector("[data-ok]").onclick = async () => { haptic(); try { await api(`/api/sendungen/${s.id}/gesehen`, { method: "POST", body: { erledigt: true } }); chime?.("erledigt"); d.classList.add("alt"); d.querySelector(".decide").remove(); wieder?.("Gut, dann ist das abgeschlossen."); } catch (err) { alert(err.message); } };
  } else if (m.art === "nachfassen") {
    d.innerHTML = `${kopf}<div class="decide"><button class="primary" data-nach>Ja, einmal nachfragen</button><button data-spaeter>Noch warten</button><button data-ok>Hat sich erledigt</button></div>`;
    d.querySelector("[data-nach]").onclick = async () => {
      haptic();
      const st = await sendenStand(api);
      if (!(await freigabeBlatt(ctx, { an: s.an, betreff: m.entwurf.betreff, text: m.entwurf.text, postfach: st.postfach, nachfrage: true }))) return;
      try { await api(`/api/sendungen/${s.id}/nachfassen`, { method: "POST", body: m.entwurf }); }
      catch (err) { return wieder?.(err.message); }
      chime?.("erledigt"); d.classList.add("alt"); d.querySelector(".decide").remove();
      wieder?.(`Ist raus. Ich sage dir Bescheid, sobald ${s.gegenueber || "jemand"} antwortet.`);
    };
    d.querySelector("[data-spaeter]").onclick = async () => { haptic(); try { await api(`/api/sendungen/${s.id}/gesehen`, { method: "POST", body: {} }); } catch {} d.classList.add("alt"); d.querySelector(".decide").remove(); wieder?.("Gut, ich frage in ein paar Tagen nochmal."); };
    d.querySelector("[data-ok]").onclick = async () => { haptic(); try { await api(`/api/sendungen/${s.id}/gesehen`, { method: "POST", body: { erledigt: true } }); } catch {} d.classList.add("alt"); d.querySelector(".decide").remove(); wieder?.("Dann lege ich es ab."); };
  } else {
    d.innerHTML = `${kopf}${s.obligationId ? `<div class="decide"><button data-auf>Aufgabe ansehen</button></div>` : ""}`;
    d.querySelector("[data-auf]")?.addEventListener("click", () => { haptic(); ctx.go(`handeln/${s.obligationId}`); });
  }
  return d;
}

/**
 * Im Gespräch auf der Übersicht: Pearl sagt, was aus dem geworden ist, was sie gesendet hat.
 * Wird nach Pearls erstem Satz eingehängt und kostet keine KI.
 */
export async function nachhaltenImGespraech(host, ctx) {
  const st = await sendenStand(ctx.api);
  if (!st.an) return;
  let liste = [];
  try { liste = (await ctx.api("/api/sendungen/meldungen")).meldungen; } catch { return; }
  if (!liste.length || !document.body.contains(host)) return;
  const sag = (text) => { const d = document.createElement("div"); d.className = "pg-msg pearl"; d.innerHTML = `<p>${ctx.esc(text)}</p>`; host.appendChild(d); return d; };
  for (const m of liste) {
    sag(m.satz);
    if (m.sendung && m.art !== "wartet") host.appendChild(karte(ctx, m, sag));
  }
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
