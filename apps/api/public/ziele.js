// Ziele und Wünsche. Ruhig, für alle gleich: kein Punktestand, keine Serien, die reißen.
// Bekommt die Helfer der App über ctx: { $app, api, esc, scrib, haptic, chime, reward, go, eur, fmtDate }.
import { bereichHue } from "/farben.js";
const bdot = (name, art) => { const h = bereichHue(name, art); return h == null ? "" : `<span class="bdot" style="--h:${h}" aria-hidden="true"></span>`; };

export const ZIEL_ICON = `<svg class="tresoricon zicon" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="24" cy="24" r="10" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="24" cy="24" r="3.2" fill="currentColor"/><path d="M24 24 38 10M33 9.5h5.5V15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const svgI = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ART_ICON = {
  wunsch: svgI('<path d="M12 4v16M4 12h16"/>'),
  sparen: "€",
  gewohnheit: svgI('<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M19 4v4h-4"/>'),
  zahl: "#",
  meilenstein: svgI('<path d="M6 21V4"/><path d="M6 4h11l-2.5 4L17 12H6"/>'),
};
const BEISPIELE = ["10 km am Stück laufen", "Notgroschen von 3 Monatsgehältern", "Jeden Abend 20 Minuten lesen", "Mehr selbst kochen", "Beförderung bis Ende nächsten Jahres", "Mal nach Japan", "Spanisch auf B1", "Eigene Wohnung"];
const WD = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const heuteIso = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

/** Über den Zielen: die eigene Richtung als ruhige Zeile, damit Ziele und Richtung zusammen gesehen werden. */
async function richtungHinweis(c, host) {
  let s;
  try { s = await c.api("/api/richtung"); } catch { return; }
  if (!host || !document.body.contains(host)) return;
  const r = s.richtung;
  host.innerHTML = `<button class="card ri-ziele" data-ri><span class="grow"><span class="label">Deine Richtung</span><div>${c.esc(r ? r.text : "Noch nicht aufgeschrieben. Ein Satz reicht, wohin es gehen soll.")}</div></span>${svgI('<path d="M9 6l6 6-6 6"/>')}</button>`;
  host.querySelector("[data-ri]").onclick = () => { c.haptic(); c.go("richtung"); };
}

/** Teaser unter „Du“. */
export function zieleTeaser(c, zl) {
  const { esc } = c;
  const aktiv = zl.ziele.filter((z) => !z.archiviert && !z.erreicht && z.art !== "wunsch");
  const wuensche = zl.ziele.filter((z) => !z.archiviert && z.art === "wunsch");
  if (!aktiv.length && !wuensche.length) return `<button class="card radarteaser zteaser" data-go="ziele">${ZIEL_ICON}<span class="grow"><span class="label">Ziele und Wünsche</span><b>Was willst du erreichen?</b><span class="muted small">Sparen, Sport, Job, Reisen: aufschreiben, dranbleiben, und Pearl zeigt dir einen Weg.</span></span><span class="chev" aria-hidden="true">›</span></button>`;
  const z = aktiv[0];
  const sub = z ? z.stand.satz : `${wuensche.length} ${wuensche.length === 1 ? "Wunsch" : "Wünsche"} auf deiner Liste`;
  return `<button class="card radarteaser zteaser" data-go="ziele">${ZIEL_ICON}<span class="grow"><span class="label">${aktiv.length > 1 ? `${aktiv.length} Ziele` : "Dein Ziel"}${wuensche.length && z ? ` · ${wuensche.length} ${wuensche.length === 1 ? "Wunsch" : "Wünsche"}` : ""}</span><b>${esc(z ? z.titel : "Wunschliste")}</b>
    ${z?.stand.anteil != null ? `<span class="vbar zmini" style="--p:${Math.max(0.02, z.stand.anteil)}"><i></i></span>` : ""}<span class="muted small">${esc(sub)}</span></span><span class="chev" aria-hidden="true">›</span></button>`;
}

/** Jetzt: eine leise Karte für eine Gewohnheit, die heute noch offen ist. Ein Tipp trägt sie ein. */
export async function zieleJetzt(c, host) {
  if (!host) return;
  let zl;
  try { zl = await c.api("/api/ziele"); } catch { return; }
  const z = zl.ziele.find((x) => x.art === "gewohnheit" && !x.archiviert && !x.erreicht && !x.stand.woche.heute && x.stand.woche.geschafft < x.stand.woche.soll);
  if (!z || !document.body.contains(host)) return;
  const w = z.stand.woche;
  host.innerHTML = `<section class="card zjetzt"><div class="row spread"><span class="label">Dranbleiben</span><span class="muted small">${w.geschafft} von ${w.soll} diese Woche</span></div>
    <h3>${c.esc(z.titel)}</h3><div class="decide"><button class="primary" data-zheute>Heute gemacht</button><button class="quiet" data-zopen>Ansehen</button></div></section>`;
  host.querySelector("[data-zheute]").onclick = async (e) => {
    e.target.disabled = true;
    try { await c.api(`/api/ziele/${z.id}/eintraege`, { method: "POST", body: {} }); c.reward("Eingetragen.", w.geschafft + 1 >= w.soll ? "Für diese Woche hast du dein Soll." : `${w.geschafft + 1} von ${w.soll} diese Woche.`); host.innerHTML = ""; }
    catch (err) { e.target.disabled = false; alert(err.message); }
  };
  host.querySelector("[data-zopen]").onclick = () => { c.haptic(); c.go(`ziele/${z.id}`); };
}

/** Zeile für den Wochenrückblick, null wenn nichts war. */
export function zieleRueckblick(zl) {
  if (!zl?.woche) return null;
  const { eintraege, erreicht } = zl.woche;
  if (!eintraege && !erreicht) return null;
  return { big: String(eintraege || erreicht), text: erreicht ? `${erreicht === 1 ? "Ziel" : "Ziele"} erreicht.${eintraege ? ` Dazu ${eintraege}-mal an deinen Zielen drangeblieben.` : ""}` : `Mal an deinen Zielen drangeblieben.` };
}

function fortschritt(c, z) {
  const { esc, eur } = c;
  const s = z.stand;
  if (z.art === "gewohnheit") {
    const max = Math.max(s.woche.soll, ...s.wochen.map((w) => w.anzahl));
    return `<div class="zwochen" aria-label="Letzte sechs Wochen">${s.wochen.map((w, i) => `<span class="${i === s.wochen.length - 1 ? "jetzt" : ""}" title="Woche ab ${esc(c.fmtDate(w.start))}"><i style="--h:${Math.min(1, w.anzahl / max)}"></i><b>${w.anzahl}</b></span>`).join("")}</div><p class="muted small zwlabel">Die letzten sechs Wochen, rechts diese</p>`;
  }
  if (s.anteil != null && z.art !== "meilenstein") {
    const fmt = (n) => (z.art === "sparen" ? eur(Math.round(n)) : `${n.toLocaleString("de-DE", { maximumFractionDigits: 1 })}${z.einheit ? ` ${z.einheit}` : ""}`);
    return `<div class="zstand"><b>${esc(fmt(s.summe))}</b><span class="muted">von ${esc(fmt(z.zielwert))}</span></div><span class="vbar" style="--p:${Math.max(0.02, s.anteil)}"><i></i></span>`;
  }
  return "";
}

/** Übersicht: Gerade dran, Wunschliste, Geschafft. */
export async function zieleAnsicht(c) {
  const { $app, api, esc, scrib, haptic, chime, go } = c;
  const zl = await api("/api/ziele");
  const offen = zl.ziele.filter((z) => !z.archiviert);
  const dran = offen.filter((z) => z.art !== "wunsch" && !z.erreicht), wuensche = offen.filter((z) => z.art === "wunsch");
  const fertig = zl.ziele.filter((z) => z.erreicht || z.archiviert);
  const karte = (z) => `<button class="card zkarte ${z.erreicht ? "erreicht" : ""}" data-z="${esc(z.id)}"><span class="ztyp" aria-hidden="true">${ART_ICON[z.art]}</span>
      <span class="grow"><b>${esc(z.titel)}</b>${fortschritt(c, z)}<span class="muted small">${z.bereichName ? bdot(z.bereichName, z.bereichArt) : ""}${esc([z.bereichName, z.naechster && !z.erreicht ? `Als Nächstes: ${z.naechster.titel}` : z.stand.zusatz].filter(Boolean).join(" · "))}</span></span>
      <span class="chev" aria-hidden="true">›</span></button>`;
  const wunsch = (z) => `<div class="item zwunsch"><span class="ztyp" aria-hidden="true">${ART_ICON.wunsch}</span><div class="grow"><b>${esc(z.titel)}</b>${z.bereichName ? `<div class="muted small">${bdot(z.bereichName, z.bereichArt)}${esc(z.bereichName)}</div>` : ""}</div>
      <button class="chip small" data-weg="${esc(z.id)}">Weg zeigen</button></div>`;
  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button></div>
    <h1>Ziele und ${scrib("Wünsche", "var(--p-mint)")}</h1>
    <p class="lead small-lead">Groß oder klein: Geld, Sport, Job, Reisen, ein Traum. Schreib es auf. Ich schlage dir einen Weg vor und erinnere dich an den nächsten Schritt.</p>
    <div id="zrichtung"></div>
    ${dran.length ? `<h2 class="plain">Gerade dran</h2>${dran.map(karte).join("")}` : ""}
    <h2 class="plain">Wunschliste</h2>
    <section class="card list">
      ${wuensche.map(wunsch).join("") || `<p class="muted">Noch leer. Was wolltest du schon lange mal machen?</p>`}
      <form id="wneu" class="vform zneu">
        <input name="titel" maxlength="120" placeholder="z. B. ${esc(BEISPIELE[Math.floor(Math.random() * BEISPIELE.length)])}" aria-label="Neuer Wunsch" required>
        <div class="chips zbereiche">${zl.bereiche.map((b) => `<label class="chip small bchip" style="--h:${bereichHue(b.name, b.grundart) ?? 260}"><input type="radio" name="bereich" value="${esc(b.bereich)}" data-grundart="${esc(b.grundart ?? "")}" hidden>${esc(b.name)}</label>`).join("")}</div>
        <div id="wew"></div>
        <button class="primary">Auf die Liste</button>
      </form></section>
    <details class="card zdirekt"><summary>Ich weiß schon genau, was ich will</summary>${zielForm(c, zl)}</details>
    ${fertig.length ? `<details class="zfertig"><summary class="muted">${fertig.length} geschafft oder abgeschlossen</summary>${fertig.map(karte).join("")}</details>` : ""}
    <div class="err" id="zerr"></div>`;
  const err = (e) => { document.getElementById("zerr").textContent = e.message; };
  document.getElementById("back").onclick = () => go("du");
  richtungHinweis(c, document.getElementById("zrichtung"));
  $app.querySelectorAll("[data-z]").forEach((b) => b.onclick = () => { haptic(); go(`ziele/${b.dataset.z}`); });
  $app.querySelectorAll("[data-weg]").forEach((b) => b.onclick = () => { haptic(); planZeigen(c, b.dataset.weg); });
  const f = document.getElementById("wneu");
  wireBereiche(c, f, zl, document.getElementById("wew"));
  f.onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    try {
      const r = await api("/api/ziele", { method: "POST", body: { art: "wunsch", titel: d.titel, bereich: d.bereich || null } });
      chime("fertig"); haptic();
      planZeigen(c, r.id, { frisch: true });
    } catch (x) { if (x.status === 403) zeigeEinwilligung(c, zl, document.getElementById("wew")); else err(x); }
  };
  wireZielForm(c, zl, (id) => { chime("fertig"); go(`ziele/${id}`); }, err);
}

