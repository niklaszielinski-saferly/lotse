// Deine Pearl: das Profil als Fingerabdruck aus dem Netz, und das Verbinden zweier Pearls.
// Kein Feed, keine Likes. Verbunden heißt: gemeinsam etwas erledigen (Vorhaben, Termin finden).
// Bekommt die Helfer der App über ctx: { $app, api, esc, haptic, go }.
import { szene, zeichne, FORMEN } from "/pearlkarte.js";
import { bereichHue } from "/farben.js";
import { kugel, kugelQuellen, eintauchen, hinueber } from "/kugel.js";
import { LOOKS, aktuellerLook } from "/looks.js";

/** Wie die Karte in jedem Look aussieht. Die Karte hat ihr eigenes Licht, unabhängig von hell oder dunkel am Gerät. */
export const KARTEN_LOOKS = {
  still: { name: "Still", bg: "#F6F6F4", ink: "#1E1F22", kraft: 0.35, dunkel: false, ruhig: true },
  papier: { name: "Papier", bg: "#F4EFE6", ink: "#2B2620", kraft: 0.6, dunkel: false, ruhig: true },
  unnoise: { name: "Unnoise", bg: "linear-gradient(180deg,#151720,#0A0B10)", ink: "#F1F2F6", kraft: 0.85, dunkel: true },
  kontrast: { name: "Kontrast", bg: "#000000", ink: "#FFFFFF", kraft: 1.15, dunkel: true },
  aurora: { name: "Aurora", bg: "radial-gradient(90% 60% at 15% 0%, oklch(.36 .07 200 / .7), transparent 70%), radial-gradient(80% 60% at 100% 100%, oklch(.34 .08 320 / .6), transparent 70%), #080913", ink: "#F3F4FA", kraft: 1.35, dunkel: true },
  magazin: { name: "Magazin", bg: "#F7F5F0", ink: "#111111", kraft: 1.1, dunkel: false, serif: true },
};
const svg = (d, w = 24) => `<svg viewBox="0 0 ${w} 24" aria-hidden="true">${d}</svg>`;
const SCHLOSS = svg('<rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>');
const WEITER = `<svg class="weiter" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>`;

/** Farbton eines Bereichs; Unbekanntes bekommt einen festen Ton aus dem Namen, damit die Karte nicht grau wird. */
function hue(b) {
  const h = bereichHue(b.name, b.grundart);
  if (h != null) return h;
  let x = 0; for (const ch of b.name || b.grundart || "") x = (x * 31 + ch.charCodeAt(0)) % 360;
  return x;
}
/** Karte aus Server-Daten: { titel, zeile, form, look, namen, bereiche: [{ name, grundart, n }] } */
const kartenSzene = (k) => {
  const L = KARTEN_LOOKS[k.look] ?? KARTEN_LOOKS.unnoise;
  return szene({ bereiche: k.bereiche.map((b) => ({ name: b.name, hue: hue(b), n: b.n })), form: k.form, dunkel: L.dunkel, kraft: L.kraft, ruhig: !!L.ruhig, name: k.titel });
};

let malNr = 0;
const zuMalen = new Map();
/** HTML einer Karte. Gezeichnet wird danach mit malen(). groesse in CSS-Pixeln. */
export function karteHtml(c, k, { groesse = 300, klein = false } = {}) {
  const L = KARTEN_LOOKS[k.look] ?? KARTEN_LOOKS.unnoise, id = `pk${++malNr}`;
  zuMalen.set(id, k);
  return `<div class="pkarte${klein ? " klein" : ""}${L.dunkel ? " dunkel" : ""}${L.serif ? " serif" : ""}" style="--pkw:${groesse}px;--pkbg:${L.bg};--pkink:${L.ink}">
    <div class="pkkopf"><b>${c.esc(k.titel)}</b><span>Pearl</span></div>
    <canvas data-pk="${id}" role="img" aria-label="Fingerabdruck von ${c.esc(k.titel)}: ${k.bereiche.length} Bereiche"></canvas>
    ${k.zeile && !klein ? `<p>${c.esc(k.zeile)}</p>` : ""}</div>`;
}
/** Zeichnet alle noch nicht gezeichneten Karten im Dokument. */
export function malen(root = document) {
  for (const cv of root.querySelectorAll("canvas[data-pk]")) {
    const k = zuMalen.get(cv.dataset.pk);
    if (!k) continue;
    zuMalen.delete(cv.dataset.pk);
    const w = cv.clientWidth || 260, dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr);
    const L = KARTEN_LOOKS[k.look] ?? KARTEN_LOOKS.unnoise;
    zeichne(cv.getContext("2d"), kartenSzene(k), w * dpr, { namen: k.namen && w >= 180 });
    cv.style.setProperty("--pkink", L.ink);
  }
}
/** Die eigene Karte, wie andere sie sehen (gleiche Regeln wie auf dem Server). */
export function meineKarte(d, e = d.einstellungen) {
  const aus = new Set(e.aus.map((s) => s.toLowerCase()));
  return { titel: d.titel, zeile: e.zeile, form: e.form, look: e.look, namen: e.namen,
    bereiche: d.bereiche.filter((b) => !b.privat && b.n > 0 && !aus.has(b.name.toLowerCase())).map((b) => ({ name: e.namen ? b.name : "", grundart: b.grundart, n: b.n })) };
}

