// Großes Aufräumen: Pearl schaut einmal über alles, macht sich ein Bild, fragt nach und legt einen Plan in Schritten vor.
// Zwei Teile: „In deinem Leben“ und „In Pearl“. Was Pearl selbst erledigen darf, steht als Freigabe da und passiert erst nach einem Ja.
// Ruhig gehalten: keine Wertung, keine Effekte außer einem leisen Einblenden, bei reizarmen Einstellungen ohne Bewegung.
// Bekommt die Helfer der App über ctx: { $app, api, esc, haptic, chime, go, areaColor, calm, top, frag, durchsehen }.

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I_CHECK = svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>');
const I_WEITER = svg('<path d="M9 6l6 6-6 6"/>');
const I_DOK = svg('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>');
const I_FRIST = svg('<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 2"/>');
const I_VERTRAG = svg('<path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16h3"/>');
const I_BEREICH = svg('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>');
const ICON = { dokument: I_DOK, frist: I_FRIST, vertrag: I_VERTRAG, bereich: I_BEREICH };

const LAEUFT = ["Ich sehe mir deine Dokumente an", "Was offen ist und seit wann", "Verträge und was sie kosten", "Woher das meiste kommt", "Was zusammengehört", "Ein Plan in Schritten"];

const zahl = (n, eins, viele) => (n === 1 ? eins : `${n} ${viele}`);
const cent = (c) => (c < 1 ? "unter 1 Cent" : `etwa ${Math.round(c)} Cent`);

/** Ruhige Karte auf der Übersicht. Läuft einmal von selbst, sobald alles Verbundene gelesen ist (Teil des Ankommens). */
export async function aufraeumenTeaser(ctx, host) {
  if (!host) return;
  const { esc } = ctx;
  let s;
  try { s = await ctx.api("/api/aufraeumen"); } catch { return; }
  if (!document.body.contains(host)) return;
  const { letzter: l, vorschau: v } = s;
  const z = v.zahlen;
  const bereit = z.dokumente >= 5 && (z.ungelesen === 0 || z.dokumente >= 200);
  const karte = (titel, text, attr = "data-aufraeumen") => `<button class="card aufr-teaser" ${attr}>
      <span class="aufr-kreis" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="grow"><b>${titel}</b><span class="muted small">${text}</span></span>${I_WEITER}</button>`;
  if (!l) {
    if (z.dokumente < 5) { host.innerHTML = ""; return; }
    if (!bereit) {
      host.innerHTML = karte("Großes Aufräumen", `Sobald ich alles gelesen habe (noch ${z.ungelesen}), schaue ich mir einmal das Ganze an.`);
    } else if (v.mitKi) {
      // Erstes Mal: läuft von selbst, ohne Tipp. Kostet einmalig wenige Cent aus dem KI-Kontingent.
      host.innerHTML = karte("Ich schaue mir alles einmal an", "Dein erstes großes Aufräumen läuft. Das dauert etwa eine halbe Minute.", "data-aufraeumen aria-busy=\"true\"");
      host.querySelector("[data-aufraeumen]").classList.add("laeuft");
      host.querySelector("[data-aufraeumen]").onclick = () => ctx.go("aufraeumen");
      try { await ctx.api("/api/aufraeumen", { method: "POST", body: { auto: true } }); } catch { /* unten wieder anbieten */ }
      return aufraeumenTeaser(ctx, host);
    } else {
      host.innerHTML = karte("Großes Aufräumen", "Ich habe alles gelesen. Einmal das Ganze ansehen?");
    }
  } else {
    const offen = l.schritte.filter((x) => x.status === "offen").length;
    const alt = Date.now() - Date.parse(l.createdAt) > 30 * 86400000;
    if (!offen && !alt) { host.innerHTML = ""; return; }
    host.innerHTML = offen
      ? karte("Dein Aufräum-Plan", l.fortschritt?.length ? `${esc(l.fortschritt[0])} ${zahl(offen, "Ein Schritt ist", "Schritte sind")} noch offen.` : offen === l.schritte.length ? `${zahl(offen, "Ein Schritt wartet", "Schritte warten")} auf dein Ja.` : `Noch ${offen} von ${l.schritte.length} Schritten offen.`)
      : karte("Wieder einmal aufräumen", "Seit dem letzten Mal ist einiges dazugekommen. Ich zeige dir auch, was besser geworden ist.");
  }
  host.querySelector("[data-aufraeumen]").onclick = () => { ctx.haptic(); ctx.go("aufraeumen"); };
}