/** Bereich-Chips: bei Fitness & Gesundheit zuerst die Einwilligung. */
function wireBereiche(c, form, zl, ewHost) {
  form.querySelectorAll('[name="bereich"]').forEach((i) => i.onchange = () => {
    c.haptic();
    form.querySelectorAll(".zbereiche label.chip").forEach((l) => l.classList.toggle("on", l.querySelector("input").checked));
    if (i.dataset.grundart === "gesundheit" && !zl.einwilligung.koerper) zeigeEinwilligung(c, zl, ewHost); else ewHost.innerHTML = "";
  });
  // Nochmal tippen hebt die Auswahl auf
  form.querySelectorAll(".zbereiche label.chip").forEach((l) => l.onclick = (e) => {
    const inp = l.querySelector("input");
    if (inp.checked && e.target === l) { e.preventDefault(); inp.checked = false; l.classList.remove("on"); ewHost.innerHTML = ""; }
  });
}

function zeigeEinwilligung(c, zl, host) {
  const { esc, api, haptic } = c;
  host.innerHTML = `<div class="einwilligung zew"><p><b>Fitness, Ernährung und Gesundheit sind besonders privat.</b> Dafür brauche ich einmal dein ausdrückliches Okay.</p>
    <details><summary class="muted small">Wortlaut</summary><p class="muted small">${esc(zl.einwilligung.text)}</p></details>
    <label class="row"><input type="checkbox" id="zewok"> Ja, ich willige ein.</label><button type="button" id="zewgo" disabled>Okay geben</button></div>`;
  const ok = host.querySelector("#zewok"), b = host.querySelector("#zewgo");
  ok.onchange = () => { b.disabled = !ok.checked; };
  b.onclick = async () => {
    b.disabled = true;
    try { await api("/api/einwilligungen/gesundheit", { method: "POST", body: { einwilligen: true } }); zl.einwilligung.koerper = true; haptic("leicht"); host.innerHTML = `<p class="muted small">Danke. Du kannst das jederzeit unter Einstellungen widerrufen.</p>`; }
    catch (x) { b.disabled = false; host.insertAdjacentHTML("beforeend", `<p class="err">${esc(x.message)}</p>`); }
  };
}