/** Kleine Zeile in den Einstellungen. */
export async function pearlZeile(c, host) {
  if (!host) return;
  let d;
  try { d = await c.api("/api/karte"); } catch { host.remove(); return; }
  if (!document.body.contains(host)) return;
  const n = d.verbindungen.length;
  host.innerHTML = `<button class="card pkzeile" data-go="karte">${karteHtml(c, meineKarte(d), { groesse: 64, klein: true })}
    <span class="grow"><b>Deine Pearl</b><span class="muted small">${n ? `Dein Fingerabdruck · ${n} ${n === 1 ? "Verbindung" : "Verbindungen"}` : "Dein Fingerabdruck aus deinem Netz. Gestalten und mit anderen verbinden."}</span></span>${WEITER}</button>`;
  host.querySelector("button").onclick = () => { c.haptic(); c.go("karte"); };
  malen(host);
}

const kopf = (c, zurueck, label, rechts = "") => `<div class="top"><button class="back" id="pkback">‹ ${c.esc(label)}</button>${rechts}</div>`;
const zurueckDrahten = (c, ziel) => { document.getElementById("pkback").onclick = () => { c.haptic(); c.go(ziel); }; };
const punkt = (k) => { const b = [...k.bereiche].sort((x, y) => y.n - x.n)[0]; return b ? `oklch(.74 .1 ${hue(b)})` : "var(--quiet)"; };

/** Was die Startseite schon geladen hat: so steht „Deine Pearl“ sofort da, wenn die Kugel hinüberfliegt. */
let vorrat = null;

/** Deine echte Wolke: dein Netz, wenn es schon etwas hat; sonst die Farben deiner Bereiche und Verbindungen. */
const wolkeAus = (d, netz) => netz?.nodes?.some((n) => n.type === "bereich") ? netz : kugelQuellen(d, hue);

/** Die Pearl auf der Startseite: dreht sich, Antippen taucht hinein in „Deine Pearl“. */
export async function startPearl(c, knopf) {
  if (!knopf) return;
  const [d, netz] = await Promise.all([c.api("/api/karte").catch(() => ({ bereiche: [], verbindungen: [] })), c.api("/api/netz").catch(() => null)]);
  vorrat = { d, netz, am: Date.now() };
  if (!knopf.isConnected) return;
  const quellen = wolkeAus(d, netz), kopt = { kraft: LOOKS[aktuellerLook()]?.kraft ?? 0.85, hue };
  kugel(knopf.querySelector("canvas"), quellen, kopt);
  knopf.onclick = () => { c.haptic(); sessionStorage.setItem("pearl-eingetaucht", "1"); hinueber(knopf, quellen, () => c.go("karte"), "#pkkugel", kopt); };
}

/** Deine Pearl: Karte, Gestalten, Zeigen, Code eingeben, Verbindungen. */
export async function pearlSeite(c) {
  const frisch = vorrat && Date.now() - vorrat.am < 60000 && sessionStorage.getItem("pearl-eingetaucht") === "1";
  const [d, netz] = frisch ? [vorrat.d, vorrat.netz] : await Promise.all([c.api("/api/karte"), c.api("/api/netz").catch(() => null)]);
  vorrat = null;
  c.$app.innerHTML = `${kopf(c, "mehr", "Einstellungen")}<div class="pkseite">
    <h1>Deine Pearl</h1>
    <button class="pkkugel" id="pkkugel" aria-label="In deine Pearl eintauchen"><canvas></canvas></button>
    <div class="pkwer"><span><i style="background:var(--ink)"></i>Du</span>${d.verbindungen.map((v) => `<span><i style="background:${punkt(v.karte)}"></i>${c.esc(v.karte.titel)}</span>`).join("")}</div>
    <p class="muted pkintro mitte">Eine Cloud aus dir${d.verbindungen.length ? " und allen, mit denen du verbunden bist. Von anderen fließen nur Farben ein, nie Inhalte" : ""}. Tipp drauf, um hineinzutauchen.</p>
    <button class="card pkfreigabezeile" id="pkfreigabe"><span class="grow"><b>Freigegeben</b><span class="muted small">Was Verbundene in deiner Pearl sehen. Nichts ist von selbst sichtbar.</span></span>${WEITER}</button>
    <h2 class="plain">Deine Karte</h2>
    <p class="muted pkintro">Dein Fingerabdruck, gezeichnet aus deinem Netz. Keine Inhalte, nur wie dein Leben gerade verteilt ist.</p>
    <button class="pkbuehne" id="pkgestalten" aria-label="Karte gestalten">${karteHtml(c, meineKarte(d), { groesse: 300 })}</button>
    <div class="pkknoepfe"><button id="pkgestalten2">Gestalten</button><button class="primary" id="pkzeigen">Zeigen und verbinden</button></div>
    <form class="card pkcode" id="pkcodeform"><label for="pkcodein"><b>Code von jemand anderem</b><span class="muted small">Sechs Zeichen, zum Beispiel K7Q 4MD</span></label>
      <div class="row nowrap"><input id="pkcodein" autocomplete="off" autocapitalize="characters" maxlength="9" placeholder="Code" inputmode="text"><button class="primary">Weiter</button></div><div class="err" id="pkcodeerr"></div></form>
    <h2 class="plain">Verbunden</h2>
    ${d.verbindungen.length ? `<div class="card list pkleute">${d.verbindungen.map((v) => `<button class="item" data-pkv="${c.esc(v.id)}"><span class="pkpunkt" style="background:${punkt(v.karte)}" aria-hidden="true"></span>
      <span class="grow"><b>${c.esc(v.karte.titel)}</b><span class="muted small">${v.offen ? `${v.offen} ${v.offen === 1 ? "Terminvorschlag" : "Terminvorschläge"} offen` : `Verbunden seit ${new Date(v.seit).toLocaleDateString("de-DE", { day: "numeric", month: "long" })}`}</span></span>${WEITER}</button>`).join("")}</div>`
      : `<p class="muted pkleer">Noch niemand. Zeig deine Karte, und wer sie mit Pearl öffnet, kann sich mit dir verbinden.</p>`}
    <p class="muted small pkfuss">Was Pearl als privat gemerkt hat, kommt nie auf die Karte. Verbinden heißt hier nur: gemeinsam etwas erledigen.</p></div>`;
  zurueckDrahten(c, "mehr");
  malen(c.$app);
  // Die Kugel: deine echte Wolke aus dem Netz. Kommt man von der Startseite, landet die fliegende Kugel genau hier.
  const quellen = wolkeAus(d, netz), kopt = { kraft: LOOKS[aktuellerLook()]?.kraft ?? 0.85, hue };
  const kk = document.getElementById("pkkugel");
  const ankunft = sessionStorage.getItem("pearl-eingetaucht") === "1";
  sessionStorage.removeItem("pearl-eingetaucht");
  if (ankunft && document.querySelector(".eintauchen")) kk.classList.add("pkwartet");
  kugel(kk.querySelector("canvas"), quellen, { ...kopt, intro: !ankunft });
  kk.onclick = () => { c.haptic(); eintauchen(kk, quellen, () => c.go("du"), kopt); };
  document.getElementById("pkfreigabe").onclick = () => { c.haptic(); c.go("karte/freigabe"); };
  for (const id of ["pkgestalten", "pkgestalten2"]) document.getElementById(id).onclick = () => { c.haptic(); c.go("karte/gestalten"); };
  document.getElementById("pkzeigen").onclick = () => { c.haptic(); c.go("karte/zeigen"); };
  for (const b of c.$app.querySelectorAll("[data-pkv]")) b.onclick = () => { c.haptic(); c.go(`karte/p/${b.dataset.pkv}`); };
  document.getElementById("pkcodeform").onsubmit = (e) => {
    e.preventDefault();
    const code = document.getElementById("pkcodein").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 6) { document.getElementById("pkcodeerr").textContent = "Der Code hat sechs Zeichen."; return; }
    c.haptic(); c.go(`pk/${code}`);
  };
}