/** Die Seite: Start, Durchlauf, Ergebnis. */
export async function aufraeumen(ctx, { neu = false } = {}) {
  const { $app, api, esc, haptic, chime, calm, top } = ctx;
  const s = await api("/api/aufraeumen");
  const v = s.vorschau;
  if (!s.letzter || neu) return start(ctx, v, !!s.letzter);
  zeige(ctx, s.letzter, null);
}

function start(ctx, v, wieder) {
  const { $app, esc, haptic, top } = ctx;
  const z = v.zahlen;
  const teile = [z.dokumente && zahl(z.dokumente, "ein Dokument", "Dokumente"), z.fristenOffen && zahl(z.fristenOffen, "eine offene Sache", "offene Sachen"), z.vertraege && zahl(z.vertraege, "einen Vertrag", "Verträge"), z.erinnerungen && zahl(z.erinnerungen, "eine Erinnerung", "Erinnerungen")].filter(Boolean);
  $app.innerHTML = `${top("Großes Aufräumen")}
    <section class="aufr-start">
      <span class="aufr-kreis gross" aria-hidden="true"><i></i><i></i><i></i></span>
      <h1>${wieder ? "Noch einmal aufräumen" : "Einmal alles ansehen"}</h1>
      <p class="lead">Ich schaue über alles, was ich von dir kenne${teile.length ? `: ${esc(teile.join(", ").replace(/, ([^,]*)$/, " und $1"))}` : ""}. Dann zeige ich dir, was sich in deinem Leben aufräumen lässt und was in Pearl.</p>
      <ul class="aufr-punkte">
        <li>${I_CHECK}<span>Ich lese nichts neu, ich nutze, was schon eingeordnet ist.</span></li>
        <li>${I_CHECK}<span>Wo ich unsicher bin, frage ich nach.</span></li>
        <li>${I_CHECK}<span>Nach außen passiert nichts. Was ich selbst ordnen darf, mache ich erst nach deinem Ja.</span></li>
      </ul>
      <p class="muted small aufr-kosten">${v.mitKi ? `Kostet ${esc(cent(v.cent))} aus deinem KI-Kontingent. Heute noch ${Math.max(0, v.heute.limit - v.heute.used)} von ${v.heute.limit} Durchläufen.` : esc(v.grund ?? "")}</p>
      <div class="decide"><button class="primary" data-los>Aufräumen starten</button></div>
      ${wieder ? `<button class="quiet aufr-zurueck" data-zurueck>Zum letzten Plan</button>` : ""}
    </section>`;
  $app.querySelector("[data-los]").onclick = () => { haptic(); lauf(ctx); };
  const z2 = $app.querySelector("[data-zurueck]");
  if (z2) z2.onclick = () => aufraeumen(ctx);
}

async function lauf(ctx) {
  const { $app, api, esc, calm, top, chime, haptic } = ctx;
  $app.innerHTML = `${top("Großes Aufräumen")}
    <section class="aufr-lauf" aria-live="polite">
      <span class="aufr-kreis gross dreht" aria-hidden="true"><i></i><i></i><i></i></span>
      <p class="aufr-zeile" data-zeile>${esc(LAEUFT[0])}</p>
      <p class="muted small">Das dauert etwa eine halbe Minute.</p>
    </section>`;
  const zeile = $app.querySelector("[data-zeile]");
  let i = 0;
  const takt = setInterval(() => {
    i = Math.min(i + 1, LAEUFT.length - 1);
    if (calm()) { zeile.textContent = LAEUFT[i]; return; }
    zeile.classList.add("weg");
    setTimeout(() => { zeile.textContent = LAEUFT[i]; zeile.classList.remove("weg"); }, 260);
  }, 3200);
  try {
    const r = await api("/api/aufraeumen", { method: "POST", body: {} });
    clearInterval(takt);
    chime("fertig"); haptic("stark");
    zeige(ctx, r.lauf, r.grund);
  } catch (err) {
    clearInterval(takt);
    $app.querySelector(".aufr-lauf").innerHTML = `<p class="lead">${esc(err.message || "Das hat gerade nicht geklappt.")}</p><div class="decide"><button data-nochmal>Nochmal versuchen</button></div>`;
    $app.querySelector("[data-nochmal]").onclick = () => lauf(ctx);
  }
}