function zielForm(c, zl, z = null) {
  const { esc } = c;
  const arten = zl.arten.filter((a) => a.art !== "wunsch");
  const art = z?.art && z.art !== "wunsch" ? z.art : "gewohnheit";
  const wertIn = z?.zielwert != null ? (z.art === "sparen" ? z.zielwert / 100 : z.zielwert) : "";
  return `<form id="zform" class="vform">
    <div class="chips">${arten.map((a) => `<label class="chip ${a.art === art ? "on" : ""}"><input type="radio" name="art" value="${a.art}" ${a.art === art ? "checked" : ""} hidden>${ART_ICON[a.art]} ${esc(a.name)}</label>`).join("")}</div>
    <p class="muted small" id="zbsp"></p>
    <label>Was genau?<input name="titel" maxlength="120" required value="${esc(z?.titel ?? "")}"></label>
    <div class="two"><label id="zwertl"><span id="zwertt">Wie oft pro Woche?</span><input name="zielwert" inputmode="decimal" value="${esc(String(wertIn))}"></label>
      <label id="zeinheitl">Einheit<input name="einheit" maxlength="20" placeholder="km, Bücher …" value="${esc(z?.einheit ?? "")}"></label>
      <label id="zbisl">Bis wann?<input type="date" name="bis" value="${esc(z?.bis ?? "")}"></label></div>
    ${z ? "" : `<label>Warum ist es dir wichtig? <span class="muted small">optional</span><input name="warum" maxlength="300"></label>
    <div class="chips zbereiche">${zl.bereiche.map((b) => `<label class="chip small bchip" style="--h:${bereichHue(b.name, b.grundart) ?? 260}"><input type="radio" name="bereich" value="${esc(b.bereich)}" data-grundart="${esc(b.grundart ?? "")}" hidden>${esc(b.name)}</label>`).join("")}</div><div id="zew"></div>`}
    <button class="primary">${z ? "Speichern" : "Ziel anlegen"}</button></form>`;
}