/** Gestalten: Form, Look, welche Bereiche, Namen, eine Zeile. Speichert von selbst. */
export async function pearlGestalten(c) {
  const d = await c.api("/api/karte");
  const e = { ...d.einstellungen, aus: [...d.einstellungen.aus] };
  c.$app.innerHTML = `${kopf(c, "karte", "Deine Pearl", `<span class="needs" id="pkgespeichert"></span>`)}<div class="pkseite pkgestalten">
    <div class="pkvorschau" id="pkvorschau"></div>
    <h2 class="plain">Form</h2>
    <div class="seg pkseg" role="radiogroup" aria-label="Form">${FORMEN.map(([id, name]) => `<button role="radio" data-form="${id}">${name}</button>`).join("")}</div>
    <h2 class="plain">Look</h2>
    <div class="pklooks" role="radiogroup" aria-label="Look">${Object.entries(KARTEN_LOOKS).map(([id, L]) => `<button role="radio" data-look="${id}"><span class="pklookmuster" style="--pkbg:${L.bg};--pkink:${L.ink}"><i></i><i></i><i></i></span>${L.name}</button>`).join("")}</div>
    <h2 class="plain">Was auf der Karte zu sehen ist</h2>
    <div class="card list pkbereiche">${d.bereiche.length ? d.bereiche.map((b) => `<label class="item"><span class="pkpunkt" style="background:oklch(.74 .1 ${hue(b)})" aria-hidden="true"></span>
      <span class="grow"><b>${c.esc(b.name)}</b><span class="muted small">${b.privat ? "Privat, bleibt immer draußen" : b.n ? `${b.n} ${b.n === 1 ? "Eintrag" : "Einträge"}` : "Noch leer, erscheint, sobald etwas darin ist"}</span></span>
      ${b.privat ? `<span class="pkschloss" title="Privat">${SCHLOSS}</span>` : `<input type="checkbox" role="switch" class="pkschalter" data-bereich="${c.esc(b.name)}">`}</label>`).join("") : `<div class="item"><span class="muted">Noch keine Bereiche. Erzähl Pearl von dir, dann wächst dein Fingerabdruck.</span></div>`}
      <label class="item"><span class="grow"><b>Namen der Bereiche zeigen</b><span class="muted small">Aus: nur Form und Farbe</span></span><input type="checkbox" role="switch" class="pkschalter" id="pknamen"></label></div>
    <h2 class="plain">Eine Zeile über dich</h2>
    <div class="card"><label class="pkzeilefeld"><span class="sr-only">Eine Zeile über dich</span><input id="pkzeile" maxlength="70" placeholder="Optional, zum Beispiel woran du gerade arbeitest"></label></div>
    <p class="muted small pkfuss">Die Größe eines Bereichs zeigt nur, wie viel darin los ist. Wer verbunden ist, sieht die Karte so, wie du sie hier gestaltest.</p></div>`;
  zurueckDrahten(c, "karte");
  const vorschau = document.getElementById("pkvorschau");
  const zeigen = () => {
    vorschau.innerHTML = karteHtml(c, meineKarte(d, e), { groesse: 260 }); malen(vorschau);
    for (const b of c.$app.querySelectorAll("[data-form]")) { b.classList.toggle("on", b.dataset.form === e.form); b.setAttribute("aria-checked", b.dataset.form === e.form); }
    for (const b of c.$app.querySelectorAll("[data-look]")) { b.classList.toggle("on", b.dataset.look === e.look); b.setAttribute("aria-checked", b.dataset.look === e.look); }
  };
  let timer = null;
  const speichern = () => {
    zeigen(); clearTimeout(timer);
    timer = setTimeout(async () => {
      try { await c.api("/api/karte", { method: "PUT", body: e }); const s = document.getElementById("pkgespeichert"); if (s) s.textContent = "Gespeichert"; }
      catch (err) { const s = document.getElementById("pkgespeichert"); if (s) s.textContent = err.message; }
    }, 500);
  };
  for (const b of c.$app.querySelectorAll("[data-form]")) b.onclick = () => { c.haptic(); e.form = b.dataset.form; speichern(); };
  for (const b of c.$app.querySelectorAll("[data-look]")) b.onclick = () => { c.haptic(); e.look = b.dataset.look; speichern(); };
  for (const s of c.$app.querySelectorAll("[data-bereich]")) {
    s.checked = !e.aus.includes(s.dataset.bereich);
    s.onchange = () => { c.haptic(); e.aus = s.checked ? e.aus.filter((x) => x !== s.dataset.bereich) : [...e.aus, s.dataset.bereich]; speichern(); };
  }
  const nm = document.getElementById("pknamen"); nm.checked = e.namen; nm.onchange = () => { c.haptic(); e.namen = nm.checked; speichern(); };
  const zl = document.getElementById("pkzeile"); zl.value = e.zeile; zl.oninput = () => { e.zeile = zl.value.replace(/\s+/g, " ").slice(0, 70); speichern(); };
  zeigen();
}