const postenHtml = (esc, p, waehlbar) => `<li class="aufr-posten" data-posten="${esc(p.id)}" data-art="${esc(p.art)}">
    ${waehlbar ? `<label class="aufr-wahl"><input type="checkbox" checked data-wahl="${esc(p.id)}"><span class="aufr-haken" aria-hidden="true">${I_CHECK}</span></label>` : `<span class="aufr-pi" aria-hidden="true">${ICON[p.art] ?? I_DOK}</span>`}
    <span class="grow"><span class="aufr-pt">${esc(p.titel)}</span>${p.zusatz ? `<span class="aufr-pz">${esc(p.zusatz)}</span>` : ""}</span>
    ${p.art === "dokument" ? `<button class="aufr-auf" data-doc="${esc(p.id)}" aria-label="Ansehen">${I_DOK}</button>` : ""}</li>`;

function schrittHtml(esc, s) {
  const fertig = s.status !== "offen";
  const label = { erledigt: "Erledigt", spaeter: "Später", nein: "So gelassen" }[s.status] ?? "";
  const knoepfe = s.art === "freigabe"
    ? `<button class="primary" data-ja>${s.aktion?.typ === "abhaken" ? "Ja, abhaken" : s.aktion?.typ === "ablegen" ? "Ja, ablegen" : s.aktion?.typ === "ruhen" ? "Ja, ruhen lassen" : "Ja, zusammenlegen"}</button><button class="quiet" data-nein>Lieber nicht</button>`
    : s.art === "durchsehen" ? `<button class="primary" data-durchsehen>Durchsehen</button><button class="quiet" data-spaeter>Später</button>`
    : s.art === "freigaben" ? `<button class="primary" data-go="jetzt">Ansehen</button><button class="quiet" data-spaeter>Später</button>`
    : `${s.abmelden ? `<a class="button primary" href="${esc(s.abmelden)}" target="_blank" rel="noopener noreferrer" data-abmelden>Abmelden</a>` : s.frage ? `<button class="primary" data-frag>Mit Pearl angehen</button>` : ""}<button data-erledigt>Erledigt</button>`;
  return `<article class="card aufr-schritt${fertig ? " fertig" : ""}" data-nr="${s.nr}">
    <div class="aufr-kopf"><span class="aufr-nr" aria-hidden="true">${fertig && s.status === "erledigt" ? I_CHECK : s.nr}</span>
      <div class="grow"><h3>${esc(s.titel)}</h3>${fertig ? `<span class="aufr-stand">${esc(label)}</span>` : `<p class="muted">${esc(s.warum)}</p>`}</div>
      ${fertig ? `<button class="quiet aufr-wieder" data-wieder>Wieder öffnen</button>` : ""}</div>
    ${!fertig && s.posten.length ? `<ul class="aufr-liste">${s.posten.map((p) => postenHtml(esc, p, s.art === "freigabe" && s.posten.length > 1 && s.aktion?.typ !== "ruhen")).join("")}</ul>` : ""}
    ${!fertig && s.art === "freigabe" ? `<p class="aufr-freigabe">${svg('<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>')}Bleibt in Pearl. Nach außen geht nichts.</p>` : ""}
    ${!fertig ? `<div class="decide">${knoepfe}</div>${s.art === "du" ? `<div class="aufr-leise"><button data-spaeter>Später</button><span aria-hidden="true">·</span><button data-nein title="Pearl schlägt das nicht wieder vor">So lassen</button></div>` : ""}` : ""}
  </article>`;
}