function wireZielForm(c, zl, fertig, err, z = null) {
  const f = document.getElementById("zform");
  if (!f) return;
  const sync = () => {
    const art = f.art.value;
    f.querySelectorAll('label.chip input[name="art"]').forEach((i) => i.parentElement.classList.toggle("on", i.checked));
    document.getElementById("zbsp").textContent = zl.arten.find((a) => a.art === art)?.beispiel ?? "";
    document.getElementById("zwertl").hidden = art === "meilenstein";
    document.getElementById("zwertt").textContent = art === "sparen" ? "Wie viel in €?" : art === "zahl" ? "Welche Zahl?" : "Wie oft pro Woche?";
    document.getElementById("zeinheitl").hidden = art !== "zahl";
    document.getElementById("zbisl").hidden = art === "gewohnheit";
  };
  f.querySelectorAll('[name="art"]').forEach((i) => i.onchange = () => { c.haptic(); sync(); });
  sync();
  const ew = document.getElementById("zew");
  if (ew) wireBereiche(c, f, zl, ew);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    const body = { art: d.art, titel: d.titel, zielwert: d.art === "meilenstein" ? null : d.zielwert || null, einheit: d.art === "zahl" ? d.einheit || null : null, bis: d.art === "gewohnheit" ? null : d.bis || null };
    if (!z) Object.assign(body, { warum: d.warum || null, bereich: d.bereich || null });
    try {
      const r = z ? await c.api(`/api/ziele/${z.id}`, { method: "PATCH", body }) : await c.api("/api/ziele", { method: "POST", body });
      c.haptic(); fertig(z ? z.id : r.id);
    } catch (x) { if (x.status === 403 && ew) zeigeEinwilligung(c, zl, ew); else err(x); }
  };
}