/** Zeigen: Karte groß, darunter der Code und ein Link zum Teilen. */
export async function pearlZeigen(c) {
  const [d, code] = await Promise.all([c.api("/api/karte"), c.api("/api/karte/code", { method: "POST" })]);
  c.$app.innerHTML = `${kopf(c, "karte", "Deine Pearl")}<div class="pkseite pkzeigen">
    <div class="pkbuehne">${karteHtml(c, meineKarte(d), { groesse: 320 })}</div>
    <div class="pkcodeanzeige"><span class="muted small">Pearl-Code</span><b>${c.esc(code.code)}</b><span class="muted small" id="pkbis"></span></div>
    <p class="muted pkintro mitte">Wer den Code in Pearl eingibt oder deinen Link öffnet, sieht deine Karte und kann sich mit dir verbinden.</p>
    <div class="pkknoepfe"><button id="pkneu">Neuer Code</button><button class="primary" id="pkteilen">${navigator.share ? "Link teilen" : "Link kopieren"}</button></div></div>`;
  zurueckDrahten(c, "karte");
  malen(c.$app);
  const bis = new Date(code.bis).getTime(), bisEl = document.getElementById("pkbis");
  const tick = () => {
    if (!document.body.contains(bisEl)) return clearInterval(t);
    const m = Math.max(0, Math.ceil((bis - Date.now()) / 60000));
    bisEl.textContent = m ? `gilt noch ${m} ${m === 1 ? "Minute" : "Minuten"}` : "abgelaufen";
  };
  const t = setInterval(tick, 15000); tick();
  document.getElementById("pkneu").onclick = () => { c.haptic(); pearlZeigen(c); };
  document.getElementById("pkteilen").onclick = async (ev) => {
    c.haptic();
    if (navigator.share) { try { await navigator.share({ title: "Meine Pearl", text: "Verbinde dich mit meiner Pearl:", url: code.link }); } catch {} return; }
    try { await navigator.clipboard.writeText(code.link); ev.currentTarget.textContent = "Kopiert"; } catch { ev.currentTarget.textContent = code.link; }
  };
}

