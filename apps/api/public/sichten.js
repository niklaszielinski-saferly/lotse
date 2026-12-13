// Mails durchsehen: jede eingegangene Mail einmal als Karte. Nach rechts behalten, nach links aussortieren.
// Pearl hat schon vorsortiert und zeigt ihren Vorschlag, lernt aus jeder Entscheidung und sagt offen, was sie sich merkt.
// Aussortieren löscht nichts. Ruhig gehalten: keine Stempel, keine Effekte, bei reizarmen Looks ohne Bewegung.
// Bekommt die Helfer der App über ctx: { api, esc, haptic, chime, go, areaColor, calm }.

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I_BEHALTEN = svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>');
const I_AUS = svg('<path d="M4 7.5h16M6 7.5V18a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7.5M9.5 11.5h5M7 4h10"/>');
const I_ZURUECK = svg('<path d="M9 7 4.5 11.5 9 16"/><path d="M5 11.5h9a5 5 0 0 1 0 10h-2"/>');
const I_DOK = svg('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>');

const datumKurz = (iso) => {
  const d = new Date(iso), heute = new Date();
  const gestern = new Date(heute); gestern.setDate(heute.getDate() - 1);
  if (d.toDateString() === heute.toDateString()) return d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === gestern.toDateString()) return "Gestern";
  return d.toLocaleDateString("de-DE", { day: "numeric", month: "short" });
};
const abmeldenLink = (esc, url, cls = "sk-abmelden") => url && /^https:\/\//.test(url)
  ? `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Abmelden</a>` : "";