/** Pearl schlägt aus einem Wunsch einen Weg vor. Nichts wird gespeichert, bevor du „So machen wir's“ sagst. */
export async function planZeigen(c, id, { frisch = false } = {}) {
  const { $app, api, esc, scrib, haptic, chime, go, eur } = c;
  const zl = await api("/api/ziele");
  const z = zl.ziele.find((x) => x.id === id);
  if (!z) return go("ziele");
  history.replaceState(null, "", `#ziele/${id}`);
  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button></div>
    <span class="label">${frisch ? "Auf deiner Liste" : "Wunsch"}${z.bereichName ? ` · ${esc(z.bereichName)}` : ""}</span><h1>${esc(z.titel)}</h1>
    <section class="card zplan"><div class="row"><span class="orb mini breathe" aria-hidden="true"></span><p class="muted">Ich überlege mir einen Weg dahin …</p></div></section>`;
  document.getElementById("back").onclick = () => go("ziele");
  const r = await api(`/api/ziele/${id}/plan`, { method: "POST", body: {} }).catch(() => ({ plan: null, grund: "fehler" }));
  if (!document.querySelector(".zplan")) return;
  const host = document.querySelector(".zplan");
  if (!r.plan) {
    const warum = { schlaeft: "Wege vorschlagen kann ich mit Pearl. Leg es einfach selbst fest, ich erinnere dich trotzdem an deine Schritte.",
      limit: "Für heute habe ich mein Limit erreicht. Leg es selbst fest oder frag mich morgen nochmal.",
      aus: "Die KI ist gerade nicht verbunden. Leg es selbst fest, ich erinnere dich trotzdem an deine Schritte." }[r.grund] ?? "Das hat gerade nicht geklappt. Leg es selbst fest oder versuch es später nochmal.";
    host.outerHTML = `<section class="card"><p class="muted">${esc(warum)}</p></section><section class="card"><h3>Selbst festlegen</h3>${zielForm(c, zl, { ...z, art: "gewohnheit" })}</section>
      <div class="row small"><button class="ghost" id="zlass">Bleibt erst mal ein Wunsch</button></div><div class="err" id="zerr"></div>`;
    wireZielForm(c, zl, () => { chime("fertig"); go(`ziele/${id}`); }, (e) => { document.getElementById("zerr").textContent = e.message; }, z);
    document.getElementById("zlass").onclick = () => go("ziele");
    return;
  }
  const p = r.plan;
  const ziel = p.art === "sparen" && p.zielwert ? `${eur(p.zielwert)}` : p.art === "gewohnheit" ? `${p.zielwert}-mal pro Woche` : p.art === "zahl" && p.zielwert ? `${p.zielwert.toLocaleString("de-DE")}${p.einheit ? ` ${p.einheit}` : ""}` : null;
  host.innerHTML = `<span class="label">Pearls Vorschlag</span>
    <h3>${esc(p.titel)}</h3>
    <p class="zfakten">${esc([zl.arten.find((a) => a.art === p.art)?.name, ziel, p.bis ? `bis ${c.fmtDate(p.bis)}` : null].filter(Boolean).join(" · "))}</p>
    ${p.satz ? `<p class="muted">${esc(p.satz)}</p>` : ""}
    ${p.schritte.length ? `<div class="list zschritte">${p.schritte.map((s, i) => `<label class="item hhtask"><input type="checkbox" data-si="${i}" checked><div class="grow"><b>${esc(s.titel)}</b>${s.faellig ? `<div class="muted small">${esc(c.fmtDate(s.faellig))}, kommt in deine Aufgaben</div>` : ""}</div></label>`).join("")}</div>` : ""}
    <div class="decide"><button class="primary" id="zja">So machen wir's</button><button id="zanders">Selbst anpassen</button></div>
    <p class="muted small">Beträge und Zeiten sind grobe Schätzungen. Du kannst alles später ändern.</p><div class="err" id="zerr"></div>`;
  document.getElementById("zja").onclick = async (e) => {
    e.target.disabled = true;
    const schritte = p.schritte.filter((_, i) => host.querySelector(`[data-si="${i}"]`)?.checked);
    try { await api(`/api/ziele/${id}/plan/annehmen`, { method: "POST", body: { plan: { ...p, schritte } } }); c.reward("Los geht's.", schritte[0] ? `Erster Schritt: ${schritte[0].titel}` : ""); go(`ziele/${id}`); }
    catch (x) { e.target.disabled = false; document.getElementById("zerr").textContent = x.message; }
  };
  document.getElementById("zanders").onclick = () => {
    haptic();
    host.innerHTML = `<h3>Selbst anpassen</h3>${zielForm(c, zl, { ...z, art: p.art, titel: p.titel, zielwert: p.zielwert, einheit: p.einheit, bis: p.bis })}<div class="err" id="zerr"></div>`;
    wireZielForm(c, zl, () => { chime("fertig"); go(`ziele/${id}`); }, (x) => { document.getElementById("zerr").textContent = x.message; }, z);
  };
}

/** Ein Ziel im Detail. */
export async function zielDetail(c, id, state = null) {
  const { $app, api, esc, haptic, chime, go, eur, fmtDate } = c;
  const zl = state ?? await api("/api/ziele");
  const z = zl.ziele.find((x) => x.id === id);
  if (!z) return go("ziele");
  if (z.art === "wunsch") return planZeigen(c, id);
  const s = z.stand;
  const run = async (fn) => { try { haptic(); zielDetail(c, id, await fn()); } catch (e) { document.getElementById("zerr").textContent = e.message; } };
  const schritt = (x) => `<div class="item hhtask ${x.erledigt ? "done" : ""}"><button class="hhcheck" data-sdone="${esc(x.id)}" aria-label="${x.erledigt ? "Wieder öffnen" : "Erledigt"}">${x.erledigt ? "✓" : ""}</button>
    <div class="grow"><b>${esc(x.titel)}</b>${x.faellig ? `<div class="muted small">${esc(fmtDate(x.faellig))}</div>` : ""}</div><button class="ghost small" data-sdel="${esc(x.id)}" aria-label="Entfernen">×</button></div>`;
  const offen = z.schritte.filter((x) => !x.erledigt), erledigt = z.schritte.filter((x) => x.erledigt);
  const zaehlbar = z.art === "sparen" || z.art === "zahl";
  const heute = heuteIso();
  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button></div>
    <span class="label">${ART_ICON[z.art]} ${esc(z.artName)}${z.bereichName ? ` · ${esc(z.bereichName)}` : ""}</span>
    <h1>${esc(z.titel)}</h1>
    ${z.warum ? `<p class="lead small-lead zwarum">${esc(z.warum)}</p>` : ""}
    <section class="card zhaupt ${z.erreicht ? "erreicht" : ""}">
      ${fortschritt(c, z)}
      ${s.zusatz ? `<p>${esc(s.zusatz)}</p>` : ""}
      ${z.erreicht ? "" : z.art === "gewohnheit" ? `<button class="primary" id="zheute" ${s.woche.heute ? "disabled" : ""}>${s.woche.heute ? "Heute eingetragen" : "Heute gemacht"}</button>`
        : zaehlbar ? `<form id="zplus" class="row nowrap zplus"><input name="wert" inputmode="decimal" placeholder="${z.art === "sparen" ? "Betrag in €" : `Wie viel${z.einheit ? ` (${esc(z.einheit)})` : ""}?`}" required aria-label="Wert"><button class="primary">Eintragen</button></form>`
        : `<button class="primary" id="zgeschafft">Geschafft</button>`}
    </section>
    ${z.radar.length ? `<section class="card hint zradar"><div class="label">Vom Geld-Radar</div>${z.radar.map((f) => `<div class="row spread"><span>${esc(f.titel)}: <b>${esc(eur(f.cents))}</b> zurückgeholt</span><button class="chip small" data-radar="${esc(f.id)}">Aufs Ziel legen</button></div>`).join("")}</section>` : ""}
    ${z.pearlNotiz ? `<section class="card zpearl"><span class="orb mini" aria-hidden="true"></span><p class="muted">${esc(z.pearlNotiz)}</p></section>` : ""}
    <h2 class="plain">Schritte</h2>
    <section class="card list">${offen.map(schritt).join("") || `<p class="muted">${z.erreicht ? "Nichts mehr offen." : "Was ist der nächste kleine Schritt?"}</p>`}
      <details class="hhadd" ${offen.length || z.erreicht ? "" : "open"}><summary>Schritt hinzufügen</summary>
        <form id="zschritt" class="vform"><label>Was?<input name="titel" maxlength="160" required placeholder="z. B. Laufschuhe anprobieren"></label>
          <label>Wann? <span class="muted small">Mit Datum landet er in deinen Aufgaben</span><input type="date" name="faellig"></label><button class="primary">Hinzufügen</button></form></details></section>
    ${erledigt.length ? `<details class="vherledigt"><summary class="muted">${erledigt.length} erledigt</summary><section class="card list">${erledigt.map(schritt).join("")}</section></details>` : ""}
    ${z.eintraege.length ? `<details class="zverlauf"><summary class="muted">Verlauf</summary><section class="card list">${z.eintraege.map((e) => `<div class="item"><div class="grow">${esc(e.am === heute ? "Heute" : `${WD[(new Date(`${e.am}T12:00:00Z`).getUTCDay() + 6) % 7]}, ${fmtDate(e.am)}`)}${e.notiz ? ` · <span class="muted">${esc(e.notiz)}</span>` : ""}</div>
        <span>${z.art === "gewohnheit" ? "✓" : esc(z.art === "sparen" ? eur(e.wert) : `${e.wert.toLocaleString("de-DE")}${z.einheit ? ` ${z.einheit}` : ""}`)}</span><button class="ghost small" data-edel="${esc(e.id)}" aria-label="Entfernen">×</button></div>`).join("")}</section></details>` : ""}
    <details class="card zbearbeiten"><summary>Ziel anpassen</summary>${zielForm(c, zl, z)}</details>
    <div class="row small">${z.erreicht ? `<button id="zwieder">Doch noch nicht erreicht</button>` : z.art !== "meilenstein" && s.anteil === 1 ? `<button class="primary" id="zgeschafft">Als erreicht markieren</button>` : ""}
      ${z.archiviert ? `<button id="zarch" data-a="0">Wieder aufnehmen</button>` : `<button id="zarch" data-a="1">${z.erreicht ? "Ablegen" : "Pausieren"}</button>`}<button class="ghost" id="zdel">Löschen</button></div>
    <p class="muted small vnote">Nur du siehst deine Ziele. Pearl kennt sie, damit sie im Gespräch mitdenken kann, und drängelt nie.</p>
    <div class="err" id="zerr"></div>`;
  document.getElementById("back").onclick = () => go("ziele");
  document.getElementById("zheute")?.addEventListener("click", () => { chime("erledigt"); run(() => api(`/api/ziele/${id}/eintraege`, { method: "POST", body: {} })); });
  document.getElementById("zplus")?.addEventListener("submit", (e) => { e.preventDefault(); const w = e.target.wert.value; chime("erledigt"); run(() => api(`/api/ziele/${id}/eintraege`, { method: "POST", body: { wert: w } })); });
  document.querySelectorAll("#zgeschafft").forEach((b) => b.addEventListener("click", async () => {
    try { const r = await api(`/api/ziele/${id}`, { method: "PATCH", body: { erreicht: true } }); c.reward("Erreicht.", z.titel, { after: () => zielDetail(c, id, r) }); }
    catch (e) { document.getElementById("zerr").textContent = e.message; }
  }));
  document.getElementById("zwieder")?.addEventListener("click", () => run(() => api(`/api/ziele/${id}`, { method: "PATCH", body: { erreicht: false } })));
  document.getElementById("zarch").onclick = (e) => run(() => api(`/api/ziele/${id}`, { method: "PATCH", body: { archiviert: e.currentTarget.dataset.a === "1" } }));
  document.getElementById("zdel").onclick = async (e) => { const b = e.currentTarget; if (b.dataset.sicher !== "1") { b.dataset.sicher = "1"; b.textContent = "Sicher? Nochmal tippen"; return; }
    try { await api(`/api/ziele/${id}`, { method: "DELETE" }); haptic(); go("ziele"); } catch (x) { document.getElementById("zerr").textContent = x.message; } };
  document.getElementById("zschritt").onsubmit = (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); run(() => api(`/api/ziele/${id}/schritte`, { method: "POST", body: { titel: f.titel, faellig: f.faellig || null } })); };
  $app.querySelectorAll("[data-sdone]").forEach((b) => b.onclick = () => { const x = z.schritte.find((y) => y.id === b.dataset.sdone); if (!x.erledigt) chime("erledigt"); run(() => api(`/api/ziele/schritte/${x.id}`, { method: "PATCH", body: { erledigt: !x.erledigt } })); });
  $app.querySelectorAll("[data-sdel]").forEach((b) => b.onclick = () => run(() => api(`/api/ziele/schritte/${b.dataset.sdel}`, { method: "DELETE" })));
  $app.querySelectorAll("[data-edel]").forEach((b) => b.onclick = () => run(() => api(`/api/ziele/eintraege/${b.dataset.edel}`, { method: "DELETE" })));
  $app.querySelectorAll("[data-radar]").forEach((b) => b.onclick = () => { chime("erledigt"); run(() => api(`/api/ziele/${id}/radar`, { method: "POST", body: { fundId: b.dataset.radar } })); });
  wireZielForm(c, zl, () => zielDetail(c, id), (e) => { document.getElementById("zerr").textContent = e.message; }, z);
}