/** Code oder Link geöffnet: wessen Karte ist das, verbinden? */
export async function pearlCode(c, code) {
  let r;
  try { r = await c.api(`/api/karte/code/${encodeURIComponent(code)}`); }
  catch (err) {
    c.$app.innerHTML = `${kopf(c, "karte", "Deine Pearl")}<div class="pkseite"><h1>Code nicht gefunden</h1><p class="muted">${c.esc(err.message)}</p></div>`;
    zurueckDrahten(c, "karte"); return;
  }
  if (r.selbst) return c.go("karte/zeigen");
  if (r.verbunden) return c.go(`karte/p/${r.verbunden}`);
  const k = r.karte;
  c.$app.innerHTML = `${kopf(c, "karte", "Deine Pearl")}<div class="pkseite">
    <h1>Mit ${c.esc(k.titel)} verbinden?</h1>
    <div class="pkbuehne">${karteHtml(c, k, { groesse: 260 })}</div>
    <h2 class="plain">Was ihr dann könnt</h2>
    <div class="card list"><div class="item"><span class="grow"><b>Vorhaben teilen</b><span class="muted small">Gemeinsame Schritte und Kosten, jeder hakt ab, was er erledigt.</span></span></div>
      <div class="item"><span class="grow"><b>Termin finden</b><span class="muted small">Pearl schaut bei euch beiden nach. Ihr seht nur frei oder belegt.</span></span></div></div>
    <h2 class="plain">Was ${c.esc(k.titel)} sieht</h2>
    <div class="card list"><div class="item"><span class="grow"><b>Deine Karte, so wie du sie gestaltet hast</b><span class="muted small">Sonst nichts, bis ihr etwas gemeinsam anlegt. Lösen geht jederzeit.</span></span></div></div>
    <div class="pkknoepfe"><button id="pknein">Nicht jetzt</button><button class="primary" id="pkja">Verbinden</button></div><div class="err" id="pkerr"></div></div>`;
  zurueckDrahten(c, "karte");
  malen(c.$app);
  document.getElementById("pknein").onclick = () => { c.haptic(); c.go("karte"); };
  document.getElementById("pkja").onclick = async () => {
    c.haptic();
    try { const v = await c.api("/api/karte/verbinden", { method: "POST", body: { code } }); c.go(`karte/p/${v.id}`); }
    catch (err) { document.getElementById("pkerr").textContent = err.message; }
  };
}

const wannText = (f) => {
  const b = new Date(f.beginn), e = new Date(f.ende), o = { timeZone: "Europe/Berlin" };
  const tag = b.toLocaleDateString("de-DE", { ...o, weekday: "short", day: "numeric", month: "numeric" });
  const h = (d) => d.toLocaleTimeString("de-DE", { ...o, hour: "2-digit", minute: "2-digit" }).replace(/:00$/, "");
  return `${tag}, ${h(b)} bis ${h(e)} Uhr`;
};

/** Eine Verbindung: beide Karten, zusammen etwas tun, Freigaben, lösen. */
export async function pearlVerbindung(c, id) {
  const [d, ich] = await Promise.all([c.api(`/api/karte/p/${id}`), c.api("/api/karte")]);
  const k = d.karte, name = c.esc(k.titel);
  const frei = d.ichKalender && d.sieKalender ? await c.api(`/api/karte/p/${id}/frei`).catch(() => ({ fenster: [] })) : { fenster: [] };
  const offenVonIhr = d.vorschlaege.filter((x) => !x.vonMir && x.status === "offen");
  const meine = d.vorschlaege.filter((x) => x.vonMir || x.status !== "offen");
  c.$app.innerHTML = `${kopf(c, "karte", "Deine Pearl")}<div class="pkseite">
    <h1>Du und ${name}</h1>
    <div class="pkpaar"><div class="pklinks">${karteHtml(c, { ...meineKarte(ich), namen: false, zeile: "" }, { groesse: 150 })}</div><div class="pkrechts">${karteHtml(c, { ...k, namen: false, zeile: "" }, { groesse: 150 })}</div></div>
    <div id="pkfrei"></div>
    ${offenVonIhr.length ? `<h2 class="plain">${name} schlägt vor</h2><div class="card list">${offenVonIhr.map((x) => `<div class="item pkvs"><span class="grow"><b>${c.esc(x.titel)}</b><span class="muted small">${c.esc(wannText(x))}</span></span>
      <span class="row nowrap"><button class="small" data-absagen="${c.esc(x.id)}">Passt nicht</button><button class="small primary" data-zusagen="${c.esc(x.id)}">Zusagen</button></span></div>`).join("")}</div>` : ""}
    <h2 class="plain">Zusammen</h2>
    <div class="card list">
      ${d.gemeinsam.map((g) => `<button class="item" data-vh="${c.esc(g.id)}"><span class="grow"><b>${c.esc(g.titel)}</b><span class="muted small">Gemeinsames Vorhaben${g.start ? ` · ab ${new Date(g.start).toLocaleDateString("de-DE", { day: "numeric", month: "long" })}` : ""}</span></span>${WEITER}</button>`).join("")}
      <form class="item pkneuvh" id="pkneuvh"><select id="pkvhtyp" aria-label="Art"><option value="sonstiges">Vorhaben</option><option value="umzug">Umzug</option><option value="urlaub">Urlaub</option></select>
        <input id="pkvhtitel" maxlength="120" placeholder="Neues gemeinsames Vorhaben" aria-label="Titel"><button class="small primary">Anlegen</button></form>
    </div>
    <h2 class="plain">Termin finden</h2>
    <div class="card">${!d.ichKalender ? `<p class="muted">Schalte unten „Frei oder belegt“ ein. Sobald ${name} es auch tut, zeigt Pearl hier Zeiten, in denen ihr beide frei seid.</p>` : !d.sieKalender ? `<p class="muted">${name} hat „Frei oder belegt“ gerade nicht freigegeben.</p>`
      : frei.fenster.length ? `<p class="muted small">In den nächsten Tagen habt ihr beide Zeit. Was ihr sonst vorhabt, sieht niemand.</p><div class="pkfenster">${frei.fenster.map((f) => `<button class="chip" data-beginn="${c.esc(f.beginn)}" data-ende="${c.esc(f.ende)}">${c.esc(wannText(f))}</button>`).join("")}</div>`
      : `<p class="muted">In den nächsten sieben Tagen findet Pearl kein gemeinsames freies Fenster.</p>`}
      ${meine.length ? `<div class="list pkvorschlaege">${meine.map((x) => `<div class="item"><span class="grow"><b>${c.esc(x.titel)}</b><span class="muted small">${c.esc(wannText(x))}</span></span><span class="muted small">${x.status === "zugesagt" ? "Steht im Kalender" : x.status === "abgelehnt" ? "Passt nicht" : `Wartet auf ${name}`}</span></div>`).join("")}</div>` : ""}
      <div class="err" id="pkterr"></div></div>
    <h2 class="plain">Freigaben</h2>
    <div class="card list"><div class="item"><span class="grow"><b>Karte</b><span class="muted small">${name} sieht deine Karte, so wie du sie gestaltest</span></span></div>
      <label class="item"><span class="grow"><b>Frei oder belegt</b><span class="muted small">Für „Termin finden“. Nie, was du vorhast.</span></span><input type="checkbox" role="switch" class="pkschalter" id="pkkal" ${d.ichKalender ? "checked" : ""}></label></div>
    <button class="pkloesen" id="pkloesen">Verbindung lösen</button></div>`;
  zurueckDrahten(c, "karte");
  malen(c.$app);
  freigegebenZeigen(c, id, document.getElementById("pkfrei"));
  const fehler = (m) => { document.getElementById("pkterr").textContent = m; };
  for (const b of c.$app.querySelectorAll("[data-vh]")) b.onclick = () => { c.haptic(); c.go(`vorhaben/${b.dataset.vh}`); };
  document.getElementById("pkneuvh").onsubmit = async (e) => {
    e.preventDefault(); c.haptic();
    try { const v = await c.api(`/api/karte/p/${id}/vorhaben`, { method: "POST", body: { typ: document.getElementById("pkvhtyp").value, titel: document.getElementById("pkvhtitel").value } }); c.go(`vorhaben/${v.id}`); }
    catch (err) { fehler(err.message); }
  };
  for (const b of c.$app.querySelectorAll("[data-beginn]")) b.onclick = async () => {
    c.haptic();
    try { await c.api(`/api/karte/p/${id}/vorschlag`, { method: "POST", body: { beginn: b.dataset.beginn, ende: b.dataset.ende, titel: "Treffen" } }); pearlVerbindung(c, id); }
    catch (err) { fehler(err.message); }
  };
  for (const [attr, ja] of [["zusagen", true], ["absagen", false]]) for (const b of c.$app.querySelectorAll(`[data-${attr}]`)) b.onclick = async () => {
    c.haptic();
    try { await c.api(`/api/karte/vorschlag/${b.dataset[attr]}`, { method: "POST", body: { zusagen: ja } }); pearlVerbindung(c, id); }
    catch (err) { fehler(err.message); }
  };
  document.getElementById("pkkal").onchange = async (e) => {
    c.haptic();
    try { await c.api(`/api/karte/p/${id}`, { method: "PATCH", body: { kalender: e.target.checked } }); pearlVerbindung(c, id); }
    catch (err) { e.target.checked = !e.target.checked; fehler(err.message); }
  };
  // Lösen ohne Dialog: erst fragen, beim zweiten Tippen lösen
  const loesen = document.getElementById("pkloesen");
  loesen.onclick = async () => {
    c.haptic();
    if (!loesen.dataset.sicher) { loesen.dataset.sicher = "1"; loesen.textContent = `Wirklich lösen? ${k.titel} sieht deine Karte dann nicht mehr.`; return; }
    try { await c.api(`/api/karte/p/${id}`, { method: "DELETE" }); c.go("karte"); } catch (err) { fehler(err.message); }
  };
}