const initialen = (t) => (t ?? "?").replace(/[^A-Za-zÄÖÜäöü0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "·";

/** Wie lange das Durchsehen etwa dauert: rund drei Sekunden je Karte, ehrlich gerundet. */
const dauer = (karten) => { const min = Math.round((karten * 3) / 60); return min < 1 ? "Dauert keine Minute." : min === 1 ? "Etwa eine Minute." : `Etwa ${min} Minuten.`; };

/** Ruhige Karte auf der Übersicht und im Eingang: wie viele Mails noch nicht gesehen sind. */
export async function sichtenTeaser(ctx, host) {
  if (!host) return;
  let s;
  try { s = await ctx.api("/api/durchsehen"); } catch { return; }
  if (!s.offen || !document.body.contains(host)) { host.innerHTML = ""; return; }
  const aus = s.karten.filter((k) => k.vorschlag.wohin === "aussortiert").length;
  host.innerHTML = `<button class="card sichten-teaser" data-sichten>
      <span class="st-stapel" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="grow"><b>${s.offen === 1 ? "Eine neue Mail" : `${s.offen} neue Mails`}</b>
        <span class="muted small">${s.stapel && s.stapel < s.offen ? `Schon vorsortiert und je Absender gebündelt. ${dauer(s.stapel)}` : aus && s.karten.length > 1 ? `Vorsortiert: ${aus} würde ich aussortieren. ${dauer(s.karten.length)}` : "Einmal durchsehen, ich habe schon vorsortiert."}</span></span>
      <svg class="weiter" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
  host.querySelector("[data-sichten]").onclick = () => durchsehen(ctx, { start: s });
}

/** Der Stapel, im Vollbild. */
export async function durchsehen(ctx, { start, danach } = {}) {
  const { api, esc, haptic, chime, calm } = ctx;
  ctx.haptic();
  const el = document.createElement("div");
  el.className = "sichten";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Mails durchsehen");
  document.body.appendChild(el);
  document.documentElement.classList.add("sichten-offen");

  let karten = (start ?? await api("/api/durchsehen")).karten.slice();
  let gesamt = start?.stapel ?? karten.length;
  if (!start) gesamt = (await api("/api/durchsehen").catch(() => ({ stapel: karten.length }))).stapel ?? karten.length;
  let i = 0;
  const verlauf = []; // { karte, wohin } für Rückgängig
  const gelerntHier = new Map(); // schluessel -> { text, urteil }
  let zaehler = { behalten: 0, aussortiert: 0 };
  let besetzt = false;
  let bannerZeit = null;

  const schliessen = () => {
    document.removeEventListener("keydown", tasten);
    el.classList.add("weg");
    document.documentElement.classList.remove("sichten-offen");
    setTimeout(() => el.remove(), calm() ? 0 : 220);
    if (danach) danach(); else ctx.go(location.hash.slice(1) || "jetzt");
  };

  const karteHtml = (k, tiefe) => {
    const [bg, fg] = k.bereich ? ctx.areaColor(k.bereich) : ["var(--tile-soft, var(--line))", "var(--quiet)"];
    const text = k.zusammenfassung ?? k.anfang ?? "";
    const aus = k.vorschlag.wohin === "aussortiert";
    return `<article class="sk" data-tiefe="${tiefe}" ${tiefe ? 'aria-hidden="true"' : ""}>
      <div class="sk-tint behalten" aria-hidden="true"><span>Behalten</span></div>
      <div class="sk-tint aus" aria-hidden="true"><span>Aussortieren</span></div>
      <div class="sk-kopf"><span class="sk-ini" aria-hidden="true">${esc(initialen(k.absender))}</span>
        <div class="grow"><div class="sk-von">${esc(k.absender)}</div>${k.adresse ? `<div class="sk-adr">${esc(k.adresse)}</div>` : ""}</div>
        <span class="sk-zeit">${esc(datumKurz(k.receivedAt))}</span></div>
      ${k.anzahl > 1 ? `<div class="sk-buendel"><span class="sk-anzahl">${k.anzahl} Mails</span><ul>${k.betreffe.map((b) => `<li>${esc(b || "(ohne Betreff)")}</li>`).join("")}${k.anzahl > k.betreffe.length ? `<li class="muted">und ${k.anzahl - k.betreffe.length} weitere</li>` : ""}</ul></div>`
        : `<h3 class="sk-betreff">${esc(k.titel || "(ohne Betreff)")}</h3>
      ${text ? `<p class="sk-text">${esc(text)}</p>` : ""}`}
      <div class="sk-meta">${k.bereich ? `<span class="areachip" style="--a-bg:${bg};--a-fg:${fg}">${esc(k.bereich)}</span>` : ""}${k.offen ? `<span class="sk-offen">${k.offen === 1 ? "1 Aufgabe darin" : `${k.offen} Aufgaben darin`}</span>` : ""}<button class="sk-ganz" data-ansehen>${I_DOK}Ganze Mail</button></div>
      <div class="sk-pearl"><span class="sk-perle" aria-hidden="true"></span><div><b>Pearl würde ${aus ? "aussortieren" : "behalten"}</b><span>${esc(k.vorschlag.grund)}</span></div></div>
    </article>`;
  };

  const banner = (g) => {
    const b = el.querySelector(".sk-banner");
    if (!b) return;
    clearTimeout(bannerZeit);
    const neu = g.find((x) => x.art === "neu") ?? g[0];
    b.innerHTML = `<span class="grow"><b>${neu.art === "neu" ? "Gemerkt" : "Vergessen"}</b> ${esc(neu.text)}</span>${neu.art === "neu" ? `${abmeldenLink(esc, neu.abmelden)}<button class="sk-nicht" data-nicht="${esc(neu.schluessel)}">Nicht merken</button>` : ""}`;
    b.classList.add("da");
    const nb = b.querySelector("[data-nicht]");
    if (nb) nb.onclick = async () => {
      haptic();
      try { await api(`/api/absender-regeln?schluessel=${encodeURIComponent(nb.dataset.nicht)}`, { method: "DELETE" }); } catch {}
      gelerntHier.delete(nb.dataset.nicht);
      b.innerHTML = `<span class="grow">Okay, das merke ich mir nicht.</span>`;
      bannerZeit = setTimeout(() => b.classList.remove("da"), 2200);
    };
    bannerZeit = setTimeout(() => b.classList.remove("da"), 6500);
  };

  const ende = () => {
    chime?.("fertig"); haptic("stark");
    const gl = [...gelerntHier.entries()];
    el.querySelector(".sk-buehne").innerHTML = `<div class="sk-ende">
        <div class="sk-ende-haken" aria-hidden="true">${I_BEHALTEN}</div>
        <h2>Alles gesehen.</h2>
        <p class="muted">${zaehler.behalten + zaehler.aussortiert ? `${zaehler.behalten} behalten, ${zaehler.aussortiert} aussortiert. Aussortiertes liegt weiter im Eingang unter „Aussortiert“.` : "Keine neuen Mails. Ich sag Bescheid, wenn wieder etwas kommt."}</p>
        ${gl.length ? `<div class="sk-gelernt"><span class="sk-label">Das merke ich mir</span>${gl.map(([s, g]) => `<div class="sk-regel"><span class="grow">${esc(g.text)}${g.abmelden ? `<span class="sk-regel-zusatz">Du sortierst das immer aus. Abmelden geht über den Link des Absenders, du entscheidest.</span>` : ""}</span>
            <span class="sk-regel-knoepfe">${abmeldenLink(esc, g.abmelden, "sk-abmelden voll")}<button data-vergiss="${esc(s)}">Nicht merken</button></span></div>`).join("")}
          <p class="muted small">Alles, was ich mir merke, findest du in den Einstellungen unter „Wie Pearl deine Mails sortiert“.</p></div>` : ""}
      </div>`;
    el.querySelector(".sk-aktionen").innerHTML = `<button class="primary sk-fertig" data-x>Fertig</button>${zaehler.aussortiert ? `<button class="sk-leise" data-ausansehen>Aussortiertes ansehen</button>` : ""}`;
    el.querySelector(".sk-zahl").textContent = "";
    el.querySelector(".sk-hilfe").hidden = true;
    el.querySelector(".sk-balken span").style.width = "100%";
    el.querySelector(".sk-aktionen [data-x]").onclick = schliessen;
    const aa = el.querySelector("[data-ausansehen]");
    if (aa) aa.onclick = () => { danach = () => ctx.go("eingang/aus"); schliessen(); };
    el.querySelectorAll("[data-vergiss]").forEach((b) => b.onclick = async () => {
      haptic();
      try { await api(`/api/absender-regeln?schluessel=${encodeURIComponent(b.dataset.vergiss)}`, { method: "DELETE" }); } catch {}
      gelerntHier.delete(b.dataset.vergiss);
      b.closest(".sk-regel").innerHTML = `<span class="grow muted">Vergessen.</span>`;
    });
  };

  const zeichne = () => {
    const k = karten[i];
    const zurueck = el.querySelector("[data-zurueck]");
    if (zurueck) zurueck.disabled = !verlauf.length;
    const gesehen = gesamt - (karten.length - i);
    el.querySelector(".sk-balken span").style.width = `${gesamt ? Math.round((Math.max(0, gesehen) / gesamt) * 100) : 100}%`;
    if (!k) return ende();
    el.querySelector(".sk-zahl").textContent = `${Math.max(1, gesehen + 1)} von ${gesamt}`;
    const buehne = el.querySelector(".sk-buehne");
    buehne.innerHTML = karten.slice(i, i + 3).map((x, t) => karteHtml(x, t)).reverse().join("");
    const aus = k.vorschlag.wohin === "aussortiert";
    el.querySelector(".sk-aktionen").innerHTML = `
      <button class="sk-knopf aus ${aus ? "vorschlag" : ""}" data-wohin="aussortiert">${I_AUS}<span>Aussortieren</span></button>
      <button class="sk-knopf behalten ${aus ? "" : "vorschlag"}" data-wohin="behalten">${I_BEHALTEN}<span>Behalten</span></button>`;
    el.querySelectorAll("[data-wohin]").forEach((b) => b.onclick = () => entscheide(b.dataset.wohin));
    const ans = buehne.querySelector('.sk[data-tiefe="0"] [data-ansehen]');
    if (ans) ans.onclick = () => { haptic(); window.open(`/api/documents/${k.id}/file`, "_blank"); };
    ziehen(buehne.querySelector('.sk[data-tiefe="0"]'));
  };

  const entscheide = async (wohin, schonWeg = false) => {
    const k = karten[i];
    if (!k || besetzt) return;
    besetzt = true;
    haptic();
    const oben = el.querySelector('.sk[data-tiefe="0"]');
    if (oben && !schonWeg && !calm()) {
      oben.classList.add("fliegt");
      oben.style.transform = `translateX(${wohin === "behalten" ? 125 : -125}%) rotate(${wohin === "behalten" ? 5 : -5}deg)`;
      oben.style.opacity = "0";
      await new Promise((r) => setTimeout(r, 240));
    }
    zaehler[wohin] += k.anzahl ?? 1;
    verlauf.push({ karte: k, wohin });
    i++;
    besetzt = false;
    zeichne();
    try {
      const r = await api(`/api/durchsehen/${k.id}`, { method: "POST", body: { wohin, vorschlag: k.vorschlag.wohin, ids: k.ids ?? [k.id] } });
      for (const g of r.gelernt ?? []) { if (g.art === "neu") gelerntHier.set(g.schluessel, g); else gelerntHier.delete(g.schluessel); }
      // Pearl lernt sofort: übrige Karten desselben Absenders bekommen den neuen Vorschlag
      let anders = false;
      for (const x of karten.slice(i)) { const v = r.vorschlaege?.[x.id]; if (v && (v.wohin !== x.vorschlag.wohin || v.grund !== x.vorschlag.grund)) { x.vorschlag = v; anders = true; } }
      if (anders && karten[i] && r.vorschlaege?.[karten[i].id] && !el.querySelector(".sk.zieht, .sk.fliegt")) zeichne();
      if (r.gelernt?.length && karten[i]) banner(r.gelernt);
      // Stapel nachladen, wenn noch mehr da ist
      if (i >= karten.length && r.offen > 0) {
        const s = await api("/api/durchsehen");
        const schon = new Set(karten.map((x) => x.id));
        karten = karten.concat(s.karten.filter((x) => !schon.has(x.id)));
        zeichne();
      }
    } catch (err) {
      alert(err.message);
      verlauf.pop(); zaehler[wohin] -= k.anzahl ?? 1; i--; zeichne();
    }
  };

  const rueckgaengig = async () => {
    const letzte = verlauf.pop();
    if (!letzte || besetzt) return;
    haptic();
    zaehler[letzte.wohin] -= letzte.karte.anzahl ?? 1;
    // Entscheidungen laufen der Reihe nach, die letzte Karte liegt also direkt vor der aktuellen
    i = karten.indexOf(letzte.karte);
    el.querySelector(".sk-aktionen").innerHTML = "";
    zeichne();
    try {
      const r = await api(`/api/durchsehen/${letzte.karte.id}/zurueck`, { method: "POST", body: { ids: letzte.karte.ids ?? [letzte.karte.id] } });
      for (const g of r.gelernt ?? []) if (g.art === "vergessen") gelerntHier.delete(g.schluessel);
    } catch {}
  };

  /** Ziehen mit dem Finger oder der Maus. Ab einem Drittel der Breite gilt es. */
  function ziehen(karte) {
    if (!karte) return;
    let x0 = 0, y0 = 0, dx = 0, an = false, id = null, gesummt = false;
    const ruhig = calm();
    karte.addEventListener("pointerdown", (e) => { if (e.target.closest("button, a")) return; x0 = e.clientX; y0 = e.clientY; dx = 0; an = false; gesummt = false; id = e.pointerId; });
    karte.addEventListener("pointermove", (e) => {
      if (id !== e.pointerId) return;
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (!an) { if (Math.abs(my) > 14 && Math.abs(my) > Math.abs(mx)) { id = null; return; } if (Math.abs(mx) > 8) { an = true; karte.setPointerCapture(e.pointerId); karte.classList.add("zieht"); } else return; }
      dx = mx;
      const anteil = Math.min(1, Math.abs(dx) / (karte.offsetWidth * 0.33));
      if (anteil >= 1 && !gesummt) { haptic(); gesummt = true; } else if (anteil < 1) gesummt = false;
      karte.style.transform = ruhig ? `translateX(${dx}px)` : `translateX(${dx}px) rotate(${Math.max(-5, Math.min(5, dx / 28))}deg)`;
      karte.style.setProperty("--behalten", dx > 0 ? anteil : 0);
      karte.style.setProperty("--aus", dx < 0 ? anteil : 0);
    });
    const loslassen = () => {
      if (id === null) return; id = null;
      if (!an) return;
      karte.classList.remove("zieht");
      if (Math.abs(dx) > karte.offsetWidth * 0.33) {
        const wohin = dx > 0 ? "behalten" : "aussortiert";
        if (!ruhig) { karte.classList.add("fliegt"); karte.style.transform = `translateX(${dx > 0 ? 125 : -125}%) rotate(${dx > 0 ? 5 : -5}deg)`; karte.style.opacity = "0"; setTimeout(() => entscheide(wohin, true), 220); }
        else entscheide(wohin, true);
      } else {
        karte.style.transform = ""; karte.style.setProperty("--behalten", 0); karte.style.setProperty("--aus", 0);
      }
    };
    karte.addEventListener("pointerup", loslassen); karte.addEventListener("pointercancel", loslassen);
  }

  function tasten(e) {
    if (e.key === "Escape") return schliessen();
    if (e.key === "ArrowRight") { e.preventDefault(); entscheide("behalten"); }
    if (e.key === "ArrowLeft") { e.preventDefault(); entscheide("aussortiert"); }
    if ((e.key === "z" && (e.metaKey || e.ctrlKey)) || e.key === "Backspace") { e.preventDefault(); rueckgaengig(); }
  }
  document.addEventListener("keydown", tasten);

  el.innerHTML = `<div class="sk-top">
      <button class="sk-leise" data-x>Fertig</button>
      <div class="sk-titel"><b>Mails durchsehen</b><span class="sk-zahl"></span></div>
      <button class="sk-leise sk-rund" data-zurueck aria-label="Rückgängig" disabled>${I_ZURUECK}</button></div>
    <div class="sk-balken" aria-hidden="true"><span></span></div>
    <div class="sk-buehne"></div>
    <div class="sk-fuss"><p class="sk-hilfe">Nach rechts behalten, nach links aussortieren. Gelöscht wird nichts.</p><div class="sk-banner" role="status"></div></div>
    <div class="sk-aktionen"></div>`;
  el.querySelector("[data-x]").onclick = schliessen;
  el.querySelector("[data-zurueck]").onclick = rueckgaengig;
  zeichne();
}

/** In den Einstellungen: was Pearl über Absender weiß. Von dir gesetzt oder aus dem Wischen gelernt, alles löschbar. */
export async function absenderRegelnKarte(ctx, host) {
  if (!host) return;
  const { api, esc, haptic } = ctx;
  const regeln = await api("/api/absender-regeln");
  if (!regeln.length) { host.innerHTML = ""; return; }
  const herkunft = (r) => r.quelle === "wischen" ? `aus deinem Durchsehen, ${r.belege}-mal gleich entschieden` : "von dir festgelegt";
  host.innerHTML = `<h2 class="plain">Wie Pearl deine Mails sortiert</h2>
    <section class="card list absenderregeln">
      ${regeln.map((r) => `<div class="item gzeile"><div class="grow"><span class="gtext">${esc(r.text)}</span><span class="muted small">${esc(herkunft(r))}</span></div>
        ${r.abmelden && /^https:\/\//.test(r.abmelden) ? `<button class="small" data-abmelden="${esc(r.abmelden)}">Abmelden</button>` : ""}<button class="small" data-vergiss="${esc(r.schluessel)}">Vergessen</button></div>`).join("")}
      <p class="muted small">Vergisst Pearl ein Muster, fängt sie bei diesem Absender neu an zu lernen.</p>
    </section>`;
  host.querySelectorAll("[data-abmelden]").forEach((b) => b.onclick = () => { haptic(); window.open(b.dataset.abmelden, "_blank", "noopener,noreferrer"); });
  host.querySelectorAll("[data-vergiss]").forEach((b) => b.onclick = async () => {
    haptic(); b.disabled = true;
    try { await api(`/api/absender-regeln?schluessel=${encodeURIComponent(b.dataset.vergiss)}`, { method: "DELETE" }); absenderRegelnKarte(ctx, host); }
    catch (err) { alert(err.message); b.disabled = false; }
  });
}