function zeige(ctx, l, grund) {
  const { $app, api, esc, haptic, chime, top } = ctx;
  const leben = l.schritte.filter((s) => s.teil === "leben");
  const pearl = l.schritte.filter((s) => s.teil === "pearl");
  const n = l.schritte.length, durch = l.schritte.filter((s) => s.status !== "offen").length;
  const offeneFragen = l.fragen.filter((f) => !f.antwort);
  const beantwortet = l.fragen.filter((f) => f.antwort).length;
  const datum = new Date(l.angepasstAm ?? l.createdAt).toLocaleDateString("de-DE", { day: "numeric", month: "long" });
  $app.innerHTML = `${top("Großes Aufräumen")}
    <header class="aufr-kopfzeile"><div class="muted small">${esc(datum)}${l.mitKi ? ` · ${esc(cent(l.kostenCent))}` : " · ohne KI"}</div>
      ${n ? `<div class="aufr-fortschritt" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${durch}"><span style="width:${Math.round((durch / n) * 100)}%"></span></div><div class="muted small">${durch} von ${n} Schritten</div>` : ""}</header>
    <section class="card aufr-bild"><div class="aufr-bildkopf"><span class="orb mini" aria-hidden="true"></span><b>Mein Bild</b></div><p>${esc(l.bild)}</p>${grund ? `<p class="muted small">${esc(grund)}</p>` : ""}</section>
    ${l.fortschritt?.length ? `<section class="card aufr-seit"><b>Seit dem letzten Mal</b><ul>${l.fortschritt.map((x) => `<li>${I_CHECK}<span>${esc(x)}</span></li>`).join("")}</ul></section>` : ""}
    ${l.fragen.length && l.angepasstAm && !offeneFragen.length ? `<section class="card aufr-eingeflossen"><b>Deine Antworten sind eingeflossen</b><ul>${l.fragen.map((f) => `<li><span class="muted">${esc(f.frage)}</span><span>${esc(f.antwort)}</span></li>`).join("")}</ul></section>`
    : l.fragen.length ? `<h2 class="plain">Kurz gefragt</h2>${l.fragen.map((f) => `<section class="card aufr-frage${f.antwort ? " beantwortet" : ""}" data-fnr="${f.nr}">
        <p class="aufr-fragetext">${esc(f.frage)}</p>
        ${f.posten.length ? `<div class="aufr-chips">${f.posten.slice(0, 3).map((p) => `<span class="aufr-chip">${ICON[p.art] ?? ""}${esc(p.titel)}</span>`).join("")}</div>` : ""}
        <div class="aufr-optionen">${f.optionen.map((o) => `<button class="aufr-option${f.antwort === o ? " an" : ""}" data-antwort="${esc(o)}">${esc(o)}</button>`).join("")}</div></section>`).join("")}
      ${beantwortet && l.mitKi !== null ? `<div class="decide aufr-anpassen"><button class="primary" data-anpassen>${offeneFragen.length ? "Plan mit diesen Antworten anpassen" : "Plan mit deinen Antworten anpassen"}</button></div>` : ""}` : ""}
    ${leben.length ? `<h2 class="plain">In deinem Leben</h2>${leben.map((s) => schrittHtml(esc, s)).join("")}` : ""}
    ${pearl.length ? `<h2 class="plain">In Pearl</h2>${pearl.map((s) => schrittHtml(esc, s)).join("")}` : ""}
    ${!n ? `<section class="card ok"><div><h3>Hier ist es aufgeräumt.</h3><div class="muted">Ich habe nichts gefunden, das sich gerade lohnt.</div></div></section>` : ""}
    ${l.zusammenhaenge.length ? `<h2 class="plain">Was zusammengehört</h2><div class="aufr-zusammen">${l.zusammenhaenge.map((z) => `<section class="card aufr-zh"><h3>${esc(z.titel)}</h3><p class="muted">${esc(z.text)}</p>
        <div class="aufr-chips">${z.posten.slice(0, 6).map((p) => `<span class="aufr-chip"${p.art === "dokument" ? ` data-doc="${esc(p.id)}" role="button" tabindex="0"` : ""}>${ICON[p.art] ?? ""}${esc(p.titel)}</span>`).join("")}</div></section>`).join("")}</div>` : ""}
    <div class="actions aufr-fuss"><button class="quiet" data-neu>Neu aufräumen</button><button data-go="jetzt">Zur Übersicht</button></div>`;

  const neuZeichnen = (schritte) => zeige(ctx, { ...l, schritte }, null);
  const melde = async (nr, entscheidung, ohne) => {
    try {
      const r = await api(`/api/aufraeumen/${l.id}/schritt`, { method: "POST", body: { nr, entscheidung, ohne } });
      if (entscheidung === "ja" || entscheidung === "erledigt") { chime("fertig"); haptic("stark"); }
      neuZeichnen(r.schritte);
    } catch (err) { alert(err.message); }
  };
  $app.querySelectorAll(".aufr-schritt").forEach((el) => {
    const nr = Number(el.dataset.nr);
    const s = l.schritte.find((x) => x.nr === nr);
    const an = (sel, f) => { const b = el.querySelector(sel); if (b) b.onclick = (e) => { e.stopPropagation(); haptic(); f(b); }; };
    an("[data-ja]", (b) => {
      b.disabled = true;
      const ohne = [...el.querySelectorAll("[data-wahl]")].filter((x) => !x.checked).map((x) => x.dataset.wahl);
      melde(nr, "ja", ohne);
    });
    an("[data-nein]", () => melde(nr, "nein"));
    an("[data-spaeter]", () => melde(nr, "spaeter"));
    an("[data-erledigt]", () => melde(nr, "erledigt"));
    an("[data-wieder]", () => melde(nr, "offen"));
    an("[data-frag]", () => ctx.frag(s.frage));
    an("[data-durchsehen]", () => ctx.durchsehen(() => ctx.go("aufraeumen")));
    const ab = el.querySelector("[data-abmelden]");
    if (ab) ab.addEventListener("click", () => setTimeout(() => melde(nr, "erledigt"), 400));
    // Abwählen: der Ja-Knopf zählt mit
    el.querySelectorAll("[data-wahl]").forEach((x) => x.onchange = () => {
      const ja = el.querySelector("[data-ja]");
      const k = el.querySelectorAll("[data-wahl]:checked").length;
      ja.disabled = !k;
      x.closest(".aufr-posten").classList.toggle("ab", !x.checked);
    });
  });
  $app.querySelectorAll("[data-antwort]").forEach((b) => b.onclick = async () => {
    haptic();
    const nr = Number(b.closest("[data-fnr]").dataset.fnr);
    const f = l.fragen.find((x) => x.nr === nr);
    const antwort = f.antwort === b.dataset.antwort ? null : b.dataset.antwort;
    try { const r = await api(`/api/aufraeumen/${l.id}/frage`, { method: "POST", body: { nr, antwort } }); zeige(ctx, { ...l, fragen: r.fragen }, null); }
    catch (err) { alert(err.message); }
  });
  const anp = $app.querySelector("[data-anpassen]");
  if (anp) anp.onclick = async () => {
    haptic();
    anp.disabled = true; anp.textContent = "Ich passe den Plan an …";
    try {
      const r = await api(`/api/aufraeumen/${l.id}/anpassen`, { method: "POST" });
      chime("fertig"); zeige(ctx, r.lauf, null);
      window.scrollTo({ top: 0, behavior: ctx.calm() ? "auto" : "smooth" });
    }
    catch (err) { anp.disabled = false; anp.textContent = "Plan mit deinen Antworten anpassen"; alert(err.message); }
  };
  $app.querySelectorAll("[data-doc]").forEach((el) => el.onclick = (e) => { e.stopPropagation(); window.open(`/api/documents/${el.dataset.doc}/file`, "_blank"); });
  $app.querySelectorAll("[data-go]").forEach((el) => el.onclick = () => ctx.go(el.dataset.go));
  $app.querySelector("[data-neu]").onclick = () => { haptic(); aufraeumen(ctx, { neu: true }); };
}