// ---------- Freigegeben: was Verbundene sehen dürfen ----------
const ICON = {
  zeit: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  arbeit: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
  wuensche: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M12 9v11M4 13h16M12 9c-1-3-5-4-5-1.5S12 9 12 9zm0 0c1-3 5-4 5-1.5S12 9 12 9z"/>',
  empfehlungen: '<path d="M5 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H5zM19 5h-6a2 2 0 0 0-2 2"/><path d="M19 5v12h-6"/>',
  gut: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8h.01"/>',
  frag: '<path d="M5 6h14v9H9l-4 3z"/>',
};
const FARBE = { zeit: 150, arbeit: 250, wuensche: 20, empfehlungen: 300, gut: 200, frag: 270 };
const ikon = (k) => `<span class="pkic" style="background:oklch(.62 .1 ${FARBE[k]})" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON[k]}</svg></span>`;
const TAG = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("de-DE", { weekday: "short" }).replace(".", "");

/** Deine Freigaben: jeder Teil einzeln, alles aus, bis du es einschaltest. Speichert von selbst. */
export async function pearlFreigabe(c) {
  const d = await c.api("/api/freigabe");
  let f = d.freigabe, wuensche = d.wuensche;
  const speichern = async (teil) => { try { f = (await c.api("/api/freigabe", { method: "PUT", body: teil })).freigabe; const g = document.getElementById("pkgespeichert"); if (g) g.textContent = "Gespeichert"; } catch (e) { document.getElementById("pkferr").textContent = e.message; } };
  const chips = (liste, art) => `<div class="pkchips">${liste.map((t, i) => `<span class="chip">${c.esc(t)}<button class="pkchipweg" data-weg="${art}" data-i="${i}" aria-label="Entfernen">×</button></span>`).join("")}</div>
    <form class="row nowrap pkneu" data-neu="${art}"><input maxlength="60" placeholder="${art === "gut" ? "z. B. isst vegetarisch" : "z. B. ein Buch, ein Ort, ein Podcast"}"><button class="small">Dazu</button></form>`;
  const zeichnen = () => {
    const teil = (k, titel, text, an, mehr = "") => `<div class="item pkfteil"><div class="row nowrap pkfkopf">${ikon(k)}<span class="grow"><b>${titel}</b><span class="muted small">${text}</span></span>
      <input type="checkbox" role="switch" class="pkschalter" data-an="${k}" ${an ? "checked" : ""} aria-label="${titel}"></div>${an && mehr ? `<div class="pkfmehr">${mehr}</div>` : ""}</div>`;
    c.$app.innerHTML = `${kopf(c, "karte", "Deine Pearl", `<span class="needs" id="pkgespeichert"></span>`)}<div class="pkseite">
      <h1>Freigegeben</h1>
      <p class="muted pkintro">Was Verbundene in deiner Pearl sehen. Nichts ist von selbst sichtbar, du gibst alles einzeln frei.</p>
      <div class="card list">
        ${teil("zeit", "Wann ich Zeit habe", "Nur frei oder belegt, nie was du vorhast", f.zeit)}
        ${teil("arbeit", "Woran ich gerade arbeite", f.arbeit.text ? c.esc(f.arbeit.text) : "Ein Ziel, das du bewusst zeigst", f.arbeit.an, `<input id="pkarbeit" maxlength="80" value="${c.esc(f.arbeit.text)}" placeholder="z. B. Abgabe der Diss im April">`)}
        ${teil("wuensche", "Wunschliste", wuensche.length ? `${wuensche.length} ${wuensche.length === 1 ? "Idee" : "Ideen"}. Wer etwas verschenkt, erfährst du nicht.` : "Geschenkideen für Verbundene", f.wuensche,
          `<div class="list pkwliste">${wuensche.map((w) => `<div class="item"><span class="grow">${c.esc(w.titel)}</span><button class="ghost small" data-wweg="${c.esc(w.id)}">Entfernen</button></div>`).join("")}</div>
           <form class="row nowrap pkneu" id="pkwneu"><input maxlength="80" placeholder="Was wünschst du dir?"><button class="small">Dazu</button></form>`)}
        ${teil("empfehlungen", "Empfehlungen", f.empfehlungen.liste.length ? `${f.empfehlungen.liste.length} Bücher, Orte oder Podcasts` : "Was du gut fandest", f.empfehlungen.an, chips(f.empfehlungen.liste, "empfehlungen"))}
        ${teil("gut", "Gut zu wissen", f.gut.liste.length ? c.esc(f.gut.liste.join(", ")) : "Kleinigkeiten, die anderen helfen", f.gut.an, chips(f.gut.liste, "gut"))}
        ${teil("frag", "Frag meine Pearl", "Antwortet Verbundenen nur aus dem, was hier freigegeben ist", f.frag)}
      </div>
      <h2 class="plain">Für wen</h2>
      <div class="card"><div class="seg pkseg" role="radiogroup" aria-label="Für wen"><button role="radio" data-fuer="alle" class="${f.fuer === "alle" ? "on" : ""}">Alle Verbundenen</button><button role="radio" data-fuer="einzeln" class="${f.fuer !== "alle" ? "on" : ""}">Einzeln wählen</button></div>
        ${f.fuer !== "alle" ? `<div class="list pkfuer">${d.verbindungen.length ? d.verbindungen.map((v) => `<label class="item"><span class="grow">${c.esc(v.name)}</span><input type="checkbox" role="switch" class="pkschalter" data-wer="${c.esc(v.id)}" ${f.fuer.includes(v.id) ? "checked" : ""}></label>`).join("") : `<p class="muted small">Noch niemand verbunden.</p>`}</div>` : ""}</div>
      <div class="err" id="pkferr"></div>
      <p class="muted small pkfuss">Was Pearl als privat gemerkt hat und alles zur Gesundheit bleibt immer draußen. Fotos gibt es nur in gemeinsamen Vorhaben, nie öffentlich.</p></div>`;
    zurueckDrahten(c, "karte");
    for (const el of c.$app.querySelectorAll("[data-an]")) el.onchange = async () => {
      c.haptic(); const k = el.dataset.an, an = el.checked;
      await speichern(["zeit", "wuensche", "frag"].includes(k) ? { [k]: an } : { [k]: { an } }); zeichnen();
    };
    const arbeit = document.getElementById("pkarbeit");
    if (arbeit) { let t; arbeit.oninput = () => { clearTimeout(t); t = setTimeout(() => speichern({ arbeit: { text: arbeit.value } }), 600); }; }
    for (const form of c.$app.querySelectorAll("[data-neu]")) form.onsubmit = async (e) => {
      e.preventDefault(); const v = form.querySelector("input").value.trim(); if (!v) return;
      const art = form.dataset.neu; c.haptic(); await speichern({ [art]: { liste: [...f[art].liste, v] } }); zeichnen();
      c.$app.querySelector(`[data-neu="${art}"] input`)?.focus();
    };
    for (const b of c.$app.querySelectorAll("[data-weg]")) b.onclick = async () => {
      const art = b.dataset.weg; c.haptic(); await speichern({ [art]: { liste: f[art].liste.filter((_, i) => i !== Number(b.dataset.i)) } }); zeichnen();
    };
    const wneu = document.getElementById("pkwneu");
    if (wneu) wneu.onsubmit = async (e) => {
      e.preventDefault(); const v = wneu.querySelector("input").value.trim(); if (!v) return;
      try { wuensche = [...wuensche, await c.api("/api/freigabe/wuensche", { method: "POST", body: { titel: v } })]; c.haptic(); zeichnen(); document.querySelector("#pkwneu input")?.focus(); }
      catch (err) { document.getElementById("pkferr").textContent = err.message; }
    };
    for (const b of c.$app.querySelectorAll("[data-wweg]")) b.onclick = async () => { await c.api(`/api/freigabe/wuensche/${b.dataset.wweg}`, { method: "DELETE" }); wuensche = wuensche.filter((w) => w.id !== b.dataset.wweg); c.haptic(); zeichnen(); };
    for (const b of c.$app.querySelectorAll("[data-fuer]")) b.onclick = async () => { c.haptic(); await speichern({ fuer: b.dataset.fuer === "alle" ? "alle" : (f.fuer === "alle" ? [] : f.fuer) }); zeichnen(); };
    for (const el of c.$app.querySelectorAll("[data-wer]")) el.onchange = async () => {
      const ids = new Set(f.fuer === "alle" ? [] : f.fuer); el.checked ? ids.add(el.dataset.wer) : ids.delete(el.dataset.wer);
      c.haptic(); await speichern({ fuer: [...ids] });
    };
  };
  zeichnen();
}

/** Was jemand mit dir teilt, auf der Seite eurer Verbindung. */
async function freigegebenZeigen(c, id, box) {
  let g;
  try { g = await c.api(`/api/karte/p/${id}/freigegeben`); } catch { return; }
  if (!document.body.contains(box)) return;
  const name = c.esc(g.name);
  const teile = [];
  if (g.zeit) teile.push(`<h2 class="plain">Wann ${name} Zeit hat</h2><div class="card"><div class="pkwoche">${g.zeit.map((t) => `<div><span>${c.esc(TAG(t.tag))}</span><i class="${t.frei.length ? "frei" : ""}"></i></div>`).join("")}</div>
    <p class="muted small">Grün heißt frei. Was ${name} vorhat, siehst du nicht.</p></div>`);
  if (g.arbeit) teile.push(`<h2 class="plain">Arbeitet gerade an</h2><div class="card list"><div class="item">${ikon("arbeit")}<span class="grow"><b>${c.esc(g.arbeit)}</b></span></div></div>`);
  if (g.wuensche?.length) teile.push(`<h2 class="plain">Wunschliste</h2><div class="card list">${g.wuensche.map((w) => `<div class="item">${ikon("wuensche")}<span class="grow"><b>${c.esc(w.titel)}</b>${w.vergeben && !w.vonMir ? `<span class="muted small">Schon vergeben</span>` : w.vonMir ? `<span class="muted small">Schenkst du. ${name} erfährt es nicht.</span>` : ""}</span>
    ${w.vergeben && !w.vonMir ? "" : `<button class="small ${w.vonMir ? "" : "primary"}" data-wunsch="${c.esc(w.id)}" data-vergeben="${w.vonMir ? 0 : 1}">${w.vonMir ? "Doch nicht" : "Ich schenke das"}</button>`}</div>`).join("")}</div>`);
  if (g.empfehlungen) teile.push(`<h2 class="plain">${name} empfiehlt</h2><div class="card"><div class="pkchips">${g.empfehlungen.map((t) => `<span class="chip">${c.esc(t)}</span>`).join("")}</div></div>`);
  if (g.gut) teile.push(`<h2 class="plain">Gut zu wissen</h2><div class="card"><div class="pkchips">${g.gut.map((t) => `<span class="chip">${c.esc(t)}</span>`).join("")}</div></div>`);
  if (g.frag) teile.push(`<h2 class="plain">Frag ${name}s Pearl</h2><div class="card"><form class="row nowrap pkneu" id="pkfrage"><input maxlength="300" placeholder="Zum Beispiel: Worüber würde sich ${name} freuen?"><button class="small primary">Fragen</button></form>
    <div id="pkantwort"></div><p class="muted small">Antwortet nur aus dem, was ${name} freigegeben hat.</p></div>`);
  box.innerHTML = teile.join("");
  for (const b of box.querySelectorAll("[data-wunsch]")) b.onclick = async () => {
    c.haptic();
    try { await c.api(`/api/karte/p/${id}/wunsch/${b.dataset.wunsch}`, { method: "POST", body: { vergeben: b.dataset.vergeben === "1" } }); freigegebenZeigen(c, id, box); }
    catch (e) { b.textContent = e.message; }
  };
  const frage = document.getElementById("pkfrage");
  if (frage) frage.onsubmit = async (e) => {
    e.preventDefault(); const q = frage.querySelector("input").value.trim(); if (!q) return;
    const a = document.getElementById("pkantwort"); a.innerHTML = `<p class="muted small">Pearl denkt nach …</p>`; c.haptic();
    try { const r = await c.api(`/api/karte/p/${id}/frage`, { method: "POST", body: { frage: q } }); a.innerHTML = `<div class="pkantwort">${c.esc(r.antwort)}</div>`; }
    catch (err) { a.innerHTML = `<p class="err">${c.esc(err.message)}</p>`; }
  };
}
