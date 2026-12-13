// Pearl Web-App. Bewusst ohne Framework: klein, schnell, gut zu warten.
import { Chat, haptic, chime, sound, calm } from "/flow.js";
import { setzeLook, lookAuswahl, LOOKS, setzeNetz, netzWahl, aktuellerLook } from "/looks.js";
import { entrausche } from "/partikel.js";
import { Netz } from "/netz.js";
import { bereichHue, setzeBereichArten } from "/farben.js";
import { zieleAnsicht, zielDetail, zieleTeaser, zieleJetzt, zieleRueckblick } from "/ziele.js";
import { hinweisFuer, hinweisHtml } from "/hinweise.js";
import { ankommen } from "/ankommen.js";
import { kugel } from "/kugel.js";
import { sichtenTeaser, durchsehen, absenderRegelnKarte } from "/sichten.js";
import { aufraeumen, aufraeumenTeaser } from "/aufraeumen.js";
import { tagesfrageKarte, tagebuchSchreiben, tagebuchSeite } from "/tagesfrage.js";
import { richtungSeite, richtungKarte, richtungZeile } from "/richtung.js";
import { handeln, handelnKnopf } from "/handeln.js";
import { startPearl, pearlSeite, pearlGestalten, pearlZeigen, pearlCode, pearlVerbindung, pearlZeile, pearlFreigabe } from "/pearl.js";
/** Beispiele fürs erste Anliegen: bewusst aus verschiedenen Leben, jedes Mal ein anderes */
const ANLIEGEN_BEISPIELE = [
  "z. B. Masterarbeit bis März, Umzug planen, mehr Sport …",
  "z. B. Kita-Platz finden, Steuer machen, Urlaub buchen …",
  "z. B. Kunden-Rechnungen im Blick, Halbmarathon, 5.000 € sparen …",
  "z. B. Arzttermine, Garten im Frühjahr, Enkel-Geburtstage …",
  "z. B. Prüfung im Mai, erste eigene Wohnung, Führerschein …",
];
const $app = document.getElementById("app");
const $tabs = document.getElementById("tabs");
const $file = document.getElementById("filepick");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** Hinweis aus der Forschung für eine ruhige Stelle (höchstens einer am Tag, abschaltbar unter Einstellungen). */
const hinweis = (ort) => hinweisHtml(hinweisFuer(ort, { aus: me?.preferences?.hinweise === false }), esc);

async function api(path, { method = "GET", body, form } = {}) {
  const opts = { method, headers: { "x-lotse": "1" }, credentials: "same-origin" };
  if (form) opts.body = form;
  else if (body !== undefined) { opts.headers["content-type"] = "application/json"; opts.body = JSON.stringify(body); }
  const r = await fetch(path, opts);
  const data = r.headers.get("content-type")?.includes("json") ? await r.json() : null;
  if (r.status === 401 && !path.startsWith("/api/auth/")) { showAuth(); throw new Error("abgemeldet"); }
  if (!r.ok) { const e = new Error(data?.error ?? "Da ist etwas schiefgelaufen."); e.data = data; e.status = r.status; throw e; }
  return data;
}

const today = () => new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString("de-DE", { day: "numeric", month: "long" }) : "";
const top = (title, extra = "") => `<div class="top"><div class="row nowrap topl"><button class="icon zurueck" data-zurueck aria-label="Zurück"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button><b>${esc(title)}</b></div><div class="row">${extra}<button class="icon sucheb" data-suche aria-label="Suchen"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg></button><button class="avatar" data-avatar aria-label="Profil und Einstellungen">${esc((me?.displayName || me?.email || "?").trim().charAt(0).toUpperCase())}</button></div></div>`;

// Farblogik (farben.js): Du bist neutral, jeder Lebensbereich hat einen festen Farbton auf dem Farbkreis,
// alle gleich hell und gleich kräftig. Fläche und Schrift kommen als CSS-Variablen, damit hell und dunkel von allein passen.
const NEUTRAL = ["var(--tile-soft)", "var(--quiet)"];
const tonVonHue = (h) => [`oklch(var(--ab-l) calc(var(--ab-c) * var(--kraft, 1)) ${h})`, `oklch(var(--ai-l) calc(var(--ai-c) * var(--kraft, 1)) ${h})`];
function areaColor(name) {
  const h = bereichHue(name);
  return h == null ? NEUTRAL : tonVonHue(h);
}
/** Pearl: Perlmutt-Kugel mit Umlaufbahn; der kleine Mond läuft hinter der Kugel durch. */
const ORBIT = `<svg class="orbit" viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(-16 50 50)"><path class="orbit-back" d="M-20 52a70 19 0 0 1 140 0"/><path class="orbit-front" d="M-20 52a70 19 0 0 0 140 0"/>
  <circle class="moon" r="4.2"><animateMotion dur="11s" repeatCount="indefinite" path="M-20 52a70 19 0 1 0 140 0a70 19 0 1 0 -140 0"/><animate attributeName="opacity" dur="11s" repeatCount="indefinite" values="1;1;0;0;1;1" keyTimes="0;.6;.63;.87;.9;1"/></circle></g></svg>`;
const orb = (cls = "") => `<div class="orb ${cls}" aria-hidden="true">${ORBIT}</div>`;
/** Ein Wort kursiv, mit Buntstift unterstrichen (wie auf der Landingpage). */
const scrib = (word, pen = "var(--p-blue)") => `<em class="sc">${esc(word)}<svg class="scrib" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M2 13C22 7 40 15 60 10S88 7 98 11" stroke="${pen}"/></svg></em>`;
/** Gezeichnetes Häkchen (Buntstift, Mint). */
const PENCHECK = `<svg class="pencheck" viewBox="0 0 64 56" aria-hidden="true"><path pathLength="1" d="M14 32C18 35 22 40 26 44 32 32 40 22 50 12"/></svg>`;
/** Tagesring um Pearl: füllt sich mit jedem erledigten Punkt. Startet beim letzten Stand und läuft zum neuen. */
function dayRing(done, total) {
  const p = total ? Math.min(1, done / total) : 1;
  const prev = Number(sessionStorage.getItem("ring") ?? p);
  sessionStorage.setItem("ring", String(p));
  const full = total > 0 && p >= 1;
  const sparks = full ? `<svg class="sparks" viewBox="0 0 140 140" aria-hidden="true">${[[18, 30, -40], [120, 24, 40], [128, 96, 100], [12, 104, -120]].map(([x, y, r], k) =>
    `<g transform="translate(${x} ${y}) rotate(${r})" style="--k:${k}"><path pathLength="1" d="M0 -9V-3M0 3V9M-9 0H-3M3 0H9"/></g>`).join("")}</svg>` : "";
  return `<div class="dayring${full ? " full" : ""}" style="--from:${1 - prev};--to:${1 - p}" role="img" aria-label="${total ? `${done} von ${total} für heute geschafft` : "Heute ist nichts offen"}">
    <svg class="ringsvg" viewBox="0 0 140 140" aria-hidden="true"><circle class="rb" cx="70" cy="70" r="64"/><circle class="rf" cx="70" cy="70" r="64" pathLength="1"/></svg>
    ${orb("breathe")}${sparks}${total ? `<span class="ringlabel">${done}/${total}</span>` : ""}</div>`;
}
/** Zahlen zählen hoch, statt einfach da zu sein. */
function countUp(root = $app) {
  const still = calm();
  root.querySelectorAll("[data-count]").forEach((el) => {
    const to = Number(el.dataset.count); if (still || !to) { el.textContent = String(to); return; }
    const t0 = performance.now(), dur = 700 + Math.min(to, 20) * 25;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur); el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
    el.textContent = "0"; requestAnimationFrame(step);
  });
}
/** Karten gleiten nacheinander herein. */
function stagger(root = $app) {
  if (calm()) return;
  [...root.children].forEach((el, k) => { el.style.setProperty("--i", String(Math.min(k, 10))); el.classList.add("enter"); });
}
/** Nach rechts wischen = erledigt. Nur auf Karten mit [data-swipe] und einem [data-done]-Knopf darin. */
function wireSwipe(root = $app) {
  root.querySelectorAll("[data-swipe]").forEach((el) => {
    const btn = el.querySelector("[data-done]"); if (!btn) return;
    let x0 = 0, y0 = 0, dx = 0, on = false, id = null, buzzed = false;
    el.addEventListener("pointerdown", (e) => { if (e.target.closest("button, a, input, textarea")) return; x0 = e.clientX; y0 = e.clientY; dx = 0; on = false; buzzed = false; id = e.pointerId; });
    el.addEventListener("pointermove", (e) => {
      if (id !== e.pointerId) return;
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (!on) { if (Math.abs(my) > 12) { id = null; return; } if (mx > 12) { on = true; el.setPointerCapture(e.pointerId); el.classList.add("swiping"); } else return; }
      dx = Math.max(0, mx);
      const goal = dx > el.offsetWidth * 0.33;
      if (goal && !buzzed) { haptic(); buzzed = true; } else if (!goal) buzzed = false;
      el.classList.toggle("armed", goal);
      el.style.setProperty("--sx", `${dx}px`);
    });
    const end = () => {
      if (id === null) return; id = null;
      if (!on) return;
      el.classList.remove("swiping");
      if (dx > el.offsetWidth * 0.33) { el.style.setProperty("--sx", `${el.offsetWidth + 40}px`); el.classList.add("gone"); setTimeout(() => btn.click(), 180); }
      else { el.classList.remove("armed"); el.style.setProperty("--sx", "0px"); }
    };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  });
}
/** Beträge in einem Text mit Buntstift umkreisen (Text ist schon escaped). */
const circleAmounts = (html) => html.replace(/(\d{1,3}(?:\.\d{3})*(?:,\d{2})?\s?(?:€|Euro))/g,
  `<span class="circ">$1<svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M10 12C40 0 96 4 96 26S50 52 18 44 0 20 24 8"/></svg></span>`);
const BURST = `<svg class="burst" viewBox="0 0 200 200" aria-hidden="true">${[0, 45, 90, 135, 180, 225, 270, 315].map((a, k) =>
  `<path pathLength="1" style="--k:${k};stroke:var(${["--p-blue", "--p-lav", "--p-mint", "--p-rose"][k % 4]})" transform="rotate(${a} 100 100)" d="M100 ${k % 2 ? 26 : 18}V${k % 2 ? 40 : 34}"/>`).join("")}</svg>`;
const FILED_ARROW = `<svg class="arrow" viewBox="0 0 44 18" aria-hidden="true"><path pathLength="1" d="M2 12C12 4 24 3 38 8M31 3L38 8 31 13"/></svg>`;
const areaChip = (name) => { if (!name) return ""; const [bg, fg] = areaColor(name); return `<span class="areachip" style="--a-bg:${bg};--a-fg:${fg}">${esc(name)}</span>`; };

/**
 * Belohnungsmoment: großer Haken, spürbares Feedback, kurz Zeit zum Rückgängigmachen.
 * undo: async Funktion; nach 30 Sekunden verschwindet die Möglichkeit.
 */
function reward(title, sub = "", { undo, after } = {}) {
  haptic("stark");
  chime("erledigt");
  document.querySelector(".reward")?.remove();
  const el = document.createElement("div");
  el.className = "reward";
  el.setAttribute("role", "status");
  el.innerHTML = `<div class="reward-in"><div class="reward-burst" aria-hidden="true"><div class="reward-check">${PENCHECK}</div>${BURST}</div>
    <p class="reward-title">${esc(title)}</p>${sub ? `<p class="reward-sub">${esc(sub)}</p>` : ""}
    <button class="primary" data-ok>Weiter</button>${undo ? `<button class="ghost" data-undo>Rückgängig <span data-sec>30</span> s</button>` : ""}</div>`;
  document.body.appendChild(el);
  let sec = 30;
  const tick = setInterval(() => {
    sec--; const s = el.querySelector("[data-sec]"); if (s) s.textContent = sec;
    if (sec <= 0) { clearInterval(tick); el.querySelector("[data-undo]")?.remove(); }
  }, 1000);
  const close = () => { clearInterval(tick); el.classList.add("out"); setTimeout(() => el.remove(), 220); after?.(); };
  el.querySelector("[data-ok]").onclick = close;
  el.querySelector("[data-ok]").focus();
  const u = el.querySelector("[data-undo]");
  if (u) u.onclick = async () => { clearInterval(tick); haptic(); try { await undo(); } finally { close(); } };
}

/** Zahl am App-Symbol: was heute dich braucht (iPhone ab iOS 16.4 auf dem Home-Bildschirm, Android, Desktop). */
function badge(n) {
  try { if (n > 0) navigator.setAppBadge?.(n); else navigator.clearAppBadge?.(); } catch { /* nicht überall verfügbar */ }
}

// ---------- Fokusmodus: eine Sache nach der anderen ----------
async function fokus() {
  const items = (await api("/api/obligations?status=offen"))
    .sort((a, b) => ({ rot: 0, gelb: 1, gruen: 2 }[a.urgency] - { rot: 0, gelb: 1, gruen: 2 }[b.urgency]) || ((a.dueAt ? +new Date(a.dueAt) : 9e15) - (b.dueAt ? +new Date(b.dueAt) : 9e15)));
  haptic();
  const el = document.createElement("div");
  el.className = "focus";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Fokusmodus");
  document.body.appendChild(el);
  let i = 0, done = 0, timer = null, mins = 15, left = 0, total = 0;
  const close = () => { clearInterval(timer); el.classList.add("out"); setTimeout(() => el.remove(), 220); go(location.hash.slice(1) || "jetzt"); };
  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const ring = () => {
    const p = total ? left / total : 1;
    return `<svg class="ring" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="ring-bg"/><circle cx="60" cy="60" r="52" class="ring-fg" style="stroke-dashoffset:${(1 - p) * 326.7}"/></svg>`;
  };
  const render = () => {
    const o = items[i];
    if (!o) {
      clearInterval(timer);
      chime("fertig"); haptic("stark");
      el.innerHTML = `<div class="focus-in"><div class="reward-check" aria-hidden="true">${PENCHECK}</div>
        <p class="reward-title">${done ? `${done} ${done === 1 ? "Sache" : "Sachen"} geschafft.` : "Alles durchgesehen."}</p>
        <p class="reward-sub">${done ? "Gönn dir eine Pause. Der Rest wartet in Ruhe." : "Nichts davon musste jetzt sein. Auch gut."}</p>
        <button class="primary big" data-x>Fertig</button>${done ? hinweis("fokus") : ""}</div>`;
      el.querySelector("[data-x]").onclick = close;
      return;
    }
    const [bg, fg] = areaColor(o.lifeArea);
    el.innerHTML = `<div class="focus-top"><span>Fokus · ${i + 1} von ${items.length}</span><button class="ghost light" data-x aria-label="Fokus beenden">Beenden</button></div>
      <div class="focus-in">
        <div class="focus-timer ${timer ? "running" : ""}">${ring()}<div class="focus-time">${timer ? fmt(left) : `${mins} min`}</div></div>
        ${o.lifeArea ? `<span class="areachip" style="--a-bg:${bg};--a-fg:${fg}">${esc(o.lifeArea)}</span>` : ""}
        <h2 class="focus-title">${esc(o.title)}</h2>
        <p class="reward-sub">${esc(o.dueLabel ?? "Ohne Datum")}${o.sourceExcerpt ? ` · ${esc(o.sourceExcerpt)}` : ""}</p>
        ${timer ? "" : `<div class="mins" role="radiogroup" aria-label="Zeit">${[5, 15, 25].map((m) => `<button role="radio" aria-checked="${m === mins}" class="filter ${m === mins ? "on" : ""}" data-m="${m}">${m} min</button>`).join("")}</div>`}
        <div class="focus-actions">
          ${timer ? "" : `<button class="primary big" data-start>Los geht's</button>`}
          ${o.handeln && !timer ? `<button data-handeln-fokus>${esc(o.handeln)}</button>` : ""}<button class="${timer ? "primary big" : ""}" data-done>Erledigt</button>
          <button class="ghost light" data-skip>Später</button>
        </div>
        ${o.sourceDocumentId ? `<button class="srcchip" data-doc="${esc(o.sourceDocumentId)}">${o.sourceKind === "mail" ? "Mail ansehen" : "Brief ansehen"}</button>` : ""}
      </div>`;
    el.querySelector("[data-x]").onclick = close;
    el.querySelectorAll("[data-m]").forEach((b) => b.onclick = () => { haptic(); mins = +b.dataset.m; render(); });
    const st = el.querySelector("[data-start]");
    if (st) st.onclick = () => {
      haptic(); chime("tick");
      total = left = mins * 60;
      timer = setInterval(() => {
        left--;
        const t = el.querySelector(".focus-time"); if (t) t.textContent = fmt(Math.max(0, left));
        const fgc = el.querySelector(".ring-fg"); if (fgc) fgc.style.strokeDashoffset = (1 - left / total) * 326.7;
        if (left <= 0) { clearInterval(timer); timer = null; chime("fertig"); haptic("stark"); const tt = el.querySelector(".focus-time"); if (tt) tt.textContent = "Zeit ist um"; }
      }, 1000);
      render();
    };
    el.querySelector("[data-done]").onclick = async () => {
      try { await api(`/api/obligations/${o.id}`, { method: "PATCH", body: { status: "erledigt" } }); } catch (e) { return alert(e.message); }
      clearInterval(timer); timer = null; done++; chime("erledigt"); haptic("stark");
      el.querySelector(".focus-in").classList.add("swipe");
      setTimeout(() => { i++; render(); }, 380);
    };
    const hf = el.querySelector("[data-handeln-fokus]");
    if (hf) hf.onclick = () => { haptic(); clearInterval(timer); el.remove(); hub = "jetzt"; go(`handeln/${o.id}`); };
    el.querySelector("[data-skip]").onclick = () => { clearInterval(timer); timer = null; haptic(); i++; render(); };
    const doc = el.querySelector("[data-doc]"); if (doc) doc.onclick = () => window.open(`/api/documents/${doc.dataset.doc}/file`, "_blank");
  };
  render();
}

// ---------- Wochenrückblick zum Durchtippen ----------
async function rueckblick() {
  const [r, zl] = await Promise.all([api("/api/rueckblick"), an("ziele") ? api("/api/ziele").catch(() => null) : null]);
  const zr = zieleRueckblick(zl);
  const name = me?.displayName ? `, ${me.displayName}` : "";
  const slides = [
    { cls: "s1", big: "Deine Woche", text: `Schön, dass du da bist${name}. Lass uns kurz zurückschauen.` },
    { cls: "s2", big: String(r.erledigt), text: r.erledigt ? `${r.erledigt === 1 ? "Sache" : "Sachen"} erledigt.${r.beispiele.length ? ` Zum Beispiel: ${r.beispiele.slice(0, 2).join(", ")}.` : ""}` : "Diese Woche war ruhig. Auch das zählt." },
    { cls: "s3", big: String(r.fristenGehalten), text: r.fristenGehalten ? `${r.fristenGehalten === 1 ? "Frist" : "Fristen"} rechtzeitig gehalten. Alles rechtzeitig, ganz entspannt.` : "Keine Frist ist dir durchgerutscht." },
    { cls: "s4", big: String(r.aussortiert), text: `Newsletter und Werbung hab ich aussortiert.${r.post ? ` Dazu ${r.post} ${r.post === 1 ? "Brief" : "Briefe"} abgelegt.` : ""}` },
    ...(r.neuesWissen || r.neueKontakte ? [{ cls: "s5", big: String(r.neuesWissen + r.neueKontakte), text: `neue Punkte in deinem Netz. Ich kenne dich jetzt ein bisschen besser.` }] : []),
    ...(zr ? [{ cls: "s5", ...zr }] : []),
    ...(r.topBereich ? [{ cls: "s6", big: r.topBereich, text: "war diese Woche dein fleißigster Bereich." }] : []),
    { cls: "s7", big: r.naechsteWoche.length ? "Die nächsten Tage" : "Freie Bahn", text: r.naechsteWoche.length ? "" : "Nichts Festes steht an. Ich passe trotzdem auf.", list: r.naechsteWoche },
  ];
  const el = document.createElement("div");
  el.className = "story";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Wochenrückblick");
  document.body.appendChild(el);
  let k = 0;
  const close = () => { el.classList.add("out"); setTimeout(() => el.remove(), 220); };
  const show = () => {
    const s = slides[k];
    el.className = `story ${s.cls}`;
    el.innerHTML = `<div class="bars">${slides.map((_, j) => `<i class="${j < k ? "full" : j === k ? "now" : ""}"></i>`).join("")}</div>
      <button class="story-x" aria-label="Schließen">✕</button>
      <div class="story-in"><p class="story-big">${esc(s.big)}</p>${s.text ? `<p class="story-text">${esc(s.text)}</p>` : ""}
        ${s.list?.length ? `<div class="story-list">${s.list.map((x) => `<div><b>${esc(new Date(x.dueAt).toLocaleDateString("de-DE", { weekday: "short", day: "numeric" }).replace(".,", ""))}</b> ${esc(x.title)}</div>`).join("")}</div>` : ""}
        ${k === slides.length - 1 ? `<button class="story-done">Schöne Woche</button>` : `<p class="story-hint">Tippen für weiter</p>`}</div>`;
    el.querySelector(".story-x").onclick = (e) => { e.stopPropagation(); close(); };
    const d = el.querySelector(".story-done"); if (d) d.onclick = (e) => { e.stopPropagation(); chime("fertig"); haptic("stark"); close(); };
    haptic();
  };
  el.onclick = (e) => {
    const back = e.clientX < window.innerWidth * 0.3;
    if (back) { if (k > 0) { k--; show(); } return; }
    if (k < slides.length - 1) { k++; chime("tick"); show(); }
  };
  show();
}
const kiNote = (ki, haette, ort) => (me?.testbetrieb ? `<div class="card note testbetrieb"><b>Testbetrieb.</b> Pearl läuft gerade über die Anthropic-API, also außerhalb der EU. Das siehst nur du als Betreiber. Alle anderen Konten bekommen keine KI, bis Bedrock in Frankfurt läuft.</div>` : "") + (ki === "platzhalter"
  ? `<div class="card note">Die KI ist gerade nicht verbunden. Ich lege ab und erinnere dich, deine Post lese ich, sobald sie wieder da ist.</div>`
  : ki === "schlaeft" ? pearlHaette(haette, ort) : probeNote());
/**
 * Ruhiger Hinweis, was Pearl mit KI an dieser Stelle übernehmen würde, mit Knopf zum Buchen.
 * Konkret statt laut, kein Drängen. Antippen der Karte führt zum Tarif, der Knopf direkt zu Stripe.
 */
function pearlKarte(titel, text, { wach = false } = {}) {
  const preis = (me?.plaene ?? []).find((x) => x.id === "pearl")?.preis;
  const kann = !!me?.bezahlen && !me?.plan?.abo && !me?.plan?.freierPlatz && !!preis;
  return `<div class="card haette pearlhinweis" data-hinweis="plan" role="button" tabindex="0"><span class="orb mini${wach ? "" : " schlaeft"}" aria-hidden="true"></span><span class="grow">
    <b>${titel}</b><span class="muted small">${text}</span></span>${kann
      ? `<button class="small buchenknopf" data-buchen="pearl" data-intervall="monat">Pearl buchen<span class="muted small">${euro(preis)} im Monat</span></button>`
      : `<span class="chev" aria-hidden="true">›</span>`}</div>`;
}
/** Pearl ruht (Free nach dem Kennenlernen): zeigen, was sie hier tun würde. */
function pearlHaette(h, ort) {
  const n = h?.briefe ?? 0, f = h?.frei;
  if (f && f.rest > 0) return pearlKarte(f.genutzt ? `Noch ${f.rest === 1 ? "ein Brief" : `${f.rest} Briefe`} frei in diesem Monat.` : `Ich erkläre dir ${f.limit} Briefe im Monat.`,
    "Kurz und klar, mit Fristen und Erinnerung. Gespräche mit mir und alle Briefe gibt es mit Pearl.", { wach: true });
  if (ort === "gespraech") return pearlKarte("Pearl kann das für dich beantworten.", "Sie kennt deine Post, deine Fristen und was dir wichtig ist. Ohne Pearl siehst du alles weiter wie gewohnt.");
  if (n) return pearlKarte(`Pearl würde ${n === 1 ? "einen neuen Brief" : `${n} neue Briefe`} für dich lesen.`, "Fristen finden, Wichtiges nach oben holen, den Rest ablegen. Das übernimmt Pearl mit KI.");
  return pearlKarte("Pearl ruht gerade.", "Was ich beim Kennenlernen über dich gelernt habe, bleibt. Mit Pearl lese ich deine neue Post, beantworte Fragen und räume mit dir auf.");
}
/** Kennenlernen oder alte Testphase: erst gegen Ende leise erwähnen. */
function probeNote() {
  const p = me?.plan;
  if (!p?.probe) return "";
  if (p.kennenlernen) {
    if (me?.probeLesen?.voll) return pearlKarte(`Die wichtigsten ${me.probeLesen.grenze} Dokumente habe ich gelesen.`, "Alles Weitere liegt sicher abgelegt. Mit Pearl lese ich dort weiter, wo ich aufgehört habe.", { wach: true });
    if (p.probeTage > 1) return "";
    return pearlKarte("Heute endet unser Kennenlernen.", "Was ich über dich gelernt habe, bleibt. Neue Post lesen und Fragen beantworten übernehme ich danach mit Pearl.", { wach: true });
  }
  if (me?.probeLesen?.voll) return pearlKarte(`${me.probeLesen.grenze} Dokumente habe ich in den Testtagen gelesen.`, "Der Rest liegt sicher bereit. Mit Pearl lese ich weiter, wo ich aufgehört habe.", { wach: true });
  if (p.probeTage > 3) return "";
  return pearlKarte(`Noch ${p.probeTage === 1 ? "ein Tag" : `${p.probeTage} Tage`} Pearl zum Testen.`, "Danach bleibt alles da. Lesen und Antworten gibt es dann mit Pearl.", { wach: true });
}
/** Ein Knopf zum Buchen kann überall stehen (Hinweiskarten, Tarif): einmal zentral verdrahtet. */
document.addEventListener("click", async (e) => {
  const b = e.target.closest?.("[data-buchen]");
  if (b) {
    e.preventDefault(); e.stopPropagation();
    if (b.disabled) return;
    b.disabled = true;
    try { const r = await api("/api/abo/checkout", { method: "POST", body: { plan: b.dataset.buchen, intervall: b.dataset.intervall || "monat" } }); haptic(); location.href = r.url; }
    catch (err) { b.disabled = false; const m = document.getElementById("abomsg"); if (m) m.textContent = err.message; else { const k = b.closest(".pearlhinweis")?.querySelector(".grow .muted"); if (k) k.textContent = err.message; } }
    return;
  }
  const h = e.target.closest?.("[data-hinweis]");
  if (h) { e.stopPropagation(); haptic(); go(h.dataset.hinweis); }
}, true);
const euro = (n) => `${Number(n).toLocaleString("de-DE", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;
/** Faire Plätze: Rabatt fürs Lernen (bald) und freie Plätze über Partnerorganisationen. */
function fairePlaetze() {
  const st = me?.studi, p = me?.plan;
  if (!st || !p) return "";
  const liste = me?.plaene ?? [];
  const preise = st.plaene.map((x) => `<s>${euro(liste.find((y) => y.id === x.id)?.preis ?? x.preis)}</s> <b>${euro(x.preis)}</b>`).join(", ");
  const studi = p.freierPlatz ? "" : `<div class="item"><div class="grow"><b>Studienpreis fürs Studium und die Schule</b> <span class="deiner">bald</span>
      <div class="muted small">Solange du lernst, kostet Pearl ${preise} im Monat. Nicht zusammen mit einem Creator-Code, es gilt der günstigere Preis. Den Nachweis prüft bald ein Dienst wie UNiDAYS, wir selbst sammeln keine Ausweise.${p.studiVorgemerkt ? " Du bist vorgemerkt, wir sagen dir Bescheid." : ""}</div></div>
      <div class="preis"><button class="small" id="studivormerken" data-an="${p.studiVorgemerkt ? "1" : ""}">${p.studiVorgemerkt ? "Nicht mehr vormerken" : "Vormerken"}</button></div></div>`;
  const frei = `<div class="item"><div class="grow"><b>Freie Plätze</b>
      <div class="muted small">Auf je 10 zahlende Mitglieder geben wir einen Platz frei: Pearl ohne Kosten, wenn das Geld gerade knapp ist. Die Plätze vergeben Partnerorganisationen wie Beratungsstellen und Vereine, sie bestätigen den Bedarf. Organisationen erreichen uns unter <a href="mailto:hello@unnoise.app?subject=Freie%20Pl%C3%A4tze%20f%C3%BCr%20unsere%20Organisation">hello@unnoise.app</a>.</div></div></div>`;
  const admin = me.isAdmin ? `<form id="freiform" class="row small"><input name="email" type="email" placeholder="E-Mail eines Kontos" required><input name="partner" placeholder="Partnerorganisation" required minlength="2" maxlength="120"><button>Freien Platz vergeben</button><button type="button" class="ghost" id="freiweg">Beenden</button></form><p class="muted small" id="freimsg"></p>` : "";
  return `<div class="list">${studi}${frei}</div>${admin}`;
}
/** Tarif in „Mehr“: wo du stehst und was Pearl kann. Ein Tarif, monatlich oder jährlich. */
function planKarte() {
  const p = me?.plan, liste = me?.plaene ?? [];
  if (!p) return "";
  const stand = p.freierPlatz ? `${esc(p.name)} über einen freien Platz, vermittelt von ${esc(p.freierPlatz.partner)}. Pearl ist wach, es kostet dich nichts.` : p.probe && p.kennenlernen ? `Free, Pearl lernt dich gerade kennen (noch ${p.probeTage === 1 ? "heute" : `${p.probeTage} Tage`}). Danach bleibt Free kostenlos, ohne KI.` : p.probe ? `Free, mit Pearl zum Testen noch ${p.probeTage === 1 ? "einen Tag" : `${p.probeTage} Tage`}.` : p.id === "free" ? (p.pearl ? "Free. Als Betreiber hast du Pearl immer." : p.kennengelernt ? "Free, ohne KI. Was Pearl beim Kennenlernen gelernt hat, bleibt." : "Free, ohne KI.") : `${esc(p.name)}. Pearl ist wach.`;
  const abo = p.abo, bezahlen = !!me.bezahlen;
  const aboText = !abo ? "" : abo.kuendigt ? `Gekündigt. ${esc(p.name)} läuft bis ${fmtDate(abo.bis)}, danach Free. Deine Daten bleiben.`
    : abo.status === "past_due" ? "Die letzte Abbuchung hat nicht geklappt. Bitte prüf deine Zahlungsart." : abo.status === "trialing" ? `Die erste Abbuchung kommt am ${fmtDate(abo.bis)}.` : abo.bis ? `Verlängert sich am ${fmtDate(abo.bis)}.` : "";
  const danke = new URLSearchParams(location.search).get("abo") === "danke" && !abo ? `<p class="small">Danke! Stripe meldet die Buchung gleich, dann ist dein Tarif hier sichtbar.</p>` : "";
  const buchen = (x) => bezahlen && x.preis && !abo && !p.freierPlatz && x.id !== p.id
    ? `<div class="row small buchen"><button class="small" data-buchen="${esc(x.id)}" data-intervall="monat">${esc(x.name)} buchen</button>${x.jahrespreis ? `<button class="small ghost" data-buchen="${esc(x.id)}" data-intervall="jahr">Jährlich buchen</button>` : ""}</div>` : "";
  return `<div class="card plancard" id="plan"><h3>Dein Tarif</h3><p class="muted">${stand}</p>
    <div class="list">${liste.map((x) => `<div class="item ${x.id === p.id ? "aktiv" : ""}"><div class="grow"><b>${esc(x.name)}</b>${x.id === p.id ? ` <span class="deiner">deiner</span>` : ""}<div class="muted small">${esc(x.text)}</div></div>
      <div class="preis">${x.preis ? `<b>${euro(x.preis)}</b><span class="muted small">im Monat</span>${x.jahrespreis ? `<span class="muted small">oder ${euro(x.jahrespreis)} im Jahr</span>` : ""}` : `<b>0 €</b>`}</div>${buchen(x)}</div>`).join("")}</div>
    ${aboText ? `<p class="small">${aboText}</p>` : ""}${danke}
    ${abo ? `<button id="aboportal">Tarif wechseln, Zahlung und Rechnungen</button>` : ""}
    ${creatorZeile()}
    ${abo && !abo.kuendigt ? `<button id="kuendigen" class="kuendigen">Verträge hier kündigen</button>
      <div id="kuendigbox" class="kuendigbox" hidden><h4>Abo kündigen</h4>
        <p class="small">Vertrag: Unnoise ${esc(p.name)}<br>Konto: ${esc(me.email)}<br>Art: ordentliche Kündigung zum Ende der bezahlten Zeit${abo.bis ? `, also zum ${fmtDate(abo.bis)}` : ""}.</p>
        <p class="muted small">Danach bist du im Free-Tarif. Deine Daten bleiben vollständig da.</p>
        <button id="kuendigengo" class="primary">Jetzt kündigen</button></div>` : ""}
    <p id="kuendigok" class="small" hidden></p>
    <p class="muted small">Alle Preise inklusive Mehrwertsteuer. Kündbar zum Ende jedes Monats. ${p.probe && !p.kennenlernen ? "Wer in den Testtagen bucht, zahlt erst, wenn sie vorbei sind. " : ""}${bezahlen ? "Bezahlt wird sicher über Stripe." : "Buchen kannst du hier, sobald Pearl startet."} Deine Daten bleiben in jedem Tarif vollständig da.${me.recht ? ` <a href="${esc(me.recht.agb)}" target="_blank" rel="noopener">AGB</a> · <a href="${esc(me.recht.widerruf)}" target="_blank" rel="noopener">Widerrufsbelehrung</a>` : ""}</p><p class="err" id="abomsg"></p>
    ${fairePlaetze()}
    ${me.isAdmin ? `<form id="planform" class="row small"><input name="email" type="email" placeholder="E-Mail eines Kontos" required><select name="plan">${liste.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("")}</select><button>Tarif setzen</button></form><p class="muted small" id="planmsg"></p>` : ""}</div>`;
}

/** Creator-Code im Tarif: zeigen, eintragen, entfernen (nur vor der ersten Buchung) */
function creatorZeile() {
  const c = me?.partner;
  if (c) return `<p class="small creatorcode">Creator-Code <b>${esc(c.code)}</b> von ${esc(c.name)}: ${c.rabatt} % weniger in den ersten ${c.monate} Monaten.${c.fest ? "" : ` <button type="button" class="quiet small" id="ccweg">Entfernen</button>`}</p>`;
  if (me?.plan?.abo) return "";
  return `<form id="ccform" class="row small"><input name="code" placeholder="Creator-Code" autocomplete="off" maxlength="20"><button>Eintragen</button></form>`;
}
function wireCreator() {
  const msg = () => document.getElementById("abomsg");
  document.getElementById("ccform")?.addEventListener("submit", async (e) => {
    e.preventDefault(); const code = e.target.code.value.trim(); if (!code) return;
    try { me.partner = (await api("/api/partner/code", { method: "PUT", body: { code } })).partner; haptic(); mehr(); } catch (err) { msg().textContent = err.message; }
  });
  const weg = document.getElementById("ccweg");
  if (weg) weg.onclick = async () => { try { await api("/api/partner/code", { method: "DELETE" }); me.partner = null; mehr(); } catch (err) { msg().textContent = err.message; } };
}

/** Für Creator: Zahlen ohne Namen, ohne Anmeldung, über den persönlichen Link */
async function partnerEinblick(token) {
  $tabs.hidden = true;
  let d;
  try { d = await (await fetch(`/api/partner/einblick/${token}`)).json(); } catch { d = null; }
  if (!d || d.error) { $app.innerHTML = `<div class="auth"><div class="card">${esc(d?.error ?? "Dieser Link gilt nicht.")}</div></div>`; return; }
  const eur = (c) => (c / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
  const monat = (m) => new Date(`${m}-01T12:00:00`).toLocaleDateString("de-DE", { month: "long", year: "numeric" });
  $app.innerHTML = `<div class="auth"><div class="hero">${orb()}<div><div class="date">Pearl · Creator</div><h1>Hallo ${esc(d.name)}.</h1></div></div>
    <div class="card"><p class="muted">Dein Code <b>${esc(d.code)}</b> gibt ${d.regeln.rabatt} % in den ersten ${d.regeln.monate} Monaten. Du bekommst ${d.regeln.provision} % von dem, was diese Menschen in ihren ersten ${d.regeln.monate} Monaten netto zahlen. Ausgezahlt wird 30 Tage nach jeder Zahlung.</p>
      <div class="list"><div class="item"><div class="grow">Über deinen Code angemeldet</div><b>${d.anmeldungen}</b></div>
        ${d.betaPlaetze ? `<div class="item"><div class="grow">Davon in der Beta<div class="muted small">${d.betaPlaetze} Plätze</div></div><b>${d.beta}</b></div>` : ""}
        <div class="item"><div class="grow">Zahlen schon</div><b>${d.zahlend}</b></div>
        <div class="item"><div class="grow">Provision, wartet noch 30 Tage</div><b>${eur(d.provision.wartetCent)}</b></div>
        <div class="item"><div class="grow">Provision, fällig</div><b>${eur(d.provision.faelligCent)}</b></div>
        <div class="item"><div class="grow">Schon ausgezahlt</div><b>${eur(d.provision.ausgezahltCent)}</b></div></div></div>
    ${d.monate.length ? `<div class="card"><h3>Nach Monat</h3><div class="list">${d.monate.map((m) => `<div class="item"><div class="grow">${esc(monat(m.monat))}<div class="muted small">${m.zahlungen} ${m.zahlungen === 1 ? "Zahlung" : "Zahlungen"}</div></div><b>${eur(m.provisionCent)}</b></div>`).join("")}</div></div>` : ""}
    <p class="muted small">Du siehst nur Summen, keine Namen. So bleibt es für alle fair.</p></div>`;
}

// ---------- Anmeldung ----------
let authVorhaben = null;
let authStart = null;
function showAuth(mode, msg = "") {
  $tabs.hidden = true;
  // Einmal fragen: ist die Registrierung offen, gibt es Mailversand, wo liegen AGB und Datenschutz
  if (!authStart) {
    authStart = { offen: false, mail: false, recht: { agb: "https://unnoise.app/agb", datenschutz: "https://unnoise.app/datenschutz" } };
    // Erst rendern, wenn klar ist, ob offen; ohne Antwort gilt der vorsichtige Standard
    fetch("/api/auth/start").then((r) => r.ok ? r.json() : null).then((d) => { if (d) authStart = { ...authStart, ...d }; }).catch(() => {}).finally(() => showAuth(mode, msg));
    return;
  }
  // Link aus der Mail „Passwort vergessen“
  const rlink = location.hash.match(/^#reset\/([A-Za-z0-9_-]{20,})$/)?.[1] ?? null;
  if (rlink) return showReset(rlink);
  if (mode === "vergessen") return showVergessen(msg);
  const offen = !!authStart.offen;
  // Einladung zu einem gemeinsamen Vorhaben: direkt kostenlos registrieren
  const vlink = location.hash.match(/^#v\/([A-Za-z0-9]{8,40})$/)?.[1] ?? null;
  // Beta-Einladung per Link: #beta/BETA-XXXX-XXXX füllt den Code vor
  const blink = location.hash.match(/^#beta\/(BETA-[A-Za-z0-9]{4}-[A-Za-z0-9]{4})$/)?.[1] ?? null;
  const ccode = gemerkterCode();
  mode = mode ?? (vlink || blink || ccode || (offen && location.hash === "#start") ? "register" : "login");
  const reg = mode === "register";
  if (reg && ccode && !vlink && authCreator?.code !== ccode) {
    authCreator = { code: ccode, p: null };
    fetch(`/api/partner/code/${encodeURIComponent(ccode)}`).then((r) => r.ok ? r.json() : null).then((p) => { authCreator.p = p; if (p && document.getElementById("f")) showAuth("register", document.getElementById("err")?.textContent ?? ""); }).catch(() => {});
  }
  const cp = reg && !vlink && authCreator?.code === ccode ? authCreator.p : null;
  // Code mit freien Beta-Plätzen ersetzt den Einladungscode
  const cbeta = !!cp?.beta && !blink;
  if (vlink && authVorhaben?.code !== vlink) {
    authVorhaben = { code: vlink, p: null };
    fetch(`/api/vorhaben/link/${vlink}`).then((r) => r.ok ? r.json() : null).then((p) => { authVorhaben.p = p; const el = document.getElementById("vhauth"); if (el && p) el.innerHTML = vhAuthText(p); }).catch(() => {});
  }
  $app.innerHTML = `<div class="auth">
    <div class="authkopf"><div class="authkugel" aria-hidden="true"><canvas></canvas></div><div class="date">Pearl von Unnoise</div><h1>${reg ? "Willkommen bei Pearl." : "Schön, dass du da bist."}</h1>${reg || offen ? `<p class="lead authlead">${reg ? `Ein ruhiger Ort für alles, was in deinem Leben ansteht. Pearl ordnet es und richtet sich nach dir.${authStart.kennenlernen ? " Zum Start lernt Pearl dich einmal kennen, danach bleibt Free kostenlos." : ""}` : "Was ansteht und was du vorhast, an einem ruhigen Ort."}</p>` : ""}</div>
    ${vlink ? `<div class="card vhauth" id="vhauth">${authVorhaben?.p ? vhAuthText(authVorhaben.p) : "Du wurdest zu einem gemeinsamen Vorhaben eingeladen."}</div>` : ""}
    <form id="f">
      ${reg ? `<input name="displayName" placeholder="Wie soll ich dich nennen?" autocomplete="given-name">` : ""}
      <input name="email" type="email" placeholder="E-Mail" autocomplete="email" required>
      <input name="password" type="password" placeholder="Passwort${reg ? " (mind. 10 Zeichen)" : ""}" autocomplete="${reg ? "new-password" : "current-password"}" required>
      <input name="totp" inputmode="numeric" placeholder="Code aus der Authenticator-App" hidden autocomplete="one-time-code">
      ${reg ? vlink ? `<input name="inviteCode" type="hidden" value="${esc(vlink)}">` : cbeta ? `<div class="card note">Über ${esc(cp.name)} kommst du direkt in die Beta. Wenn Pearl startet, sparst du ${cp.rabatt} % in den ersten ${cp.monate} Monaten.</div><input name="inviteCode" type="hidden" value="${esc(cp.code)}">${zustimmungHtml(blink || cbeta)}`
        : `${blink ? `<div class="card note">Willkommen in der Beta. Dein Code ist schon eingetragen.</div>` : ""}${offen ? `<details class="codes" ${blink || ccode ? "open" : ""}><summary class="muted small">Ich habe einen Code</summary>` : ""}<input name="inviteCode" placeholder="${offen ? "Einladungs- oder Beta-Code (optional)" : "Einladungscode"}" value="${esc(blink ?? "")}" ${offen ? "" : "required"} autocomplete="off">
        ${cp ? `<p class="muted small">Creator-Code ${esc(cp.code)} von ${esc(cp.name)}: ${cp.rabatt} % weniger in den ersten ${cp.monate} Monaten.</p>` : ""}<input name="partnerCode" placeholder="Creator-Code (optional)" value="${esc(ccode ?? "")}" autocomplete="off">${offen ? "</details>" : ""}${zustimmungHtml(blink || cbeta)}` : ""}
      <div class="err" id="err">${esc(msg)}</div>
      <button class="primary">${reg ? "Konto anlegen" : "Anmelden"}</button>
      <button type="button" id="switch">${reg ? "Ich habe schon ein Konto" : offen ? "Neu hier? Kostenlos starten" : "Ich habe eine Einladung"}</button>
      ${reg ? "" : `<button type="button" class="link small" id="vergessen">Passwort vergessen?</button>`}
    </form></div>`;
  authKugel();
  const f = document.getElementById("f");
  document.getElementById("switch").onclick = () => showAuth(reg ? "login" : "register");
  document.getElementById("vergessen")?.addEventListener("click", () => showAuth("vergessen"));
  // Beta-Code: zusätzlich die Beta-Bedingungen nennen
  const code = f.querySelector("input[name=inviteCode]"), zu = f.querySelector(".zustimmung");
  if (code && zu && code.type !== "hidden") code.oninput = () => { zu.outerHTML = zustimmungHtml(/^beta/i.test(code.value.trim())); };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(f));
    if (!body.totp) delete body.totp;
    if (!body.partnerCode?.trim()) delete body.partnerCode;
    body.zustimmung = body.zustimmung === "on";
    try {
      const res = await api(reg ? "/api/auth/register" : "/api/auth/login", { method: "POST", body });
      if (res?.vorhaben) history.replaceState(null, "", `#vorhaben/${res.vorhaben}`);
      if (reg) vergissCode();
      start();
    } catch (err) {
      if (err.data?.needTotp) { f.totp.hidden = false; f.totp.focus(); }
      document.getElementById("err").textContent = err.message;
    }
  };
}

/** Vor der Anmeldung: die Pearl als leere Hülle. Sie dreht sich, in ihr liegt noch nichts. */
function authKugel() {
  const cv = document.querySelector(".authkugel canvas");
  if (cv) kugel(cv, [], { leer: true, kraft: LOOKS[aktuellerLook()]?.kraft ?? 0.85 });
}

/** Pflicht-Häkchen bei jeder Registrierung: AGB und Datenschutz, bei Beta zusätzlich die Beta-Bedingungen */
function zustimmungHtml(beta) {
  const r = authStart?.recht ?? {};
  const agb = `<a href="${esc(r.agb ?? "https://unnoise.app/agb")}" target="_blank" rel="noopener">AGB</a>`;
  const ds = `<a href="${esc(r.datenschutz ?? "https://unnoise.app/datenschutz")}" target="_blank" rel="noopener">Datenschutzerklärung</a>`;
  return `<label class="row small zustimmung"><input type="checkbox" name="zustimmung" required> <span>${beta ? `Ich akzeptiere die ${agb} und die <a href="https://unnoise.app/beta-bedingungen" target="_blank" rel="noopener">Beta-Bedingungen</a> und habe die ${ds} gelesen.` : `Ich akzeptiere die ${agb} und habe die ${ds} gelesen.`}</span></label>`;
}

function showVergessen(msg = "") {
  $app.innerHTML = `<div class="auth">
    <div class="authkopf"><div class="authkugel" aria-hidden="true"><canvas></canvas></div><div class="date">Pearl</div><h1>Neues Passwort.</h1></div>
    <form id="f">
      <p class="muted">${authStart?.mail === false ? "Der Versand ist gerade noch nicht eingerichtet. Schreib uns kurz an hallo@unnoise.app, dann helfen wir dir." : "Gib deine E-Mail-Adresse ein. Wenn es dazu ein Konto gibt, schicken wir dir einen Link, mit dem du ein neues Passwort festlegst."}</p>
      <input name="email" type="email" placeholder="E-Mail" autocomplete="email" required>
      <div class="err" id="err">${esc(msg)}</div>
      <button class="primary">Link schicken</button>
      <button type="button" id="switch">Zurück zur Anmeldung</button>
    </form></div>`;
  authKugel();
  const f = document.getElementById("f");
  document.getElementById("switch").onclick = () => showAuth("login");
  f.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/api/auth/passwort-vergessen", { method: "POST", body: { email: f.email.value } });
      f.innerHTML = `<div class="card note">Wenn es zu dieser Adresse ein Konto gibt, ist der Link unterwegs. Er gilt eine Stunde. Schau auch im Spam-Ordner nach.</div><button type="button" class="primary" id="switch">Zur Anmeldung</button>`;
      document.getElementById("switch").onclick = () => showAuth("login");
    } catch (err) { document.getElementById("err").textContent = err.message; }
  };
}

function showReset(token) {
  $app.innerHTML = `<div class="auth">
    <div class="authkopf"><div class="authkugel" aria-hidden="true"><canvas></canvas></div><div class="date">Pearl</div><h1>Neues Passwort.</h1></div>
    <form id="f">
      <input name="password" type="password" placeholder="Neues Passwort (mind. 10 Zeichen)" autocomplete="new-password" minlength="10" required>
      <div class="err" id="err"></div>
      <button class="primary">Passwort speichern</button>
    </form></div>`;
  authKugel();
  const f = document.getElementById("f");
  f.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/api/auth/passwort-neu", { method: "POST", body: { token, password: f.password.value } });
      history.replaceState(null, "", location.pathname);
      start();
    } catch (err) {
      document.getElementById("err").innerHTML = `${esc(err.message)} <button type="button" class="link" id="neu">Neuen Link anfordern</button>`;
      document.getElementById("neu").onclick = () => { history.replaceState(null, "", location.pathname); showAuth("vergessen"); };
    }
  };
}

let authCreator = null;
function gemerkterCode() { try { return localStorage.getItem("creatorCode"); } catch { return null; } }
function vergissCode() { try { localStorage.removeItem("creatorCode"); } catch {} }
/** Schon angemeldet und über einen Creator-Link gekommen: Code eintragen, solange noch nichts gebucht ist */
async function creatorCodeUebernehmen() {
  const c = gemerkterCode();
  if (!c) return;
  vergissCode();
  if (me.partner?.fest || me.partner?.code === c) return;
  try { const r = await api("/api/partner/code", { method: "PUT", body: { code: c } }); me.partner = r.partner; } catch {}
}

const vhAuthText = (p) => `<span class="label">${esc(p.typName)}</span><b>${esc(p.von)} lädt dich zu „${esc(p.titel)}“ ein.</b><span class="muted small">Leg dir kostenlos ein Konto an. Ihr teilt nur den Plan, alles andere bleibt privat.</span>`;

// ---------- Ankommen ----------
function ankommenStarten(start) {
  return ankommen({ $app, $tabs, api, esc, haptic, chime, me, start,
    // Mitteilungen einschalten, damit Pearl Bescheid sagt, wenn das Kennenlernen fertig ist
    pushAn: kannPush() && Notification.permission !== "denied" ? async () => pushAbonnieren((await api("/api/push")).publicKey) : null,
    fertig: async (ziel) => {
      me = await api("/api/me"); setzeBereichArten(me.bereichArten);
      $tabs.hidden = true;
      if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
      go(ziel);
    } });
}

/** Läuft das erste Kennenlernen noch (etwas verbunden, erstes Bild noch nicht fertig)? Dann zurück auf den Wartebildschirm. */
async function nochImKennenlernen() {
  if (!me.plan?.kennenlernen || me.preferences?.kennengelernt) return false;
  try {
    const st = await api("/api/ankommen/stand");
    return !st.fertig && (st.postfaecher > 0 || st.post + st.aussortiert + st.wartet > 0);
  } catch { return false; }
}

// ---------- Onboarding als Gespräch ----------
async function onboarding() {
  $tabs.hidden = true;
  // Wer neu ist, kommt über „Ankommen“ an: die Pearl entsteht, Bereiche antippen, fertig. Ohne KI-Aufrufe.
  if (!me.preferences?.onboarded) {
    return ankommenStarten();
  }
  const { catalog, questions, ki } = await api("/api/onboarding");
  $app.innerHTML = `<div class="intro"><div class="intro-orb">${orb()}</div><div id="introchat"></div></div>`;
  const chat = new Chat(document.getElementById("introchat"));
  const again = !!me.preferences?.onboarded;
  const body = { situations: [], eigene: [], antworten: {}, anliegen: "", tier: me.tier ?? "versteht", ruhe: "normal", anrede: "du" };

  if (!again) {
    await chat.say("Hallo. Ich bin Pearl.");
    await chat.say("Ich ordne, was in deinem Leben ansteht, und richte mich dabei nach dir. Ohne dein Ja passiert nie etwas nach außen.");
    const name = await chat.ask({ placeholder: "Dein Vorname", value: me.displayName ?? "", skip: "Später" });
    body.displayName = name ?? "";
    await chat.say(name ? `Schön, dass du da bist, ${name}.` : "Kein Problem.");
    body.anrede = await chat.ask({ type: "choice", options: [{ value: "du", label: "Du ist gut" }, { value: "sie", label: "Lieber Sie" }] });
  } else {
    await chat.say("Lass uns deine Lebenslage auffrischen.");
  }

  // Mit KI führt Pearl das Gespräch selbst; ohne KI läuft der feste Ablauf
  if (!(ki && await kiGespraech(chat, "intro"))) {
    await chat.say("Was gehört gerade zu deinem Leben? Tipp alles an, was passt.");
    const sits = catalog.flatMap((g) => g.situations);
    const multi = await chat.ask({ type: "multi", options: sits.map((x) => ({ value: x.id, label: x.label })), value: me.preferences?.lebenslagen ?? [], addOwn: true, send: "Das passt" });
    body.situations = multi?.values ?? [];
    body.eigene = multi?.own ?? [];

    const qs = questions.filter((q) => body.situations.includes(q.situation) && !(me.preferences?.antworten ?? {})[q.id]);
    if (qs.length) await chat.say(qs.length > 1 ? "Ein paar kurze Rückfragen. Alles darf offen bleiben." : "Eine kurze Rückfrage.");
    for (const q of qs) {
      await chat.say(q.text);
      const a = await chat.ask({ type: q.type, placeholder: q.placeholder ?? "", skip: "Weiß ich gerade nicht" });
      if (a !== null) body.antworten[q.id] = a;
    }

    await chat.say("Was beschäftigt dich gerade, oder was hast du vor? Ganz egal, wie groß oder klein.");
    body.anliegen = (await chat.ask({ type: "longtext", placeholder: ANLIEGEN_BEISPIELE[Math.floor(Math.random() * ANLIEGEN_BEISPIELE.length)], skip: "Gerade nichts" })) ?? "";
    if (body.anliegen) await chat.say("Danke, dass du mir das erzählst. Darauf komme ich zurück.");
  }

  await chat.say("Und wie oft soll ich mich melden?");
  body.ruhe = await chat.ask({ type: "choice", options: [{ value: "wenig", label: "Nur wenn es zählt" }, { value: "normal", label: "Normal" }, { value: "viel", label: "Gern öfter" }] });

  const r = await api("/api/onboarding", { method: "POST", body });
  haptic("stark");
  document.querySelector(".intro")?.classList.add("done");
  await chat.say(`Fertig. ${r.areas ? `Ich habe ${r.areas} Lebensbereich${r.areas === 1 ? "" : "e"} angelegt` : "Wir starten ganz leicht"}${r.tasks ? ` und ${r.tasks} Aufgabe${r.tasks === 1 ? "" : "n"} notiert` : ""}.`);
  await chat.say("Deine Pearl wächst mit jedem Gespräch und allem, was du ihr gibst.");
  me = await api("/api/me"); setzeBereichArten(me.bereichArten);
  const wartet = location.hash.match(/^#(vorhaben\/[0-9a-f-]{36})$/)?.[1];
  let go2;
  if (!wartet && !again) {
    const e = await api("/api/einrichtung").catch(() => null);
    if (e?.offen.length) {
      await chat.say(`Noch kurz verbinden: ${listeUnd(e.offen.map((id) => SCHRITT[id].kurz))}. Dann arbeite ich im Hintergrund für dich. Jeden Schritt kannst du auf später schieben.`);
      go2 = await chat.ask({ type: "choice", options: [{ value: "einrichtung", label: "Jetzt verbinden" }, { value: "jetzt", label: "Später" }] });
    }
  }
  go2 ??= await chat.ask({ type: "choice", options: wartet ? [{ value: wartet, label: "Zum Vorhaben" }] : [{ value: "karte", label: "Pearl ansehen" }, { value: "jetzt", label: "Los geht's" }] });
  $tabs.hidden = true;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  go(go2);
}

/**
 * Ein Gespräch, das die KI führt: Sie stellt Fragen, reagiert auf Antworten und legt an, was sie erfährt.
 * Gibt false zurück, wenn die KI gerade nicht kann (dann übernimmt der feste Ablauf).
 */
async function kiGespraech(chat, modus, { thema = "", onTurn, onStart } = {}) {
  let state;
  chat.thinking(true);
  try { state = await api(`/api/kennenlernen?modus=${modus}${thema ? `&thema=${encodeURIComponent(thema)}` : ""}`); } catch { return false; }
  finally { chat.thinking(false); }
  onStart?.(state);
  if (!state.ki || !state.card) return false;
  let schritt = 0;
  while (state.card && document.body.contains(chat.root)) {
    const card = state.card;
    await chat.say(card.text);
    const a = await chat.ask({ type: card.type, options: card.options ?? [], placeholder: card.placeholder ?? "", skip: modus === "intro" ? "Lieber nicht" : "Überspringen", free: true, lang: langVon(meineSprache()) });
    const frage = card.id.startsWith("ki-") ? { text: card.text, type: card.type, topic: card.topic, options: card.options ?? [], sig: card.sig } : undefined;
    let r;
    chat.thinking(true);
    try { r = await api(`/api/kennenlernen/${card.id}`, { method: "POST", body: { ...(a === null ? { skip: true } : { answer: a }), thema, modus, schritt, frage } }); }
    catch (err) { chat.thinking(false); await chat.say(err.message); continue; }
    chat.thinking(false);
    schritt++;
    state = r;
    const bits = [];
    if (a !== null) {
      if (r.effect.area) bits.push(`Neuer Bereich „${r.effect.area}“`);
      if (r.effect.actor) bits.push(`${r.effect.actor} ist jetzt in deinem Netz`);
      if (r.effect.task) bits.push(`Aufgabe „${r.effect.task}“ notiert`);
      if (bits.length) haptic("stark");
    }
    await onTurn?.(r, a);
    const acks = ["Gemerkt.", "Danke.", "Okay, notiert.", "Gut zu wissen.", "Alles klar."];
    const reaction = r.reaction || (a !== null ? acks[Math.floor(Math.random() * acks.length)] : "");
    if (reaction) await chat.say(reaction, { delay: 350 });
    if (bits.length) await chat.say(`${bits.join(", ")}.`, { delay: 250 });
  }
  return true;
}

// ---------- Du: Netz und Kennenlernen ----------
let netz = null;
/** Welches Kennenlern-Thema passt zu einem Lebensbereich im Netz? */
const BEREICH_THEMA = { wohnen: "Wohnen", arbeit: "Arbeit", "arbeit & steuern": "Arbeit", steuern: "Arbeit", ausbildung: "Arbeit", karriere: "Arbeit", rente: "Arbeit", lernen: "Ziele",
  finanzen: "Geld", geld: "Geld", sparen: "Geld", familie: "Menschen", pflege: "Menschen", menschen: "Menschen", gesundheit: "Gesundheit", sport: "Gesundheit",
  mobilität: "Unterwegs", dokumente: "Unterwegs", unterwegs: "Unterwegs", freizeit: "Freizeit", haustier: "Freizeit", ziele: "Ziele", alltag: "Alltag" };
const themaZuBereich = (name) => BEREICH_THEMA[String(name).toLowerCase()] ?? null;
/** Netz: nur das Netz. Ergänzt wird es im Gespräch mit Pearl. */
async function du() {
  netz?.destroy();
  $app.innerHTML = `<div class="top"><button class="back" id="netzback">‹ Übersicht</button>${netzWahl() === "wolke" ? `<label class="netzlinien"><span>Netzlinien</span><input type="checkbox" role="switch" class="pkschalter" id="netzlinien"></label>` : `<span class="needs">Netz</span>`}</div>
    <div class="netzwrap${netzWahl() === "wolke" ? " wolkig" : ""}"><canvas id="netz" aria-label="Netz deines Lebens"></canvas>
      <div class="netzpfad" id="netzpfad" hidden></div>
      <div class="netzinfo" id="netzinfo" hidden></div>
      <button class="netzcenter" id="netzcenter" aria-label="Zentrieren">◎</button></div>
    ${netzWahl() === "wolke" ? `<div class="netzreihe" id="netzreihe" aria-label="Bereiche"></div><div class="netzliste" id="netzliste" hidden></div>` : ""}
    <button class="card netzpearl" id="netzpearl"><span class="orb mini" aria-hidden="true"></span><span class="grow"><b>Mit Pearl ergänzen</b><span class="muted small">Erzähl Pearl von dir, das Netz wächst mit.</span></span><span class="chev" aria-hidden="true">›</span></button>`;
  document.getElementById("netzback").onclick = () => { haptic(); go("jetzt"); };
  // Ergänzen heißt: ins Gespräch, mit einem ersten Satz, den Pearl als Einladung zum Nachfragen versteht
  const ergaenzen = (bereich) => { haptic(); pendingQuestion = bereich ? `Ich möchte dir mehr über ${bereich} erzählen. Frag mich etwas dazu.` : "Lern mich besser kennen. Frag mich etwas über mein Leben."; go("gespraech"); };
  document.getElementById("netzpearl").onclick = () => ergaenzen(netz?.fokus && netz.fokus.type === "bereich" ? netz.fokus.label : null);
  const info = document.getElementById("netzinfo");
  const knoepfe = (label, istBereich, verbindung) => verbindung ? `<button class="small" data-pearl="${esc(verbindung)}">Öffnen</button>` : istBereich ? `<button class="small" data-oeffnen="${esc(label)}">Öffnen</button><button class="small" data-ergaenzen="${esc(label)}">Ergänzen</button>` : "";
  const verdrahten = (el) => {
    el.querySelector("[data-oeffnen]")?.addEventListener("click", (e) => { haptic(); go(`bereich/${encodeURIComponent(e.currentTarget.dataset.oeffnen)}`); });
    el.querySelector("[data-ergaenzen]")?.addEventListener("click", (e) => ergaenzen(e.currentTarget.dataset.ergaenzen));
    el.querySelector("[data-pearl]")?.addEventListener("click", (e) => { haptic(); go(`karte/p/${e.currentTarget.dataset.pearl}`); });
  };
  // Wolke: die Namen stehen nicht im Bild, sondern in einer Reihe darunter. Antippen = hinein; drinnen wählst du, welche Art leuchtet.
  const reiheEl = document.getElementById("netzreihe"), listeEl = document.getElementById("netzliste");
  const ARTEN = { post: "Post", vertrag: "Verträge", aufgabe: "Aufgaben", person: "Menschen", organisation: "Firmen und Ämter", wissen: "Gemerktes", geteilt: "Geteilt", pearl: "Pearls", bereich: "Bereiche" };
  let mehrZeigen = false;
  const reihe = () => {
    if (!reiheEl || !netz) return;
    const chip = (attr, inhalt, an = false) => `<button class="nchip${an ? " an" : ""}" ${attr}>${inhalt}</button>`;
    const punkt = (f) => `<i style="background:${esc(f)}" aria-hidden="true"></i>`;
    if (!netz.fokus) {
      const b = netz.bereicheListe();
      reiheEl.innerHTML = b.length ? b.map((x) => chip(`data-b="${esc(x.id)}"`, `${punkt(x.farbe)}${esc(x.label)}`)).join("") : "";
      reiheEl.hidden = !b.length; listeEl.hidden = true; mehrZeigen = false;
    } else {
      const innen = netz.innenListe(), zahl = {};
      for (const x of innen) zahl[x.type] = (zahl[x.type] ?? 0) + 1;
      const arten = Object.keys(zahl).sort((a, b) => zahl[b] - zahl[a]);
      reiheEl.innerHTML = chip("data-raus", "‹ Alle Bereiche") + (arten.length > 1 ? chip(`data-art=""`, `Alles <span>${innen.length}</span>`, !netz.filter) : "")
        + arten.map((a) => chip(`data-art="${a}"`, `${esc(ARTEN[a] ?? a)} <span>${zahl[a]}</span>`, netz.filter === a)).join("");
      reiheEl.hidden = false;
      const zeige = innen.filter((x) => !netz.filter || x.type === netz.filter), max = mehrZeigen ? 40 : 6;
      listeEl.innerHTML = zeige.length ? `${zeige.slice(0, max).map((x) => `<button class="nzeile${netz.sel?.id === x.id ? " an" : ""}" data-n="${esc(x.id)}">${punkt(x.farbe)}<span class="grow">${esc(x.label)}</span><span class="muted small">${esc(x.typeLabel)}</span></button>`).join("")}
        ${zeige.length > max ? `<button class="nzeile mehr" data-mehr>Noch ${zeige.length - max} weitere</button>` : ""}` : `<p class="muted small">Hier ist noch nichts. Erzähl Pearl davon, dann wächst der Bereich.</p>`;
      listeEl.hidden = false;
    }
    reiheEl.querySelectorAll("[data-b]").forEach((el) => el.onclick = () => { haptic(); netz.zuBereich(el.dataset.b); });
    reiheEl.querySelector("[data-raus]")?.addEventListener("click", () => { haptic(); netz.auftauchen(); });
    reiheEl.querySelectorAll("[data-art]").forEach((el) => el.onclick = () => { haptic(); netz.setFilter(el.dataset.art); mehrZeigen = false; reihe(); });
    listeEl.querySelectorAll("[data-n]").forEach((el) => el.onclick = () => { haptic(); netz.waehle(el.dataset.n); });
    listeEl.querySelector("[data-mehr]")?.addEventListener("click", () => { haptic(); mehrZeigen = true; reihe(); });
  };
  let netzSpiel = () => {};
  netz = new Netz(document.getElementById("netz"), {
    onGame: (e) => netzSpiel(e),
    // Eingetaucht: oben steht, wo du bist, der Knopf führt zurück zu dir
    onFokus: (f) => {
      const c = document.getElementById("netzcenter"), pfad = document.getElementById("netzpfad");
      c.textContent = f ? "←" : "◎"; c.setAttribute("aria-label", f ? "Zurück zu dir" : "Zentrieren");
      pfad.hidden = !f;
      reihe();
      const karte = document.getElementById("netzpearl");
      if (reiheEl && karte) karte.querySelector(".grow").innerHTML = f && !f.verbindung ? `<b>Mehr über ${esc(f.label)} erzählen</b><span class="muted small">Pearl fragt nach, der Bereich wächst mit.</span>` : `<b>Mit Pearl ergänzen</b><span class="muted small">Erzähl Pearl von dir, das Netz wächst mit.</span>`;
      if (!f) return;
      // Wolke: oben nur, wo du bist, und Öffnen. Zurück geht es über die Reihe unten, Ergänzen über die Karte darunter.
      if (reiheEl && f) {
        pfad.innerHTML = `<b><i class="pfadpunkt" style="background:${esc(f.farbe)}" aria-hidden="true"></i>${esc(f.label)}</b><span class="muted">${f.verbindung ? `${f.anzahl} geteilt` : f.anzahl ? `${f.anzahl} ${f.anzahl === 1 ? "Punkt" : "Punkte"}` : "noch leer"}</span>${f.verbindung ? knoepfe(f.label, true, f.verbindung) : `<button class="small" data-oeffnen="${esc(f.label)}">Öffnen</button>`}`;
        verdrahten(pfad);
        return;
      }
      pfad.innerHTML = `<button class="pfadzurueck" data-raus>Du</button><span aria-hidden="true">›</span><b><i class="pfadpunkt" style="background:${esc(f.farbe)}" aria-hidden="true"></i>${esc(f.label)}</b><span class="muted">${f.verbindung ? `${f.anzahl} geteilt` : `${f.anzahl} ${f.anzahl === 1 ? "Punkt" : "Punkte"}`}</span>${knoepfe(f.label, true, f.verbindung)}`;
      pfad.querySelector("[data-raus]").onclick = () => { haptic(); netz.auftauchen(); };
      verdrahten(pfad);
    },
    onSelect: (n) => {
      listeEl?.querySelectorAll("[data-n]").forEach((el) => el.classList.toggle("an", el.dataset.n === n?.id));
      info.hidden = !n;
      if (!n) return;
      info.innerHTML = `<b>${esc(n.label)}</b><span>${esc(n.typeLabel)}${n.links ? ` · ${n.links} Verbindung${n.links === 1 ? "" : "en"}` : ""}${n.gespraeche ? ` · ${n.gespraeche} ${n.gespraeche === 1 ? "Gespräch" : "Gespräche"}` : ""}</span>${knoepfe(n.label, n.type === "bereich", n.type === "pearl" ? n.verbindung : null)}`;
      verdrahten(info);
    },
  });
  document.getElementById("netzcenter").onclick = () => { haptic(); netz.recenter(); };
  const linienSchalter = document.getElementById("netzlinien");
  if (linienSchalter) { linienSchalter.checked = netz.linien; linienSchalter.onchange = () => { haptic(); netz.setLinien(linienSchalter.checked); }; }
  // Geheim: „Entwirren“ (Pearls Kugel lange halten)
  const sek = (ms) => (ms / 1000).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const center = document.getElementById("netzcenter");
  netzSpiel = (e) => {
    if (e.type === "klein") { info.hidden = false; info.innerHTML = `<b>Psst.</b><span>Dein Netz ist noch zu klein zum Entwirren. Erzähl mir mehr von dir.</span>`; return; }
    if (e.type === "start") { center.textContent = "×"; center.setAttribute("aria-label", "Spiel beenden"); }
    if (e.type === "start" || e.type === "zug") {
      info.hidden = false;
      info.innerHTML = `<b>Entwirren</b><span>${e.kreuzungen === 1 ? "Noch eine Kreuzung" : `Noch ${e.kreuzungen} Kreuzungen`}. Zieh die Punkte, bis sich nichts mehr kreuzt.</span><i class="spielbar" style="--p:${e.start ? 1 - e.kreuzungen / e.start : 0}"></i>`;
    }
    if (e.type === "geschafft") {
      const key = `unnoise-entwirren-${e.links}`;
      const alt = Number(localStorage.getItem(key)) || 0, neu = !alt || e.ms < alt;
      if (neu) localStorage.setItem(key, String(Math.round(e.ms)));
      chime("fertig");
      info.innerHTML = `<b>Entwirrt in ${sek(e.ms)} Sekunden.</b><span>${neu ? (alt ? "Neue Bestzeit!" : "Deine erste Bestzeit.") : `Bestzeit: ${sek(alt)} Sekunden.`} ${e.start} Kreuzungen gelöst.</span>`;
    }
    if (e.type === "ende") { center.textContent = "◎"; center.setAttribute("aria-label", "Zentrieren"); info.hidden = true; }
  };
  await netz.set(await api("/api/netz"));
  reihe();
}

/** Gesundheitsfragen nur nach ausdrücklicher Einwilligung (Art. 9 DSGVO). */
async function einwilligungFrage(chat, thema) {
  const st = await api("/api/einwilligungen");
  await chat.say("Gesundheit ist besonders privat. Bevor ich dazu etwas frage, brauche ich dein ausdrückliches Okay.");
  const box = document.createElement("div");
  box.className = "einwilligung";
  box.innerHTML = `<p>${esc(st.gesundheit.text)}</p>
    <label class="row"><input type="checkbox" id="ewok"> Ja, ich willige ein.</label>
    <div class="row small"><button class="primary" id="ewgo" disabled>Weiter</button><button id="ewnein">Lieber nicht</button></div>`;
  chat.root.appendChild(box);
  const ok = box.querySelector("#ewok"), go_ = box.querySelector("#ewgo");
  ok.onchange = () => { go_.disabled = !ok.checked; };
  box.querySelector("#ewnein").onclick = async () => { haptic(); box.remove(); await chat.say("Alles klar, dann lassen wir Gesundheit weg. Du kannst das jederzeit in den Einstellungen ändern."); };
  go_.onclick = async () => {
    go_.disabled = true;
    try { await api("/api/einwilligungen/gesundheit", { method: "POST", body: { einwilligen: true } }); haptic("leicht"); du(thema); }
    catch (err) { go_.disabled = false; await chat.say(err.message); }
  };
}

/** Mehr: Einwilligung zu Gesundheitsdaten ansehen, erteilen, widerrufen. */
async function wireEinwilligung() {
  const el = document.getElementById("ewcard"); if (!el) return;
  const st = (await api("/api/einwilligungen")).gesundheit;
  const seit = st.seit ? new Date(st.seit).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" }) : "";
  el.innerHTML = `<h3>Gesundheitsdaten</h3>
    <p class="muted">${st.aktiv ? `Du hast am ${esc(seit)} eingewilligt, dass Pearl Angaben zu deiner Gesundheit speichert.` : "Pearl fragt nichts zu deiner Gesundheit, solange du nicht einwilligst."}</p>
    <details><summary>Wortlaut der Einwilligung</summary><p class="muted">${esc(st.text)}</p></details>
    <div class="row small">${st.aktiv ? `<button class="danger" id="ewweg">Widerrufen und Antworten löschen</button>` : `<button id="ewja">Einwilligen</button>`}</div>
    <div class="err" id="ewerr"></div>`;
  el.querySelector("#ewja")?.addEventListener("click", async (e) => {
    const b = e.currentTarget;
    // Ausdrücklich: erst den Wortlaut zeigen, dann ein zweiter Tipp
    if (b.dataset.sicher !== "1") { b.dataset.sicher = "1"; el.querySelector("details")?.setAttribute("open", ""); b.textContent = "Ja, ich willige ein"; return; }
    try { await api("/api/einwilligungen/gesundheit", { method: "POST", body: { einwilligen: true } }); haptic("leicht"); wireEinwilligung(); }
    catch (err) { document.getElementById("ewerr").textContent = err.message; }
  });
  el.querySelector("#ewweg")?.addEventListener("click", async (e) => {
    const b = e.currentTarget;
    if (b.dataset.sicher !== "1") { b.dataset.sicher = "1"; b.textContent = "Sicher? Nochmal tippen"; return; }
    try { await api("/api/einwilligungen/gesundheit", { method: "DELETE" }); haptic(); wireEinwilligung(); }
    catch (err) { document.getElementById("ewerr").textContent = err.message; }
  });
}

/** Einstellungen › Pearl: was Pearl selbst darf. Kein Stufenwahl-Regler mehr: Vertrauen wächst je Art, im Moment. */
function selbstHtml() {
  const termine = me?.preferences?.selbst?.termine === true;
  const zeile = (titel, text, rechts) => `<div class="item selbstzeile"><span class="grow"><b>${titel}</b><span class="muted small">${text}</span></span>${rechts}</div>`;
  const fest = (t) => `<span class="zpill info">${t}</span>`;
  return `<div class="card list freiheit selbst"><h3>Was Pearl selbst darf</h3>
    ${zeile("Ablegen und Fristen merken", "Ordnet ein und erinnert dich. Du kannst alles verschieben.", fest("Macht Pearl"))}
    ${zeile("Termine eintragen", termine ? "Trägt direkt in deinen Kalender ein." : "Schlägt vor, du sagst Ja.", `<input type="checkbox" role="switch" class="pkschalter" data-selbst="termine" aria-label="Termine selbst eintragen" ${termine ? "checked" : ""}>`)}
    ${zeile("Briefe, Mails und Kündigungen", "Bereitet vor, raus geht es erst mit deinem Ja.", fest("Immer dein Ja"))}
    ${zeile("Geld", "Überweisen und bezahlen machst du selbst.", fest("Nur du"))}
    <p class="muted small">Wenn Pearl etwas öfter für dich vorbereitet, fragt sie einmal, ob sie es künftig selbst erledigen darf.</p></div>`;
}
function wireSelbst(host, neu) {
  host.querySelectorAll("[data-selbst]").forEach((el) => el.onchange = async () => {
    haptic();
    try { await api("/api/selbst", { method: "PUT", body: { art: el.dataset.selbst, an: el.checked } }); me = await api("/api/me"); setzeBereichArten(me.bereichArten); }
    catch { el.checked = !el.checked; }
    neu();
  });
}
function freiheitKarte(host) {
  if (!host) return;
  host.innerHTML = selbstHtml();
  wireSelbst(host, () => freiheitKarte(host));
}

async function duMore() {
  const [b, vt, rd, tr] = await Promise.all([api("/api/briefing"), api("/api/vertraege").catch(() => null), an("radar") && frei("radar") ? api("/api/radar").catch(() => null) : null, an("tresor") ? api("/api/tresor").catch(() => null) : null]);
  const [hh, vl, zl] = await Promise.all([an("haushalt") ? api("/api/haushalt").catch(() => null) : null, api("/api/vorhaben").catch(() => null), an("ziele") ? api("/api/ziele").catch(() => null) : null]);
  const host = document.getElementById("dumore");
  if (!host) return;
  const vf = vt?.naechsteFrist;
  host.innerHTML = `<button class="card vteaser" data-go="vertraege"><span class="label">Verträge &amp; Fixkosten</span>
      <span class="vsum small"><b>${vt ? esc(String(Math.round(vt.summe.monatlichCents / 100))) : "–"}</b><span>€ im Monat</span></span>
      <span class="muted small">${vt?.summe.anzahl ? `${vt.summe.anzahl} ${vt.summe.anzahl === 1 ? "Vertrag" : "Verträge"}${vf ? ` · nächste Frist ${esc(fristText(vf))}` : ""}` : "Trag deine Verträge ein, ich behalte die Fristen im Blick."}</span><span class="chev" aria-hidden="true">›</span></button>
    ${zl ? zieleTeaser(zctx(), zl) : ""}
    ${rd ? radarTeaser(rd) : ""}
    ${tr ? tresorTeaser(tr) : ""}
    ${hh ? haushaltTeaser(hh) : ""}
    ${vl ? vorhabenTeaser(vl) : ""}
    <div id="gedaechtnis"></div><div id="absenderregeln"></div>
    ${b.bereiche.length ? `<h2 class="plain">Deine Bereiche</h2><div class="areas">${b.bereiche.map((a) => { const [bg, fg] = areaColor(a.name); return `<div class="area" style="background:${bg};color:${fg}"><b>${esc(a.name)}</b><span>${esc(a.naechstes ? `Als Nächstes: ${a.naechstes}` : a.offen ? `${a.offen} offen` : "Alles ruhig.")}</span>${a.kontakte ? `<span class="small">${a.kontakte} ${a.kontakte === 1 ? "Kontakt" : "Kontakte"}</span>` : ""}</div>`; }).join("")}</div>` : ""}
    <div id="selbstdu">${selbstHtml()}</div>`;
  wireSelbst(host, () => duMore());
  host.querySelectorAll("[data-go]").forEach((el) => el.onclick = () => { haptic(); go(el.dataset.go); });
  gedaechtnisKarte(document.getElementById("gedaechtnis")).catch(() => {});
  absenderRegelnKarte(sctx(), document.getElementById("absenderregeln")).catch(() => {});
  sprechweiseKarte(document.getElementById("sprechweise")).catch(() => {});
}

const QUELLE = { gespraech: "aus dem Gespräch", kennenlernen: "aus dem Kennenlernen", du: "von dir", festigen: "aus einem früheren Gespräch" };
/** „Was Pearl über dich weiß“: alles sehen, korrigieren, als privat markieren oder löschen. Früheres bleibt als Verlauf. */
async function gedaechtnisKarte(host) {
  if (!host) return;
  const g = await api("/api/gedaechtnis");
  const datum = (d) => new Date(d).toLocaleDateString("de-DE", { day: "numeric", month: "short", year: "numeric" });
  const zeile = (x) => `<div class="item gzeile" data-gid="${esc(x.id)}"><div class="grow"><span class="gtext">${esc(x.text)}</span>
      <span class="muted small">${esc(QUELLE[x.quelle] ?? "")} · ${esc(datum(x.seit))}${x.bereich ? ` · ${esc(x.bereich)}` : ""}${x.privat ? " · privat" : ""}</span></div>
      <button class="small" data-gaendern>ändern</button><button class="small" data-gweg aria-label="Löschen">×</button></div>`;
  host.innerHTML = `<h2 class="plain">Was Pearl über dich weiß</h2>
    <section class="card list gedaechtnis">
      ${g.aktuell.length ? g.aktuell.map(zeile).join("") : `<p class="muted">Noch nichts. Pearl merkt sich mit der Zeit, was du im Gespräch über dich erzählst. Alles steht dann hier, und du kannst es jederzeit ändern oder löschen.</p>`}
      <form class="row nowrap" id="gneu"><input name="text" maxlength="300" placeholder="Etwas, das Pearl wissen soll …"><button>Merken</button></form>
      ${g.frueher.length ? `<details><summary class="muted small">Früher (${g.frueher.length})</summary>${g.frueher.map((x) => `<p class="muted small">${esc(x.text)} · bis ${esc(datum(x.ersetztAm))}</p>`).join("")}</details>` : ""}
    </section>
    <section class="card list">
      <label class="zrow"><input type="checkbox" id="gerinnern" ${g.erinnern === "bedeutung" ? "checked" : ""}><span><b>Erinnern wie ein Gehirn</b><span class="muted small">Neu. Pearl holt sich die Erinnerungen, die zur Frage passen, statt einfach die neuesten. Morgens ordnet sie die Gespräche vom Vortag und behält das Wichtige.</span></span></label>
    </section>`;
  host.querySelector("#gerinnern").onchange = async (e) => {
    haptic();
    try { await api("/api/vorlieben", { method: "PATCH", body: { erinnern: e.target.checked ? "bedeutung" : "neueste" } }); } catch (err) { e.target.checked = !e.target.checked; alert(err.message); }
  };
  host.querySelector("#gneu").onsubmit = async (e) => {
    e.preventDefault();
    const text = e.target.text.value.trim();
    if (!text) return;
    haptic();
    try { await api("/api/gedaechtnis", { method: "POST", body: { text } }); gedaechtnisKarte(host); } catch (err) { alert(err.message); }
  };
  host.querySelectorAll("[data-gweg]").forEach((b) => b.onclick = async () => {
    const id = b.closest("[data-gid]").dataset.gid;
    haptic();
    try { await api(`/api/gedaechtnis/${id}`, { method: "DELETE" }); gedaechtnisKarte(host); } catch (err) { alert(err.message); }
  });
  host.querySelectorAll("[data-gaendern]").forEach((b) => b.onclick = () => {
    const z = b.closest("[data-gid]"), x = g.aktuell.find((y) => y.id === z.dataset.gid);
    z.innerHTML = `<form class="grow gform" style="display:grid;gap:6px"><input name="text" maxlength="300" value="${esc(x.text)}">
      <label class="small"><input type="checkbox" name="privat" ${x.privat ? "checked" : ""}> privat (Pearl spricht es nur an, wenn du davon anfängst)</label>
      <div class="row"><button class="primary small">Speichern</button><button type="button" class="small" data-abbruch>Abbrechen</button></div></form>`;
    z.querySelector("[data-abbruch]").onclick = () => gedaechtnisKarte(host);
    z.querySelector("form").onsubmit = async (e) => {
      e.preventDefault();
      try { await api(`/api/gedaechtnis/${x.id}`, { method: "PATCH", body: { text: e.target.text.value, privat: e.target.privat.checked } }); gedaechtnisKarte(host); }
      catch (err) { alert(err.message); }
    };
  });
}

/** Fragebaum ohne KI (gleiches Verhalten wie bisher). */
async function treeLoop(chat, state, thema, onTurn) {
  const acks = ["Gemerkt.", "Danke.", "Okay, notiert.", "Gut zu wissen.", "Alles klar."];
  while (state.card && document.body.contains(chat.root)) {
    const card = state.card;
    await chat.say(card.text);
    const a = await chat.ask({ type: card.type, options: card.options ?? [], placeholder: card.placeholder ?? "", skip: "Überspringen", free: true, lang: langVon(meineSprache()) });
    let r;
    try { r = await api(`/api/kennenlernen/${card.id}`, { method: "POST", body: a === null ? { skip: true, thema } : { answer: a, thema } }); }
    catch (err) { await chat.say(err.message); continue; }
    state = r;
    await onTurn(r, a);
    if (a !== null) {
      const bits = [];
      if (r.effect.area) bits.push(`Neuer Bereich „${r.effect.area}“`);
      if (r.effect.actor) bits.push(`${r.effect.actor} ist jetzt in deinem Netz`);
      if (r.effect.task) bits.push(`Aufgabe „${r.effect.task}“ notiert`);
      if (bits.length) haptic("stark");
      await chat.say(bits.length ? `${acks[Math.floor(Math.random() * acks.length)]} ${bits.join(", ")}.` : acks[Math.floor(Math.random() * acks.length)], { delay: 350 });
    }
  }
}

// ---------- Tabs ----------
let me = null;
/** Kern ist immer an; Module aus der „Bald“-Liste nur, wenn eingeschaltet. */
const an = (f) => !!me?.features?.includes(f);
/** Tarif: schaltet der gebuchte Tarif (oder die Testphase) die Funktion frei? Ohne Angabe vom Server gilt: offen. */
const frei = (f) => !me?.freigabe || me.freigabe.frei.includes(f);
const sperre = (f) => me?.freigabe?.gesperrt?.find((g) => g.id === f);
/** Gesperrte Funktion: ruhig sagen, ab welchem Tarif es sie gibt, mit Weg zu den Tarifen. */
function sperrKarte(f, text) {
  const g = sperre(f);
  if (!g) return "";
  return `<button class="card haette sperrkarte" data-go="plan"><span class="grow"><b>${esc(g.name)} gibt es ab ${esc(g.abName)}.</b><span class="muted small">${esc(text)}</span></span><span class="chev" aria-hidden="true">›</span></button>`;
}
/** Helfer für Ziele (ziele.js). */
/** Wohin „Zurück“ aus Sammlungen führt: dorthin, wo man herkam (Übersicht, Bereich oder Suche). */
let hub = "jetzt";
/** Helfer für Deine Pearl (pearl.js). */
const pctx = () => ({ $app, api, esc, haptic, go });
const zctx = () => ({ $app, api, esc, scrib, haptic, chime, reward, go: (t) => go(t === "du" ? hub : t), eur, fmtDate });
const sctx = () => ({ api, esc, haptic, chime, go, areaColor, calm });
const actx = () => ({ $app, api, esc, haptic, chime, go, areaColor, calm, top,
  frag: (q) => { pendingQuestion = q; go("gespraech"); }, durchsehen: (danach) => durchsehen(sctx(), { danach }) });
/** Helfer für Handeln (handeln.js): Zurück dorthin, wo man herkam. */
const hctx = () => ({ $app, api, esc, haptic, chime, reward, eur, zurueck: () => go(hub),
  erledigt: async (o, titel) => {
    try { await api(`/api/obligations/${o.id}`, { method: "PATCH", body: { status: "erledigt" } }); } catch (err) { return alert(err.message); }
    reward(titel || LOB[Math.floor(Math.random() * LOB.length)], o.title, { undo: async () => { await api(`/api/obligations/${o.id}`, { method: "PATCH", body: { status: "offen" } }); }, after: () => go(hub) });
  },
  kuendigeVertrag: async (vid) => { const v = (await api("/api/vertraege")).vertraege.find((x) => x.id === vid); if (v) kuendigen(v); else go("vertraege"); } });
/** Helfer für „Gibt's was Neues?“ und das Tagebuch (tagesfrage.js). */
const tctx = () => ({ $app, api, esc, haptic, chime, go, top, pearlKarte,
  erzaehlen: (text) => { pendingQuestion = text; pendingTagesfrage = true; go("gespraech"); } });
/** Helfer für die Richtung (richtung.js). */
const rctx = () => ({ $app, api, esc, haptic, chime, go, top, pearlKarte, frag: (q) => { pendingQuestion = q; go("gespraech"); } });
const views = { richtung: () => richtungSeite(rctx()), tagebuch: () => tagebuchSeite(tctx()), "tagebuch/schreiben": () => tagebuchSchreiben(tctx()), aufraeumen: () => aufraeumen(actx()), "eingang/aus": () => eingang(true), durchsehen: async () => { await jetzt(); durchsehen(sctx(), { danach: () => go("jetzt") }); }, karte: () => pearlSeite(pctx()), "karte/gestalten": () => pearlGestalten(pctx()), "karte/zeigen": () => pearlZeigen(pctx()), "karte/freigabe": () => pearlFreigabe(pctx()), aktivitaet: () => protokoll(), neu: () => neuBeiUnnoise(), ziele: () => zieleAnsicht(zctx()), jetzt: gespraech, gespraech, pearl: pearlRaum, uebersicht: jetzt, zeit, aufgaben: zeit, du, eingang, mehr, suche: async () => suche(true), vertraege, radar: geldRadar, einrichtung: () => einrichtung(), tresor, haushalt, vorhaben, gruenderplatz, rueckmeldung, beta: betaAdmin, creator: partnerAdmin, kikosten: kiKosten };
/** Wohin „Zurück“ führt: die Seiten, die man von hier aus aufgerufen hat. Ohne Tabs gibt es nur das Gespräch und den Weg dorthin zurück. */
const VERLAUF = [];
function go(tab) {
  if (tab !== "du") { netz?.destroy(); netz = null; }
  if (tab === "jetzt" || tab === "gespraech") VERLAUF.length = 0;
  else if (VERLAUF.at(-1) !== tab) VERLAUF.push(tab);
  location.hash = tab;
  if (/^(jetzt|suche|bereich\/)/.test(tab)) hub = tab;
  document.body.dataset.view = tab.split("/")[0];
  const reiter = tab.startsWith("bereich/") || tab.startsWith("akte/") || tab === "du" || tab.startsWith("eingang") || tab === "durchsehen" || tab === "aufraeumen" || tab.startsWith("tagebuch") ? "jetzt" : tab.startsWith("handeln/") ? (hub.startsWith("suche") ? "suche" : "jetzt") : tab;
  for (const b of $tabs.querySelectorAll("button")) b.classList.toggle("on", b.dataset.tab === reiter);
  const vh = tab.match(/^vorhaben\/([0-9a-f-]{36})$/), vl = tab.match(/^v\/([A-Za-z0-9]{8,40})$/);
  const zh = tab.match(/^ziele\/([0-9a-f-]{36})$/), bh = tab.match(/^bereich\/(.+)$/);
  const hd = tab.match(/^handeln\/([0-9a-f-]{36})$/);
  const ak = tab.match(/^akte\/([^/]+)\/([^/]+)$/);
  const pkv = tab.match(/^karte\/p\/([0-9a-f-]{36})$/), pkc = tab.match(/^pk\/([A-Za-z0-9]{6})$/);
  const gesperrt = { radar: "radar", tresor: "tresor", haushalt: "haushalt", ziele: "ziele" }[zh ? "ziele" : tab];
  const view = tab === "radar" && an("radar") && !frei("radar") ? () => mehr().then(() => document.getElementById("plan")?.scrollIntoView({ block: "start" }))
    : gesperrt && !an(gesperrt) ? () => mehr().then(() => document.getElementById("bald")?.scrollIntoView({ block: "center" }))
    : tab === "plan" ? () => mehr().then(() => document.getElementById("plan")?.scrollIntoView({ block: "start" }))
    : hd ? () => handeln(hctx(), hd[1])
    : ak ? () => akteSeite(decodeURIComponent(ak[1]), decodeURIComponent(ak[2]))
    : pkv ? () => pearlVerbindung(pctx(), pkv[1]) : pkc ? () => pearlCode(pctx(), pkc[1].toUpperCase())
    : bh ? () => bereichSeite(decodeURIComponent(bh[1])) : zh ? () => zielDetail(zctx(), zh[1]) : vh ? () => vorhabenDetail(vh[1]) : vl ? () => vorhabenLink(vl[1]) : views[tab] ?? gespraech;
  const nr = ++ansichtNr;
  view().then(() => { if (nr === ansichtNr) stagger(); }).catch((e) => {
    // Eine Ansicht, die man schon verlassen hat, darf die neue nicht überschreiben
    if (nr !== ansichtNr || e.message === "abgemeldet") return;
    console.error(e);
    $app.innerHTML = `<div class="card fehlerkarte"><b>Das hat gerade nicht geklappt.</b><p class="muted">${esc(e.status ? e.message : "Lade die Ansicht einfach nochmal.")}</p><button class="primary" id="nochmal">Nochmal laden</button></div>`;
    document.getElementById("nochmal").onclick = () => go(tab);
  });
}
/** Zählt Ansichtswechsel, damit ein spätes Ergebnis einer alten Ansicht nichts mehr anrichtet. */
let ansichtNr = 0;
$tabs.onclick = (e) => { const b = e.target.closest("button"); if (b) { haptic(); go(b.dataset.tab); } };
matchMedia("(min-width: 900px)").addEventListener("change", () => { if ((location.hash.slice(1) || "jetzt") === "jetzt" && !$tabs.hidden) go("jetzt"); });
$app.addEventListener("click", (e) => { if (e.target.closest("[data-avatar]")) { haptic(); go("mehr"); } if (e.target.closest("[data-suche]")) { haptic(); go("suche"); }
  if (e.target.closest("[data-chat]")) { haptic(); go("jetzt"); }
  if (e.target.closest("[data-zurueck]")) { haptic(); VERLAUF.pop(); go(VERLAUF.pop() ?? "jetzt"); } });

async function start() {
  // Creator-Einblick ohne Anmeldung
  const pe = location.hash.match(/^#partner\/([A-Za-z0-9_-]{16,40})$/);
  if (pe) return partnerEinblick(pe[1]);
  // Creator-Link #code/LENA: merken, bis jemand ein Konto hat oder bucht
  const cl = location.hash.match(/^#code\/([A-Za-z0-9]{3,20})$/);
  if (cl) { try { localStorage.setItem("creatorCode", cl[1].toUpperCase()); } catch {} history.replaceState(null, "", location.pathname + location.search); }
  // Pearl-Link #pk/CODE: merken, bis jemand angemeldet ist
  const pkl = location.hash.match(/^#pk\/([A-Za-z0-9]{6})$/);
  if (pkl) { try { localStorage.setItem("pkCode", pkl[1].toUpperCase()); } catch {} }
  try { me = await api("/api/me"); setzeBereichArten(me.bereichArten); } catch { return; }
  await creatorCodeUebernehmen();
  sound.on = me.preferences?.toene !== false;
  zugang();
  ladeSprachen();
  if (!me.preferences?.onboarded) return onboarding();
  if (await nochImKennenlernen()) { $tabs.hidden = true; return ankommenStarten("lernen"); }
  $tabs.hidden = true;
  // Schnellaktionen vom App-Symbol
  const h = location.hash.slice(1);
  if (h === "sprechen") { pendingVoice = true; location.hash = "gespraech"; }
  if (h === "fokus") { location.hash = "jetzt"; setTimeout(() => fokus(), 300); }
  // Rückkehr vom Bank-Login: #vertraege?bank=ok
  const bankBack = h.match(/^vertraege\?bank=(\w+)/);
  if (bankBack) { pendingBank = bankBack[1]; history.replaceState(null, "", "#vertraege"); }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  let pkCode = null;
  try { pkCode = localStorage.getItem("pkCode"); localStorage.removeItem("pkCode"); } catch {}
  go(pkCode ? `pk/${pkCode}` : location.hash.slice(1) || "jetzt");
}


function askBar() {
  return `<form class="ask" id="ask"><input name="q" placeholder="Frag Pearl etwas" autocomplete="off">
    ${(window.SpeechRecognition || window.webkitSpeechRecognition) ? `<button type="button" class="icon micbtn" id="voice" aria-label="Sprechen"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg></button>` : ""}
    <button type="button" class="icon" id="cam" aria-label="Brief fotografieren"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button></form>`;
}
function wireAsk() {
  if (!document.getElementById("ask")) return;
  document.getElementById("ask").onsubmit = (e) => { e.preventDefault(); const q = e.target.q.value.trim(); if (q) { pendingQuestion = q; go("gespraech"); } };
  document.getElementById("cam").onclick = () => $file.click();
  const v = document.getElementById("voice");
  if (v) v.onclick = () => { pendingVoice = true; go("gespraech"); };
}
let pendingQuestion = null;
let pendingTagesfrage = false;

// ---------- Jetzt ----------
async function jetzt() {
  const b = await api("/api/briefing");
  const hour = new Date().getHours();
  const gruss = hour < 11 ? `Guten ${scrib("Morgen", "var(--p-mint)")}` : hour < 18 ? scrib("Hallo") : `Guten ${scrib("Abend", "var(--p-lav)")}`;
  const f = b.freigabe;
  const freigabe = f ? `<section class="card freigabe-card" aria-label="Freigabe">
      <div class="row spread"><span class="needs">Braucht dein Ja</span>${b.counts.freigaben > 1 ? `<span class="muted">+${b.counts.freigaben - 1} weitere</span>` : ""}</div>
      <h3>${esc(f.title)}</h3>${f.reason ? `<p class="muted">${esc(f.reason)}</p>` : ""}
      <div class="decide"><button class="primary" data-fja="${esc(f.id)}">Ja, erledigen</button><button data-fopen="${esc(f.id)}">Ansehen</button><button class="quiet" data-fnein="${esc(f.id)}">Nein</button></div></section>` : "";
  const n = b.next;
  const next = n ? `<section class="card task-card" data-swipe><div class="row spread">${areaChip(n.lifeArea)}<span class="pill ${n.urgency}">${esc(n.dueLabel ?? "Offen")}</span></div>
      <h3>${esc(n.title)}</h3>${kuemmertChip(n)}${n.sourceExcerpt ? `<p class="muted">${esc(n.sourceExcerpt)}</p>` : ""}
      ${n.sourceDocumentId ? `<button class="srcchip" data-doc="${esc(n.sourceDocumentId)}"><svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg>${n.sourceKind === "mail" ? "Mail ansehen" : "Brief ansehen"}</button>` : ""}
      ${n.handlung ? `<p class="hd-spur">${esc(n.handlung)}</p>` : ""}
      <div class="decide">${n.handeln ? `<button class="primary" data-handeln="${esc(n.id)}">${esc(n.handeln)}</button>` : ""}${n.kind === "kuendigung" ? `<button data-done="${esc(n.id)}" data-title="${esc(n.title)}">Behalten</button>` : `<button class="${n.handeln ? "" : "primary"}" data-done="${esc(n.id)}" data-title="${esc(n.title)}">Erledigt</button>`}</div></section>`
    : !f && !b.counts.dokumente ? ersterBrief()
    : !f ? `<section class="card ok"><div class="check">${PENCHECK}</div><div><h3>${b.counts.erledigtHeute ? "Alles für heute erledigt." : b.ungelesen ? "Bis jetzt nichts Dringendes." : "Heute ist alles im Griff."}</h3><div class="muted">${b.ungelesen && !b.counts.erledigtHeute ? (b.ki === "schlaeft" ? `${b.ungelesen === 1 ? "Ein Brief liegt" : `${b.ungelesen} Briefe liegen`} noch ungelesen. Was davon dringend ist, sieht Pearl.` : `${b.ungelesen === 1 ? "Ein Brief ist" : `${b.ungelesen} Briefe sind`} noch ungelesen, ich lese weiter.`) : b.later ? `Der Rest des Tages gehört dir. Das Nächste ist ${esc(b.later.dueLabel?.toLowerCase())}.` : "Der Rest des Tages gehört dir."}</div></div></section>` : "";
  const done = b.erledigt.length ? `<h2 class="plain">Schon für dich erledigt</h2><div class="card list donelist">${b.erledigt.map((e) =>
      `<div class="item"><span class="dot" aria-hidden="true"></span><div class="grow">${esc(e.text)}</div><span class="muted">${esc(new Date(e.at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }))}</span></div>`).join("")}</div>` : "";
  const w = b.woche;
  const erst = !b.counts.dokumente && !n && !f;
  badge(b.zahlen.heute);
  $app.innerHTML = `${top("Übersicht")}
    <div class="hero${erst || b.ruhemodus ? "" : " kompakt"}">${dayRing(b.counts.erledigtHeute, b.counts.erledigtHeute + b.zahlen.heute)}<button class="pearlpunkte startpearl" id="startpearl" aria-label="Deine Pearl öffnen"><canvas></canvas></button><div><div class="date">${esc(today())}</div><h1 id="gruss">${gruss}${b.name ? `, ${esc(b.name)}` : ""}.</h1>${erst || b.ruhemodus ? `<p class="lead">${esc(b.ruhemodus ? "Ruhemodus ist an. Ich passe auf und melde mich nur, wenn es wirklich zählt." : "Schön, dass du da bist. Erzähl mir, was gerade ansteht, den Rest ordne ich.")}</p>` : ""}</div></div>
    ${erst || b.ruhemodus ? "" : `<div class="pg" id="pg" aria-live="polite"></div>${rauschenOrdnung(b)}`}
    ${erst ? "" : `<div class="tiles"><button class="tile t-heute" data-go="zeit"><b data-count="${b.zahlen.heute}">${b.zahlen.heute}</b><span>heute</span></button><button class="tile t-woche" data-go="zeit"><b data-count="${b.zahlen.woche}">${b.zahlen.woche}</b><span>diese Woche</span></button><button class="tile t-griff" data-go="zeit"><b data-count="${b.zahlen.imGriff}">${b.zahlen.imGriff}</b><span>im Griff</span></button></div>`}
    ${kiNote(b.ki, b.pearlHaette)}${new Date().getDay() === 0 && !b.neu ? `<button class="card sunday" data-rueck><span class="orb mini" aria-hidden="true"></span><span><b>Dein Wochenrückblick ist da</b><span class="muted">Eine Minute, nur Schönes.</span></span></button>` : ""}
    ${erst || b.ruhemodus ? `<div id="rundejetzt"></div>${freigabe}${n ? `<h2 class="plain naechstlabel">Als Nächstes</h2>` : ""}${next}${danachListe(b, n)}` : ""}
    <section class="vorbereitet" aria-label="Für dich vorbereitet"><h2 class="plain">Für dich vorbereitet</h2><div id="sichtenjetzt"></div><div id="aufrjetzt"></div><div id="richtungjetzt"></div><div id="fragejetzt"></div><div id="einrichtjetzt"></div><div id="betajetzt"></div></section>
    <div id="begleitjetzt"></div><div id="haushaltjetzt"></div><div id="zielejetzt"></div>${bereichKarten(b)}${b.counts.offen > 1 ? `<button class="focusbtn" data-fokus><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>Fokus: eins nach dem anderen</button>` : ""}${done}

    ${erst || b.ruhemodus ? `<div class="askdock">${askBar()}</div>` : PG_EINGABE}`;
  if (!erst && !b.ruhemodus) pearlGespraech(b, freigabe);
  wireAsk();
  wireCommon();
  if (aktuellerLook() === "unnoise") { startPearl(pctx(), document.getElementById("startpearl")); entrausche(document.getElementById("gruss"), { proZeichen: 35, verzoegerung: 150 }); }
  if (an("begleiten")) begleitTeaser();
  if (an("haushalt")) haushaltJetzt();
  if (an("ziele")) zieleJetzt(zctx(), document.getElementById("zielejetzt"));
  rundeJetzt();
  const vorb = [
    !erst && einrichtungJetzt(), betaKarte(),
    tagesfrageKarte(tctx(), document.getElementById("fragejetzt")),
    sichtenTeaser(sctx(), document.getElementById("sichtenjetzt")),
    aufraeumenTeaser(actx(), document.getElementById("aufrjetzt")),
    !erst && richtungKarte(rctx(), document.getElementById("richtungjetzt")),
  ];
  Promise.allSettled(vorb).then(() => verdichteVorbereitet());
}

/** „Für dich vorbereitet“: höchstens drei Karten auf einmal, der Rest hinter einer ruhigen Zeile. Verschwindet eine Karte, rückt die nächste nach. */
function verdichteVorbereitet() {
  const sec = document.querySelector(".vorbereitet");
  if (!sec || sec.dataset.beob) return;
  sec.dataset.beob = "1";
  const ordnen = () => {
    const voll = [...sec.children].filter((d) => d.id && d.querySelector(".card"));
    const offen = sec.classList.contains("alle");
    voll.forEach((d, i) => { d.hidden = !offen && i >= 3; });
    let mehr = sec.querySelector(".vorb-mehr");
    const rest = voll.length - 3;
    if (rest > 0 && !offen) {
      if (!mehr) { mehr = document.createElement("button"); mehr.className = "vorb-mehr"; mehr.onclick = () => { haptic(); sec.classList.add("alle"); ordnen(); }; sec.appendChild(mehr); }
      mehr.textContent = rest === 1 ? "Noch eine Sache" : `Noch ${rest} Sachen`;
    } else mehr?.remove();
  };
  ordnen();
  new MutationObserver((m) => { if (m.some((x) => x.target !== sec)) ordnen(); }).observe(sec, { childList: true, subtree: true });
}

/**
 * Pearl spricht zuerst: zwei, drei Sätze statt Kartenstapel, ohne KI aus dem, was schon da ist.
 * Erst was sie abgenommen hat, dann wie es steht, dann genau ein Einstieg.
 */
function pearlRede(b, n, f, lage) {
  const s = [];
  const news = b.woche?.aussortiert ?? 0, post = b.woche?.post ?? 0;
  const ls = lage ? lageSatz(lage) : "";
  if (ls) s.push(ls);
  else if (news + post > 1) s.push(`Diese Woche habe ich ${news + post} Mails für dich sortiert.`);
  const heute = b.counts.rot;
  if (b.ungelesen && b.ki !== "schlaeft") s.push(`${b.ungelesen === 1 ? "Eine lese ich" : `${b.ungelesen} lese ich`} noch.`);
  if (f) s.push("Eine Sache braucht nur dein Ja.");
  else if (n) {
    if (heute) s.push(`${heute === 1 ? "Eine Sache ist" : `${zahlwort(heute)} Sachen sind`} heute wichtig.`);
    else if (!ls) s.push("Heute drängt nichts.");
    s.push("Am besten fängst du hiermit an.");
  } else s.push(b.counts.erledigtHeute ? "Für heute ist alles erledigt." : "Gerade braucht dich nichts. Schreib mir einfach, wenn dir etwas einfällt.");
  return s.join(" ");
}
const zahlwort = (n) => ["Null", "Eine", "Zwei", "Drei", "Vier", "Fünf", "Sechs", "Sieben", "Acht", "Neun", "Zehn", "Elf", "Zwölf"][n] ?? String(n);

/**
 * Die Übersicht als Gespräch: Pearl schreibt, was los ist, und zeigt genau eine Sache.
 * Man antwortet mit einem Tippen (Erledigt, Später, Brauch ich nicht, Was noch?) oder schreibt unten frei.
 * Die schnellen Antworten kosten keine KI: feste Sätze, echte Änderungen über die normalen Schnittstellen.
 */
const SPAETER_KEY = "pearl-spaeter";
/** Eingabe der Übersicht: immer sichtbar wie in einem Messenger, frei Geschriebenes geht als echtes Gespräch an Pearl. */
const PG_EINGABE = `<div class="composer2 pg-schreiben schwebt"><form class="row nowrap" id="pgform">
  <button type="button" class="icon briefcam" id="pgcam" aria-label="Brief fotografieren"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button>
  <label class="sr" for="pgm">Nachricht an Pearl</label><input id="pgm" name="m" dir="auto" placeholder="Schreib Pearl etwas" autocomplete="off" enterkeyhint="send">
  <button class="pg-senden" aria-label="Senden"><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></form></div>`;
function pearlGespraech(b, freigabeHtml, host = document.getElementById("pg"), anrede = "", lageVorab, kurz = false) {
  if (!host) return Promise.resolve();
  const heute = new Date().toISOString().slice(0, 10);
  // „Später“ gilt bis morgen, auch wenn die App zwischendurch zu war; dann bringt Pearl es wieder
  let spaeter = []; try { const x = JSON.parse(localStorage.getItem(SPAETER_KEY) ?? "{}"); spaeter = x.tag === heute ? x.ids : []; } catch {}
  const merkSpaeter = (id) => { spaeter.push(id); try { localStorage.setItem(SPAETER_KEY, JSON.stringify({ tag: heute, ids: spaeter })); } catch {} };
  const alle = [b.next, ...(b.naechste ?? [])].filter(Boolean).filter((o, i, a) => a.findIndex((x) => x.id === o.id) === i);
  let schlange = [...alle.filter((o) => !spaeter.includes(o.id)), ...alle.filter((o) => spaeter.includes(o.id))];
  let aktuell = null, letzte = null;
  const gezeigt = new Set();
  const zuege = new Map();
  const klein = (t) => t ? `${t.charAt(0).toLowerCase()}${t.slice(1)}` : "";
  // Abwechslung ohne KI: jede Formulierung reihum, nie zweimal dieselbe hintereinander
  const eins = (arr) => { const k = arr[arr.length - 1].slice(0, 12), n = zuege.get(k) ?? 0; zuege.set(k, n + 1); return arr[n % arr.length]; };
  const unten = () => window.scrollTo({ top: document.body.scrollHeight, behavior: calm() ? "auto" : "smooth" });
  const sag = (text, cls = "") => { const d = document.createElement("div"); d.className = `pg-msg pearl ${cls}`; d.innerHTML = `<p>${esc(text)}</p>`; host.appendChild(d); return d; };
  const ich = (text) => { const d = document.createElement("div"); d.className = "pg-msg ich"; d.innerHTML = `<p>${esc(text)}</p>`; host.appendChild(d); };
  /** Pearl tippt kurz, bevor sie antwortet: drei ruhige Punkte, dann die Nachricht. */
  const tippt = (ms) => new Promise((ok) => {
    if (!ms) return ok();
    const t = document.createElement("div"); t.className = "pg-msg pearl tippt"; t.innerHTML = `<span class="dots" aria-label="Pearl schreibt"><i></i><i></i><i></i></span>`;
    host.appendChild(t); unten(); setTimeout(() => { t.remove(); ok(); }, ms);
  });
  const weg = () => { host.querySelectorAll(".pg-antworten").forEach((x) => x.remove()); document.querySelectorAll("#pgvorschlaege .pg-antworten").forEach((x) => x.remove()); host.querySelectorAll(".pg-entscheid:not(.entschieden)").forEach((x) => x.remove()); };
  const kurzDatum = (t) => new Date(t).toLocaleDateString("de-DE", { day: "numeric", month: "short" });
  /** Die Frist so, wie ein Mensch sie sagt: heute, morgen, am Freitag, bis 3. Januar. */
  const fristSatz = (o) => {
    const t = tageBis(o.dueAt);
    if (t === null) return "";
    if (t < 0) return t === -1 ? "Das war gestern fällig." : `Das ist seit ${t === -2 ? "zwei" : -t} Tagen überfällig.`;
    if (t === 0) return "Das ist heute fällig.";
    if (t === 1) return "Fällig ist es morgen.";
    const d = new Date(o.dueAt);
    if (t < 7) return `Fällig ist es am ${d.toLocaleDateString("de-DE", { weekday: "long" })}.`;
    return `Zeit ist bis ${d.toLocaleDateString("de-DE", { day: "numeric", month: "long" })}.`;
  };
  /** Eine Sache als normale Nachricht: was es ist, worum es geht, bis wann. Das Schreiben hängt klein daran wie eine Datei. */
  const nachricht = (o, einleitung, kurz = false) => {
    // Erst worum es geht (in Pearls Worten), dann die Frist als normaler Satz. Der Titel nur, wenn es keine Zusammenfassung gibt.
    const worum = kurz ? "" : (o.worum || o.sourceExcerpt || "").trim();
    const kern = kurz ? "" : worum ? (/[.!?]$/.test(worum) ? worum : `${worum}.`) : `„${o.title}“.`;
    const frist = kurz || /\b(bis|zahlbar|fällig|Frist|innerhalb)\b/i.test(worum) ? "" : fristSatz(o);
    const zus = o.zusammen > 1 ? `Es ist schon ${["", "", "die zweite", "die dritte", "die vierte", "die fünfte"][o.zusammen] ?? `Nachricht Nummer ${o.zusammen}`} Nachricht dazu, es zählt die neueste.` : "";
    const teile = [einleitung, kern, frist, zus, o.handlung, o.kuemmert ? `${o.kuemmert} kümmert sich darum.` : ""].filter(Boolean);
    const d = sag(teile.join(" "));
    if (o.sourceDocumentId) {
      const wer = o.gegenueber ? kurzName(o.gegenueber) : "";
      const a = document.createElement("button"); a.className = "pg-anhang";
      a.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg><span>${esc(`${o.sourceKind === "mail" ? "Mail" : "Schreiben"}${wer ? ` von ${wer}` : ""}${o.quelleAm ? ` · ${kurzDatum(o.quelleAm)}` : ""}`)}</span>`;
      a.onclick = () => { haptic(); window.open(`/api/documents/${o.sourceDocumentId}/file`, "_blank"); };
      d.appendChild(a);
    }
  };
  // Antwortvorschläge stehen als schlichte Zeile über dem Eingabefeld, nicht als Knöpfe im Verlauf
  const leiste = () => document.getElementById("pgvorschlaege");
  // Jede Vorschlagszeile sagt, worauf sie sich bezieht; die empfohlene Handlung steht vorn und ist leise markiert
  /**
   * Antworten. Wo Pearl eine Entscheidung braucht (Einträge mit „folge“), hängt unter ihrer letzten Nachricht eine ruhige Auswahl:
   * jede Handlung mit einem Satz, was dann passiert, die empfohlene oben und markiert. Nach der Wahl bleibt nur die gewählte stehen.
   * Alles andere (Rückfragen, Weiter) steht als schlichte Zeile über dem Eingabefeld.
   */
  const antworten = (liste) => {
    weg(); letzte = liste;
    const handlungen = liste.filter((a) => a.folge), rest = liste.filter((a) => !a.folge);
    const los = async (a, el) => {
      if (el?.closest(".pg-entscheid")) {
        // Einrasten: einmal leise spürbar, die Wahl bekommt einen Haken, die anderen gleiten weg
        haptic("einrasten");
        const box = el.closest(".pg-entscheid");
        el.classList.add("gewaehlt"); el.disabled = true;
        el.querySelector(".pg-otext b")?.insertAdjacentHTML("afterbegin", `<svg class="pg-haken" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"/></svg>`);
        box.querySelectorAll(".pg-option").forEach((x) => { if (x !== el) x.classList.add("geht"); });
        document.querySelectorAll("#pgvorschlaege .pg-antworten").forEach((x) => x.remove());
        await new Promise((ok) => setTimeout(ok, calm() ? 0 : 450));
        box.querySelectorAll(".pg-option.geht").forEach((x) => x.remove());
        box.classList.add("entschieden");
        await tippt(calm() ? 0 : 700);
      } else {
        weg();
        if (a.sag !== false) { ich(a.text); await tippt(calm() ? 0 : 700); }
      }
      await a.tun();
      unten();
    };
    if (handlungen.length) {
      const box = document.createElement("div"); box.className = "pg-entscheid"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "Was möchtest du tun?");
      const sortiert = [...handlungen.filter((a) => a.haupt), ...handlungen.filter((a) => !a.haupt)];
      box.innerHTML = sortiert.map((a, i) => `<button class="pg-option${a.haupt ? " empfohlen" : ""}" data-i="${i}"><span class="pg-otext"><b>${esc(a.text)}</b><span>${esc(a.folge)}</span></span>${a.haupt ? `<span class="pg-oempf">Empfohlen</span>` : ""}</button>`).join("");
      host.appendChild(box);
      box.querySelectorAll(".pg-option").forEach((el) => el.onclick = () => los(sortiert[Number(el.dataset.i)], el));
    }
    if (rest.length) {
      const d = document.createElement("div"); d.className = "pg-antworten";
      d.innerHTML = `<div class="pg-wahl">${rest.map((a, i) => `<button class="${a.haupt && !handlungen.length ? "haupt" : ""}" data-i="${i}">${esc(a.text)}</button>`).join("")}</div>`;
      (leiste() ?? host).appendChild(d);
      d.querySelectorAll("button").forEach((el) => el.onclick = () => los(rest[Number(el.dataset.i)], null));
    }
    requestAnimationFrame(unten);
  };
  /** Was „Später“ bedeutet, ehrlich und mit Bezug auf die Frist: Pearl bringt es morgen wieder. */
  const spaeterSatz = (o) => {
    const t = tageBis(o.dueAt);
    if (t === null) return eins(["Gut, das hat keine Frist. Ich bringe es morgen wieder.", "Klar, ohne Frist kann das liegen. Morgen frage ich noch einmal."]);
    if (t < 0) return "Okay. Es ist schon überfällig, deshalb steht es morgen ganz oben.";
    if (t === 0) return "Okay, ich lege es kurz nach hinten. Es ist aber heute fällig.";
    if (t === 1) return "Gut. Morgen ist es fällig, dann zeige ich es dir als Erstes.";
    return eins([`Gut, bis dahin sind noch ${t} Tage. Ich bringe es morgen wieder.`, `Passt, ${t} Tage Luft. Morgen frage ich noch einmal.`]);
  };
  const ueberleitung = (n) => n.gegenueber ? eins([`Dann zu ${kurzName(n.gegenueber)}.`, `Als Nächstes ${kurzName(n.gegenueber)}.`, `Weiter mit ${kurzName(n.gegenueber)}.`]) : eins(["Dann das Nächste.", "Als Nächstes:", "Weiter geht es hiermit."]);
  const zeige = (o, einleitung, kurz = false) => {
    aktuell = o; gezeigt.add(o.id);
    nachricht(o, einleitung, kurz);
    antworten([
      ...(o.handeln ? [{ text: o.handeln, haupt: true, sag: false, folge: o.kind === "zahlung" ? "Ich bereite alles vor, du gibst es frei." : o.kind === "kuendigung" ? "Ich setze die Kündigung auf, du gibst sie frei." : "Ich schreibe dir einen Entwurf, du schickst ihn ab.", tun: () => { hub = "jetzt"; go(`handeln/${o.id}`); } }] : []),
      { text: o.kind === "kuendigung" ? "Behalte ich" : "Ist erledigt", haupt: !o.handeln, folge: o.kind === "kuendigung" ? "Der Vertrag läuft weiter, ich frage nicht wieder." : "Ich hake es ab.", tun: async () => {
        try { await api(`/api/obligations/${o.id}`, { method: "PATCH", body: { status: "erledigt" } }); } catch (err) { return sag(err.message); }
        chime("erledigt"); schlange = schlange.filter((x) => x.id !== o.id);
        const lob = o.kind === "kuendigung" ? "Gut, dann bleibt es, wie es ist." : eins(LOB.filter((x) => x !== "Erledigt."));
        weiter(lob, lob);
      } },
      { text: "Später", folge: "Ich bringe es morgen wieder.", tun: () => { merkSpaeter(o.id); schlange = [...schlange.filter((x) => x.id !== o.id), o]; weiter(spaeterSatz(o), "Okay."); } },
      { text: "Brauch ich nicht", tun: async () => {
        try { await api(`/api/obligations/${o.id}`, { method: "PATCH", body: { status: "verworfen" } }); } catch (err) { return sag(err.message); }
        schlange = schlange.filter((x) => x.id !== o.id); weiter("Weggelegt. Ich frage dazu nicht wieder.", "Weggelegt.");
      } },
      ...(schlange.length > 1 ? [{ text: "Was steht noch an?", tun: () => {
        const rest = schlange.filter((x) => x.id !== o.id).slice(0, 3);
        sag(`Danach kommen ${rest.map((x) => `„${x.title}“${x.dueAt ? ` (${new Date(x.dueAt).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" }).replace(",", "")})` : ""}`).join(", ").replace(/, ([^,]*)$/, " und $1")}. Eins nach dem anderen.`);
        antworten([{ text: "Okay, dann das Erste", tun: () => zeige(o, `Gut. Dann „${o.title}“.`) }]);
      } }] : []),
    ]);
  };
  /** Ende: sagen, was heute noch zählt und wann Pearl den Rest wiederbringt. Dazu, was die Runde noch hingelegt hat. */
  const ende = async (kurz) => {
    aktuell = null;
    const brennt = schlange.filter((x) => (tageBis(x.dueAt) ?? 99) <= 0);
    const morgen = schlange.filter((x) => tageBis(x.dueAt) === 1);
    const satz = !schlange.length ? "Das war alles, was gerade ansteht. Der Rest des Tages gehört dir."
      : brennt.length ? `Nur „${brennt[0].title}“ ist heute fällig, das würde ich nicht ganz liegen lassen. Alles andere bringe ich dir morgen wieder.`
      : `Für heute ist damit nichts mehr dran. Morgen früh bringe ich dir ${schlange.length === 1 ? `„${schlange[0].title}“` : `die ${schlange.length} Sachen`} wieder${morgen.length ? (schlange.length === 1 ? ", dann ist es fällig" : `, „${morgen[0].title}“ ist dann fällig`) : ""}.`;
    sag(`${kurz} ${satz}`.trim(), "ruhe");
    const chips = [];
    if (brennt.length) chips.push({ text: "Doch jetzt machen", haupt: true, tun: () => zeige(brennt[0], null) });
    try {
      const r = await api("/api/tagesrunde");
      const post = r.punkte.filter((p) => p.status === "offen" && p.art === "post");
      if (post.length && document.body.contains(host)) {
        sag(`${post.length === 1 ? "Ein neues Schreiben habe ich" : `${post.length} neue Schreiben habe ich`} dir noch zum Ansehen hingelegt, ohne Aufgabe. Etwa eine Minute.`);
        chips.push({ text: "Kurz ansehen", haupt: !brennt.length, sag: false, tun: () => rundeLauf(r) });
      }
    } catch {}
    // Was Pearl vorbereitet hat, sagt sie in einem Satz; eine Antwort öffnet es (die Karten selbst bleiben unsichtbar)
    const vorb = [...(document.querySelectorAll(".pg-vorb > div[id]") ?? [])].map((h) => {
      const k = h.querySelector(".card"); if (!k) return null;
      const titel = (k.querySelector("b, h3")?.textContent ?? "").trim();
      const knopf = k.matches("button") ? k : k.querySelector("button.primary, button");
      return titel && knopf ? { titel, knopf } : null;
    }).filter(Boolean).slice(0, 3);
    if (vorb.length) {
      const namen = vorb.map((v) => v.titel.replace(/[.?!:]+$/, "").replace(/^(Dein|Deine|Deinen)\b/, (w) => w.toLowerCase()));
      sag(`Wenn du magst, habe ich noch vorbereitet: ${namen.length > 1 ? `${namen.slice(0, -1).join(", ")} und ${namen.at(-1)}` : namen[0]}.`);
      vorb.forEach((v) => chips.push({ text: v.titel, sag: false, tun: () => v.knopf.click() }));
    }
    chips.push({ text: "Meine Bereiche", sag: false, tun: () => go("pearl") });
    antworten(chips);
  };
  // Erst die Quittung als eigene kurze Nachricht, dann tippt Pearl kurz und bringt das Nächste. So liest es sich wie ein Gespräch.
  const weiter = async (quittung, kurz) => {
    const naechste = schlange.find((x) => !spaeter.includes(x.id)) ?? null;
    if (!naechste) return ende(kurz);
    sag(quittung);
    // Schreibt die Person in der Zwischenzeit selbst, hat ihre Nachricht Vorrang; das Nächste bietet Pearl danach nur an
    aktuell = naechste; const runde = ++frei;
    await tippt(calm() ? 0 : 900);
    if (!document.body.contains(host) || runde !== frei) return;
    zeige(naechste, ueberleitung(naechste));
  };
  // Frei schreiben läuft über die eine Eingabe des Gesprächs; hier nur: worauf es sich bezieht, und danach weiter wie vorher
  let zurueck = null, frei = 0;
  pgSteuer = { bezug: () => aktuell?.id ?? null, vor: () => { zurueck = letzte; frei++; weg(); }, nach: () => {
    // Nach einer freien Antwort hat sich das Gespräch weiterbewegt: keine alten Vorschläge zurück, nur ein klar benannter Weg zur offenen Sache
    zurueck = null;
    const o = aktuell;
    const name = o?.gegenueber ? kurzName(o.gegenueber) : `„${o?.title}“`;
    if (o && document.body.contains(host)) antworten([gezeigt.has(o.id)
      ? { text: `Zurück zu ${name}`, sag: false, tun: () => zeige(o, `„${o.title}“ ist noch offen.`, true) }
      : { text: `Weiter mit ${name}`, sag: false, tun: () => zeige(o, ueberleitung(o)) }]);
  } };
  // Einstieg: Pearls erste Worte (mit dem, was seit dem letzten Besuch kam), dann genau eine Sache
  const vorher = lageVorab === undefined ? letzterBesuch() : null;
  const anfang = async () => {
    let lage = lageVorab ?? null;
    if (vorher) { try { lage = { ...(await api(`/api/lage?seit=${encodeURIComponent(vorher)}`)), vorher }; } catch {} }
    if (!document.body.contains(host)) return;
    host.classList.add("sofort");
    requestAnimationFrame(() => setTimeout(() => host.classList.remove("sofort"), 60));
    const naechsteSache = schlange.find((x) => !spaeter.includes(x.id)) ?? null;
    const merkLage = () => { try { sessionStorage.setItem("pearl-lage-gesagt", "1"); } catch {} };
    setTimeout(merkLage, 0);
    if (kurz) {
      // Zurück im Gespräch: nur was neu ist, dann die offene Sache in einem Satz
      // Was seit dem letzten Besuch kam, sagt Pearl einmal je Sitzung, nicht bei jedem Zurückkommen
      let gesagt = false; try { gesagt = sessionStorage.getItem("pearl-lage-gesagt") === "1"; } catch {}
      const neu = lage && !gesagt ? lageSatz(lage) : "";
      if (neu && lage.neu) sag(neu);
      if (b.freigabe) sag(`Eine Sache braucht noch dein Ja: ${b.freigabe.title.replace(/\.$/, "")}.`);
      else if (naechsteSache) { zeige(naechsteSache, `Noch offen ist „${naechsteSache.title}“${naechsteSache.dueLabel ? `, ${klein(naechsteSache.dueLabel)}` : ""}.`, true); return; }
      else if (!neu) return;
    } else sag(`${anrede ? `${anrede} ` : ""}${pearlRede(b, schlange.find((x) => !spaeter.includes(x.id)) ?? null, b.freigabe, lage)}`);
    if (b.freigabe) {
      // Die Freigabe als Gespräch: Pearl sagt, worum es geht; die Antworten lösen die gewohnten Schritte aus
      const d = document.createElement("div"); d.innerHTML = freigabeHtml; d.hidden = true; host.appendChild(d); wireCommon();
      if (b.freigabe.reason) sag(b.freigabe.reason);
      const klick = (sel) => () => d.querySelector(sel)?.click();
      antworten([{ text: "Ja, erledigen", haupt: true, folge: "Ich erledige es so, wie vorgeschlagen.", tun: klick("[data-fja]") }, { text: "Erst ansehen", sag: false, folge: "Ich zeige dir alles, bevor etwas passiert.", tun: klick("[data-fopen]") }, { text: "Nein", folge: "Es passiert nichts.", tun: klick("[data-fnein]") }]);
      return;
    }
    const erst = schlange.find((x) => !spaeter.includes(x.id));
    // Erst die Begrüßung, dann ein kurzes Tippen, dann die eine Sache. Nie alles auf einmal.
    if (erst && !kurz) { await tippt(calm() ? 0 : 1100); if (!document.body.contains(host)) return; }
    if (erst) zeige(erst, null);
    else if (schlange.length) ende("");
  };
  return anfang();
}

/** Wie ein Sekretär: was seit dem letzten Besuch kam, was davon zählt (eingeordnet, gebündelt), der Rest still abgelegt. */
const kurzName = (n) => (n ?? "").replace(/\s*\([^)]*\)/g, "").replace(/[\s,]+(GmbH|mbH|AG|SE|KG|OHG|e\.\s?V\.|Inc\.?|Ltd\.?|LLC|S\.à\s?r\.l\.|B\.V\.)(\s.*)?$/i, "").trim() || n;
function lageSatz(l) {
  if (!l.vorher) return "";
  const h = (Date.now() - Date.parse(l.seit)) / 3600000, seitD = new Date(l.seit);
  const wannSeit = h < 1.5 ? "" : seitD.toDateString() === new Date().toDateString() ? (seitD.getHours() < 12 ? "Seit heute Morgen" : "Seit heute Mittag") : h < 40 ? "Seit gestern" : "Seit deinem letzten Besuch";
  if (!wannSeit) return "";
  if (!l.neu && !l.werbung) return `${wannSeit} ist nichts Neues gekommen.`;
  if (!l.neu) return `${wannSeit} kam nur Werbung, die habe ich aussortiert.`;
  // Kurz wie ein Mensch: wie viel kam, wie viel davon dich braucht, von wem. Die Einzelheiten kommen danach, eins nach dem anderen.
  const kam = `${wannSeit} ${l.neu === 1 ? "kam eine Mail" : `kamen ${l.neu} Mails`}.`;
  if (!l.wichtig.length) return `${kam} Nichts davon braucht dich, ich habe alles abgelegt.`;
  const namen = [...new Set(l.wichtig.map((o) => kurzName(o.gegenueber)).filter(Boolean))];
  const wer = namen.length ? namen.length === 1 ? namen[0] : `${namen[0]} und ${namen[1]}` : "";
  const zahl = l.wichtig.length;
  if (zahl === 1) return l.neu === 1 ? `${kam} Sie braucht dich.` : `${kam} ${wer ? `Nur die von ${wer} braucht dich` : "Eine davon braucht dich"}, den Rest habe ich abgelegt.`;
  return `${kam} ${zahlwort(zahl)} brauchen dich${wer ? `, vor allem ${wer}` : ""}. Den Rest habe ich abgelegt.`;
}
/** Wann warst du zuletzt hier? Der Wert gilt für die ganze Sitzung, damit ein Neuladen den Bericht nicht leert. */
function letzterBesuch() {
  let vorher = null;
  try { vorher = sessionStorage.getItem("pearl-vorher") ?? localStorage.getItem("pearl-zuletzt"); if (!sessionStorage.getItem("pearl-vorher") && vorher) sessionStorage.setItem("pearl-vorher", vorher); localStorage.setItem("pearl-zuletzt", new Date().toISOString()); } catch {}
  return vorher;
}

/** Rauschen wird Ordnung: viele graue Punkte links werden wenige farbige rechts. Darunter die drei Zahlen dazu. */
function rauschenOrdnung(b) {
  const news = b.woche?.aussortiert ?? 0, post = b.woche?.post ?? 0, dich = b.counts.offen;
  if (!news && !post) return "";
  let x = 7;
  const r = () => { x = (x * 9301 + 49297) % 233280; return x / 233280; };
  const grau = Array.from({ length: 46 }, () => `<circle cx="${(r() * 150).toFixed(1)}" cy="${(4 + r() * 32).toFixed(1)}" r="${(0.9 + r() * 1.3).toFixed(2)}"/>`).join("");
  const farben = ["var(--p-mint, #5fc8a8)", "var(--p-lav, #a59bff)", "var(--p-peach, #f2a97e)", "var(--p-sky, #79b8f2)", "var(--p-rose, #ee8fb0)"];
  const bunt = Array.from({ length: Math.min(5, Math.max(1, dich)) }, (_, i) => `<circle cx="${250 + i * 14}" cy="20" r="4" fill="${farben[i]}"/>`).join("");
  return `<div class="ro" aria-label="${esc(`${news} aussortiert, ${post} geordnet, ${dich} brauchen dich`)}">
    <svg viewBox="0 0 330 40" aria-hidden="true"><g class="ro-rausch">${grau}</g><path class="ro-pfeil" d="M168 20h52"/><g class="ro-ordnung">${bunt}</g></svg>
    <div class="ro-zahlen"><span><b>${news}</b> aussortiert</span><span><b>${post}</b> geordnet</span><span><b>${dich}</b> ${dich === 1 ? "braucht" : "brauchen"} dich</span></div></div>`;
}

/** Unter „Als Nächstes“: was danach kommt, als ruhige Liste. Antippen öffnet die Zeitleiste. */
function danachListe(b, n) {
  const rest = (b.naechste ?? []).filter((o) => !n || o.id !== n.id).slice(0, 3);
  if (!rest.length) return "";
  return `<h2 class="plain danachlabel">Danach</h2><div class="card list danach">${rest.map((o) => { const [, fg] = areaColor(o.lifeArea);
    return `<button class="item danachzeile" data-go="zeit"><span class="dot" style="background:${fg}" aria-hidden="true"></span><span class="grow">${esc(o.title)}</span><span class="when">${esc(o.dueAt ? new Date(o.dueAt).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" }).replace(",", "") : "")}</span><svg class="weiter" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`; }).join("")}</div>`;
}

/** Erster Start: noch nichts da. Eine ruhige Karte mit drei ersten Schritten statt leerer Zahlen und vieler Karten. */
const ERST_ANLIEGEN = "pearl-erstes-anliegen";
function ersterBrief() {
  let anliegen = null; try { anliegen = localStorage.getItem(ERST_ANLIEGEN); } catch {}
  const zeile = (attr, titel, text, icon) => `<button class="item erstzeile" ${attr}><span class="ersticon" aria-hidden="true"><svg viewBox="0 0 24 24">${icon}</svg></span><span class="grow"><b>${titel}</b><span class="muted small">${text}</span></span><svg class="weiter" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
  return `<h2 class="plain naechstlabel">Erste Schritte</h2><section class="card list erstschritte">
    ${anliegen ? zeile("data-erstanliegen", "Mit Pearl darüber sprechen", `„${esc(anliegen.length > 60 ? `${anliegen.slice(0, 58)}…` : anliegen)}“`, '<path d="M5 6.5h14v9H10l-4 3v-3H5z"/>')
      : zeile('data-go="gespraech"', "Erzähl Pearl, was ansteht", "Ein Satz reicht, Pearl ordnet es ein", '<path d="M5 6.5h14v9H10l-4 3v-3H5z"/>')}
    ${zeile("data-erstbrief", "Etwas fotografieren", "Ein Brief, ein Zettel, ein Beleg", '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>')}
    ${zeile('data-go="einrichtung"', "Pearl einrichten", "Mitteilungen, Kalender und Postfach", '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.5M12 18v2.5M3.5 12H6M18 12h2.5M6 6l1.8 1.8M16.2 16.2 18 18M6 18l1.8-1.8M16.2 7.8 18 6"/>')}
  </section>`;
}

const LOB = ["Stark.", "Erledigt.", "Eins weniger.", "Geschafft."];
/** Breite Ansicht (iPad, Laptop): Überblick in Spalten, abends als Feierabend-Rückblick. */
/** Übersicht: deine Bereiche als ruhige Karten, jede mit einem Satz Stand. Netz als zweite Ansicht. */
function bereichKarten(b) {
  if (!b.bereiche?.length) return "";
  // Was gerade etwas will, steht oben; ruhige Bereiche danach, sonst sieht man zuerst dreimal „Alles ruhig“
  b = { ...b, bereiche: b.bereiche.map((a, i) => ({ a, i })).sort((x, y) => (y.a.offen ? 1 : 0) - (x.a.offen ? 1 : 0) || x.i - y.i).map((x) => x.a) };
  const karte = (a, i) => {
    const [bg, fg] = areaColor(a.name);
    const breit = i === 0 || (b.bereiche.length % 2 === 0 && i === b.bereiche.length - 1);
    return `<button class="bk ${breit ? "breit" : ""}" data-go="bereich/${encodeURIComponent(a.name)}" style="--bt:${bg};--bf:${fg}">
      ${a.offen ? `<span class="bzahl">${a.offen}</span>` : ""}<i class="bpunkt" aria-hidden="true"></i>
      <span><b>${esc(a.name)}</b><span class="muted small">${esc(a.naechstes ? a.naechstes : a.offen ? `${a.offen} offen` : "Alles ruhig")}</span></span></button>`;
  };
  return `<div class="bkopf"><h2 class="plain">Bereiche</h2><div class="seg" role="tablist"><button class="on" role="tab" aria-selected="true">Karten</button><button role="tab" aria-selected="false" data-go="du">Netz</button></div></div>
    <div class="bento">${b.bereiche.map(karte).join("")}</div>`;
}

/** Ein Bereich als eigener Raum: Pearl sagt in einem Satz, wie es steht; darunter Ordner je Gegenüber, nach Art gegliedert. */
const ART_ICON = {
  zahlen: '<rect x="3.5" y="6" width="17" height="12" rx="2.5"/><path d="M3.5 10h17"/>',
  fristen: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 2"/>',
  vertraege: '<path d="M7 3.5h7l4 4v13H7z"/><path d="M10 12h5M10 15.5h5"/>',
  termine: '<rect x="4" y="5.5" width="16" height="14" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  menschen: '<circle cx="12" cy="9" r="3.5"/><path d="M5.5 19.5c1-3.5 3.6-5 6.5-5s5.5 1.5 6.5 5"/>',
  nachlesen: '<path d="M5 5.5h5.5c1 0 1.5.6 1.5 1.5v12c0-.8-.6-1.5-1.5-1.5H5zM19 5.5h-5.5c-1 0-1.5.6-1.5 1.5v12c0-.8.6-1.5 1.5-1.5H19z"/>',
};
const initial = (n) => (n ?? "?").replace(/[^A-Za-zÄÖÜäöü0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "·";
const tageBis = (iso) => iso ? Math.round((new Date(iso).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000) : null;
const wann = (iso) => { const t = tageBis(iso); return t === null ? "" : t < 0 ? `seit ${-t === 1 ? "gestern" : `${-t} Tagen`} fällig` : t === 0 ? "heute fällig" : t === 1 ? "morgen fällig" : t < 14 ? `in ${t} Tagen fällig` : `bis ${fmtDate(iso)}`; };
/** Was Pearl über einen Ordner sagt, ohne KI: aus Stand, Frist und wie viele Schreiben zusammengehören. */
function ordnerSatz(o) {
  const v = o.vorgaenge[0], mehr = o.vorgaenge.reduce((n, x) => n + x.frueher.length, 0);
  if (!v) return o.vertraege.length ? `Hier liegt ${o.vertraege.length === 1 ? "ein laufender Vertrag" : `${o.vertraege.length} laufende Verträge`}. Gerade ist nichts zu tun.` : `${o.schreibenGesamt === 1 ? "Ein Schreiben" : `${o.schreibenGesamt} Schreiben`} zum Nachlesen, nichts zu tun.`;
  const betrag = v.haupt.amountCents ? ` über ${eur(v.haupt.amountCents)}` : "";
  const frist = v.haupt.dueAt ? `, ${wann(v.haupt.dueAt)}` : "";
  if (mehr) return `${mehr + 1} Schreiben gehören zur selben Sache. Es gilt das neueste${betrag}${frist}.`;
  if (v.haupt.kind === "zahlung") return `Offen ist eine Zahlung${betrag}${frist}.`;
  if (v.haupt.kind === "kuendigung") return `Du kannst hier kündigen${frist}. Behalten ist genauso in Ordnung.`;
  if (v.haupt.kind === "antwort") return `${o.name} wartet auf eine Antwort${frist}.`;
  if (v.haupt.kind === "termin") return `Ein Termin steht an${v.haupt.dueAt ? `, ${fmtDate(v.haupt.dueAt)}` : ""}.`;
  return `${v.haupt.title}${frist}.`;
}
function bereichSatz(d) {
  const zahlen = d.gruppen.find((g) => g.art === "zahlen"), n = d.gruppen.reduce((s, g) => s + g.ordner.length, 0);
  if (!d.offen) return n ? `Hier ist alles ruhig. ${n === 1 ? "Ein Ordner" : `${n} Ordner`} zum Nachlesen, sortiert nach Absender.` : "Gerade ist hier nichts. Neues aus diesem Bereich landet von selbst hier.";
  const bei = d.gruppen.filter((g) => g.art !== "nachlesen").flatMap((g) => g.ordner).filter((o) => o.vorgaenge.length);
  const summe = zahlen ? zahlen.ordner.reduce((s, o) => s + o.offenCents, 0) : 0;
  const erst = [...bei].sort((a, b) => (a.naechste ? Date.parse(a.naechste) : 9e15) - (b.naechste ? Date.parse(b.naechste) : 9e15))[0];
  const doppelt = bei.reduce((s, o) => s + o.vorgaenge.reduce((n, v) => n + v.frueher.length, 0), 0);
  return [`${d.offen === 1 ? "Eine Sache" : `${bei.reduce((s, o) => s + o.vorgaenge.length, 0)} Sachen`} bei ${bei.length === 1 ? "einem Gegenüber" : `${bei.length} Gegenübern`}${summe ? `, zusammen ${eur(summe)} offen` : ""}.`,
    erst?.naechste ? `Zuerst dran ist ${erst.name}, ${wann(erst.naechste)}.` : "",
    doppelt ? `${doppelt === 1 ? "Ein Schreiben habe ich" : `${doppelt} Schreiben habe ich`} zu einem schon bekannten Vorgang gelegt.` : ""].filter(Boolean).join(" ");
}
async function bereichSeite(name) {
  const d = await api(`/api/bereich/${encodeURIComponent(name)}/ordner`);
  const [bg, fg] = areaColor(name);
  const zeile = (o) => {
    const v = o.vorgaenge[0];
    const rechts = o.offenCents ? `<b class="ak-betrag">${esc(eur(o.offenCents))}</b>` : o.naechste ? `<span class="ak-wann">${esc(wann(o.naechste))}</span>` : "";
    const unter = v ? (v.haupt.gegenueber && v.haupt.title.toLowerCase().includes(o.name.toLowerCase().split(" ")[0]) ? v.haupt.title : v.haupt.title) : o.vertraege[0] ? `${o.vertraege[0].name}${o.vertraege[0].amountCents ? ` · ${eur(o.vertraege[0].amountCents)}` : ""}` : `${o.schreibenGesamt === 1 ? "Ein Schreiben" : `${o.schreibenGesamt} Schreiben`}${o.zuletzt ? `, zuletzt ${fmtDate(o.zuletzt)}` : ""}`;
    const mehr = o.vorgaenge.length > 1 ? ` · +${o.vorgaenge.length - 1}` : o.vorgaenge[0]?.frueher.length ? ` · ${o.vorgaenge[0].frueher.length + 1} Schreiben` : "";
    return `<button class="ak-zeile" data-akte="${esc(o.key)}"><span class="ak-av" aria-hidden="true">${esc(initial(o.name))}</span><span class="grow"><b>${esc(o.name)}</b><span class="muted small">${esc(unter)}${esc(mehr)}</span></span>${rechts}<svg class="weiter" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
  };
  const gruppe = (g) => {
    const summe = g.art === "zahlen" ? g.ordner.reduce((s, o) => s + o.offenCents, 0) : 0;
    const nach = g.art === "nachlesen" && g.ordner.length > 6;
    return `<section class="ak-gruppe" id="g-${g.art}"><h2 class="plain bsek"><span class="ak-gtitel"><svg viewBox="0 0 24 24" aria-hidden="true">${ART_ICON[g.art]}</svg>${esc(g.titel)}</span><span class="muted">${esc(summe ? eur(summe) : String(g.ordner.length))}</span></h2>
      <div class="card list ak-liste${nach ? " zu" : ""}">${g.ordner.map(zeile).join("")}</div>${nach ? `<button class="vorb-mehr" data-auf>Alle ${g.ordner.length} zeigen</button>` : ""}</section>`;
  };
  const ohne = d.ohne.length ? `<section class="ak-gruppe"><h2 class="plain bsek"><span>Ohne Absender</span><span class="muted">${d.ohne.length}</span></h2><div class="card list">${d.ohne.map((v) => aufgabeZeile(v.haupt)).join("")}</div></section>` : "";
  const sprung = d.gruppen.length > 1 ? `<div class="ak-sprung" role="navigation" aria-label="Untergruppen">${d.gruppen.map((g) => `<button data-sprung="${g.art}"><svg viewBox="0 0 24 24" aria-hidden="true">${ART_ICON[g.art]}</svg>${esc(g.titel)}<span>${g.ordner.length}</span></button>`).join("")}</div>` : "";
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button></div>
    <div class="bhead" style="--bt:${bg};--bf:${fg}"><i class="bpunkt gross" aria-hidden="true"></i><h1>${esc(d.name)}</h1></div>
    <div class="pearlsagt" style="--bf:${fg}"><span class="orb mini" aria-hidden="true"></span><p>${esc(bereichSatz(d))}</p></div>
    ${sprung}
    <div style="--bt:${bg};--bf:${fg}">${d.gruppen.map(gruppe).join("")}${ohne}</div>
    ${d.erledigt.length ? `<h2 class="plain bsek"><span>Zuletzt erledigt</span></h2><div class="card list">${d.erledigt.map((o) => `<div class="item"><div class="grow muted">${esc(o.title)}</div></div>`).join("")}</div>` : ""}
    <button class="card bfrag" data-go="gespraech"><span class="orb mini" aria-hidden="true"></span><span class="grow">Pearl etwas zu ${esc(d.name)} sagen</span><span class="chev" aria-hidden="true">›</span></button>`;
  document.getElementById("back").onclick = () => go("jetzt");
  $app.querySelectorAll("[data-go]").forEach((el) => el.onclick = () => { haptic(); go(el.dataset.go); });
  $app.querySelectorAll("[data-akte]").forEach((el) => el.onclick = () => { haptic(); go(`akte/${encodeURIComponent(d.name)}/${encodeURIComponent(el.dataset.akte)}`); });
  $app.querySelectorAll("[data-sprung]").forEach((el) => el.onclick = () => { haptic(); document.getElementById(`g-${el.dataset.sprung}`)?.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" }); });
  $app.querySelectorAll("[data-auf]").forEach((el) => el.onclick = () => { haptic(); el.previousElementSibling.classList.remove("zu"); el.remove(); });
  aufgabenVerdrahten(() => bereichSeite(name), `bereich/${encodeURIComponent(name)}`);
}
const aufgabeZeile = (o) => `<div class="item"><button class="tick" data-done="${esc(o.id)}" data-title="${esc(o.title)}" aria-label="Erledigt: ${esc(o.title)}"></button><div class="grow"><div>${esc(o.title)}</div>${o.dueLabel || o.handlung ? `<div class="muted small">${esc([o.dueLabel, o.handlung].filter(Boolean).join(" · "))}</div>` : ""}</div>${handelnKnopf(o, esc) || (o.sourceDocumentId ? `<button class="small" data-doc="${esc(o.sourceDocumentId)}">${o.sourceKind === "mail" ? "Mail" : "Brief"}</button>` : "")}</div>`;
function aufgabenVerdrahten(neu, zurueck) {
  $app.querySelectorAll("[data-doc]").forEach((el) => el.onclick = () => { haptic(); window.open(`/api/documents/${el.dataset.doc}/file`, "_blank"); });
  $app.querySelectorAll("[data-handeln]").forEach((el) => el.onclick = () => { haptic(); hub = zurueck; go(`handeln/${el.dataset.handeln}`); });
  $app.querySelectorAll("[data-done]").forEach((el) => el.onclick = async () => {
    haptic(); el.classList.add("on"); el.disabled = true;
    try { await api(`/api/obligations/${el.dataset.done}`, { method: "PATCH", body: { status: "erledigt" } }); chime("erledigt"); setTimeout(neu, 450); }
    catch (err) { el.classList.remove("on"); el.disabled = false; alert(err.message); }
  });
}

/** Eine Akte: ein Gegenüber mit Stand, Pearls Satz, der einen nächsten Handlung und dem Verlauf aller Schreiben. */
async function akteSeite(bereich, key) {
  const d = await api(`/api/bereich/${encodeURIComponent(bereich)}/ordner`);
  const o = d.gruppen.flatMap((g) => g.ordner).find((x) => x.key === key);
  const zurueck = () => go(`bereich/${encodeURIComponent(d.name)}`);
  if (!o) return zurueck();
  const [bg, fg] = areaColor(d.name);
  const v = o.vorgaenge[0];
  const stand = o.offenCents ? `<div class="ak-stand"><span class="muted small">Offen</span><b>${esc(eur(o.offenCents))}</b>${o.naechste ? `<span class="muted">${esc(wann(o.naechste))}</span>` : ""}</div>`
    : o.naechste ? `<div class="ak-stand"><span class="muted small">Als Nächstes</span><b>${esc(new Date(o.naechste).toLocaleDateString("de-DE", { day: "numeric", month: "long" }))}</b><span class="muted">${esc(wann(o.naechste))}</span></div>` : "";
  const vorgang = (x, erster) => `<section class="card ak-vorgang${erster ? " haupt" : ""}">
      <h3>${esc(x.haupt.title)}</h3>
      <p class="muted small">${esc([x.haupt.amountCents ? eur(x.haupt.amountCents) : null, x.haupt.dueAt ? wann(x.haupt.dueAt) : null, x.haupt.handlung].filter(Boolean).join(" · ") || "Ohne Frist")}</p>
      <div class="decide">${x.haupt.handeln ? `<button class="primary" data-handeln="${esc(x.haupt.id)}">${esc(x.haupt.handeln)}</button>` : ""}<button class="${x.haupt.handeln ? "" : "primary"}" data-erledigt="${esc(x.haupt.id)}">Erledigt</button></div>
      ${x.frueher.length ? `<div class="ak-frueher"><span class="muted small">${x.frueher.length === 1 ? "Ein älteres Schreiben" : `${x.frueher.length} ältere Schreiben`} zur selben Sache: ${esc(x.frueher.map((f) => [f.amountCents ? eur(f.amountCents) : null, f.title].filter(Boolean)[0]).join(", "))}</span>
        <button class="link small" data-buendeln="${esc(x.frueher.map((f) => f.id).join(","))}">Als einen Vorgang führen</button></div>` : ""}
    </section>`;
  const verlauf = o.schreiben.length ? `<h2 class="plain bsek"><span>Verlauf</span><span class="muted">${o.schreibenGesamt}</span></h2><div class="card ak-verlauf">${o.schreiben.map((s) => `<button class="ak-schritt" data-doc="${esc(s.id)}"><span class="ak-punkt${s.offen ? " offen" : ""}" aria-hidden="true"></span><span class="grow"><span class="muted small">${esc(s.receivedAt ? new Date(s.receivedAt).toLocaleDateString("de-DE", { day: "numeric", month: "short", year: new Date(s.receivedAt).getFullYear() === new Date().getFullYear() ? undefined : "numeric" }) : "")} · ${s.source === "mail" ? "Mail" : "Brief"}</span><b>${esc(s.title || "Schreiben")}</b>${s.summary ? `<span class="muted small">${esc(s.summary.length > 140 ? `${s.summary.slice(0, 138)}…` : s.summary)}</span>` : ""}</span></button>`).join("")}</div>` : "";
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ ${esc(d.name)}</button></div>
    <div class="ak-kopf" style="--bt:${bg};--bf:${fg}"><span class="ak-av gross" aria-hidden="true">${esc(initial(o.name))}</span><div><h1>${esc(o.name)}</h1><p class="muted">${esc({ person: "Mensch", behoerde: "Behörde", organisation: "Organisation" }[o.gegenueberArt] ?? "Gegenüber")} · ${esc(d.gruppen.find((g) => g.art === o.art)?.titel ?? "")}</p></div></div>
    <div class="pearlsagt" style="--bf:${fg}"><span class="orb mini" aria-hidden="true"></span><p>${esc(ordnerSatz(o))}</p></div>
    ${stand}
    ${o.vorgaenge.map((x, i) => vorgang(x, i === 0)).join("")}
    ${o.vertraege.length ? `<h2 class="plain bsek"><span>Verträge</span></h2><div class="card list">${o.vertraege.map((x) => `<button class="item" data-go="vertraege"><div class="grow">${esc(x.name)}</div><span class="muted">${x.amountCents ? esc(eur(x.amountCents)) : ""}</span></button>`).join("")}</div>` : ""}
    ${verlauf}
    <button class="card bfrag" data-frag><span class="orb mini" aria-hidden="true"></span><span class="grow">Pearl zu ${esc(o.name)} fragen</span><span class="chev" aria-hidden="true">›</span></button>`;
  document.getElementById("back").onclick = () => { haptic(); zurueck(); };
  $app.querySelectorAll("[data-go]").forEach((el) => el.onclick = () => { haptic(); go(el.dataset.go); });
  $app.querySelector("[data-frag]").onclick = () => { haptic(); pendingQuestion = `Was ist bei ${o.name} gerade los?`; go("gespraech"); };
  aufgabenVerdrahten(() => akteSeite(bereich, key), `akte/${encodeURIComponent(d.name)}/${encodeURIComponent(key)}`);
  $app.querySelectorAll("[data-erledigt]").forEach((el) => el.onclick = async () => {
    const t = o.vorgaenge.find((x) => x.haupt.id === el.dataset.erledigt);
    try { await api(`/api/obligations/${el.dataset.erledigt}`, { method: "PATCH", body: { status: "erledigt" } }); for (const f of t?.frueher ?? []) await api(`/api/obligations/${f.id}`, { method: "PATCH", body: { status: "erledigt" } }); }
    catch (err) { return alert(err.message); }
    reward(LOB[Math.floor(Math.random() * LOB.length)], t?.haupt.title ?? "", { after: () => akteSeite(bereich, key) });
  });
  $app.querySelectorAll("[data-buendeln]").forEach((el) => el.onclick = async () => {
    haptic(); el.disabled = true;
    try { for (const id of el.dataset.buendeln.split(",")) await api(`/api/obligations/${id}`, { method: "PATCH", body: { status: "verworfen" } }); chime("erledigt"); akteSeite(bereich, key); }
    catch (err) { el.disabled = false; alert(err.message); }
  });
}

function ueberblick(b, parts) {
  const hour = new Date().getHours();
  const abend = hour >= 18;
  const nf = b.naechsteFrist;
  const headline = abend ? (b.zahlen.heute ? `Feierabend${b.name ? `, ${b.name}` : ""}. ${b.zahlen.heute === 1 ? "Eine Sache wartet noch" : `${b.zahlen.heute} Sachen warten noch`}, aber das hat Zeit bis morgen.` : `Feierabend${b.name ? `, ${b.name}` : ""}. Heute ist alles erledigt.`)
    : `${hour < 11 ? "Guten Morgen" : "Hallo"}${b.name ? `, ${b.name}` : ""}. ${b.headline}`;
  const tage = b.naechste.map((o) => { const d = new Date(o.dueAt); const [, fg] = areaColor(o.lifeArea);
    return `<div class="item"><span class="when">${esc(d.toLocaleDateString("de-DE", { weekday: "short", day: "numeric" }).replace(",", ""))}</span><span class="dot" style="background:${fg}"></span><span class="grow">${esc(o.title)}</span>${o.urgency === "rot" ? `<span class="zpill you">Braucht dich</span>` : ""}</div>`; }).join("");
  $app.innerHTML = `${top(abend ? "Feierabend" : "Überblick")}
    <div class="hero">${orb("breathe")}<div><div class="date">${esc(today())} · ${esc(new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }))}</div><h1>${esc(headline)}</h1></div></div>
    <div class="stats3">
      <div class="card"><span class="muted">Heute erledigt</span><b>${b.counts.erledigtHeute}</b><span class="muted small">${b.woche.erledigt} in den letzten 7 Tagen</span></div>
      <div class="card"><span class="muted">Aussortiert</span><b class="green">${b.woche.aussortiert}</b><span class="muted small">Newsletter und Werbung, letzte 7 Tage</span></div>
      <div class="card"><span class="muted">Nächste harte Frist</span><b>${nf ? esc(new Date(nf.dueAt).toLocaleDateString("de-DE", { day: "numeric", month: "short" })) : "Keine"}</b><span class="muted small">${nf ? esc(nf.title) : "Nichts drückt."}</span></div>
    </div>
    <div class="cols2">
      <div><div id="betajetzt"></div><div id="rundejetzt"></div><div id="fragejetzt"></div><div id="sichtenjetzt"></div><div id="aufrjetzt"></div>${parts.freigabe}${parts.next}<section class="card"><h3>Die nächsten Tage</h3>${tage ? `<div class="list days">${tage}</div>` : `<p class="muted">Nichts mit Datum. Ruhige Zeit.</p>`}</section>${parts.done}</div>
      <div><div class="areas">${b.bereiche.map((a) => { const [bg, fg] = areaColor(a.name); return `<div class="area" style="background:${bg};color:${fg}"><b>${esc(a.name)}</b><span>${esc(a.naechstes ? a.naechstes : a.offen ? `${a.offen} offen` : "Alles ruhig.")}</span></div>`; }).join("")}</div>
        <section class="card calmcard side"><b>Ruhemodus ${b.ruhemodus ? "ist an" : "ist aus"}</b><p>${b.ruhemodus ? "Nur echte Notfälle kommen durch." : "Schalte ihn im Kalender ein, wenn du Ruhe brauchst."}</p></section>
        <div class="askdock">${askBar()}</div></div>
    </div>`;
  wireAsk();
  wireCommon();
  betaKarte();
  rundeJetzt();
  tagesfrageKarte(tctx(), document.getElementById("fragejetzt"));
  sichtenTeaser(sctx(), document.getElementById("sichtenjetzt"));
  aufraeumenTeaser(actx(), document.getElementById("aufrjetzt"));
}

function wireCommon() {
  document.querySelector("[data-erstbrief]")?.addEventListener("click", () => { haptic(); $file.click(); });
  document.querySelector("[data-erstanliegen]")?.addEventListener("click", () => {
    haptic(); let a = null; try { a = localStorage.getItem(ERST_ANLIEGEN); localStorage.removeItem(ERST_ANLIEGEN); } catch {}
    if (a) pendingQuestion = `Was mich gerade beschäftigt: ${a}`;
    go("gespraech");
  });
  wireSwipe(); countUp();
  const here = () => location.hash.slice(1) || "jetzt";
  $app.querySelectorAll("[data-done]").forEach((el) => el.onclick = async () => {
    el.disabled = true;
    const id = el.dataset.done;
    try { await api(`/api/obligations/${id}`, { method: "PATCH", body: { status: "erledigt" } }); }
    catch (err) { el.disabled = false; return alert(err.message); }
    el.closest(".item, .card")?.classList.add("vanish");
    reward(LOB[Math.floor(Math.random() * LOB.length)], el.dataset.title ?? "", {
      undo: async () => { await api(`/api/obligations/${id}`, { method: "PATCH", body: { status: "offen" } }); },
      after: () => go(here()),
    });
  });
  $app.querySelectorAll("[data-fja],[data-fnein]").forEach((el) => el.onclick = () => decide(el.dataset.fja ?? el.dataset.fnein, el.dataset.fja ? "ja" : "nein"));
  $app.querySelectorAll("[data-fopen]").forEach((el) => el.onclick = () => freigabe(el.dataset.fopen));
  $app.querySelectorAll("[data-fokus]").forEach((el) => el.onclick = () => fokus());
  $app.querySelectorAll("[data-handeln]").forEach((el) => el.onclick = (e) => { e.stopPropagation(); haptic(); hub = here(); go(`handeln/${el.dataset.handeln}`); });
  $app.querySelectorAll("[data-rueck]").forEach((el) => el.onclick = () => rueckblick());
  $app.querySelectorAll("[data-doc]").forEach((el) => el.onclick = () => window.open(`/api/documents/${el.dataset.doc}/file`, "_blank"));
  $app.querySelectorAll("[data-go]").forEach((el) => el.onclick = () => go(el.dataset.go));
}

// ---------- Gespräch ----------
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
const BRIEF_ERKLAEREN = "Erklär mir einen Brief";
const VORSCHLAEGE = ["Was steht diese Woche an?", "Was ist heute wichtig?", BRIEF_ERKLAEREN, "Hilf mir, etwas zu planen", "Lern mich besser kennen"];

function renderMsg(m) {
  // Quellen hängen klein an der Nachricht wie Dateien: ein Symbol, eine Zeile, nie umbrechend
  const chips = (m.sources ?? []).slice(0, 3).map((s) => s.kind === "dokument"
    ? `<button class="srcchip pg-anhang" data-doc="${esc(s.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg><span>${esc(s.title)}</span></button>`
    : `<button class="srcchip pg-anhang" data-go="zeit"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg><span>${esc(s.title)}</span></button>`).join("");
  const abl = (m.role === "assistant" && m.id ? ablageZeile(m) : "") + (m.role === "assistant" && m.gemerkt?.length ? gemerktZeilen(m.gemerkt) : "")
    + (m.role === "assistant" ? werkzeugZeilen(m) : "");
  const lesen = m.role === "assistant" && "speechSynthesis" in window ? `<button class="vorlesbtn" data-vorlesen aria-label="Vorlesen">${LAUTSPRECHER}</button>` : "";
  return `<div class="msg ${m.role}"><span class="mtext">${esc(m.content)}</span>${lesen}${chips ? `<div class="srcchips">${chips}</div>` : ""}</div>${abl}`;
}

/** Leise Zeilen unter Pearls Antwort: wo sie nachgesehen hat, und Vorschläge, die auf ein Ja warten. */
const NACHGESEHEN = { suchen: "deinen Unterlagen", dokument_lesen: "einem Dokument", vertraege: "deinen Verträgen", fristen: "deinen Fristen" };
function werkzeugZeilen(m) {
  const wo = (m.nachgesehen ?? []).map((n) => NACHGESEHEN[n]).filter(Boolean);
  const satz = wo.length ? `<div class="ablage nachgesehen"><span>Nachgesehen in ${esc(wo.length > 1 ? `${wo.slice(0, -1).join(", ")} und ${wo.at(-1)}` : wo[0])}</span></div>` : "";
  return satz + (m.vorschlaege ?? []).map((v) => `<div class="ablage vorschlag"><span>Wartet auf dein Ja: <b>${esc(v.titel)}</b></span><button class="ablage-ae" type="button" data-vorschlag="${esc(v.id)}">ansehen</button></div>`).join("");
}
/** Leise Zeilen unter Pearls Antwort: was sie sich gemerkt hat, mit „vergessen“ direkt daneben. */
function gemerktZeilen(liste) {
  return liste.map((g) => `<div class="ablage gemerkt" data-gemerkt="${esc(g.id)}"><span>${g.ersetzt ? "Aktualisiert" : "Gemerkt"}${g.privat ? " (privat)" : ""}: <b>${esc(g.text)}</b></span><button class="ablage-ae" type="button" data-vergessen="${esc(g.id)}" aria-label="${esc(`Vergessen: ${g.text}`)}">vergessen</button></div>`).join("");
}

/** Leise Zeile unter Pearls Antwort: wo das Gespräch liegt, und dass man es ändern kann. */
function ablageZeile(m) {
  const a = m.ablage;
  if (a?.grundart) setzeBereichArten({ [a.name]: a.grundart });
  const auf = a?.aufgaben ? ` · ${a.aufgaben} ${a.aufgaben === 1 ? "Aufgabe" : "Aufgaben"} notiert` : "";
  const text = a ? `${a.neu ? "Neu angelegt: " : "In "}<b>${esc(a.name)}</b>${a.neu ? "" : " abgelegt"}${auf}` : "";
  return `<div class="ablage${a ? "" : " leer"}" data-ablage="${esc(m.id)}"><span>${text}</span><button class="ablage-ae" type="button" aria-label="${a ? `Ablage ändern, liegt in ${esc(a.name)}` : "Gespräch einsortieren"}">${a ? "ändern" : "einsortieren"}</button></div>`;
}

/** Auswahl, wohin eine Antwort gehört. Ein Tipp verschiebt Antwort und notierte Aufgaben. */
async function ablageWaehlen(zeile) {
  const id = zeile.dataset.ablage;
  if (zeile.nextElementSibling?.classList.contains("ablage-wahl")) { zeile.nextElementSibling.remove(); return; }
  let orte;
  try { orte = await api("/api/ablage-orte"); } catch (e) { zeile.insertAdjacentHTML("afterend", `<div class="ablage-wahl err">${esc(e.message)}</div>`); return; }
  const btn = (ziel, label, sub) => `<button type="button" data-ziel="${esc(ziel)}">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ""}</button>`;
  zeile.insertAdjacentHTML("afterend", `<div class="ablage-wahl" role="group" aria-label="Wohin gehört das?">
    ${orte.filter((o) => o.art === "vorhaben").map((o) => btn(`vorhaben:${o.id}`, o.name, "gemeinsam")).join("")}
    ${orte.filter((o) => o.art === "bereich").map((o) => btn(`bereich:${o.id}`, o.name)).join("")}
    ${btn("", "Nirgends")}</div>`);
  zeile.nextElementSibling.scrollIntoView({ block: "nearest", behavior: "smooth" });
  zeile.nextElementSibling.querySelectorAll("[data-ziel]").forEach((b) => b.onclick = async () => {
    try {
      const r = await api(`/api/chat/${encodeURIComponent(id)}/ablage`, { method: "PATCH", body: { ziel: b.dataset.ziel || null } });
      haptic();
      zeile.nextElementSibling.remove();
      zeile.outerHTML = ablageZeile({ id, ablage: r.ablage });
    } catch (e) { b.closest(".ablage-wahl").insertAdjacentHTML("beforeend", `<p class="err small">${esc(e.message)}</p>`); }
  });
}
function wireAblage(root) {
  if (root.dataset.ablageWired) return;
  root.dataset.ablageWired = "1";
  root.addEventListener("click", async (e) => {
    const vs = e.target.closest("[data-vorschlag]");
    if (vs) { freigabe(vs.dataset.vorschlag); return; }
    const v = e.target.closest("[data-vergessen]");
    if (v) {
      haptic(); v.disabled = true;
      try { await api(`/api/gedaechtnis/${v.dataset.vergessen}`, { method: "DELETE" }); v.closest(".gemerkt").innerHTML = "<span>Vergessen.</span>"; }
      catch (err) { v.disabled = false; alert(err.message); }
      return;
    }
    const b = e.target.closest(".ablage-ae"); if (b) ablageWaehlen(b.closest(".ablage"));
  });
}

/**
 * Die App ist ein Gespräch: früherer Verlauf, dann spricht Pearl zuerst (was los ist, genau eine Sache),
 * darunter eine einzige Eingabe. Alles andere liegt auf der Pearl-Seite (Kugel oben links).
 */
async function gespraech() {
  // Alles vorab laden, damit Pearls erste Worte mit der Seite zusammen dastehen: kein Nachladen, kein Springen
  const vorher = letzterBesuch();
  const [msgs, b, lageRoh] = await Promise.all([api("/api/chat"), api("/api/briefing").catch(() => null),
    vorher ? api(`/api/lage?seit=${encodeURIComponent(vorher)}`).catch(() => null) : null]);
  const lage = lageRoh ? { ...lageRoh, vorher } : null;
  if (b) badge(b.zahlen.heute);
  const ruhe = !!b?.ruhemodus, erst = !!b && !b.counts.dokumente && !b.next && !b.freigabe;
  const f = b?.freigabe;
  const freigabe = f ? `<section class="card freigabe-card" aria-label="Freigabe">
      <div class="row spread"><span class="needs">Braucht dein Ja</span>${b.counts.freigaben > 1 ? `<span class="muted">+${b.counts.freigaben - 1} weitere</span>` : ""}</div>
      <h3>${esc(f.title)}</h3>${f.reason ? `<p class="muted">${esc(f.reason)}</p>` : ""}
      <div class="decide"><button class="primary" data-fja="${esc(f.id)}">Ja, erledigen</button><button data-fopen="${esc(f.id)}">Ansehen</button><button class="quiet" data-fnein="${esc(f.id)}">Nein</button></div></section>` : "";
  const uhr = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  $app.innerHTML = `<div class="top chathead"><button class="chatkopf" id="orbtap" aria-label="Deine Pearl öffnen"><span class="pearlpunkte kopfpearl" id="kopfpearl"><canvas></canvas><span class="orb mini" aria-hidden="true"></span></span><span><b>Pearl</b><span class="kennt">${me?.ki === "schlaeft" ? "ruht gerade" : "kümmert sich um den Rest"}</span></span></button>
      <button class="avatar" data-avatar aria-label="Profil und Einstellungen">${esc((me?.displayName || me?.email || "?").trim().charAt(0).toUpperCase())}</button></div>
    <div class="chat" id="chat">${msgs.map(renderMsg).join("")}${msgs.length ? `<div class="pg-tag">Heute, ${esc(uhr)}</div>` : ""}</div>
    <section class="vorbereitet pg-vorb" aria-label="Für dich vorbereitet" hidden><div id="sichtenjetzt"></div><div id="aufrjetzt"></div><div id="richtungjetzt"></div><div id="fragejetzt"></div><div id="einrichtjetzt"></div><div id="betajetzt"></div></section>
    <div class="composer2 pg-schreiben">${kiNote(me?.ki, null, "gespraech")}<div class="pg-vorschlaege" id="pgvorschlaege"></div>
      <form class="row nowrap" id="send"><button type="button" class="icon briefcam pg-plus" id="briefcam" aria-label="Foto, Bild oder Datei anhängen"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button><input type="file" id="chatdatei" accept="image/*,application/pdf" hidden><label class="sr" for="m">Nachricht an Pearl</label><input id="m" name="m" dir="auto" placeholder="Schreib Pearl etwas" autocomplete="off" enterkeyhint="send">
        <button class="pg-senden" aria-label="Senden"><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></form>
    </div>`;
  const kp = document.getElementById("kopfpearl");
  document.getElementById("orbtap").onclick = () => { haptic(); go("pearl"); };
  if (aktuellerLook() === "unnoise") startPearl(pctx(), kp).then(() => { kp.onclick = null; }).catch(() => {});
  const chat = document.getElementById("chat");
  const form = document.getElementById("send");
  const down = () => window.scrollTo(0, document.body.scrollHeight);
  const kopf = $app.querySelector(".chathead"), unten = $app.querySelector(".composer2");
  const schweben = () => {
    if (!document.body.contains(chat)) { window.removeEventListener("scroll", schweben); return; }
    kopf.classList.toggle("schwebt", window.scrollY > 4);
    unten.classList.toggle("schwebt", chat.getBoundingClientRect().bottom > unten.getBoundingClientRect().top + 1);
  };
  window.addEventListener("scroll", schweben, { passive: true });
  new MutationObserver(schweben).observe(chat, { childList: true, subtree: true });
  wireCommon();
  wireAblage(chat);
  // Pearl spricht zuerst: in denselben Verlauf, ohne KI
  const gruss = new Date().getHours() < 11 ? "Guten Morgen" : new Date().getHours() < 18 ? "Hallo" : "Guten Abend";
  const anrede = `${gruss}${me?.displayName ? `, ${me.displayName}` : ""}.`;
  // Einmal am Tag begrüßt Pearl ausführlich. Kommt man zurück, knüpft sie kurz an, statt alles neu zu erzählen
  // (sonst rutscht das eigene Gespräch von eben hinter eine neue Begrüßung und wirkt verschwunden)
  const tagHeute = new Date().toDateString();
  let schonBegruesst = false; try { schonBegruesst = localStorage.getItem("pearl-begruesst") === tagHeute; localStorage.setItem("pearl-begruesst", tagHeute); } catch {}
  if (b && !erst && !ruhe) pearlGespraech(b, freigabe, chat, schonBegruesst ? "" : anrede, lage, schonBegruesst).then(down);
  else {
    const d = document.createElement("div"); d.className = "pg-msg pearl";
    d.innerHTML = `<p>${esc(`${anrede} ${ruhe ? "Ruhemodus ist an. Ich passe auf und melde mich nur, wenn es wirklich zählt." : msgs.length ? "Schreib mir einfach, was ansteht." : "Schön, dass du da bist. Schreib mir, was gerade ansteht, oder fotografier einen Brief. Den Rest ordne ich."}`)}</p>`;
    chat.appendChild(d);
  }
  down();
  schweben();
  // Was Pearl vorbereitet hat (Mails durchsehen, Aufräumen, Tagesfrage …), bietet sie am Ende des Gesprächs an
  if (b) {
    if (an("begleiten")) begleitTeaser();
    Promise.allSettled([
      !erst && einrichtungJetzt(), betaKarte(),
      tagesfrageKarte(tctx(), document.getElementById("fragejetzt")),
      sichtenTeaser(sctx(), document.getElementById("sichtenjetzt")),
      aufraeumenTeaser(actx(), document.getElementById("aufrjetzt")),
      !erst && richtungKarte(rctx(), document.getElementById("richtungjetzt")),
    ]).then(() => verdichteVorbereitet());
  }
  const send = async (text, { tagesfrage = false, anhang = null } = {}) => {
    pgSteuer?.vor();
    if (anhang) chat.appendChild(anhangBlase(anhang));
    if (text) chat.insertAdjacentHTML("beforeend", renderMsg({ role: "user", content: text }));
    chat.insertAdjacentHTML("beforeend", `<div class="msg assistant typing" id="wait"><span class="dots"><i></i><i></i><i></i></span></div>`);
    haptic();
    down();
    let r;
    try {
      const bezug = pgSteuer?.bezug();
      const ki = anhang ? await anhangFuerKi(anhang) : null;
      r = await api("/api/chat", { method: "POST", body: { message: text, ...(tagesfrage ? { tagesfrage: true } : {}), ...(bezug ? { bezug } : {}), ...(ki ? { anhang: ki } : {}) } });
      // Ohne KI kann Pearl den Anhang nicht ansehen: dann wird er wie bisher sicher abgelegt und gelesen, sobald es geht
      if (anhang && r.ki !== "claude") { document.getElementById("wait").remove(); await ablegenFluss(anhang); pgSteuer?.nach(); down(); return r; }
      document.getElementById("wait").outerHTML = renderMsg(r);
      if (anhang && r.anhangAblegen) ablegenStill(anhang, [...chat.querySelectorAll(".msg.assistant")].pop() ?? chat.lastElementChild);
      if (aktuellerLook() === "unnoise") entrausche([...chat.querySelectorAll(".msg.assistant .mtext")].pop());
      if (me?.preferences?.vorlesen) vorlesen(r.content, langVon(meineSprache()), chat.lastElementChild?.querySelector("[data-vorlesen]"));
    }
    catch (e) {
      // Warten, Fehler, Kontingent: immer als ruhige Nachricht von Pearl, nie als roher Fehlertext
      const w = document.getElementById("wait");
      const leer = e.status === 402 || e.status === 429 || e.status === 413 || e.status === 415;
      w.outerHTML = `<div class="pg-msg pearl fehler"><p>${esc(leer ? e.message : "Das hat gerade nicht geklappt. Deine Nachricht ist nicht verloren.")}</p></div>`;
      if (!leer) {
        const z = document.getElementById("pgvorschlaege");
        if (z) { z.innerHTML = `<div class="pg-antworten"><button class="haupt" id="pgnochmal">Nochmal senden</button></div>`; document.getElementById("pgnochmal").onclick = () => { haptic(); z.innerHTML = ""; chat.lastElementChild?.remove(); if (text) chat.lastElementChild?.remove(); if (anhang) chat.lastElementChild?.remove(); send(text, { tagesfrage, anhang }); }; }
        return r;
      }
    }
    pgSteuer?.nach();
    wireCommon();
    wireAblage(chat);
    down();
    return r;
  };
  // Ein gewählter Anhang wartet klein über dem Eingabefeld, bis man abschickt. Dazu schreiben, was man möchte, wie bei jeder KI.
  let wartet = null;
  const vorschau = () => {
    let v = document.getElementById("pganhang");
    if (!wartet) { v?.remove(); form.m.placeholder = "Schreib Pearl etwas"; return; }
    if (!v) { v = document.createElement("div"); v.id = "pganhang"; v.className = "pg-wartet"; form.parentElement.insertBefore(v, form); }
    const bild = wartet.type.startsWith("image/");
    v.innerHTML = `${bild ? `<img alt="" src="${URL.createObjectURL(wartet)}">` : `<span class="pg-wdoc"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg></span>`}<span class="pg-wname">${esc(bild ? "Bild" : wartet.name || "Dokument")}</span><button type="button" class="pg-wweg" aria-label="Anhang entfernen"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg></button>`;
    v.querySelector(".pg-wweg").onclick = () => { wartet = null; vorschau(); };
    form.m.placeholder = "Was soll ich damit machen?";
  };
  form.onsubmit = (e) => {
    e.preventDefault(); const t = form.m.value.trim();
    if (!t && !wartet) return;
    const a = wartet; wartet = null; vorschau(); form.m.value = ""; send(t, { anhang: a });
  };
  // Anhängen wie in einem Messenger: Foto aufnehmen, Bild aus der Mediathek oder Datei (das Menü dazu zeigt das Telefon selbst).
  // Die Datei steht an der eigenen Nachricht, Pearl liest sie, legt sie ab und sagt im Gespräch, was es ist.
  const datei = document.getElementById("chatdatei");
  document.getElementById("briefcam").onclick = () => { haptic(); datei.click(); };
  datei.onchange = () => {
    const f0 = datei.files?.[0]; datei.value = "";
    if (!f0) return;
    wartet = f0; vorschau(); form.m.focus({ preventScroll: true });
  };
  /** Die eigene Nachricht mit Anhang: Bild als kleines Foto, PDF als Datei-Zeile. */
  const anhangBlase = (f) => {
    const u = document.createElement("div"); u.className = "msg user pg-mitanhang";
    u.innerHTML = f.type.startsWith("image/") ? `<img class="pg-bild" alt="" src="${URL.createObjectURL(f)}">` : `<span class="pg-anhang ich"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg><span>${esc(f.name || "Dokument")}</span></span>`;
    return u;
  };
  /** Ablegen wie bisher (ohne KI oder ausdrücklich Post): hochladen, lesen lassen, in einem Satz sagen, was es ist. */
  const ablegenFluss = async (f0) => {
    const w = document.createElement("div"); w.className = "msg assistant typing"; w.innerHTML = `<span class="dots" aria-label="Pearl liest"><i></i><i></i><i></i></span>`;
    chat.appendChild(w); down();
    const pearlSagt = (text, docId) => {
      w.className = "pg-msg pearl"; w.innerHTML = `<p>${esc(text)}</p>`;
      if (docId) { const a = document.createElement("button"); a.className = "pg-anhang"; a.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg><span>Ansehen</span>`; a.onclick = () => window.open(`/api/documents/${docId}/file`, "_blank"); w.appendChild(a); }
      down();
    };
    let r;
    try { const fd = new FormData(); const f = await verkleinern(f0); fd.append("file", f, f.name); r = await api("/api/documents", { method: "POST", form: fd }); }
    catch (e) { pearlSagt(e.status === 415 || e.status === 413 ? e.message : "Das Hochladen hat gerade nicht geklappt. Versuch es bitte noch einmal."); return; }
    // Lesen dauert ein paar Sekunden. Pearl wartet höchstens eine Minute und sagt dann ehrlich, wie es steht.
    let k = null;
    for (let i = 0; i < 30 && document.body.contains(w); i++) {
      await new Promise((ok) => setTimeout(ok, i < 5 ? 1500 : 2500));
      try { k = await api(`/api/documents/${r.id}/kurz`); } catch { k = null; }
      if (k?.gelesen) break;
    }
    if (!document.body.contains(w)) return;
    if (!k?.gelesen) pearlSagt("Hab ich sicher abgelegt. Gelesen habe ich es noch nicht, sobald das passiert ist, findest du es in deinen Bereichen.", r.id);
    else {
      const teile = [];
      teile.push(k.werbung ? "Das ist Werbung, ich habe es aussortiert." : `${k.von && !/^unbekannt$/i.test(k.von) ? `Das ist von ${kurzName(k.von)}. ` : ""}${k.summary ?? k.title ?? "Ich habe es gelesen."}`);
      if (k.aufgaben.length) teile.push(k.aufgaben.length === 1 ? `Daraus habe ich dir eine Aufgabe gemacht: „${k.aufgaben[0].title}“${k.aufgaben[0].dueLabel ? `, ${k.aufgaben[0].dueLabel.charAt(0).toLowerCase()}${k.aufgaben[0].dueLabel.slice(1)}` : ""}.` : `Daraus habe ich ${k.aufgaben.length} Aufgaben gemacht, die erste ist „${k.aufgaben[0].title}“.`);
      else if (!k.werbung) teile.push("Zu tun ist nichts.");
      if (k.bereich && !k.werbung) teile.push(`Abgelegt unter ${k.bereich}.`);
      pearlSagt(teile.join(" "), r.id);
    }
  };
  /** Pearl hat im Gespräch erkannt, dass es echte Post ist: still ablegen, darunter eine leise Zeile, sobald es liegt. */
  const ablegenStill = async (f0, nach) => {
    const z = document.createElement("div"); z.className = "ablage"; z.innerHTML = `<span>Wird abgelegt …</span>`;
    nach?.after(z);
    try {
      const fd = new FormData(); const f = await verkleinern(f0); fd.append("file", f, f.name);
      const r = await api("/api/documents", { method: "POST", form: fd });
      let k = null;
      for (let i = 0; i < 24 && document.body.contains(z); i++) {
        await new Promise((ok) => setTimeout(ok, i < 5 ? 1500 : 2500));
        try { k = await api(`/api/documents/${r.id}/kurz`); } catch { k = null; }
        if (k?.gelesen) break;
      }
      const auf = k?.aufgaben?.length ? ` · ${k.aufgaben.length === 1 ? "eine Aufgabe" : `${k.aufgaben.length} Aufgaben`} notiert` : "";
      z.innerHTML = `<span>${k?.bereich ? `In <b>${esc(k.bereich)}</b> abgelegt${auf}` : "Sicher abgelegt"}</span><button class="ablage-ae" type="button">ansehen</button>`;
      z.querySelector("button").onclick = () => window.open(`/api/documents/${r.id}/file`, "_blank");
    } catch { z.innerHTML = `<span>Ablegen hat nicht geklappt. Schick es mir gern noch einmal.</span>`; }
  };
  // Tastatur: Eingabe sitzt genau darüber, der Verlauf rutscht mit, nichts überlappt
  const vv = window.visualViewport;
  if (vv) {
    const passen = () => {
      if (!document.body.contains(unten)) { vv.removeEventListener("resize", passen); vv.removeEventListener("scroll", passen); unten.style.bottom = ""; return; }
      const tief = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      unten.style.transform = tief ? `translateY(-${tief}px)` : "";
      if (tief) down();
    };
    vv.addEventListener("resize", passen); vv.addEventListener("scroll", passen);
  }
  if (pendingQuestion) { const q = pendingQuestion, tf = pendingTagesfrage; pendingQuestion = null; pendingTagesfrage = false; send(q, { tagesfrage: tf }); }
  pendingVoice = false;
}
/** Steuerung des laufenden Gesprächs in der Startseite: worauf sich eine freie Nachricht bezieht, Antworten danach wieder zeigen. */
let pgSteuer = null;

/** Die Pearl-Seite: deine Kugel, deine Bereiche drumherum, dazu Kalender, Suche und Netz. Mehr gibt es nicht. */
async function pearlRaum() {
  const b = await api("/api/briefing");
  // Gleich benannte Bereiche nur einmal; höchstens acht, die mit offenen Sachen zuerst
  const bereiche = (b.bereiche ?? []).filter((a, i, l) => l.findIndex((x) => x.name.toLowerCase() === a.name.toLowerCase()) === i)
    .map((a, i) => ({ a, i })).sort((x, y) => (y.a.offen ? 1 : 0) - (x.a.offen ? 1 : 0) || x.i - y.i).slice(0, 8).map((x) => x.a);
  const n = bereiche.length;
  const knoten = bereiche.map((a, i) => {
    const w = (-Math.PI / 2) + (i / Math.max(n, 1)) * Math.PI * 2 + (n % 2 ? 0 : Math.PI / n);
    const x = 50 + Math.cos(w) * 41, y = 50 + Math.sin(w) * 41;
    const [, fg] = areaColor(a.name);
    return `<button class="rk" data-go="bereich/${encodeURIComponent(a.name)}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--c:${fg}"><b>${esc(a.name)}</b><small>${esc(a.offen ? `${a.offen} offen` : "ruhig")}</small></button>`;
  }).join("");
  const post = b.woche?.post ?? 0;
  $app.innerHTML = `<div class="raum">
    <div class="raumkopf"><button class="icon zurueck" data-chat aria-label="Zurück zum Gespräch"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button><button class="avatar" data-avatar aria-label="Profil und Einstellungen">${esc((me?.displayName || me?.email || "?").trim().charAt(0).toUpperCase())}</button></div>
    <div class="raumbuehne"><button class="pearlpunkte raumpearl" id="raumpearl" aria-label="In dein Netz eintauchen"><canvas></canvas><span class="orb" aria-hidden="true"></span></button>${knoten}</div>
    <h1 class="raumtitel">Deine Pearl</h1>
    <p class="muted raumtext">${esc(`${b.counts.dokumente === 1 ? "Ein Schreiben" : `${b.counts.dokumente} Schreiben`} geordnet${n ? `, ${n === 1 ? "ein Bereich" : `${n} Bereiche`}` : ""}${post ? `, ${post} davon diese Woche` : ""}.`)}<br>${n ? "Tipp einen Bereich an, um hineinzusehen." : "Bereiche entstehen von selbst aus deinem Alltag."}</p>
    <div class="raumleiste"><button data-go="zeit"><svg viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>Kalender</button><button data-go="suche"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg>Suchen</button><button data-go="du"><svg viewBox="0 0 24 24"><circle cx="6" cy="7" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="12" cy="17" r="2"/><path d="M8 7.5l8 .5M7 9l4 6.5M17 10l-4 5.5"/></svg>Netz</button></div>
    <button class="primary raumzurueck" data-chat>Zurück zum Gespräch</button></div>`;
  window.scrollTo(0, 0);
  wireCommon();
  const rp = document.getElementById("raumpearl");
  if (aktuellerLook() === "unnoise") startPearl(pctx(), rp).then(() => { rp.onclick = () => { haptic(); go("du"); }; }).catch(() => {});
  else rp.onclick = () => { haptic(); go("du"); };
}
let pendingVoice = false;

/**
 * Sprachmodus: Vollbild, ruhige atmende Kugel. Spracherkennung macht das Gerät selbst (Safari/Chrome),
 * die Antwort liest Pearl auf Wunsch vor.
 */
function sprachmodus(send) {
  haptic("stark");
  const el = document.createElement("div");
  el.className = "voice";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Sprachmodus");
  el.innerHTML = `<p class="voice-k">Sprachmodus</p><div class="voice-orb" aria-hidden="true"></div>
    <div class="wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
    <p class="voice-said" aria-live="polite">Ich höre zu …</p><p class="voice-reply" aria-live="polite"></p>
    <div class="row center"><button class="voice-again" hidden>Noch etwas sagen</button><button class="voice-done">Fertig</button></div>`;
  document.body.appendChild(el);
  const said = el.querySelector(".voice-said"), reply = el.querySelector(".voice-reply"), again = el.querySelector(".voice-again");
  let rec = null, closed = false;
  const close = () => { closed = true; try { rec?.abort(); } catch {} speechSynthesis?.cancel(); el.classList.add("out"); setTimeout(() => el.remove(), 200); };
  el.querySelector(".voice-done").onclick = close;
  const listen = () => {
    again.hidden = true; reply.textContent = ""; said.textContent = "Ich höre zu …"; el.classList.add("listening");
    rec = new SpeechRec();
    rec.lang = langVon(meineSprache()); rec.interimResults = true; rec.continuous = false;
    let text = "";
    rec.onresult = (e) => { text = [...e.results].map((r) => r[0].transcript).join(" "); said.textContent = `„${text}“`; };
    rec.onerror = (e) => { el.classList.remove("listening"); said.textContent = e.error === "not-allowed" ? "Ich darf das Mikrofon nicht nutzen. Du kannst es in den Einstellungen erlauben." : "Ich habe dich nicht verstanden."; again.hidden = false; };
    rec.onend = async () => {
      el.classList.remove("listening");
      if (closed) return;
      if (!text.trim()) { said.textContent = "Ich habe nichts gehört."; again.hidden = false; return; }
      el.classList.add("thinking");
      const r = await send(text.trim(), { speak: true });
      el.classList.remove("thinking");
      if (closed) return;
      reply.textContent = r?.content ?? "";
      again.hidden = false;
      if (r?.content && "speechSynthesis" in window) {
        vorlesen(r.content, langVon(meineSprache()));
      }
    };
    try { rec.start(); } catch { said.textContent = "Das Mikrofon ist gerade nicht verfügbar."; again.hidden = false; }
  };
  again.onclick = () => { haptic(); speechSynthesis?.cancel(); listen(); };
  listen();
}

// ---------- Freigaben ----------
async function decide(id, decision, back = null) {
  let r;
  try { r = await api(`/api/proposals/${id}/decision`, { method: "POST", body: { decision } }); }
  catch (err) { return alert(err.message); }
  const weiter = () => (back ? back() : go(location.hash.slice(1) || "jetzt"));
  const after = r?.frage ? () => vertrauenFrage(r.frage, weiter) : weiter;
  if (decision === "ja" && r?.art === "termin_eintragen") reward("Eingetragen.", "Steht jetzt in deinem Kalender.", { after });
  else if (decision === "ja") reward("Ist raus.", r?.status === "ausgefuehrt" ? "Erledigt. Ich achte auf die Antwort." : "Ich sage dir Bescheid, sobald sich etwas tut.", { after });
  else { haptic(); after(); }
}

/**
 * Vertrauen wächst im Moment: Nach dem zweiten Ja zu derselben Art fragt Pearl einmal, ob sie das künftig selbst darf.
 * Nach außen und Geld gehören nie dazu.
 */
const VERTRAUEN = {
  termine: { frage: "Soll ich Termine künftig selbst eintragen?", text: "Du hast schon zweimal Ja gesagt. Ich trage sie dann direkt in deinen Kalender ein, du siehst jeden dort und kannst ihn löschen. Nach außen geht weiter nichts ohne dein Ja.", ja: "Ja, künftig selbst", nein: "Lieber weiter fragen" },
};
function vertrauenFrage(art, weiter) {
  const v = VERTRAUEN[art]; if (!v) return weiter();
  document.querySelector(".vertrauen")?.remove();
  const el = document.createElement("div");
  el.className = "vertrauen"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
  el.innerHTML = `<div class="vertrauen-in"><p class="vertrauen-titel">${esc(v.frage)}</p><p>${esc(v.text)}</p>
    <button class="primary" data-v="1">${esc(v.ja)}</button><button class="ghost" data-v="0">${esc(v.nein)}</button>
    <p class="muted small">Ändern kannst du das jederzeit in den Einstellungen unter „Was Pearl selbst darf“.</p></div>`;
  document.body.appendChild(el);
  el.querySelectorAll("[data-v]").forEach((b) => b.onclick = async () => {
    haptic(); el.querySelectorAll("button").forEach((x) => { x.disabled = true; });
    await api("/api/selbst", { method: "PUT", body: { art, an: b.dataset.v === "1" } }).catch(() => {});
    me = await api("/api/me").catch(() => me);
    el.classList.add("out"); setTimeout(() => el.remove(), 220); weiter();
  });
}

/** Freigabe mit Vorschau: Warum, was genau rausgeht, woher Pearl das weiß. */
async function freigabe(id) {
  const all = await api("/api/proposals");
  const p = all.find((x) => x.id === id);
  if (!p) return go("jetzt");
  const pl = p.payload ?? {};
  const text = pl.text ?? pl.body ?? pl.entwurf ?? null;
  const warum = Array.isArray(pl.warum) ? pl.warum : p.reason ? [p.reason] : [];
  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button><span class="needs">Braucht dein Ja</span></div>
    <h1>${esc(p.title)}</h1>
    ${warum.length ? `<section class="card"><div class="label">Warum ich das vorschlage</div>${warum.map((w) => `<p class="bullet">${esc(w)}</p>`).join("")}</section>` : ""}
    ${p.actionKind === "termin_eintragen" ? `<section class="card"><div class="label">Was eingetragen wird</div><p><b>${esc(pl.title ?? p.title)}</b>${pl.dueAt ? ` am ${esc(fmtDate(pl.dueAt))}` : ""}</p><p class="muted small">Erst mit deinem Ja landet es in Jetzt und im Kalender. Nach außen geht nichts.</p></section>`
    : `<section class="card"><div class="row spread"><div class="label">Was rausgeht</div>${pl.kanal ? `<span class="muted">${esc(pl.kanal)}</span>` : ""}</div>
      ${pl.an ?? pl.to ? `<p class="muted">An: ${esc(pl.an ?? pl.to)}</p>` : ""}
      ${text ? `<div class="letter">${esc(text)}</div>` : `<p class="muted">Sobald die KI verbunden ist, schreibe ich hier den fertigen Text hin, den du nur noch freigibst.</p>`}
      ${pl.quelle ? `<p class="muted small">Quelle: ${esc(pl.quelle)}</p>` : ""}</section>`}
    <div class="decide sticky"><button class="primary" id="ja">${p.actionKind === "termin_eintragen" ? "Ja, eintragen" : "Ja, abschicken"}</button><button class="quiet" id="nein">Nein</button></div>`;
  document.getElementById("back").onclick = () => go("jetzt");
  document.getElementById("ja").onclick = () => decide(id, "ja");
  document.getElementById("nein").onclick = () => decide(id, "nein");
}

// ---------- Zeit ----------
/** Kalender: Woche oder Monat oben, darunter der gewählte Tag. */
let kalAnsicht = "woche", kalTag = 0;
async function zeit() {
  const [items, props, b] = await Promise.all([api("/api/obligations?status=offen"), api("/api/proposals"), api("/api/briefing")]);
  const ruhig = b.ruhemodus;
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const dayMs = 86400000;
  const dayOf = (iso) => Math.floor((new Date(iso) - start) / dayMs);
  const punkte = (i) => items.filter((o) => o.dueAt && dayOf(o.dueAt) === i).slice(0, 3).map((o) => `<i style="background:${areaColor(o.lifeArea)[1]}"></i>`).join("");
  const strip = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(+start + i * dayMs);
    return `<button class="day ${i === 0 ? "today" : ""} ${i === kalTag ? "sel" : ""}" data-tag="${i}"><span>${esc(d.toLocaleDateString("de-DE", { weekday: "short" }).replace(".", ""))}</span><b>${d.getDate()}</b><span class="kpunkte">${punkte(i)}</span></button>`;
  }).join("");
  const erster = new Date(start.getFullYear(), start.getMonth(), 1), tageImMonat = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const versatz = (erster.getDay() + 6) % 7;
  const monat = `<div class="monat">${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((w) => `<span class="wt">${w}</span>`).join("")}${"<span></span>".repeat(versatz)}${Array.from({ length: tageImMonat }, (_, k) => {
    const i = k + 1 - start.getDate();
    return `<button class="mtag ${i === 0 ? "today" : ""} ${i === kalTag ? "sel" : ""}" data-tag="${i}"><b>${k + 1}</b><span class="kpunkte">${punkte(i)}</span></button>`;
  }).join("")}</div>`;
  const gewaehlt = new Date(+start + kalTag * dayMs);
  const amTag = items.filter((o) => o.dueAt && dayOf(o.dueAt) === kalTag);
  const tagTitel = kalTag === 0 ? "Heute" : kalTag === 1 ? "Morgen" : gewaehlt.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
  const groups = [
    ["Heute", (o) => o.dueAt && dayOf(o.dueAt) <= 0],
    ["Diese Woche", (o) => o.dueAt && dayOf(o.dueAt) > 0 && dayOf(o.dueAt) < 7],
    ["Später", (o) => o.dueAt && dayOf(o.dueAt) >= 7],
    ["Irgendwann", (o) => !o.dueAt],
  ];
  const short = (o) => { if (!o.dueAt) return "–"; const d = new Date(o.dueAt); return dayOf(o.dueAt) < 7 ? `${d.getDate()}.` : `${d.getDate()}.${d.getMonth() + 1}.`; };
  const row = (o) => { const [bg, fg] = areaColor(o.lifeArea); return `<div class="tl-item" data-swipe><div class="tl-date" style="background:${bg};color:${fg}">${esc(short(o))}</div>
      <div class="grow"><div class="tl-title">${esc(o.title)}</div><div class="muted"><i class="adot" style="background:${fg}"></i>${esc([o.lifeArea, o.dueLabel, o.handlung].filter(Boolean).join(" · "))}</div>${kuemmertChip(o)}</div>
      ${handelnKnopf(o, esc)}<button class="tick" data-done="${esc(o.id)}" data-title="${esc(o.title)}" aria-label="${esc(o.title)} erledigt"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button></div>`; };
  const body = groups.map(([label, fn]) => { const list = items.filter(fn); return list.length ? `<h2 class="plain">${label}</h2><div class="card tl">${list.map(row).join("")}</div>` : ""; }).join("");
  const next = items.find((o) => o.dueAt && o.urgency === "rot") ?? items.find((o) => o.dueAt);
  badge(b.zahlen.heute);
  $app.innerHTML = `${top("Kalender", `${items.length > 1 ? `<button class="calm" data-fokus aria-label="Fokusmodus"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>Fokus</button>` : ""}<button class="calm ${ruhig ? "on" : ""}" id="calm" aria-pressed="${ruhig}"><svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>Ruhemodus</button>`)}
    <div class="seg kalseg" role="tablist"><button role="tab" data-ansicht="woche" class="${kalAnsicht === "woche" ? "on" : ""}" aria-selected="${kalAnsicht === "woche"}">Woche</button><button role="tab" data-ansicht="monat" class="${kalAnsicht === "monat" ? "on" : ""}" aria-selected="${kalAnsicht === "monat"}">Monat</button></div>
    ${kalAnsicht === "monat" ? monat : `<div class="strip">${strip}</div>`}
    ${kalTag !== 0 ? `<h2 class="plain">${esc(tagTitel)}</h2>${amTag.length ? `<div class="card tl">${amTag.map(row).join("")}</div>` : `<p class="muted kalleer">Nichts geplant.</p>`}` : ""}
    <form class="card eintragen" id="add"><label class="sr" for="addtitle">Neuer Eintrag</label><input id="addtitle" name="title" placeholder="Etwas eintragen …" autocomplete="off" required><input name="dueAt" type="date" aria-label="Bis wann (optional)"><button class="primary" aria-label="Eintragen"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></form>
    ${ruhig ? `<section class="card calmcard"><b>Ruhemodus ist an.</b><p>Ich halte alles fest und melde mich nur, wenn es wirklich zählt. Nichts läuft dir weg${next ? `: Das Nächste ist ${esc(next.title)}, ${esc((next.dueLabel ?? "").toLowerCase())}.` : "."}</p><button id="calmshow" class="ghost">Trotzdem alles zeigen</button></section>` : ""}
    <div id="zeitlist" ${ruhig ? "hidden" : ""}>
    ${props.length ? `<h2 class="plain">Braucht dein Ja</h2>${props.map((p) => `<div class="card freigabe-card"><h3>${esc(p.title)}</h3><p class="muted">${esc(p.reason ?? "")}</p><div class="decide"><button class="primary" data-fja="${esc(p.id)}">Ja</button><button data-fopen="${esc(p.id)}">Ansehen</button><button class="quiet" data-fnein="${esc(p.id)}">Nein</button></div></div>`).join("")}` : ""}
    ${body || `<div class="card ok"><div class="check">${PENCHECK}</div><div><h3>Nichts offen.</h3><div class="muted">Schön. Der Kopf ist frei.</div></div></div>${hinweis("leer")}`}
    </div>`;
  wireCommon();
  $app.querySelectorAll("[data-ansicht]").forEach((el) => el.onclick = () => { haptic(); kalAnsicht = el.dataset.ansicht; zeit(); });
  $app.querySelectorAll("[data-tag]").forEach((el) => el.onclick = () => { haptic(); kalTag = Number(el.dataset.tag); zeit(); });
  document.getElementById("calm").onclick = async () => {
    haptic();
    await api("/api/ruhe", { method: "PATCH", body: { an: !ruhig } });
    zeit();
  };
  const show = document.getElementById("calmshow");
  if (show) show.onclick = () => { document.getElementById("zeitlist").hidden = false; show.remove(); };
  document.getElementById("add").onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    await api("/api/obligations", { method: "POST", body: { title: fd.title, dueAt: fd.dueAt ? new Date(fd.dueAt + "T12:00:00").toISOString() : undefined } });
    haptic();
    zeit();
  };
}

// ---------- Eingang ----------
const ZUSTAND = { braucht_dich: ["Braucht dich", "you"], ungelesen: [null, "wait"], nicht_lesbar: ["Nicht lesbar", "wait"], erledigt: ["Erledigt", "done"], abgelegt: ["Abgelegt", "info"], aussortiert: ["Aussortiert", "info"] };
/** null: noch nicht gewählt. Dann zeigt der Eingang zuerst, was dich braucht, und nicht den neuesten Beleg. */
let eingangFilter = null;
/** Überblick oben im Eingang: was da ist, was gelesen ist, was dich braucht, was aussortiert ist. */
function postfachStand(st, seit) {
  if (!st || st.gesamt + st.aussortiert === 0) return "";
  const zahl = (n) => n.toLocaleString("de-DE");
  const teil = st.gesamt ? Math.round((st.gelesen / st.gesamt) * 100) : 100;
  const kachel = (n, text, f) => `<button class="pf-zahl" type="button" ${f ? `data-f="${f}"` : "disabled"}><b>${zahl(n)}</b><span>${esc(text)}</span></button>`;
  const um = st.abgeholtAm ? new Date(st.abgeholtAm) : null;
  const zuletzt = um ? (um.toDateString() === new Date().toDateString() ? `heute um ${um.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}` : um.toLocaleDateString("de-DE", { day: "numeric", month: "long" })) : null;
  const fuss = [seit ? `Mails ab dem ${seit}, ältere hole ich nicht` : null, zuletzt ? `zuletzt abgeholt ${zuletzt}` : null].filter(Boolean).join(", ");
  return `<section class="card pf-stand" aria-label="Überblick">
    <div class="pf-zahlen">${kachel(st.gesamt, "im Eingang", "alle")}${kachel(st.gelesen, "gelesen", "erledigt")}${kachel(st.braucht, st.braucht === 1 ? "braucht dich" : "brauchen dich", "wichtig")}${kachel(st.aussortiert, "aussortiert", "aus")}</div>
    ${st.gesamt ? `<div class="pf-balken" role="progressbar" aria-valuenow="${teil}" aria-valuemin="0" aria-valuemax="100" aria-label="Gelesen"><i style="width:${teil}%"></i></div>` : ""}
    ${fuss ? `<p class="muted small">${esc(fuss.charAt(0).toUpperCase() + fuss.slice(1))}.</p>` : ""}</section>`;
}
async function eingang(arg) {
  if (arg === true) eingangFilter = "aus";
  const [docs, news, b, st] = await Promise.all([api("/api/documents"), api("/api/documents?kategorie=newsletter"), api("/api/briefing"), api("/api/documents/stand").catch(() => null)]);
  const sender = (x) => (x ?? "").replace(/\s*<[^>]*>\s*$/, "").replace(/^"|"$/g, "") || x;
  const ki = b.ki === "claude";
  // Free mit freien Briefen: Pearl liest, nur eben begrenzt
  const schlaeft = b.ki === "schlaeft" && !(b.pearlHaette?.frei?.rest > 0);
  const initials = (t) => (t ?? "?").replace(/[^A-Za-zÄÖÜäöü0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "•";
  // Liest Pearl heute noch? Tageslimit oder Testgrenze erreicht heißt: der Rest wartet, und das sagen wir auch
  const pausiert = !!st && (st.probeVoll || st.heuteRest === 0);
  const zahl = (n) => n.toLocaleString("de-DE");
  const lesestand = !st || !st.wartet ? null
    : st.probeVoll ? (st.kennenlernen ? `Die wichtigsten ${zahl(st.gelesen)} habe ich zum Kennenlernen gelesen. Die übrigen ${zahl(st.wartet)} liegen sicher abgelegt, mit Pearl lese ich sie.` : `${zahl(st.gelesen)} von ${zahl(st.gesamt)} gelesen. In der Testphase lese ich bis zu ${zahl(st.probeGrenze)}, die übrigen ${zahl(st.wartet)} lese ich, sobald du Pearl buchst.`)
    : st.heuteRest === 0 ? `${zahl(st.gelesen)} von ${zahl(st.gesamt)} gelesen. Für heute habe ich mein Pensum geschafft, die übrigen ${zahl(st.wartet)} lese ich ab morgen, bis zu ${zahl(st.tagesLimit)} am Tag.`
    : st.wartet > st.heuteRest ? `${zahl(st.gelesen)} von ${zahl(st.gesamt)} gelesen. Heute lese ich noch ${zahl(st.heuteRest)}, den Rest ab morgen.`
    : `Ich lese gerade ${st.wartet === 1 ? "eins" : zahl(st.wartet)}. Einen Moment.`;
  const card = (d) => {
    const [bg, fg] = d.category === "newsletter" ? ["var(--tile-soft)", "var(--quiet)"] : areaColor(d.area);
    const [label, cls] = ZUSTAND[d.zustand] ?? ZUSTAND.abgelegt;
    const pill = label ?? (ki ? (pausiert ? "Wartet" : "Wird gelesen") : schlaeft ? "Abgelegt" : "Lese ich bald");
    const from = sender(d.from) || d.title || "Dokument";
    const kind = d.source === "mail" || d.mimeType === "message/rfc822" ? "Mail" : d.mimeType === "application/pdf" ? "PDF" : "Brief";
    return `<article class="card post"><div class="row nowrap"><span class="initial" style="background:${bg};color:${fg}" aria-hidden="true">${esc(initials(from))}</span>
        <div class="grow"><div class="post-from">${esc(from)}</div><div class="muted small">${esc([kind, fmtDate(d.receivedAt), d.area].filter(Boolean).join(" · "))}</div></div>
        <span class="zpill ${cls}">${esc(pill)}</span></div>
      <p class="post-sum">${d.summary && !d.readError ? (/^Automatische Benachrichtigung/.test(d.summary) ? "Beleg oder Bestätigung, nichts zu tun." : circleAmounts(esc(d.summary))) : esc(d.readError ?? (d.title && d.title !== from ? d.title : "Noch keine Zusammenfassung."))}</p>
      ${(d.zustand === "abgelegt" || d.zustand === "erledigt") && d.area ? `<div class="filed">${FILED_ARROW}<span>abgelegt unter <b style="color:${fg}">${esc(d.area)}</b></span></div>` : ""}
      <div class="row small"><button class="srcchip" data-doc="${esc(d.id)}"><svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg>Ansehen</button>
        ${ki && d.category !== "newsletter" ? `<button class="srcchip erklaerchip" data-erklaer="${esc(d.id)}"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.6 5.3 3.6 8.5s-1 6.1-3.6 8.5c-2.6-2.4-3.6-5.3-3.6-8.5s1-6.1 3.6-8.5z"/></svg>Erklären</button>` : ""}
        ${ki && d.zustand === "braucht_dich" ? `<button class="srcchip" data-entwurf="${esc(d.id)}">Antwort entwerfen</button>` : ""}
        ${ki && d.category !== "newsletter" && d.zustand === "nicht_lesbar" ? `<button class="srcchip" data-relese="${esc(d.id)}">Nochmal versuchen</button>` : ""}
        ${d.category === "newsletter"
          ? `${d.unsubscribeUrl ? `<a class="srcchip" href="${esc(d.unsubscribeUrl)}" target="_blank" rel="noopener noreferrer">Abbestellen</a>` : ""}<button class="srcchip" data-cat="post" data-id="${esc(d.id)}">Doch wichtig</button>`
          : d.category ? `<button class="srcchip" data-cat="newsletter" data-id="${esc(d.id)}">Ist Werbung</button>` : ""}</div></article>`;
  };
  const sets = {
    alle: docs,
    wichtig: docs.filter((d) => ["braucht_dich", "ungelesen", "nicht_lesbar"].includes(d.zustand)),
    erledigt: docs.filter((d) => d.zustand === "erledigt" || d.zustand === "abgelegt"),
    aus: news,
  };
  const f = eingangFilter ?? (sets.wichtig.length ? "wichtig" : "alle");
  const list = sets[f] ?? docs;
  const need = docs.filter((d) => d.zustand === "braucht_dich").length;
  const unread = docs.filter((d) => d.zustand === "ungelesen").length;
  const sub = !docs.length ? "Noch keine Post. Fotografier einfach den nächsten Brief."
    : unread && ki ? (lesestand ?? `Ich lese gerade ${unread === 1 ? "eins" : unread}. Einen Moment.`)
    : need ? `${need === 1 ? "Eins braucht" : `${need} brauchen`} dich.` : unread && schlaeft ? `${unread === 1 ? "Ein Brief liegt" : `${unread} Briefe liegen`} sicher abgelegt.` : unread && b.pearlHaette?.frei?.rest > 0 ? `${unread === 1 ? "Ein Brief wartet" : `${unread} Briefe warten`}, ich erkläre ${unread === 1 ? "ihn" : "sie"} dir gleich.` : unread && !ki ? `${unread} ${unread === 1 ? "Brief wartet" : "Briefe warten"} aufs Lesen, sobald die KI verbunden ist, mach ich das.` : "Alles gelesen. Nichts braucht dich.";
  const tabs = [["alle", "Alles"], ["wichtig", "Wichtig"], ["erledigt", "Erledigt"], ["aus", `Aussortiert${news.length ? ` ${news.length}` : ""}`]];
  const seit = st?.mails && st.verbundenAm ? new Date(new Date(st.verbundenAm).getTime() - st.ersterAbrufTage * 86400000).toLocaleDateString("de-DE", { day: "numeric", month: "long" }) : null;
  $app.innerHTML = `${top("Eingang")}<p class="lead small-lead">${esc(sub)}</p>
    ${unread && schlaeft ? pearlKarte(`Pearl würde ${unread === 1 ? "diesen Brief" : `diese ${unread} Briefe`} für dich lesen.`, "Fristen und Beträge finden, Antworten vorbereiten, Unwichtiges aussortieren. Das übernimmt Pearl mit KI.") : ""}
    ${postfachStand(st, seit)}
    <button class="snap" id="up"><span class="snap-i" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></span>
      <span><b>Brief fotografieren</b><span class="muted small">Oder ein PDF hochladen</span></span></button>
    <div id="sichteneingang"></div>
    <div class="filters" role="tablist" aria-label="Filter">${tabs.map(([id, l]) => `<button role="tab" aria-selected="${id === f}" class="filter ${id === f ? "on" : ""}" data-f="${id}">${esc(l)}</button>`).join("")}</div>
    ${f === "aus" ? `<p class="muted">Hab ich aussortiert, damit dein Eingang ruhig bleibt. Was doch wichtig ist, holst du mit einem Tipp zurück, und ich merke mir den Absender.</p>` : ""}
    ${list.length ? list.map(card).join("") : `<div class="card"><p class="muted">${f === "aus" ? "Gerade nichts aussortiert." : f === "wichtig" ? "Nichts Wichtiges offen. Schön." : "Hier ist noch nichts."}</p></div>`}
    ${list.length >= (st?.angezeigt ?? 200) ? `<p class="muted small center">Hier stehen die neuesten ${list.length}. Ältere findest du über die Suche.</p>` : ""}
    ${docs.length && !need && !unread && f !== "aus" ? hinweis("eingang") : ""}`;
  document.getElementById("up").onclick = () => $file.click();
  sichtenTeaser({ ...sctx(), go: () => eingang() }, document.getElementById("sichteneingang"));
  $app.querySelectorAll("[data-f]").forEach((el) => el.onclick = () => { haptic(); eingangFilter = el.dataset.f; eingang(); });
  $app.querySelectorAll("[data-cat]").forEach((el) => el.onclick = async () => {
    el.disabled = true;
    try { await api(`/api/documents/${el.dataset.id}`, { method: "PATCH", body: { category: el.dataset.cat, merken: true } }); haptic(); eingang(); }
    catch (err) { alert(err.message); el.disabled = false; }
  });
  $app.querySelectorAll("[data-entwurf]").forEach((el) => el.onclick = () => { haptic(); entwurf(docs.find((d) => d.id === el.dataset.entwurf)); });
  $app.querySelectorAll("[data-erklaer]").forEach((el) => el.onclick = () => { haptic(); clearTimeout(eingang.poll); const x = docs.find((d) => d.id === el.dataset.erklaer); erklaeren({ id: x.id, title: x.title, from: x.from }); });
  $app.querySelectorAll("[data-relese]").forEach((el) => el.onclick = async () => {
    el.disabled = true;
    try { await api(`/api/documents/${el.dataset.relese}/lesen`, { method: "POST" }); haptic(); eingang(); }
    catch (err) { alert(err.message); el.disabled = false; }
  });
  // Solange etwas gelesen wird, schau ich alle paar Sekunden nach, ob es fertig ist (höchstens 2 Minuten)
  clearTimeout(eingang.poll);
  eingang.polls = arg === "poll" ? (eingang.polls ?? 0) + 1 : 0;
  if (ki && unread && !pausiert && eingang.polls < 20) {
    eingang.poll = setTimeout(() => { if (location.hash.slice(1) === "eingang") eingang("poll"); }, 6000);
  }
  wireCommon();
}
// ---------- Antwort entwerfen ----------
const WUENSCHE = ["Bestätigen, dass ich es erhalten habe", "Um mehr Zeit bitten", "Ratenzahlung anfragen", "Rückfrage stellen", "Kündigen"];
async function entwurf(d) {
  if (!d) return go("eingang");
  const from = (d.from ?? "").replace(/\s*<[^>]*>\s*$/, "") || "Absender";
  const ask = () => {
    $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button></div>
      <h1>Antwort an ${esc(from)}</h1>
      <p class="lead small-lead">Was möchtest du erreichen? Ich schreibe einen Entwurf. Verschickt wird nichts, das machst du selbst.</p>
      <div class="chips">${WUENSCHE.map((w) => `<button class="chip" data-w="${esc(w)}">${esc(w)}</button>`).join("")}</div>
      <form id="wf" class="card" style="display:grid;gap:10px"><textarea name="wunsch" rows="3" maxlength="500" placeholder="Oder in deinen Worten, z. B. „Ich habe schon bezahlt, am 2. Dezember“"></textarea>
        <button class="primary">Entwurf schreiben</button><div class="err" id="werr"></div></form>`;
    document.getElementById("back").onclick = () => go("eingang");
    const ta = $app.querySelector("textarea");
    $app.querySelectorAll("[data-w]").forEach((el) => el.onclick = () => { haptic(); ta.value = el.dataset.w; ta.focus(); });
    document.getElementById("wf").onsubmit = async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector("button");
      btn.disabled = true; btn.textContent = "Ich schreibe …";
      try { show(await api(`/api/documents/${d.id}/entwurf`, { method: "POST", body: { wunsch: ta.value.trim() } })); }
      catch (err) { document.getElementById("werr").textContent = err.message; btn.disabled = false; btn.textContent = "Entwurf schreiben"; }
    };
  };
  const show = (r) => {
    chime("fertig");
    $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button><span class="needs">Entwurf</span></div>
      <h1>${esc(r.betreff || `Antwort an ${from}`)}</h1>
      ${r.hinweis ? `<section class="card hint"><div class="label">Bevor du es abschickst</div><p>${esc(r.hinweis)}</p></section>` : ""}
      <section class="card"><textarea id="dtext" class="letter" rows="14">${esc(r.text)}</textarea></section>
      <div class="decide sticky"><button class="primary" id="copy">Text kopieren</button>
        ${r.an ? `<a class="quiet btnlike" id="mail" href="mailto:${encodeURIComponent(r.an)}?subject=${encodeURIComponent(r.betreff ?? "")}">Als Mail öffnen</a>` : ""}
        <button class="quiet" id="neu">Anders formulieren</button></div>`;
    document.getElementById("back").onclick = () => go("eingang");
    document.getElementById("neu").onclick = ask;
    const text = () => document.getElementById("dtext").value;
    document.getElementById("copy").onclick = async (e) => {
      try { await navigator.clipboard.writeText(text()); haptic(); e.target.textContent = "Kopiert"; } catch { document.getElementById("dtext").select(); }
    };
    const m = document.getElementById("mail");
    if (m) m.onclick = () => { m.href = `mailto:${encodeURIComponent(r.an)}?subject=${encodeURIComponent(r.betreff ?? "")}&body=${encodeURIComponent(text())}`; };
  };
  ask();
}

// ---------- Pearl in deiner Sprache: Briefe erklären, nachfragen, vorlesen ----------
let sprachen = [];
const ladeSprachen = async () => (sprachen.length ? sprachen : (sprachen = await api("/api/sprachen").catch(() => [])));
/** Die Sprache, in der Pearl mit dir spricht. Für Briefe heißt Deutsch: einfach erklärt. */
const meineSprache = () => me?.preferences?.sprache ?? "de";
const langVon = (id) => sprachen.find((s) => s.id === id)?.lang ?? "de-DE";
const LAUTSPRECHER = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>`;
const MIKRO = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>`;

/** Großer Text und weniger Bewegung gelten sofort und überall. */
function zugang() {
  const p = me?.preferences ?? {};
  if (typeof p.look === "string" && LOOKS[p.look] && p.look !== document.documentElement.dataset.look) setzeLook(p.look);
  if (typeof p.netz === "string" && p.netz !== netzWahl()) setzeNetz(p.netz);
  document.documentElement.classList.toggle("gross", p.grossText === true);
  document.body.classList.toggle("vorlesen-an", p.vorlesen === true);
  document.documentElement.classList.toggle("ruhig", p.ruhig === true);
}

/** Liest einen Text vor, in der passenden Stimme. Nochmal tippen hält an. */
function vorlesen(text, lang = langVon(meineSprache()), btn = null) {
  if (!("speechSynthesis" in window) || !text) return false;
  if (btn?.classList.contains("spricht")) { speechSynthesis.cancel(); return true; }
  speechSynthesis.cancel();
  document.querySelectorAll(".spricht").forEach((b) => b.classList.remove("spricht"));
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  const kurz = lang.split("-")[0];
  const stimme = speechSynthesis.getVoices().find((v) => v.lang === lang) ?? speechSynthesis.getVoices().find((v) => v.lang.split(/[-_]/)[0] === kurz);
  if (stimme) u.voice = stimme;
  u.rate = me?.preferences?.sprache === "einfach" ? 0.9 : 1;
  if (btn) { btn.classList.add("spricht"); u.onend = u.onerror = () => btn.classList.remove("spricht"); }
  speechSynthesis.speak(u);
  return true;
}
/** Gibt es auf diesem Gerät eine Stimme für die Sprache? (Manche Geräte laden Stimmen erst später.) */
const hatStimme = (lang) => !("speechSynthesis" in window) ? false : !speechSynthesis.getVoices().length || speechSynthesis.getVoices().some((v) => v.lang.split(/[-_]/)[0] === lang.split("-")[0]);

/** Hört einmal zu, in der gewählten Sprache. */
function zuhoeren(lang, { onText, onEnde, onFehler }) {
  if (!SpeechRec) return null;
  const rec = new SpeechRec();
  rec.lang = lang; rec.interimResults = true; rec.continuous = false;
  let text = "";
  rec.onresult = (e) => { text = [...e.results].map((r) => r[0].transcript).join(" "); onText?.(text); };
  rec.onerror = (e) => onFehler?.(e.error === "not-allowed" ? "Ich darf das Mikrofon nicht nutzen. Du kannst es in den Einstellungen erlauben." : "Ich habe dich nicht verstanden.");
  rec.onend = () => onEnde?.(text.trim());
  try { rec.start(); } catch { onFehler?.("Das Mikrofon ist gerade nicht verfügbar."); return null; }
  return rec;
}

const absaetze = (t) => t.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");

/**
 * Brief erklären: einfache Sprache oder eine andere Sprache, mit Vorlesen und Rückfragen per Text oder Stimme.
 * d = { id, title?, from? }. zurueck = wohin „Zurück“ führt.
 */
async function erklaeren(d, { zurueck = "eingang", sprache } = {}) {
  await ladeSprachen();
  let s = sprache ?? (meineSprache() === "de" ? "einfach" : meineSprache());
  const wahl = sprachen.filter((x) => x.id !== "de");
  const von = (d.from ?? "").replace(/\s*<[^>]*>\s*$/, "").replace(/^"|"$/g, "");
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button><span class="needs">Erklärt</span></div>
    <h1>Was will dieser Brief?</h1>
    <p class="lead small-lead">${esc([von, d.title && d.title !== von ? d.title : ""].filter(Boolean).join(" · ") || "Ich erkläre ihn dir in Ruhe, in deiner Sprache.")}</p>
    <div class="filters sprachwahl" role="radiogroup" aria-label="Sprache">${wahl.map((x) => `<button role="radio" aria-checked="${x.id === s}" class="filter ${x.id === s ? "on" : ""}" data-sp="${esc(x.id)}" lang="${esc(x.lang)}">${esc(x.name)}</button>`).join("")}</div>
    <section class="card erklaert" id="erk" aria-live="polite"></section>
    <div id="qa" class="qa"></div>
    <form class="row nowrap nachfrage" id="nf"><label class="sr" for="nfq">Nachfragen</label><input id="nfq" name="q" maxlength="500" autocomplete="off">
      ${SpeechRec ? `<button type="button" class="mic" id="nfmic" aria-label="Frage sprechen">${MIKRO}</button>` : ""}<button class="primary" id="nfgo">Fragen</button></form>
    <p class="muted small center">Eine Hilfe zum Verstehen. Verbindlich ist immer der Brief auf Deutsch.</p>`;
  document.getElementById("back").onclick = () => { speechSynthesis?.cancel(); go(zurueck); };
  const erk = document.getElementById("erk"), qa = document.getElementById("qa"), form = document.getElementById("nf");
  const attrs = () => { const x = sprachen.find((y) => y.id === s); return `lang="${esc(x?.lang ?? "de")}" dir="${x?.rtl ? "rtl" : "ltr"}"`; };
  const PLATZHALTER = { einfach: "Frag nach, z. B. Was bedeutet das für mich?", tr: "Bir soru sor …", ar: "اطرح سؤالاً …", uk: "Запитай …", ru: "Задай вопрос …", pl: "Zapytaj …", en: "Ask a question …", ro: "Pune o întrebare …", fa: "سؤال بپرس …" };
  const qaItem = (f) => `<div class="qaitem"><div class="msg user" ${attrs()}>${esc(f.frage)}</div><div class="msg assistant" ${attrs()}><span class="mtext">${esc(f.antwort)}</span><button class="vorlesbtn" data-vorlesen aria-label="Vorlesen">${LAUTSPRECHER}</button></div></div>`;
  const zeigen = (text) => {
    const lang = langVon(s);
    erk.innerHTML = `<div class="erktext" ${attrs()}>${absaetze(text)}</div>
      <div class="row small erkaktion">${"speechSynthesis" in window ? `<button class="srcchip primarychip" id="lesen">${LAUTSPRECHER}Vorlesen</button>` : ""}
        <button class="srcchip" data-doc="${esc(d.id)}"><svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg>Original ansehen</button></div>
      ${"speechSynthesis" in window && !hatStimme(lang) ? `<p class="muted small">Für diese Sprache hat dein Gerät vielleicht keine Stimme. Du kannst sie in den Einstellungen des Geräts unter Bedienungshilfen laden.</p>` : ""}`;
    const l = document.getElementById("lesen");
    if (l) l.onclick = () => { haptic(); vorlesen(text, lang, l); };
    wireCommon();
    if (me?.preferences?.vorlesen) vorlesen(text, lang, l);
  };
  const laden = async () => {
    speechSynthesis?.cancel();
    form.q.placeholder = PLATZHALTER[s] ?? "…";
    form.q.setAttribute("dir", sprachen.find((y) => y.id === s)?.rtl ? "rtl" : "auto");
    erk.innerHTML = `<p class="muted">Ich lese den Brief und erkläre ihn dir …</p><div class="msg assistant typing"><span class="dots"><i></i><i></i><i></i></span></div>`;
    qa.innerHTML = "";
    try {
      const g = await api(`/api/documents/${d.id}/erklaeren?sprache=${encodeURIComponent(s)}`);
      qa.innerHTML = g.fragen.map(qaItem).join("");
      const text = g.text ?? (await api(`/api/documents/${d.id}/erklaeren`, { method: "POST", body: { sprache: s } })).text;
      chime("fertig");
      zeigen(text);
    } catch (err) {
      erk.innerHTML = `<p>${esc(err.message)}</p><button class="srcchip" data-doc="${esc(d.id)}">Original ansehen</button>`;
      wireCommon();
    }
  };
  $app.querySelectorAll("[data-sp]").forEach((b) => b.onclick = () => {
    if (b.dataset.sp === s) return;
    haptic(); s = b.dataset.sp;
    $app.querySelectorAll("[data-sp]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", String(x === b)); });
    // Beim nächsten Mal gleich in dieser Sprache
    if (s !== "einfach" || meineSprache() !== "de") { me.preferences = { ...me.preferences, sprache: s }; api("/api/vorlieben", { method: "PATCH", body: { sprache: s } }).catch(() => {}); }
    laden();
  });
  const fragen = async (frage) => {
    const btn = document.getElementById("nfgo");
    btn.disabled = true;
    qa.insertAdjacentHTML("beforeend", `<div class="qaitem"><div class="msg user" ${attrs()}>${esc(frage)}</div><div class="msg assistant typing" id="qawait"><span class="dots"><i></i><i></i><i></i></span></div></div>`);
    try {
      const r = await api(`/api/documents/${d.id}/erklaeren`, { method: "POST", body: { sprache: s, frage } });
      document.getElementById("qawait").closest(".qaitem").outerHTML = qaItem({ frage, antwort: r.text });
      if (me?.preferences?.vorlesen) vorlesen(r.text, langVon(s), qa.lastElementChild.querySelector("[data-vorlesen]"));
    } catch (err) { document.getElementById("qawait").textContent = err.message; document.getElementById("qawait").removeAttribute("id"); }
    btn.disabled = false;
    form.scrollIntoView({ block: "end", behavior: "smooth" });
  };
  form.onsubmit = (e) => { e.preventDefault(); const q = form.q.value.trim(); if (q) { form.q.value = ""; haptic(); fragen(q); } };
  const mic = document.getElementById("nfmic");
  if (mic) mic.onclick = () => {
    haptic("stark"); speechSynthesis?.cancel();
    mic.classList.add("hoert"); form.q.placeholder = "Ich höre zu …";
    zuhoeren(langVon(s), {
      onText: (t) => { form.q.value = t; },
      onEnde: (t) => { mic.classList.remove("hoert"); form.q.placeholder = PLATZHALTER[s] ?? "…"; if (t) { form.q.value = ""; fragen(t); } },
      onFehler: (m) => { mic.classList.remove("hoert"); form.q.placeholder = m; },
    });
  };
  await laden();
}

/** Brief abfotografieren und gleich erklärt bekommen. */
let pendingErklaeren = null;
function fotografierenUndFragen(zurueck = "gespraech") { pendingErklaeren = zurueck; haptic(); $file.click(); }
$file.addEventListener("cancel", () => { pendingErklaeren = null; });

// Vorlesen-Knopf an Pearls Antworten, überall
$app.addEventListener("click", (e) => {
  const b = e.target.closest("[data-vorlesen]");
  if (!b) return;
  const m = b.closest(".msg");
  vorlesen(m?.querySelector(".mtext")?.textContent ?? "", m?.lang || langVon(meineSprache()), b);
});

/** Große Fotos vor dem Hochladen verkleinern: längste Seite 2400 px, JPEG 85 %. Das reicht für die Texterkennung und spart Platz. */
async function verkleinern(f) {
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 1_500_000 || typeof createImageBitmap !== "function") return f;
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
    const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    if (!blob || blob.size >= f.size) return f;
    return new File([blob], f.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch { return f; }
}

/** Anhang für Pearls Blick: Bilder auf höchstens 1600 px (mehr sieht die KI ohnehin nicht), PDFs unverändert bis 6 MB. */
async function anhangFuerKi(f) {
  const base64 = (blob) => new Promise((ok, nein) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = nein; r.readAsDataURL(blob); });
  if (f.type === "application/pdf") { if (f.size > 6 * 1024 * 1024) throw Object.assign(new Error("Das PDF ist zu groß. Bis 6 MB geht es."), { status: 413 }); return { mime: "application/pdf", daten: await base64(f) }; }
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    if (blob) return { mime: "image/jpeg", daten: await base64(blob) };
  } catch {}
  if (/^image\/(jpeg|png|webp)$/.test(f.type)) return { mime: f.type, daten: await base64(f) };
  throw Object.assign(new Error("Dieses Bild kann ich nicht öffnen. JPEG, PNG oder ein Foto gehen."), { status: 415 });
}

$file.onchange = async () => {
  const f0 = $file.files?.[0];
  const erkl = pendingErklaeren; pendingErklaeren = null;
  if (!f0) return;
  const f = await verkleinern(f0);
  const form = new FormData();
  form.append("file", f, f.name);
  try { const r = await api("/api/documents", { method: "POST", form }); if (erkl) erklaeren({ id: r.id }, { zurueck: erkl }); else go("eingang"); }
  catch (e) { alert(e.message); }
  $file.value = "";
};

// ---------- Mehr ----------
/** Sprache und Lesen: ganz oben in den Einstellungen, weil es für manche alles entscheidet. */
function zugangKarte() {
  const p = me?.preferences ?? {};
  const box = (id, an, titel, text) => `<label class="zrow"><input type="checkbox" id="${id}" ${an ? "checked" : ""}><span><b>${titel}</b><span class="muted small">${text}</span></span></label>`;
  return `<div class="card zugangcard" id="zugang"><h3>Sprache und Lesen</h3>
    <label class="zrow zsprache"><span><b>Pearl spricht mit dir auf</b><span class="muted small">Gespräch, Vorlesen und Briefe erklären</span></span>
      <select id="zsprache" aria-label="Sprache">${sprachen.map((x) => `<option value="${esc(x.id)}" lang="${esc(x.lang)}" ${x.id === (p.sprache ?? "de") ? "selected" : ""}>${esc(x.name)}${x.id !== "de" && x.id !== "einfach" ? ` (${esc(x.deutsch)})` : ""}</option>`).join("")}</select></label>
    ${box("zgross", p.grossText, "Großer Text", "Alles etwas größer und leichter zu lesen.")}
    ${"speechSynthesis" in window ? box("zvorlesen", p.vorlesen, "Antworten vorlesen", "Pearl liest ihre Antworten und Erklärungen von selbst vor.") : ""}
    ${box("zruhig", p.ruhig, "Weniger Bewegung", "Keine Animationen, der Hintergrund steht still.")}
    ${box("zhinweise", p.hinweise !== false, "Gut zu wissen", "Ab und zu ein kleiner Satz aus der Forschung, der gut tut. Höchstens einer am Tag.")}
    <p class="muted small">Im Eingang erklärt dir Pearl jeden Brief mit „Erklären“, auf Wunsch in deiner Sprache. Verbindlich ist immer das deutsche Original.</p>
    ${an("begleiten") ? `<button class="srcchip" id="zbegleiten">${HERZ}Jemand soll dir helfen? Begleiten einrichten</button>` : ""}</div>`;
}
function wireZugang() {
  const setze = async (patch) => {
    me.preferences = { ...me.preferences, ...patch };
    zugang(); haptic();
    try { await api("/api/vorlieben", { method: "PATCH", body: patch }); } catch (err) { alert(err.message); }
  };
  const sel = document.getElementById("zsprache");
  if (sel) sel.onchange = () => setze({ sprache: sel.value });
  document.getElementById("zgross")?.addEventListener("change", (e) => setze({ grossText: e.target.checked }));
  document.getElementById("zvorlesen")?.addEventListener("change", (e) => { setze({ vorlesen: e.target.checked }); if (e.target.checked && ["de", "einfach"].includes(sel?.value ?? "de")) vorlesen("Ab jetzt lese ich dir vor.", "de-DE"); });
  document.getElementById("zruhig")?.addEventListener("change", (e) => setze({ ruhig: e.target.checked }));
  document.getElementById("zhinweise")?.addEventListener("change", (e) => setze({ hinweise: e.target.checked }));
  // Aussehen: sofort umschalten, dann fürs Konto merken (gilt so auch auf anderen Geräten)
  document.querySelectorAll("#lookcard input[name=look]").forEach((r) => r.addEventListener("change", () => {
    const id = setzeLook(r.value);
    document.querySelectorAll("#lookcard .lookwahl").forEach((l) => l.classList.toggle("on", l.dataset.lookid === id));
    setze({ look: id });
  }));
  document.querySelectorAll("#lookcard input[name=netzdim]").forEach((r) => r.addEventListener("change", () => {
    const w = setzeNetz(r.value);
    document.querySelectorAll("#lookcard .netzwahl label").forEach((l) => l.classList.toggle("on", l.querySelector("input").value === w));
    setze({ netz: w });
  }));
  document.getElementById("zbegleiten")?.addEventListener("click", () => document.getElementById("begleitcard")?.scrollIntoView({ behavior: "smooth", block: "start" }));
}
/** Was gebaut ist, aber erst später sichtbar wird: ruhig gelistet, ohne Werbung. */
function baldKarte() {
  const liste = me?.bald ?? [];
  if (!liste.length && !me?.isAdmin) return "";
  return `<div class="card baldcard" id="bald"><h3>Bald in Pearl</h3>
    <p class="muted">Wir halten Pearl zum Start bewusst schlank. Das hier kommt als Nächstes:</p>
    <div class="list">${liste.map((b) => `<div class="item"><div class="grow"><b>${esc(b.name)}</b><div class="muted small">${esc(b.text)}</div></div></div>`).join("")}</div>
    ${me.isAdmin ? `<label class="row small vorschaurow"><input type="checkbox" id="vorschau" ${me.preferences?.vorschau ? "checked" : ""}> Vorschau: fertige Bald-Funktionen für mich einschalten</label>` : ""}</div>`;
}
/** Was im Kalender-Abo steht, mit Herkunft. Einzelne Einträge lassen sich herausnehmen, die Aufgabe bleibt. */
async function kalenderListe(host, daten = null, alle = false) {
  if (!host) return;
  const cal = daten ?? await api("/api/calendar").catch(() => null);
  const liste = cal?.eintraege ?? [];
  const drin = liste.filter((e) => e.imKalender).length;
  const ART = { frist: "Frist", zahlung: "Zahlung", kuendigung: "Kündigung", termin: "Termin", antwort: "Antwort", sonstiges: "Aufgabe" };
  const tag = (d) => new Date(d).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" });
  const zeile = (e) => `<div class="item kal-eintrag ${e.imKalender ? "" : "raus"}"><div class="grow">
        <div class="muted small">${[tag(e.dueAt), ART[e.kind] ?? "Aufgabe", e.amountCents ? euro(e.amountCents / 100) : null].filter(Boolean).map((t) => esc(t).replace(/ /g, "&nbsp;")).join(" · ")}</div>
        <div class="kal-titel">${esc(e.title)}</div>
        <div class="muted small">${e.imKalender ? "" : "Nicht im Kalender. "}${e.quelle ? `Aus einer ${esc(e.quelle)}${e.von ? ` von ${esc(e.von)}` : ""}` : "Von dir angelegt"}</div></div>
      <button class="small ghost" data-kal="${esc(e.id)}" data-an="${e.imKalender ? "0" : "1"}">${e.imKalender ? "Rausnehmen" : "Wieder rein"}</button></div>`;
  const zeigen = alle ? liste : liste.slice(0, 6);
  host.innerHTML = !liste.length
    ? `<p class="muted small">Gerade steht nichts Kommendes darin. Sobald Pearl eine Frist findet, erscheint sie hier und in deinem Kalender.</p>`
    : `<div class="label kal-kopf">${drin === 1 ? "Ein Eintrag steht" : `${drin} Einträge stehen`} ab heute in deinem Kalender</div>
      <div class="list">${zeigen.map(zeile).join("")}</div>
      ${liste.length > zeigen.length ? `<button class="small ghost" id="kalalle">Alle ${liste.length} zeigen</button>` : ""}
      <p class="muted small">Rausnehmen ändert nur den Kalender. Die Aufgabe bleibt in Pearl, bis du sie erledigst.</p>`;
  host.querySelector("#kalalle")?.addEventListener("click", () => kalenderListe(host, cal, true));
  host.querySelectorAll("[data-kal]").forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try {
      const an = b.dataset.an === "1";
      await api(`/api/calendar/eintrag/${b.dataset.kal}`, { method: "PATCH", body: { imKalender: an } });
      haptic();
      const e = liste.find((x) => x.id === b.dataset.kal); if (e) e.imKalender = an;
      kalenderListe(host, cal, alle);
    } catch (err) { alert(err.message); b.disabled = false; }
  });
}
async function mehr() {
  me = await api("/api/me"); setzeBereichArten(me.bereichArten);
  const accounts = await api("/api/mail-accounts");
  // Betreiber-Funktionen gehen nur mit Zwei-Faktor (der Server prüft das auch)
  const backup = me.isAdmin && me.totpEnabled ? await api("/api/backup").catch(() => null) : null;
  const platzStand = me.isAdmin && me.totpEnabled ? await api("/api/admin/platz").catch(() => null) : null;
  const cal = await api("/api/calendar");
  const push = await api("/api/push");
  const nutzung = await api("/api/ki-nutzung").catch(() => null);
  const einr = await api("/api/einrichtung").catch(() => null);
  const neu = await api("/api/neuigkeiten").catch(() => null);
  const richtung = await api("/api/richtung").catch(() => null);
  const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const sub = canPush ? await Promise.race([
    navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()),
    new Promise((ok) => setTimeout(() => ok(null), 3000)),
  ]).catch(() => null) : null;
  await ladeSprachen();
  const accRow = (a) => `<div class="item"><div><div>${esc(a.email)}</div><div class="muted">${a.lastError ? `Problem beim Abrufen: ${esc(a.lastError)}` : a.lastSyncAt ? `Zuletzt abgeholt ${esc(new Date(a.lastSyncAt).toLocaleString("de-DE"))}` : "Wird gleich zum ersten Mal abgeholt"}</div></div><div class="row"><button data-sync="${esc(a.id)}">Jetzt abholen</button><button data-unlink="${esc(a.id)}">Trennen</button></div></div>`;
  $app.innerHTML = `${top("Einstellungen")}<div class="einstellungen">
    <div class="card profil"><span class="pinitial" aria-hidden="true">${esc((me.displayName || me.email || "?").trim().charAt(0).toUpperCase())}</span><div><b>${esc(me.displayName ?? me.email)}</b><div class="muted">${esc(me.email)}</div></div></div>
    <div id="pkzeile"></div>
    ${neu ? `<button class="card neu-zeile" data-go="neu"><span class="grow"><b>Neu bei Pearl</b><span class="muted">${esc(neu.eintraege[0].titel)}</span></span>${neu.ungelesen ? `<span class="neu-zahl">${neu.ungelesen} neu</span>` : ""}<svg class="weiter" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>` : ""}
    ${zugangKarte()}
    <h2 class="plain">Aussehen</h2>
    ${lookAuswahl(esc)}
    <h2 class="plain">Pearl</h2>
    ${richtungZeile(esc, richtung?.richtung)}
    <button class="card neu-zeile" data-go="aufraeumen"><span class="grow"><b>Großes Aufräumen</b><span class="muted">Einmal alles ansehen: was sich im Leben und in Pearl aufräumen lässt</span></span><svg class="weiter" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
    <button class="card neu-zeile" data-go="tagebuch"><span class="grow"><b>Gibt's was Neues?</b><span class="muted">Deine tägliche Frage und dein Tagebuch</span></span><svg class="weiter" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
    <div id="freiheit"></div>
    <div id="sprechweise"></div>
    <div id="gedaechtnis"></div><div id="absenderregeln"></div>
    ${an("begleiten") ? `<div class="card begleiten" id="begleitcard"><h3>Begleiten</h3><p class="muted">Lade …</p></div>` : ""}
    ${einr ? einrichtKarte(einr) : ""}
    ${nutzung && nutzung.ki === "claude" ? `<div class="card"><h3>KI heute</h3><p class="muted">${nutzung.sparmodus ? "Diesen Monat war viel los. Bis zum Monatsende gelten etwas kleinere Tagesgrenzen, ab dem 1. wieder die normalen." : "Jeder Bereich hat eine Tagesgrenze. Um Mitternacht geht es wieder bei null los."}</p>
      <div class="list">${[["gespraech", "Gespräch"], ["lesen", "Post lesen"], ["entwurf", "Antworten entwerfen"], ["kennenlernen", "Kennenlernen"]].map(([k, l]) => `<div class="item"><div>${l}</div><div class="muted">${nutzung.heute[k].used} von ${nutzung.heute[k].limit}</div></div>`).join("")}</div></div>` : ""}
    <div class="card"><h3>Rückmeldung</h3><p class="muted">Etwas hat geholfen, gestört oder fehlt dir? Schreib es Niklas direkt.</p><button id="rueckmeldung">Schreiben</button></div>
    ${me.isAdmin ? `<div class="card"><h3>Beta</h3><p class="muted">Persönliche Codes anlegen, sperren und die Zahlen der Woche ansehen.</p><button id="betaadmin">Öffnen</button></div>` : ""}
    ${me.isAdmin ? `<div class="card"><h3>KI-Kosten</h3><p class="muted">Budget für heute und diesen Monat, Tokens und wer wie viel nutzt.</p><button id="kikosten">Öffnen</button></div>` : ""}
    ${me.isAdmin ? `<div class="card"><h3>Creator</h3><p class="muted">Creator-Codes anlegen, Provisionen sehen und als ausgezahlt markieren.</p><button id="partneradmin">Öffnen</button></div>` : ""}
    ${platzStand ? `<div class="card${platzStand.warnung ? " warn" : ""}"><h3>Speicher</h3><p class="muted">${platzStand.prozent} % belegt, noch ${platzStand.freiGb} von ${platzStand.gesamtGb} GB frei.${platzStand.warnung ? " Zeit, die Platte zu vergrößern oder Briefe auszulagern." : " Ab 70 % bekommst du eine Mitteilung."}</p></div>` : ""}
    ${me.isAdmin ? `<div class="card"><h3>KI in Frankfurt</h3><p class="muted" id="kistate">${nutzung?.ki === "platzhalter" ? "Noch kein AWS-Zugang für Bedrock eingetragen. Pearl läuft ohne KI." : "Claude über Amazon Bedrock, EU-Region. Prüf kurz, ob die KI antwortet."}</p><button id="kicheck">Jetzt prüfen</button></div>` : ""}
    <h2 class="plain">Verbindungen</h2>
    ${!frei("postfach") ? `<div class="card"><h3>Postfach</h3>${accounts.length ? `<p class="muted">${accounts.map((a) => esc(a.email)).join(", ")}: Der Abruf ruht, solange dein Tarif kein Postfach enthält. Die Verbindung bleibt.</p><div class="row small">${accounts.map((a) => `<button data-unlink="${esc(a.id)}">${esc(a.email)} trennen</button>`).join("")}</div>` : ""}${sperrKarte("postfach", "Pearl liest dein iCloud-Postfach mit, findet Rechnungen und Fristen und sortiert Werbung aus.")}</div>` : `<div class="card"><h3>Postfach</h3>
      ${accounts.length ? `<div class="list">${accounts.map(accRow).join("")}</div>` : `<p class="muted">Verbinde dein iCloud-Postfach. Pearl liest nur mit, markiert nichts als gelesen und verschickt nichts ohne dein Ja. Beim ersten Mal hole ich die Mails der letzten 30 Tage.</p>`}
      <details ${accounts.length ? "" : "open"}><summary class="muted">${accounts.length ? "Weiteres Postfach verbinden" : "So geht's"}</summary>
        <ol class="muted"><li>Öffne <a href="https://account.apple.com" target="_blank" rel="noopener">account.apple.com</a> und melde dich an.</li><li>Unter „Anmeldung und Sicherheit“ auf „App-spezifische Passwörter“ tippen und eins für „Pearl“ erstellen.</li><li>Das Passwort hier eintragen.</li></ol>
        <form id="mailform" style="display:grid;gap:10px"><input name="email" type="email" placeholder="deine@icloud.com" required><input name="appPassword" placeholder="App-Passwort (xxxx-xxxx-xxxx-xxxx)" autocomplete="off" required><button class="primary">Verbinden</button><div class="err" id="mailerr"></div></form>
      </details>
    </div>`}
    <div class="card"><h3>Mitteilungen</h3>
      ${!canPush
        ? `<p class="muted">Auf dem iPhone geht das, wenn Pearl auf dem Home-Bildschirm liegt: In Safari auf „Teilen“ tippen, dann „Zum Home-Bildschirm“. Pearl von dort öffnen und hier einschalten.</p>`
        : sub
          ? `<p class="muted">Eingeschaltet auf diesem Gerät. Ich melde mich morgens ab 8 Uhr, aber nur, wenn etwas ansteht.</p>
             <label class="row"><input type="checkbox" id="pmorning" ${push.morning ? "checked" : ""}> Morgen-Mitteilung</label>
             <div class="row" style="margin-top:10px"><button id="ptest">Test senden</button><button id="poff">Ausschalten</button></div>`
          : `<p class="muted">Ich sage dir Bescheid, wenn eine Frist näher rückt oder wichtige Post kommt. An ruhigen Tagen bleibt es still.</p><button class="primary" id="pon">Einschalten</button>`}
      <div class="err" id="perr"></div></div>
    <div class="card"><h3>Kalender</h3>
      <p class="muted">${cal.active ? "Deine Fristen und Termine erscheinen in deinem Kalender und aktualisieren sich von selbst." : "Zeig deine Fristen und Termine in Apple oder Google Kalender, mit Erinnerung am Vortag. Erledigtes verschwindet von selbst."}</p>
      ${cal.active ? `<div id="calliste"></div>` : ""}
      <div class="row">${cal.active ? `<button id="calnew">Neuer Link</button><button id="caloff">Beenden</button>` : `<button class="primary" id="calnew">Kalender verbinden</button>`}</div>
      <div id="calbox"></div></div>
    ${backup ? backupCard(backup) : ""}
    ${me.isAdmin && !me.totpEnabled ? `<div class="card"><h3>Backup und Betreiber-Ansichten</h3><p class="muted">Gehen nur mit Zwei-Faktor-Anmeldung, weil sie an die Daten aller Personen heranreichen. Richte sie unten unter Sicherheit und Daten ein.</p></div>` : ""}
    <div class="card"><h3>Töne</h3><label class="row"><input type="checkbox" id="toene" ${me.preferences?.toene !== false ? "checked" : ""}> Sanfte Töne beim Erledigen</label></div>
    <div class="card"><button id="relife">Lebenslage anpassen</button></div>
    <div class="card"><button data-go="protokoll">Aktivität ansehen</button></div>
    <h2 class="plain">Sicherheit und Daten</h2>
    <div class="card"><h3>Zwei-Faktor-Anmeldung</h3>${me.totpEnabled ? `<p class="muted">Ist eingeschaltet.</p>` : `<p class="muted">Schützt dein Konto mit einem Code aus einer Authenticator-App.</p><button class="primary" id="totp">Einrichten</button><div id="totpbox"></div>`}</div>
    <div class="card" id="ewcard"><h3>Gesundheitsdaten</h3><p class="muted">Lade …</p></div>
    ${planKarte()}
    ${baldKarte()}
    <div class="card meinedaten"><h3>Meine Daten</h3>
      <p class="muted">Alles gehört dir. Du kannst es jederzeit mitnehmen, mit Pearl neu anfangen oder endgültig löschen.</p>
      <div class="row small"><button data-daten="export">Alles herunterladen</button><button class="danger" data-daten="reset">Pearl zurücksetzen</button><button class="danger" data-daten="loeschen">Konto löschen</button></div>
      <form id="datenform" hidden class="datenform">
        <p id="datenhint"></p>
        <input type="password" name="password" autocomplete="current-password" placeholder="Dein Passwort" required>
        ${me.totpEnabled ? `<input name="totp" inputmode="numeric" autocomplete="one-time-code" placeholder="Code aus der Authenticator-App">` : ""}
        <input name="bestaetigung" placeholder="Zur Bestätigung LÖSCHEN tippen" autocomplete="off" autocapitalize="characters" hidden>
        <button class="primary" id="datengo"></button><div class="err" id="datenerr"></div></form></div>
    <button id="logout" class="abmelden">Abmelden</button></div>`;
  wireCommon();
  wireDaten();
  wireZugang();
  if (an("begleiten")) wireBegleiten();
  wireCreator();
  const kBtn = document.getElementById("kuendigen");
  if (kBtn) kBtn.onclick = () => { document.getElementById("kuendigbox").hidden = false; kBtn.hidden = true; };
  const kGo = document.getElementById("kuendigengo");
  if (kGo) kGo.onclick = async () => {
    kGo.disabled = true;
    try {
      const r = await api("/api/abo/kuendigen", { method: "POST" }); haptic();
      const ok = document.getElementById("kuendigok");
      ok.textContent = `Deine Kündigung ist am ${new Date(r.eingang).toLocaleString("de-DE", { dateStyle: "long", timeStyle: "short" })} eingegangen. Dein Tarif läuft ${r.bis ? `bis ${fmtDate(r.bis)}` : "bis zum Ende der bezahlten Zeit"}, danach Free. ${r.mail ? `Die Bestätigung geht auch per Mail an ${r.email}.` : "Bitte speichere diese Bestätigung, zum Beispiel als Bildschirmfoto."}`;
      ok.hidden = false; document.getElementById("kuendigbox").hidden = true;
      me = await api("/api/me"); setzeBereichArten(me.bereichArten);
    } catch (err) { kGo.disabled = false; document.getElementById("abomsg").textContent = err.message; }
  };
  const portalBtn = document.getElementById("aboportal");
  if (portalBtn) portalBtn.onclick = async () => {
    portalBtn.disabled = true;
    try { location.href = (await api("/api/abo/portal", { method: "POST" })).url; }
    catch (err) { portalBtn.disabled = false; document.getElementById("abomsg").textContent = err.message; }
  };
  const studiBtn = document.getElementById("studivormerken");
  if (studiBtn) studiBtn.onclick = async () => {
    studiBtn.disabled = true;
    try { await api("/api/studi/vormerken", { method: studiBtn.dataset.an ? "DELETE" : "POST" }); haptic(); me = await api("/api/me"); mehr(); }
    catch (err) { studiBtn.disabled = false; document.getElementById("abomsg").textContent = err.message; }
  };
  const freiForm = document.getElementById("freiform");
  if (freiForm) {
    const freiMsg = document.getElementById("freimsg");
    const zeigeKontingent = (k) => { freiMsg.textContent = `Freie Plätze: ${k.vergeben} von ${k.gesamt} vergeben, ${k.frei} frei (${k.zahlende} zahlende${k.start ? `, Start ${k.start}` : ""}).`; };
    api("/api/admin/freie-plaetze").then((r) => { zeigeKontingent(r.kontingent); if (r.studiVorgemerkt) freiMsg.textContent += ` Studienrabatt vorgemerkt: ${r.studiVorgemerkt}.`; }).catch(() => {});
    freiForm.addEventListener("submit", async (e) => {
      e.preventDefault(); const f = new FormData(freiForm);
      try { const r = await api("/api/admin/freier-platz", { method: "PUT", body: { email: f.get("email"), partner: f.get("partner") } }); haptic(); zeigeKontingent(r.kontingent); freiMsg.textContent = "Vergeben. " + freiMsg.textContent; }
      catch (err) { freiMsg.textContent = err.message; }
    });
    document.getElementById("freiweg").onclick = async () => {
      const email = new FormData(freiForm).get("email");
      if (!email) { freiMsg.textContent = "Bitte erst die E-Mail eintragen."; return; }
      try { const r = await api("/api/admin/freier-platz", { method: "DELETE", body: { email } }); haptic(); zeigeKontingent(r.kontingent); freiMsg.textContent = "Beendet. " + freiMsg.textContent; }
      catch (err) { freiMsg.textContent = err.message; }
    };
  }
  document.getElementById("planform")?.addEventListener("submit", async (e) => {
    e.preventDefault(); const f = new FormData(e.target); const msg = document.getElementById("planmsg");
    try { await api("/api/admin/plan", { method: "PATCH", body: { email: f.get("email"), plan: f.get("plan") } }); haptic(); msg.textContent = "Gesetzt."; if (String(f.get("email")).toLowerCase() === me.email.toLowerCase()) mehr(); }
    catch (err) { msg.textContent = err.message; }
  });
  document.getElementById("vorschau")?.addEventListener("change", async (e) => {
    try { await api("/api/vorlieben", { method: "PATCH", body: { vorschau: e.target.checked } }); haptic(); me = await api("/api/me"); setzeBereichArten(me.bereichArten); mehr(); } catch (err) { e.target.checked = !e.target.checked; }
  });
  wireEinwilligung().catch(() => {});
  freiheitKarte(document.getElementById("freiheit"));
  pearlZeile(pctx(), document.getElementById("pkzeile"));
  gedaechtnisKarte(document.getElementById("gedaechtnis")).catch(() => {});
  absenderRegelnKarte(sctx(), document.getElementById("absenderregeln")).catch(() => {});
  sprechweiseKarte(document.getElementById("sprechweise")).catch(() => {});
  $app.querySelector('[data-go="protokoll"]').onclick = protokoll;
  const mf = document.getElementById("mailform");
  if (mf) mf.onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button"); btn.disabled = true; btn.textContent = "Verbinde …";
    try { await api("/api/mail-accounts", { method: "POST", body: Object.fromEntries(new FormData(e.target)) }); mehr(); }
    catch (err) { document.getElementById("mailerr").textContent = err.message; btn.disabled = false; btn.textContent = "Verbinden"; }
  };
  $app.querySelectorAll("[data-sync]").forEach((el) => el.onclick = async () => {
    el.disabled = true; el.textContent = "Hole ab …";
    try { const r = await api(`/api/mail-accounts/${el.dataset.sync}/sync`, { method: "POST" }); el.textContent = r.neu ? `${r.neu} neu` : "Nichts Neues"; }
    catch (err) { el.textContent = "Fehler"; alert(err.message); }
  });
  $app.querySelectorAll("[data-unlink]").forEach((el) => el.onclick = async () => {
    if (!confirm("Postfach wirklich trennen? Bereits abgeholte Mails bleiben im Eingang.")) return;
    await api(`/api/mail-accounts/${el.dataset.unlink}`, { method: "DELETE" }); mehr();
  });
  wireBackup();
  wirePush(push, sub);
  document.getElementById("einrichtung")?.addEventListener("click", () => { haptic(); go("einrichtung"); });
  document.getElementById("relife").onclick = onboarding;
  document.getElementById("toene").onchange = async (e) => { sound.on = e.target.checked; await api("/api/vorlieben", { method: "PATCH", body: { toene: sound.on } }); if (sound.on) chime("erledigt"); };
  const cn = document.getElementById("calnew");
  cn.onclick = async () => {
    if (cal.active && !confirm("Neuer Link? Der alte Kalender-Abo-Link funktioniert dann nicht mehr.")) return;
    const r = await api("/api/calendar/token", { method: "POST" });
    document.getElementById("calbox").innerHTML = `
      <p><a class="button primary" href="${esc(r.webcal)}">In Apple Kalender abonnieren</a></p>
      <p class="muted">Für Google Kalender: „Andere Kalender“, „Per URL“ und diesen Link einfügen. Halte ihn geheim, wer ihn hat, sieht deine Fristen.</p>
      <p><code class="secret">${esc(r.url)}</code></p>`;
  };
  const co = document.getElementById("caloff");
  if (cal.active) kalenderListe(document.getElementById("calliste"), cal);
  if (co) co.onclick = async () => { if (confirm("Kalender-Abo beenden?")) { await api("/api/calendar/token", { method: "DELETE" }); mehr(); } };
  document.getElementById("logout").onclick = async () => { await api("/api/auth/logout", { method: "POST" }); showAuth(); };
  const ba = document.getElementById("betaadmin"); if (ba) ba.onclick = () => go("beta");
  const rm = document.getElementById("rueckmeldung"); if (rm) rm.onclick = () => { sessionStorage.setItem("rmzurueck", "mehr"); go("rueckmeldung"); };
  const pa = document.getElementById("partneradmin"); if (pa) pa.onclick = () => go("creator");
  const kk = document.getElementById("kikosten"); if (kk) kk.onclick = () => go("kikosten");
  const kc = document.getElementById("kicheck");
  if (kc) kc.onclick = async () => {
    kc.disabled = true; kc.textContent = "Ich klopfe an …";
    const st = document.getElementById("kistate");
    try {
      const r = await api("/api/ki-check", { method: "POST" });
      st.textContent = r.ok ? `Alles gut: ${r.detail} (${r.model ?? "Claude"}, ${r.ms} ms)` : r.detail;
      if (r.ok) { chime("fertig"); haptic(); }
    } catch (err) { st.textContent = err.message; }
    kc.disabled = false; kc.textContent = "Nochmal prüfen";
  };
  const t = document.getElementById("totp");
  if (t) t.onclick = async () => {
    const s = await api("/api/auth/totp/setup", { method: "POST" });
    document.getElementById("totpbox").innerHTML = `<p class="muted">Füge in deiner Authenticator-App diesen Schlüssel hinzu:</p><p><code>${esc(s.secret)}</code></p>
      <p><a href="${esc(s.otpauth)}">In Authenticator-App öffnen</a></p><form id="tf" class="row"><input name="code" inputmode="numeric" placeholder="6-stelliger Code"><button class="primary">Bestätigen</button></form><div class="err" id="terr"></div>`;
    document.getElementById("tf").onsubmit = async (e) => {
      e.preventDefault();
      try { await api("/api/auth/totp/enable", { method: "POST", body: { code: e.target.code.value } }); mehr(); }
      catch (err) { document.getElementById("terr").textContent = err.message; }
    };
  };
}

// ---------- Einrichtung: alles verbinden, Schritt für Schritt, zugeschnitten auf den Tarif ----------
const SCHRITT = {
  push: { titel: "Mitteilungen", kurz: "Mitteilungen", warum: "Ich sage dir Bescheid, wenn eine Frist näher rückt oder wichtige Post kommt. An ruhigen Tagen bleibt es still." },
  kalender: { titel: "Kalender", kurz: "Kalender", warum: "Deine Fristen und Termine erscheinen in Apple oder Google Kalender, mit Erinnerung am Vortag. Erledigtes verschwindet von selbst." },
  postfach: { titel: "Postfach", kurz: "Postfach", warum: "Ich lese dein iCloud-Postfach mit, finde Rechnungen und Fristen und sortiere Werbung aus. Ich markiere nichts als gelesen und verschicke nichts ohne dein Ja." },
  bank: { titel: "Bank", kurz: "Bank", warum: "Ich finde Abos und Fixkosten und schaue nach doppelten Abbuchungen und Preiserhöhungen. Ich lese nur, überweisen kann ich nichts." },
};
/** Was der nächste Tarif dazubringt, als leiser Satz am Ende (Rang 0 = Free). */
const MEHR_AB = ["Mit Pearl liest sie auch dein Postfach mit und denkt mit dir mit."];
const listeUnd = (xs) => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} und ${xs.at(-1)}`;

/** Karte unter „Mehr“: wie weit die Einrichtung ist. */
function einrichtKarte(e) {
  const da = e.schritte.filter((x) => x.verfuegbar);
  const fertig = da.filter((x) => x.erledigt).length;
  return `<div class="card einrichtkarte"><h3>Einrichtung</h3>
    <div class="einrichtpunkte" aria-hidden="true">${da.map((x) => `<i class="${x.erledigt ? "on" : ""}"></i>`).join("")}</div>
    <p class="muted">${e.offen.length ? `${fertig} von ${da.length} verbunden. Noch offen: ${esc(listeUnd(e.offen.map((id) => SCHRITT[id].kurz)))}.` : "Alles verbunden, was dein Tarif hergibt."}</p>
    <button class="${e.offen.length ? "primary" : ""}" id="einrichtung">${e.offen.length ? "Weiter einrichten" : "Einrichtung ansehen"}</button></div>`;
}

/** Jetzt: neu freigeschaltete oder offene Verbindungen, dezent und mit „Später“. */
async function einrichtungJetzt() {
  const host = document.getElementById("einrichtjetzt");
  if (!host) return;
  const e = await api("/api/einrichtung").catch(() => null);
  if (!e || !document.body.contains(host)) return;
  const kannte = Array.isArray(me?.preferences?.einrichtungGesehen);
  const leise = e.leiseBis && new Date(e.leiseBis) > new Date();
  let titel = null;
  if (e.neu.length && kannte) titel = `Neu für dich: ${listeUnd(e.neu.map((id) => SCHRITT[id].kurz))} verbinden`;
  else if (e.neu.length) titel = `Richte Pearl fertig ein: ${listeUnd(e.neu.map((id) => SCHRITT[id].kurz))}`;
  else if (e.offen.length && !leise) titel = `Noch offen: ${listeUnd(e.offen.map((id) => SCHRITT[id].kurz))}`;
  if (!titel) { host.innerHTML = ""; return; }
  host.innerHTML = `<div class="card haette einrichtjetzt" role="button" tabindex="0"><span class="orb mini" aria-hidden="true"></span><span class="grow"><b>${esc(titel)}</b><span class="muted small">Ein paar Handgriffe, dann arbeite ich im Hintergrund für dich.</span></span>
    <button class="quiet small" data-einrspaeter>Später</button></div>`;
  const karte = host.firstElementChild;
  karte.onclick = (ev) => { if (ev.target.closest("[data-einrspaeter]")) return; haptic(); go("einrichtung"); };
  host.querySelector("[data-einrspaeter]").onclick = async () => {
    haptic(); host.innerHTML = "";
    const gesehen = [...new Set([...(me.preferences?.einrichtungGesehen ?? []), ...e.offen])];
    await api("/api/vorlieben", { method: "PATCH", body: { einrichtungGesehen: gesehen, einrichtungLeiseBis: new Date(Date.now() + 7 * 86400000).toISOString() } }).catch(() => {});
    me.preferences = { ...me.preferences, einrichtungGesehen: gesehen };
  };
}

/** Die Einrichtung selbst: ein Schritt pro Bildschirm, jeder mit „Später“. Am Ende kurz, was ein höherer Tarif dazubringt. */
async function einrichtung(i = null) {
  $tabs.hidden = true;
  const e = await api("/api/einrichtung");
  const schritte = e.schritte;
  // Alles, was hier angeboten wird, gilt als gesehen (für „Neu für dich“ nach einem Tarifwechsel)
  const gesehen = [...new Set([...(me.preferences?.einrichtungGesehen ?? []), ...schritte.map((x) => x.id)])];
  if (gesehen.length !== (me.preferences?.einrichtungGesehen ?? []).length) {
    api("/api/vorlieben", { method: "PATCH", body: { einrichtungGesehen: gesehen } }).catch(() => {});
    me.preferences = { ...me.preferences, einrichtungGesehen: gesehen };
  }
  if (i === null) { i = schritte.findIndex((x) => x.verfuegbar && !x.erledigt); if (i < 0) i = schritte.length; }
  const weiter = () => { haptic(); einrichtung(i + 1); };
  const kopf = `<div class="top"><button class="back" id="einrzurueck" aria-label="Zurück">‹ ${i > 0 ? "Zurück" : "Einstellungen"}</button><b>Einrichtung</b><span></span></div>
    <div class="einrichtpunkte gross" aria-label="Schritt ${Math.min(i + 1, schritte.length)} von ${schritte.length}">${schritte.map((x, k) => `<i class="${x.erledigt ? "on" : ""} ${k === i ? "jetzt" : ""}"></i>`).join("")}</div>`;

  // Ende: Überblick und ein leiser Satz zum Tarif
  if (i >= schritte.length) {
    const rang = me?.freigabe?.rang ?? 0;
    const tarif = me?.isAdmin ? "" : e.testphase
      ? "Gerade ist alles offen, weil du Pearl testest. Mitteilungen und Kalender bleiben danach auch in Free, das Postfach gibt es mit Pearl."
      : MEHR_AB[rang] ?? "";
    $app.innerHTML = `${kopf}<div class="intro-orb">${orb()}</div>
      <h1>${e.offen.length ? "Fürs Erste fertig." : "Alles verbunden."}</h1>
      <div class="card list einrichtliste">${schritte.map((x) => `<button class="item" data-schritt="${schritte.indexOf(x)}"><span class="grow"><b>${esc(SCHRITT[x.id].titel)}</b></span>
        <span class="zpill ${x.erledigt ? "done" : "wait"}">${x.erledigt ? "Verbunden" : x.verfuegbar ? "Später" : "Kommt bald"}</span></button>`).join("")}</div>
      ${e.offen.length ? `<p class="muted">Was offen ist, findest du jederzeit in den Einstellungen bei „Einrichtung“.</p>` : ""}
      ${tarif ? `<p class="small einrichttarif">${esc(tarif)} <button type="button" class="link" data-go="plan">Tarife ansehen</button></p>` : ""}
      <div class="actions"><button class="primary" id="einrfertig">Los geht's</button></div>`;
    $app.querySelectorAll("[data-schritt]").forEach((b) => b.onclick = () => einrichtung(Number(b.dataset.schritt)));
    $app.querySelectorAll("[data-go]").forEach((el) => el.onclick = () => go(el.dataset.go));
    document.getElementById("einrfertig").onclick = () => { haptic(); go("jetzt"); };
    document.getElementById("einrzurueck").onclick = () => einrichtung(i - 1);
    return;
  }

  const x = schritte[i], t = SCHRITT[x.id];
  let inhalt = "";
  if (!x.verfuegbar) inhalt = `<p class="muted">Das Verbinden kommt bald. Du musst dafür nichts tun, ich sage dir Bescheid.</p>
      ${x.id === "bank" && frei("radar") ? `<p class="muted">Bis dahin kannst du einen Kontoauszug als CSV einlesen. Ich finde darin Abos und Fixkosten, gespeichert wird der Auszug nicht.</p><button id="einrkonto">Kontoauszug einlesen</button>` : ""}`;
  else if (x.erledigt) inhalt = `<p class="einrok">${PENCHECK}<span>Ist verbunden.</span></p>`;
  else if (x.id === "push") inhalt = kannPush()
    ? `<button class="primary" id="einraktion">Mitteilungen einschalten</button>`
    : `<p class="muted">Auf dem iPhone und iPad gehen Mitteilungen nur, wenn Pearl auf dem Home-Bildschirm liegt:</p>
       <ol class="muted"><li>In Safari unten auf „Teilen“ tippen.</li><li>„Zum Home-Bildschirm“ wählen.</li><li>Pearl von dort öffnen und hier weitermachen.</li></ol>`;
  else if (x.id === "kalender") inhalt = `<button class="primary" id="einraktion">Kalender verbinden</button><div id="einrbox"></div>`;
  else if (x.id === "postfach") inhalt = `<ol class="muted"><li>Öffne <a href="https://account.apple.com" target="_blank" rel="noopener">account.apple.com</a> und melde dich an.</li><li>Unter „Anmeldung und Sicherheit“ auf „App-spezifische Passwörter“ tippen und eins für „Pearl“ erstellen.</li><li>Das Passwort hier eintragen.</li></ol>
      <form id="einrmail" class="einrform"><input name="email" type="email" placeholder="deine@icloud.com" required autocomplete="email"><input name="appPassword" placeholder="App-Passwort (xxxx-xxxx-xxxx-xxxx)" autocomplete="off" required><button class="primary">Verbinden</button></form>`;
  else if (x.id === "bank") inhalt = `<p class="muted">Du meldest dich direkt bei deiner Bank an. Danach geht es bei deinen Verträgen weiter.</p><button class="primary" id="einraktion">Bank auswählen</button>`;

  $app.innerHTML = `${kopf}
    <section class="card einrschritt"><span class="label">Schritt ${i + 1} von ${schritte.length}</span><h2 class="plain">${esc(t.titel)}</h2><p>${esc(t.warum)}</p>${inhalt}<p class="err" id="einrerr"></p></section>
    <div class="actions"><button class="${x.erledigt || !x.verfuegbar ? "primary" : "quiet"}" id="einrweiter">${x.erledigt || !x.verfuegbar ? "Weiter" : "Später"}</button></div>`;
  const err = (m) => { document.getElementById("einrerr").textContent = m; };
  document.getElementById("einrzurueck").onclick = () => i > 0 ? einrichtung(i - 1) : go("mehr");
  document.getElementById("einrweiter").onclick = weiter;
  const aktion = document.getElementById("einraktion");
  document.getElementById("einrkonto")?.addEventListener("click", async () => kontoImport((await api("/api/vertraege")).kategorien));
  if (x.id === "push" && aktion) aktion.onclick = async () => {
    aktion.disabled = true;
    try {
      const { publicKey } = await api("/api/push");
      if (!await pushAbonnieren(publicKey)) { aktion.disabled = false; return err("Mitteilungen sind für Pearl in den Einstellungen des Geräts ausgeschaltet."); }
      chime("fertig"); einrichtung(i + 1);
    } catch (e2) { aktion.disabled = false; err(e2.message); }
  };
  if (x.id === "kalender" && aktion) aktion.onclick = async () => {
    aktion.disabled = true;
    try {
      const r = await api("/api/calendar/token", { method: "POST" });
      aktion.hidden = true;
      document.getElementById("einrbox").innerHTML = `<p><a class="button primary" href="${esc(r.webcal)}">In Apple Kalender abonnieren</a></p>
        <p class="muted small">Für Google Kalender: „Andere Kalender“, „Per URL“ und diesen Link einfügen. Halte ihn geheim, wer ihn hat, sieht deine Fristen.</p><p><code class="secret">${esc(r.url)}</code></p><div id="calliste"></div>`;
      kalenderListe(document.getElementById("calliste"));
      const w = document.getElementById("einrweiter"); w.textContent = "Weiter"; w.className = "primary";
    } catch (e2) { aktion.disabled = false; err(e2.message); }
  };
  if (x.id === "bank" && aktion) aktion.onclick = () => bankWahl();
  const mf = document.getElementById("einrmail");
  if (mf) mf.onsubmit = async (ev) => {
    ev.preventDefault();
    const b = mf.querySelector("button"); b.disabled = true; b.textContent = "Verbinde …";
    try { await api("/api/mail-accounts", { method: "POST", body: Object.fromEntries(new FormData(mf)) }); chime("fertig"); einrichtung(i + 1); }
    catch (e2) { b.disabled = false; b.textContent = "Verbinden"; err(e2.message); }
  };
}

function b64ToBytes(b64) {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

const kannPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** Mitteilungen auf diesem Gerät einschalten. false, wenn die Erlaubnis fehlt. */
async function pushAbonnieren(publicKey) {
  if (await Notification.requestPermission() !== "granted") return false;
  navigator.serviceWorker.register("/sw.js").catch(() => {});
  const reg = await navigator.serviceWorker.ready;
  const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
  await api("/api/push/subscribe", { method: "POST", body: s.toJSON() });
  return true;
}

function wirePush(push, sub) {
  const err = (m) => { document.getElementById("perr").textContent = m; };
  const on = document.getElementById("pon");
  if (on) on.onclick = async () => {
    on.disabled = true;
    try {
      if (!await pushAbonnieren(push.publicKey)) { err("Mitteilungen sind in den Einstellungen des iPhones für Pearl ausgeschaltet."); on.disabled = false; return; }
      mehr();
    } catch (e) { err(e.message); on.disabled = false; }
  };
  const t = document.getElementById("ptest");
  if (t) t.onclick = async () => { try { await api("/api/push/test", { method: "POST" }); t.textContent = "Gesendet"; } catch (e) { err(e.message); } };
  const off = document.getElementById("poff");
  if (off) off.onclick = async () => {
    await api("/api/push/unsubscribe", { method: "POST", body: { endpoint: sub.endpoint } }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
    mehr();
  };
  const m = document.getElementById("pmorning");
  if (m) m.onchange = () => api("/api/push", { method: "PATCH", body: { morning: m.checked } }).catch((e) => err(e.message));
}

function backupCard(b) {
  const when = (d) => new Date(d).toLocaleString("de-DE");
  return `<div class="card"><h3>Backup</h3>
    ${b.configured
      ? `<p class="muted">Eingerichtet am ${esc(when(b.createdAt))}. ${b.lastDownloadAt ? `Letztes Backup abgeholt ${esc(when(b.lastDownloadAt))}.` : "Noch kein Backup abgeholt."}</p>
         <div class="row"><a class="button" href="/api/backup/download">Backup jetzt herunterladen</a><button id="bkreset">Neu einrichten</button></div>`
      : `<p class="muted">Sichert alles (Daten, Dokumente und den Schlüssel, mit dem sie verschlüsselt sind) als verschlüsselte Datei. Ein Kurzbefehl auf deinem iPhone holt sie jede Nacht in deine iCloud Drive. Ohne deinen Wiederherstellungscode kann niemand die Datei öffnen, auch Apple nicht.</p>
         <button class="primary" id="bksetup">Einrichten</button>`}
    <div id="bkbox"></div></div>`;
}

function wireBackup() {
  // Erst Passwort und Code abfragen: wer das Backup einrichtet, kommt an die Daten aller Konten
  const run = (replace) => {
    if (replace && !confirm("Neu einrichten? Der alte Kurzbefehl funktioniert dann nicht mehr. Alte Backups lassen sich weiter nur mit dem alten Code öffnen.")) return;
    const box = document.getElementById("bkbox");
    box.innerHTML = `<form id="bkform" class="datenform"><p class="muted">Zur Sicherheit: dein Passwort und der Code aus der Authenticator-App.</p>
      <input type="password" name="password" autocomplete="current-password" placeholder="Dein Passwort" required>
      <input name="totp" inputmode="numeric" autocomplete="one-time-code" placeholder="Code aus der Authenticator-App" required>
      <button class="primary">Weiter</button><div class="err" id="bkerr"></div></form>`;
    const f = document.getElementById("bkform");
    f.querySelector('[name="password"]').focus();
    f.onsubmit = (e) => { e.preventDefault(); einrichten(replace, f.password.value, f.totp.value); };
  };
  const einrichten = async (replace, password, totp) => {
    let r;
    try { r = await api("/api/backup/setup", { method: "POST", body: { replace, password, totp } }); }
    catch (err) { document.getElementById("bkerr").textContent = err.message; return; }
    document.querySelectorAll("#bksetup, #bkreset").forEach((el) => el.hidden = true);
    document.getElementById("bkbox").innerHTML = `
      <h3>1. Wiederherstellungscode sichern</h3>
      <p class="muted">Nur jetzt sichtbar. Speichere ihn in der Passwörter-App oder drucke ihn aus, aber nicht in iCloud Drive neben den Backups. Ohne ihn ist jedes Backup wertlos, und ich kann ihn nicht wiederherstellen.</p>
      <p><code class="secret">${esc(r.recoveryCode)}</code></p>
      <h3>2. Kurzbefehl auf dem iPhone anlegen</h3>
      <ol class="muted">
        <li>Kurzbefehle-App öffnen, „Automation“, „+“, „Tageszeit“: 03:00, täglich, „Sofort ausführen“.</li>
        <li>Aktion „Inhalte von URL abrufen“: URL <code>${esc(r.downloadUrl)}</code>, Methode GET, unter „Header“ einen Eintrag <code>Authorization</code> mit dem Wert <code>Bearer ${esc(r.token)}</code>.</li>
        <li>Aktion „Datei sichern“: Ziel iCloud Drive, Ordner „Lotse-Backup“, „Fragen, wo gesichert werden soll“ aus.</li>
        <li>Einmal mit ▶︎ testen. Danach steht hier, wann das letzte Backup abgeholt wurde.</li>
      </ol>
      <p class="muted">Der Wert hinter „Bearer“ ist nur zum Abholen da. Wer ihn kennt, bekommt eine verschlüsselte Datei, aber ohne deinen Code nichts Lesbares.</p>
      <button id="bkdone">Erledigt</button>`;
    document.getElementById("bkdone").onclick = () => { if (confirm("Hast du den Wiederherstellungscode sicher gespeichert?")) mehr(); };
  };
  const s = document.getElementById("bksetup"); if (s) s.onclick = () => run(false);
  const x = document.getElementById("bkreset"); if (x) x.onclick = () => run(true);
}

/** Aktivität: was Pearl, du und deine Begleitung getan haben, nach Tagen. Nichts wird gelöscht. */
async function protokoll() {
  const log = await api("/api/aktivitaet");
  const WER = { pearl: "Pearl", du: "Du", begleitung: "Begleitung" };
  const tagName = (d) => { const h = new Date(); const g = new Date(h); g.setDate(h.getDate() - 1);
    return d.toDateString() === h.toDateString() ? "Heute" : d.toDateString() === g.toDateString() ? "Gestern" : d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" }); };
  const gruppen = [];
  for (const a of log) { const t = tagName(new Date(a.at)); const g = gruppen.at(-1); if (g && g.t === t) g.e.push(a); else gruppen.push({ t, e: [a] }); }
  $app.innerHTML = `${top("Aktivität")}<p class="muted">Was in den letzten 30 Tagen passiert ist. Pearl handelt nach außen nur mit deinem Ja.</p>
    ${gruppen.length ? gruppen.map((g) => `<h2 class="plain">${esc(g.t)}</h2><div class="card list aktivitaet">${g.e.map((a) =>
      `<div class="item"><span class="wer wer-${esc(a.wer)}">${esc(WER[a.wer] ?? "")}</span><div class="grow">${esc(a.text)}${a.ok ? "" : ` <span class="muted">(nicht geklappt)</span>`}</div><span class="muted">${esc(new Date(a.at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }))}</span></div>`).join("")}</div>`).join("")
      : `<div class="card"><p class="muted">Noch nichts passiert.</p></div>`}
    <div class="actions"><button data-go="mehr">Zurück</button></div>`;
  wireCommon();
}

/** Wie Pearl spricht: Auswahl mit einem Beispiel, das sich sofort ändert. Gilt nur fürs Gespräch. */
async function sprechweiseKarte(host) {
  if (!host) return;
  const { frage, sprechweisen, maxEigene } = await api("/api/sprechweisen");
  let gewaehlt = sprechweisen.some((s) => s.id === me.preferences?.sprechweise) ? me.preferences.sprechweise : "neutral";
  const speichere = (body) => api("/api/vorlieben", { method: "PATCH", body }).then(() => { me.preferences = { ...me.preferences, ...body }; });
  const render = () => {
    const s = sprechweisen.find((x) => x.id === gewaehlt);
    const eigen = gewaehlt === "eigene";
    const text = me.preferences?.sprechweiseText ?? "";
    host.innerHTML = `<div class="card sprechcard"><h3>Wie Pearl spricht</h3>
      <p class="muted small">Gilt nur für das Gespräch. Bei ernsten Themen bleibt Pearl in jeder Sprechweise sachlich.</p>
      <div class="sprechwahl" role="radiogroup" aria-label="Sprechweise">${sprechweisen.map((x) => `<button role="radio" aria-checked="${x.id === gewaehlt}" class="sprechopt ${x.id === gewaehlt ? "on" : ""}" data-sw="${esc(x.id)}"><b>${esc(x.name)}</b><span class="muted small">${esc(x.kurz)}</span></button>`).join("")}</div>
      ${eigen ? `<form class="sprecheigen" id="sprecheigen"><label class="muted small" for="sweigen">Zum Beispiel: „Kurz und direkt, gern mit trockenem Humor, und sag mir ehrlich, wenn ich mich verzettle.“</label>
          <textarea id="sweigen" maxlength="${maxEigene}" rows="3" placeholder="So soll Pearl mit mir sprechen …">${esc(text)}</textarea>
          <div class="row spread"><span class="muted small" id="swzahl">${text.length} / ${maxEigene}</span><button class="primary" type="submit">Speichern</button></div>
          <div class="err" id="sweerr"></div></form>`
        : `<div class="sprechbeispiel" aria-live="polite"><div class="sb-du">${esc(frage)}</div><div class="sb-pearl">${esc(s.beispiel)}</div></div>`}</div>`;
    host.querySelectorAll("[data-sw]").forEach((b) => b.onclick = () => {
      if (b.dataset.sw === gewaehlt) return;
      haptic(); gewaehlt = b.dataset.sw; render();
      // Eigene Beschreibung zählt erst, wenn ein Text gespeichert ist; bis dahin spricht Pearl wie bisher
      speichere({ sprechweise: gewaehlt }).catch((e) => alert(e.message));
      if (gewaehlt === "eigene") host.querySelector("#sweigen")?.focus();
    });
    const f = host.querySelector("#sprecheigen");
    if (f) {
      const ta = f.querySelector("#sweigen");
      ta.oninput = () => { f.querySelector("#swzahl").textContent = `${ta.value.length} / ${maxEigene}`; };
      f.onsubmit = async (e) => {
        e.preventDefault();
        try { await speichere({ sprechweiseText: ta.value.trim() }); haptic(); f.querySelector("#sweerr").textContent = ""; f.querySelector("button[type=submit]").textContent = "Gespeichert"; }
        catch (err) { f.querySelector("#sweerr").textContent = err.message; }
      };
    }
  };
  render();
}

/** Neu bei Unnoise: was sich geändert hat, dauerhaft in den Einstellungen. */
async function neuBeiUnnoise() {
  const { eintraege, ungelesen } = await api("/api/neuigkeiten");
  const datumLang = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
  $app.innerHTML = `${top("Neu bei Pearl")}<p class="muted">Was sich zuletzt geändert hat.</p>
    <div class="neuliste">${eintraege.map((n, i) => `<article class="card neu-eintrag${i < ungelesen ? " ungelesen" : ""}">
      <div class="muted small">${esc(datumLang(n.datum))}${i < ungelesen ? " · neu" : ""}</div>
      <h3>${esc(n.titel)}</h3><p>${esc(n.text)}</p>
      ${n.wo ? `<button class="quiet" data-go="${esc(n.wo)}">Ansehen</button>` : ""}</article>`).join("")}</div>
    <div class="actions"><button data-go="mehr">Zurück</button></div>`;
  wireCommon();
  if (ungelesen) api("/api/neuigkeiten/gesehen", { method: "POST" }).catch(() => {});
}

// ---------- Tägliche Runde ----------
const RUNDE_ART = { freigabe: "Braucht dein Ja", frist: "Steht an", post: "Neu angekommen" };

/** Karte in der Übersicht: was heute dran ist und wie weit die Runde ist. */
async function rundeJetzt() {
  const host = document.getElementById("rundejetzt");
  if (!host) return;
  let r;
  try { r = await api("/api/tagesrunde"); } catch { return; }
  if (!r.punkte.length || !document.body.contains(host)) return;
  const n = r.punkte.length, durch = n - r.offen;
  host.innerHTML = r.offen ? `<section class="card runde-card" aria-label="Deine Runde heute">
      <div class="row spread"><b>Deine Runde heute</b><span class="muted">${durch} von ${n} durch</span></div>
      <div class="runde-balken" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${durch}"><span style="width:${Math.round((durch / n) * 100)}%"></span></div>
      <p class="muted">${r.offen === 1 ? "Ein Punkt" : `${r.offen} Punkte`} aus allem, was gerade läuft. In ein paar Minuten durch.</p>
      <div class="decide"><button class="primary" data-runde>${durch ? "Weitermachen" : "Runde starten"}</button><button class="quiet" data-aktiv>Was passiert ist</button></div>
    </section>`
    : `<button class="card runde-card fertig" data-aktiv><span class="check" aria-hidden="true">${PENCHECK}</span><span class="grow"><b>Runde für heute geschafft</b><span class="muted">Ansehen, was passiert ist</span></span></button>`;
  const st = host.querySelector("[data-runde]");
  if (st) st.onclick = () => rundeLauf(r);
  host.querySelector("[data-aktiv]").onclick = () => { haptic(); go("aktivitaet"); };
}

/** Die Runde Punkt für Punkt, im ruhigen Vollbild wie der Fokus. */
function rundeLauf(r) {
  haptic();
  const liste = r.punkte.filter((p) => p.status === "offen");
  const el = document.createElement("div");
  el.className = "focus runde";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Tägliche Runde");
  document.body.appendChild(el);
  let i = 0, erledigt = 0;
  const close = (danach) => { el.classList.add("out"); setTimeout(() => el.remove(), 220); if (danach) danach(); else go(location.hash.slice(1) || "jetzt"); };
  const markiere = (id, status) => api("/api/tagesrunde/punkt", { method: "POST", body: { id, status } }).catch(() => null);
  const weiter = () => { el.querySelector(".focus-in")?.classList.add("swipe"); setTimeout(() => { i++; render(); }, 380); };
  const render = () => {
    const p = liste[i];
    if (!p) {
      chime("fertig"); haptic("stark");
      el.innerHTML = `<div class="focus-in"><div class="reward-check" aria-hidden="true">${PENCHECK}</div>
        <p class="reward-title">Runde geschafft.</p>
        <p class="reward-sub">${erledigt ? `${erledigt === 1 ? "Eine Sache" : `${erledigt} Sachen`} erledigt. Der Rest wartet in Ruhe auf morgen.` : "Alles angesehen. Nichts davon musste heute sein."}</p>
        <button class="primary big" data-x>Fertig</button></div>`;
      el.querySelector("[data-x]").onclick = () => close();
      return;
    }
    const [bg, fg] = areaColor(p.bereich);
    // Aus einer alten Mail, erst beim ersten Einlesen gefunden: erst fragen, ob das überhaupt noch ansteht
    const knoepfe = p.art === "freigabe"
      ? `<button class="primary big" data-ja>Ja, erledigen</button><button data-ansehen>Ansehen</button>`
      : p.art === "frist" && p.pruefen ? `<button class="primary big" data-erledigt>Hat sich erledigt</button><button data-aktuell>Steht noch an</button>`
      : p.art === "frist" ? `${p.handeln ? `<button class="primary big" data-handeln-runde>${esc(p.handeln)}</button>` : ""}<button class="${p.handeln ? "" : "primary big"}" data-erledigt>Erledigt</button>`
      : `<button class="primary big" data-gesehen>Gesehen</button>`;
    const kurzDatum = (t) => new Date(`${t}T12:00:00Z`).toLocaleDateString("de-DE", { day: "numeric", month: "long" });
    const quelle = p.von || p.seit ? `${p.art === "post" ? "" : "Aus einer Mail"}${p.von ? ` von ${p.von}` : ""}${p.seit ? ` vom ${kurzDatum(p.seit)}` : ""}`.trim() : "";
    el.innerHTML = `<div class="focus-top"><span>Runde · ${i + 1} von ${liste.length}</span><button class="ghost light" data-x aria-label="Runde unterbrechen">Später weiter</button></div>
      <div class="focus-in">
        <span class="runde-art">${esc(p.art === "frist" && p.pruefen ? "Noch aktuell?" : RUNDE_ART[p.art])}</span>
        ${p.bereich ? `<span class="areachip" style="--a-bg:${bg};--a-fg:${fg}">${esc(p.bereich)}</span>` : ""}
        <h2 class="focus-title">${esc(p.titel)}</h2>
        ${p.zusatz ? `<p class="reward-sub">${esc(p.zusatz)}</p>` : ""}
        ${p.warum ? `<p class="runde-warum">${esc(p.warum)}</p>` : ""}
        ${p.art === "frist" && p.pruefen ? `<p class="runde-quelle">Die Mail ist schon älter. Hat sich das inzwischen erledigt?</p>` : ""}
        ${quelle ? `<p class="runde-quelle">${esc(quelle)}</p>` : ""}
        <div class="focus-actions">${knoepfe}<button class="ghost light" data-spaeter>Morgen</button>${p.art === "frist" ? `<button class="ghost light" data-verwerfen>Brauch ich nicht</button>` : ""}</div>
        ${p.dokumentId ? `<button class="srcchip" data-doc="${esc(p.dokumentId)}">${p.art === "post" ? "Öffnen" : "Brief ansehen"}</button>` : ""}
      </div>`;
    el.querySelector("[data-x]").onclick = () => close();
    el.querySelector("[data-spaeter]").onclick = async () => { haptic(); await markiere(p.id, "spaeter"); weiter(); };
    const fertig = async () => { erledigt++; chime("erledigt"); haptic("stark"); await markiere(p.id, "erledigt"); weiter(); };
    const e = el.querySelector("[data-erledigt]");
    if (e) e.onclick = async () => { try { await api(`/api/obligations/${p.id}`, { method: "PATCH", body: { status: "erledigt" } }); } catch (err) { return alert(err.message); } fertig(); };
    const g = el.querySelector("[data-gesehen]"); if (g) g.onclick = fertig;
    // „Will ich nicht“: weglegen, Pearl legt sie aus demselben Anlass nicht wieder an
    const vw = el.querySelector("[data-verwerfen]");
    if (vw) vw.onclick = async () => { haptic(); try { await api(`/api/obligations/${p.id}`, { method: "PATCH", body: { status: "verworfen" } }); } catch (err) { return alert(err.message); } await markiere(p.id, "erledigt"); weiter(); };
    const ak = el.querySelector("[data-aktuell]");
    if (ak) ak.onclick = async () => { haptic(); try { await api(`/api/obligations/${p.id}`, { method: "PATCH", body: { aktuell: true } }); } catch (err) { return alert(err.message); } p.pruefen = false; render(); };
    const hr = el.querySelector("[data-handeln-runde]");
    if (hr) hr.onclick = () => { haptic(); close(() => { hub = "jetzt"; go(`handeln/${p.id}`); }); };
    const ja = el.querySelector("[data-ja]");
    if (ja) ja.onclick = async () => { try { await api(`/api/proposals/${p.id}/decision`, { method: "POST", body: { decision: "ja" } }); } catch (err) { return alert(err.message); } fertig(); };
    const an_ = el.querySelector("[data-ansehen]"); if (an_) an_.onclick = () => close(() => freigabe(p.id));
    const doc = el.querySelector("[data-doc]"); if (doc) doc.onclick = () => window.open(`/api/documents/${doc.dataset.doc}/file`, "_blank");
  };
  render();
}

start();

// Nach einem Ausrollen: Kommt die App aus dem Hintergrund zurück und die Oberfläche hat sich geändert, einmal neu laden.
// Nur wenn gerade nichts getippt wird und keine Runde offen ist, damit nichts verloren geht.
let oberflaecheStand = null;
const standHolen = () => fetch("/api/stand", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((j) => j?.stand ?? null).catch(() => null);
standHolen().then((s) => { oberflaecheStand = s; });
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible" || !oberflaecheStand) return;
  const s = await standHolen();
  const tippt = document.activeElement?.matches?.("input, textarea, [contenteditable]");
  if (s && s !== oberflaecheStand && !tippt && !document.querySelector(".focus, .reward")) location.reload();
});

// ---------- Verträge & Fixkosten ----------
let pendingBank = null;
let pendingVertrag = null;
const KAT_BEREICH = { mobilfunk: "Wohnen", internet: "Wohnen", strom: "Wohnen", gas: "Wohnen", miete: "Wohnen", versicherung: "Geld", kredit: "Geld", software: "Arbeit", streaming: "Freizeit", zeitung: "Freizeit", fitness: "Gesundheit" };
const katColor = (k) => areaColor(KAT_BEREICH[k]);
const eur = (cents, opts = {}) => (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0, ...opts });
const datum = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
const fristText = (f) => f.tage === 0 ? "heute" : f.tage === 1 ? "morgen" : `in ${f.tage} Tagen`;
const BILLING = { monat: "im Monat", quartal: "im Quartal", halbjahr: "im Halbjahr", jahr: "im Jahr" };

async function vertraege() {
  const [r, bk, rd] = await Promise.all([api("/api/vertraege"), api("/api/bank").catch(() => ({ verfuegbar: false, links: [] })), an("radar") && frei("radar") ? api("/api/radar").catch(() => null) : null]);
  const geld = an("radar") && frei("radar");
  const aktiv = r.vertraege.filter((v) => v.status === "aktiv");
  const rest = r.vertraege.filter((v) => v.status !== "aktiv");
  const nf = r.naechsteFrist;
  const card = (v) => {
    const [bg, fg] = katColor(v.category);
    const f = v.frist;
    const dringend = f && f.tage <= 14;
    return `<article class="card vcard ${v.status !== "aktiv" ? "ended" : ""}" data-v="${esc(v.id)}" tabindex="0" role="button" aria-label="${esc(v.name)} bearbeiten">
      <div class="row nowrap"><span class="initial" style="background:${bg};color:${fg}" aria-hidden="true">${esc((v.provider || v.name).charAt(0).toUpperCase())}</span>
        <div class="grow"><div class="post-from">${esc(v.name)}</div><div class="muted small">${esc([v.provider !== v.name ? v.provider : null, v.categoryLabel].filter(Boolean).join(" · "))}</div></div>
        ${v.amountCents ? `<div class="vprice"><b>${esc(eur(v.amountCents))}</b><span>${esc(BILLING[v.billing])}</span></div>` : ""}</div>
      ${v.status === "gekuendigt" ? `<div class="vline done">${PENCHECK}<span>Gekündigt${v.endsOn ? `, endet am ${esc(datum(v.endsOn))}` : ""}</span></div>`
        : v.status === "beendet" ? `<div class="vline"><span class="muted">Beendet</span></div>`
        : f ? `<div class="vline ${dringend ? "soon" : ""}"><span>Kündigen bis <b>${esc(datum(f.kuendigenBis))}</b> · ${esc(fristText(f))}</span>${f.annahme ? `<span class="muted small">geschätzt</span>` : ""}</div>
            <div class="vbar" style="--p:${Math.max(0.04, Math.min(1, 1 - f.tage / 365))}"><i></i></div>`
        : `<div class="vline"><span class="muted">Frist unbekannt. Tipp, um Laufzeit oder Ende einzutragen.</span></div>`}
      ${v.status === "aktiv" ? `<div class="row small"><button class="srcchip" data-kuend="${esc(v.id)}">Kündigen</button>
        <button class="srcchip bell ${v.reminder ? "on" : ""}" data-bell="${esc(v.id)}" aria-pressed="${v.reminder}"><svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>${v.reminder ? "Wecker an" : "Wecker"}</button></div>` : ""}
    </article>`;
  };
  $app.innerHTML = `<div class="top"><button class="back" id="vback">‹ Zurück</button><span class="needs">Verträge</span></div>
    <section class="vhero">
      <div class="label">Deine Fixkosten</div>
      <div class="vsum"><b data-count="${Math.round(r.summe.monatlichCents / 100)}">${Math.round(r.summe.monatlichCents / 100)}</b><span>€ im Monat</span></div>
      <p class="muted">${r.summe.anzahl ? `${aktiv.length} ${aktiv.length === 1 ? "Vertrag" : "Verträge"} · ${esc(eur(r.summe.jaehrlichCents))} im Jahr` : "Noch keine Verträge. Trag deinen ersten ein, den Rest rechne ich aus."}</p>
      ${r.summe.gekuendigtMonatlichCents ? `<p class="saved">Du sparst schon ${scrib(eur(r.summe.gekuendigtMonatlichCents), "var(--p-mint)")} im Monat.</p>` : ""}
    </section>
    ${rd ? radarTeaser(rd) : ""}
    ${nf ? `<button class="card nextfrist ${nf.tage <= 14 ? "soon" : ""}" data-v="${esc(nf.id)}"><span class="label">Nächste Kündigungsfrist</span><b>${esc(nf.name)}</b>
      <span>bis ${esc(datum(nf.kuendigenBis))}, ${esc(fristText(nf))}. Danach läuft er bis ${esc(datum(nf.laufzeitEnde))}.</span></button>` : ""}
    <div class="row spread"><h2 class="plain">Laufende Verträge</h2><button class="srcchip" id="vneu">+ Hinzufügen</button></div>
    ${aktiv.map(card).join("") || `<button class="snap" id="vneu2"><span class="snap-i"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></span><span><b>Ersten Vertrag eintragen</b><span class="muted small">Handy, Strom, Fitness, Streaming …</span></span></button>`}
    ${!an("radar") ? "" : bk.links.map((l) => `<section class="card banklink"><div class="row nowrap"><span class="initial bankicon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18"/></svg></span>
        <div class="grow"><div class="post-from">${esc(l.bank)}</div><div class="muted small">${esc(l.konten.map((k) => k.iban ?? k.name).filter(Boolean).join(", ") || "verbunden")}${l.abgelaufen ? " · Freigabe abgelaufen" : l.lastSyncAt ? ` · zuletzt ${esc(new Date(l.lastSyncAt).toLocaleDateString("de-DE", { day: "numeric", month: "short" }))}` : ""}</div></div></div>
        <div class="row small">${!geld ? "" : l.abgelaufen ? `<button class="srcchip" data-bankneu>Neu verbinden</button>` : `<button class="srcchip primarychip" data-sync="${esc(l.id)}">Abos abgleichen</button>`}<button class="srcchip" data-trenn="${esc(l.id)}">Trennen</button></div></section>`).join("")}
    ${an("radar") && !frei("radar") ? sperrKarte("radar", "Bank verbinden, Kontoauszug einlesen und das Geld-Radar: Abos finden, doppelte Abbuchungen und Preiserhöhungen sehen.") : ""}
    ${geld && bk.verfuegbar ? `<button class="snap banksnap" data-bankneu><span class="snap-i"><svg viewBox="0 0 24 24"><path d="M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18"/></svg></span><span><b>${bk.links.length ? "Weitere Bank verbinden" : "Bank verbinden"}</b><span class="muted small">Sparkasse, Volksbank, DKB, ING und viele mehr. Pearl liest nur, überweisen kann es nichts.</span></span></button>` : ""}
    ${geld ? `<button class="snap kontosnap" id="konto"><span class="snap-i"><svg viewBox="0 0 24 24"><path d="M4 7h16v12H4z"/><path d="M4 11h16M8 15h3"/></svg></span><span><b>Kontoauszug einlesen</b><span class="muted small">CSV aus dem Online-Banking. Ich finde Abos und Fixkosten, gespeichert wird der Auszug nicht.</span></span></button>` : ""}
    ${rest.length ? `<h2 class="plain">Gekündigt und beendet</h2>${rest.map(card).join("")}` : ""}
    <p class="muted small vnote">Fehlt eine Angabe, rechne ich mit dem Gesetz für Verträge seit März 2022: nach der Mindestlaufzeit monatlich kündbar, ein Monat Frist. Verbindlich ist dein Vertrag.</p>`;
  document.getElementById("vback").onclick = () => { haptic(); go(hub); };
  $app.querySelectorAll("#vneu, #vneu2").forEach((b) => b.onclick = () => vertragForm(null, r.kategorien));
  document.getElementById("konto")?.addEventListener("click", () => kontoImport(r.kategorien));
  $app.querySelectorAll("[data-bankneu]").forEach((b) => b.onclick = () => bankWahl());
  $app.querySelectorAll("[data-sync]").forEach((b) => b.onclick = async () => {
    b.disabled = true; b.textContent = "Ich gleiche ab …";
    try { vorschlaegeZeigen(await api(`/api/bank/${b.dataset.sync}/abgleich`, { method: "POST" }), r.kategorien, "Bankabgleich"); }
    catch (err) { b.disabled = false; b.textContent = "Abos abgleichen"; alert(err.message); }
  });
  $app.querySelectorAll("[data-trenn]").forEach((b) => b.onclick = async () => {
    if (!confirm("Bank trennen? Pearl kann dann keine Buchungen mehr abholen. Deine Verträge bleiben.")) return;
    await api(`/api/bank/${b.dataset.trenn}`, { method: "DELETE" }); haptic(); vertraege();
  });
  if (pendingBank) {
    const st = pendingBank; pendingBank = null;
    if (st === "ok") { const l = bk.links.at(-1); reward("Bank verbunden.", "Ich schaue gleich nach Abos und Fixkosten.", { after: async () => { if (l) vorschlaegeZeigen(await api(`/api/bank/${l.id}/abgleich`, { method: "POST" }).catch((e) => { alert(e.message); return null; }), r.kategorien, "Bankabgleich"); } }); }
    else alert(st === "tarif" ? "Bank verbinden gibt es mit Pearl. Den Tarif findest du in den Einstellungen." : st === "abgebrochen" ? "Du hast den Bank-Login abgebrochen. Kein Problem, du kannst es jederzeit nochmal versuchen." : "Das Verbinden hat nicht geklappt. Versuch es bitte nochmal.");
  }
  $app.querySelectorAll("[data-v]").forEach((el) => el.onclick = (e) => { if (e.target.closest("button:not([data-v])")) return; vertragForm(r.vertraege.find((v) => v.id === el.dataset.v), r.kategorien); });
  if (pendingVertrag) { const id = pendingVertrag; pendingVertrag = null; const v = r.vertraege.find((x) => x.id === id); if (v) vertragForm(v, r.kategorien); }
  $app.querySelectorAll("[data-kuend]").forEach((b) => b.onclick = () => kuendigen(r.vertraege.find((v) => v.id === b.dataset.kuend)));
  $app.querySelectorAll("[data-bell]").forEach((b) => b.onclick = async () => {
    const v = r.vertraege.find((x) => x.id === b.dataset.bell);
    haptic();
    await api(`/api/vertraege/${v.id}`, { method: "PATCH", body: { reminder: !v.reminder } });
    if (!v.reminder) chime("fertig");
    vertraege();
  });
  countUp();
}

function vertragForm(v, kategorien) {
  const val = (x) => x === null || x === undefined ? "" : esc(String(x));
  const sel = (name, opts, cur) => `<select name="${name}">${opts.map(([k, l]) => `<option value="${esc(k)}" ${String(cur ?? "") === String(k) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button>${v ? `<button class="ghost" id="del">Löschen</button>` : ""}</div>
    <h1>${v ? esc(v.name) : `Neuer ${scrib("Vertrag", "var(--p-blue)")}`}</h1>
    <form id="vf" class="vform">
      <div class="chips kat">${Object.entries(kategorien).map(([k, l]) => { const [bg, fg] = katColor(k); return `<button type="button" class="chip ${(v?.category ?? "sonstiges") === k ? "on" : ""}" data-kat="${k}" style="--a-bg:${bg};--a-fg:${fg}">${esc(l)}</button>`; }).join("")}</div>
      <label>Was ist es?<input name="name" required maxlength="120" value="${val(v?.name)}" placeholder="z. B. Handyvertrag"></label>
      <label>Anbieter<input name="provider" maxlength="120" value="${val(v?.provider)}" placeholder="z. B. Telekom"></label>
      <div class="two"><label>Betrag in €<input name="amount" inputmode="decimal" value="${v?.amountCents ? val((v.amountCents / 100).toFixed(2).replace(".", ",")) : ""}" placeholder="39,99"></label>
        <label>Abrechnung${sel("billing", [["monat", "monatlich"], ["quartal", "vierteljährlich"], ["halbjahr", "halbjährlich"], ["jahr", "jährlich"]], v?.billing ?? "monat")}</label></div>
      <h2 class="plain">Laufzeit und Frist</h2>
      <div class="two"><label>Beginn<input type="date" name="startDate" value="${val(v?.startDate)}"></label>
        <label>Mindestlaufzeit${sel("minTermMonths", [["", "weiß nicht"], ["0", "keine"], ["1", "1 Monat"], ["3", "3 Monate"], ["6", "6 Monate"], ["12", "12 Monate"], ["24", "24 Monate"], ["36", "36 Monate"]], v?.minTermMonths)}</label></div>
      <div class="two"><label>Verlängert sich um${sel("renewalMonths", [["", "weiß nicht"], ["1", "1 Monat"], ["3", "3 Monate"], ["6", "6 Monate"], ["12", "12 Monate"], ["24", "24 Monate"]], v?.renewalMonths)}</label>
        <label>Kündigungsfrist<span class="pair"><input name="noticeValue" inputmode="numeric" value="${val(v?.noticeValue)}" placeholder="1">${sel("noticeUnit", [["monate", "Monate"], ["wochen", "Wochen"], ["tage", "Tage"]], v?.noticeUnit ?? "monate")}</span></label></div>
      <label>Oder: Laufzeit endet am<input type="date" name="termEnd" value="${val(v?.termEnd)}"></label>
      <div class="vpreview" id="vprev"></div>
      <details ${v?.customerNumber || v?.contactEmail ? "open" : ""}><summary>Für die Kündigung</summary>
        <label>Kunden- oder Vertragsnummer<input name="customerNumber" maxlength="60" value="${val(v?.customerNumber)}"></label>
        <label>E-Mail des Anbieters<input name="contactEmail" type="email" maxlength="200" value="${val(v?.contactEmail)}" placeholder="kuendigung@anbieter.de"></label></details>
      <label class="option toggle"><input type="checkbox" name="reminder" ${v ? (v.reminder ? "checked" : "") : "checked"}><span><b>Wecker vor der Frist</b><span class="muted small">Zwei Wochen vorher frage ich dich: kündigen oder behalten?</span></span></label>
      <div class="err" id="verr"></div>
      <div class="decide sticky"><button class="primary">${v ? "Speichern" : "Vertrag anlegen"}</button></div>
    </form>`;
  let kat = v?.category ?? "sonstiges";
  document.getElementById("back").onclick = () => go("vertraege");
  $app.querySelectorAll("[data-kat]").forEach((b) => b.onclick = () => { haptic(); kat = b.dataset.kat; $app.querySelectorAll("[data-kat]").forEach((x) => x.classList.toggle("on", x === b)); });
  const form = document.getElementById("vf");
  const body = () => {
    const f = Object.fromEntries(new FormData(form));
    const cents = f.amount ? Math.round(Number(String(f.amount).replace(/\./g, "").replace(",", ".")) * 100) : null;
    const num = (x) => x === "" || x === undefined ? null : Number(x);
    return { name: f.name, provider: f.provider || null, category: kat, amountCents: Number.isFinite(cents) ? cents : null, billing: f.billing,
      startDate: f.startDate || null, minTermMonths: num(f.minTermMonths), renewalMonths: num(f.renewalMonths), noticeValue: num(f.noticeValue), noticeUnit: f.noticeUnit,
      termEnd: f.termEnd || null, customerNumber: f.customerNumber || null, contactEmail: f.contactEmail || null, reminder: !!f.reminder };
  };
  const prev = () => {
    const b = body(); const el = document.getElementById("vprev");
    el.innerHTML = b.startDate || b.termEnd ? `<span class="label">So rechne ich</span>${b.termEnd ? `Laufzeit endet am ${esc(datum(b.termEnd))}.` : `Ab ${esc(datum(b.startDate))}${b.minTermMonths ? `, mindestens ${b.minTermMonths} Monate` : ""}.`} Gespeichert zeige ich dir den genauen Kündigungstag.` : "";
  };
  form.oninput = prev; prev();
  if (v) document.getElementById("del").onclick = async () => {
    if (!confirm(`„${v.name}“ wirklich löschen?`)) return;
    await api(`/api/vertraege/${v.id}`, { method: "DELETE" }); haptic(); go("vertraege");
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button.primary"); btn.disabled = true;
    try {
      const saved = await api(v ? `/api/vertraege/${v.id}` : "/api/vertraege", { method: v ? "PATCH" : "POST", body: body() });
      haptic(); chime("fertig");
      if (!v && saved.frist) reward("Eingetragen.", `Kündigen bis ${datum(saved.frist.kuendigenBis)}${saved.reminder ? ". Ich wecke dich rechtzeitig." : "."}`, { after: () => go("vertraege") });
      else go("vertraege");
    } catch (err) { document.getElementById("verr").textContent = err.message; btn.disabled = false; }
  };
}

async function kuendigen(v) {
  const r = await api(`/api/vertraege/${v.id}/kuendigung`);
  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button><span class="needs">Kündigung</span></div>
    <h1>${esc(v.name)} ${scrib("kündigen", "var(--p-rose)")}</h1>
    ${r.frist ? `<p class="lead small-lead">Muss bis <b>${esc(datum(r.frist.kuendigenBis))}</b> beim Anbieter sein, ${esc(fristText(r.frist))}. Dann endet der Vertrag am ${esc(datum(r.frist.laufzeitEnde))}${v.proMonatCents ? ` und du sparst ${esc(eur(v.proMonatCents))} im Monat` : ""}.</p>` : `<p class="lead small-lead">Ich kündige zum nächstmöglichen Termin.</p>`}
    <section class="card"><textarea id="ktext" class="letter" rows="12">${esc(r.text)}</textarea></section>
    <section class="card hint"><div class="label">So kommt sie sicher an</div>
      <p class="muted">Online abgeschlossen? Dann muss der Anbieter auf seiner Website einen Kündigungsbutton haben, das geht am schnellsten. Sonst per Mail oder Brief, und heb dir die Bestätigung auf.</p></section>
    <details class="card kpdf"><summary><b>Als PDF-Brief</b><span class="muted small">Zum Ausdrucken, Unterschreiben oder Hochladen beim Anbieter</span></summary>
      <label class="small">Deine Adresse<textarea id="kadr" rows="2" placeholder="Straße Nr., PLZ Ort">${esc(me?.preferences?.adresse ?? "")}</textarea></label>
      <label class="small">An<textarea id="kan" rows="3" placeholder="Anbieter, Straße, PLZ Ort">${esc(v.provider || v.name)}</textarea></label>
      <button id="kpdfbtn">PDF erstellen</button></details>
    <div class="decide sticky"><button class="primary" id="kcopy">Text kopieren</button>
      ${r.an ? `<a class="btnlike" id="kmail" href="#">Als Mail öffnen</a>` : ""}</div>
    <button class="focusbtn" id="kdone">${PENCHECK.replace('class="pencheck"', 'class="pencheck mini"')}Ich habe gekündigt</button>`;
  document.getElementById("back").onclick = () => go("vertraege");
  const text = () => document.getElementById("ktext").value;
  document.getElementById("kcopy").onclick = async (e) => { try { await navigator.clipboard.writeText(text()); haptic(); e.target.textContent = "Kopiert"; } catch { document.getElementById("ktext").select(); } };
  const m = document.getElementById("kmail");
  if (m) m.onclick = () => { m.href = `mailto:${encodeURIComponent(r.an)}?subject=${encodeURIComponent(r.betreff)}&body=${encodeURIComponent(text())}`; };
  document.getElementById("kpdfbtn").onclick = async (e) => {
    const b = e.target; b.disabled = true; b.textContent = "Erstelle …";
    const adresse = document.getElementById("kadr").value.trim();
    try {
      const res = await fetch(`/api/vertraege/${v.id}/kuendigung.pdf`, { method: "POST", headers: { "content-type": "application/json", "x-lotse": "1" },
        body: JSON.stringify({ betreff: r.betreff, text: text(), adresse, an: document.getElementById("kan").value.trim() || undefined }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Das PDF ging gerade nicht.");
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a"); a.href = url; a.download = `Kuendigung-${(v.provider || v.name).replace(/[^\wäöüÄÖÜß-]+/g, "-")}.pdf`; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      if (me?.preferences) me.preferences.adresse = adresse;
      haptic(); b.textContent = "PDF erstellt";
    } catch (err) { alert(err.message); b.textContent = "PDF erstellen"; }
    b.disabled = false;
  };
  document.getElementById("kdone").onclick = async () => {
    const g = await api(`/api/vertraege/${v.id}/gekuendigt`, { method: "POST" });
    reward("Gekündigt.", g.endsOn ? `Endet am ${datum(g.endsOn)}.${v.proMonatCents ? ` Ab dann ${eur(v.proMonatCents)} mehr im Monat.` : ""}` : "Gut gemacht.", {
      undo: async () => { await api(`/api/vertraege/${v.id}`, { method: "PATCH", body: { status: "aktiv" } }); },
      after: () => go("vertraege"),
    });
  };
}

/** Kontoauszug wählen, auswerten lassen, Vorschläge abhaken und übernehmen. */
function kontoImport(kategorien) {
  const pick = document.createElement("input");
  pick.type = "file"; pick.accept = ".csv,text/csv,text/plain";
  pick.onchange = async () => {
    const f = pick.files?.[0]; if (!f) return;
    $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button></div><div class="intro-orb">${orb("breathe")}</div><p class="lead center">Ich lese deinen Auszug …</p>`;
    document.getElementById("back").onclick = () => go("vertraege");
    const form = new FormData(); form.append("file", f);
    let r;
    try {
      const res = await fetch("/api/konto/import", { method: "POST", body: form, headers: { "x-lotse": "1" } });
      r = await res.json(); if (!res.ok) throw new Error(r.error ?? "Das hat nicht geklappt.");
    } catch (err) {
      $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button></div><section class="card"><h3>Das konnte ich nicht lesen.</h3><p class="muted">${esc(err.message)}</p></section>`;
      document.getElementById("back").onclick = () => go("vertraege"); return;
    }
    vorschlaegeZeigen(r, kategorien, "Kontoauszug");
  };
  pick.click();
}

/** Export (ZIP) und Konto löschen, beides nur mit Passwort. */
function wireDaten() {
  const form = document.getElementById("datenform"); if (!form) return;
  let mode = "export";
  const hint = document.getElementById("datenhint"), go_ = document.getElementById("datengo"), conf = form.querySelector('[name="bestaetigung"]');
  const WORT = { loeschen: "LÖSCHEN", reset: "ZURÜCKSETZEN" };
  const HINWEIS = {
    export: "Du bekommst eine ZIP-Datei mit allen Daten (maschinenlesbar) und deinen Briefen. Passwörter und Zugangsdaten sind nicht dabei.",
    loeschen: "<b>Das lässt sich nicht rückgängig machen.</b> Briefe, Verträge, Aufgaben, Gespräche, Netz und Login werden sofort gelöscht. Lade dir vorher am besten alles herunter.",
    reset: `<b>Alle deine Daten bei Pearl werden gelöscht. Das lässt sich nicht rückgängig machen.</b>
      <span class="muted small" style="display:block;margin-top:6px">Weg sind: Gespräche, Kennenlernen und Netz, Briefe und Dokumente, Fristen und Aufgaben, Verträge, Geld-Radar, Tresor und Ziele. Danach fängt Pearl neu mit dir an.<br>
      Bleiben: dein Konto, Login und Tarif, verbundene Postfächer und Banken, Mitteilungen, Kalender, gemeinsame Haushalte und Vorhaben.</span>
      <button type="button" class="small" id="erstexport" style="margin-top:8px">Erst alles herunterladen</button>`,
  };
  const zeige = (m) => {
    mode = m; haptic();
    form.hidden = false; form.classList.toggle("danger", mode !== "export");
    conf.hidden = !WORT[mode]; conf.required = !!WORT[mode];
    conf.placeholder = WORT[mode] ? `Zur Bestätigung ${WORT[mode]} tippen` : "";
    hint.innerHTML = HINWEIS[mode];
    const ex = document.getElementById("erstexport"); if (ex) ex.onclick = () => zeige("export");
    go_.textContent = mode === "export" ? "Export erstellen" : mode === "reset" ? "Pearl zurücksetzen" : "Endgültig löschen";
    document.getElementById("datenerr").textContent = "";
    form.querySelector('[name="password"]').focus();
  };
  document.querySelectorAll("[data-daten]").forEach((b) => b.onclick = () => zeige(b.dataset.daten));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    go_.disabled = true;
    try {
      if (mode !== "export") body.bestaetigung = (body.bestaetigung ?? "").trim().toUpperCase();
      const res = await fetch({ export: "/api/me/export", reset: "/api/me/zuruecksetzen", loeschen: "/api/me/loeschen" }[mode], { method: "POST", headers: { "content-type": "application/json", "x-lotse": "1" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Das hat nicht geklappt.");
      if (mode === "export") {
        const blob = await res.blob();
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
        a.download = (res.headers.get("content-disposition")?.match(/filename="([^"]+)"/) ?? [])[1] ?? "unnoise-export.zip";
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        form.reset(); form.hidden = true; haptic(); chime("fertig");
      } else if (mode === "reset") {
        $tabs.hidden = true;
        $app.innerHTML = `<div class="auth"><div class="hero">${orb()}<div><h1>Alles ${scrib("aufgeräumt", "var(--p-mint)")}.</h1></div></div><p class="lead">Pearl hat alles vergessen. Lass uns neu anfangen.</p><button class="primary" data-heim>Los geht's</button></div>`;
      } else {
        $tabs.hidden = true;
        $app.innerHTML = `<div class="auth"><div class="hero">${orb()}<div><h1>Alles ${scrib("gelöscht", "var(--p-rose)")}.</h1></div></div><p class="lead">Danke, dass du Pearl ausprobiert hast. Deine Daten sind weg, auch die Briefe.</p><button class="primary" data-heim>Zur Startseite</button></div>`;
      }
      $app.querySelector("[data-heim]")?.addEventListener("click", () => { location.href = "/"; });
    } catch (err) { document.getElementById("datenerr").textContent = err.message; }
    go_.disabled = false;
  };
}

/** Gefundene Abos zum Abhaken (aus Kontoauszug oder Bankabgleich). */
function vorschlaegeZeigen(r, kategorien, titel) {
  if (!r) return go("vertraege");
  const neu = r.vorschlaege.filter((v) => !v.bekannt);
  const sumMonat = neu.reduce((s, v) => s + Math.round(v.amountCents / { monat: 1, quartal: 3, halbjahr: 6, jahr: 12 }[v.billing]), 0);
  haptic("stark"); chime("fertig");
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button><span class="needs">${esc(titel)}</span></div>
    <h1>${r.vorschlaege.length ? `${scrib(String(r.vorschlaege.length), "var(--p-mint)")} ${r.vorschlaege.length === 1 ? "Abo gefunden" : "Abos und Fixkosten gefunden"}` : "Nichts Regelmäßiges gefunden"}</h1>
    <p class="lead small-lead">${r.buchungen} Buchungen${r.von ? ` vom ${esc(datum(r.von))} bis ${esc(datum(r.bis))}` : ""}. ${neu.length ? `Zusammen ${esc(eur(sumMonat))} im Monat, die du noch nicht eingetragen hast.` : r.vorschlaege.length ? "Kennst du alle schon." : "Nimm am besten die letzten drei Monate oder mehr."}</p>
    ${r.funde && an("radar") ? `<button class="card radarteaser hot" data-go="radar">${RADAR_MINI}<span class="grow"><b>Geld-Radar: ${r.funde === 1 ? "ein neuer Fund" : `${r.funde} neue Funde`}</b><span class="muted small">Ich habe beim Durchsehen Geld für dich entdeckt.</span></span><span class="chev">›</span></button>` : ""}
    <div class="list sugglist">${r.vorschlaege.map((v, i) => { const [bg, fg] = katColor(v.category); return `<label class="card sugg ${v.bekannt ? "known" : ""}"><input type="checkbox" data-i="${i}" ${v.bekannt ? "" : "checked"}>
      <span class="initial" style="background:${bg};color:${fg}" aria-hidden="true">${esc(v.name.charAt(0).toUpperCase())}</span>
      <span class="grow"><b>${esc(v.name)}</b><span class="muted small">${esc(kategorien[v.category] ?? "Sonstiges")} · ${v.anzahl}× abgebucht${v.bekannt ? " · schon eingetragen" : ""}</span></span>
      <span class="vprice"><b>${esc(eur(v.amountCents))}</b><span>${esc(BILLING[v.billing])}</span></span></label>`; }).join("")}</div>
    <p class="muted small">Die Buchungen selbst sind schon wieder vergessen. Gespeichert wird nur, was du übernimmst. Laufzeit und Frist trägst du danach beim Vertrag ein.</p>
    ${r.vorschlaege.length ? `<div class="decide sticky"><button class="primary" id="take">Übernehmen</button></div>` : ""}`;
  document.getElementById("back").onclick = () => go("vertraege");
  $app.querySelectorAll("[data-go]").forEach((el) => el.onclick = () => go(el.dataset.go));
  const take = document.getElementById("take");
  const label = () => { const n = $app.querySelectorAll("[data-i]:checked").length; take.textContent = n ? `${n} übernehmen` : "Nichts ausgewählt"; take.disabled = !n; };
  if (take) {
    $app.querySelectorAll("[data-i]").forEach((c) => c.onchange = () => { haptic(); label(); }); label();
    take.onclick = async () => {
      take.disabled = true;
      const chosen = [...$app.querySelectorAll("[data-i]:checked")].map((c) => r.vorschlaege[Number(c.dataset.i)]);
      for (const v of chosen) await api("/api/vertraege", { method: "POST", body: { name: v.name, provider: v.provider, category: v.category, amountCents: v.amountCents, billing: v.billing, source: "konto" } });
      const m = chosen.reduce((s, v) => s + Math.round(v.amountCents / { monat: 1, quartal: 3, halbjahr: 6, jahr: 12 }[v.billing]), 0);
      reward(chosen.length === 1 ? "Eingetragen." : `${chosen.length} eingetragen.`, `${eur(m)} im Monat sind jetzt im Blick.`, { after: () => go("vertraege") });
    };
  }
}

/** Bank auswählen, dann weiter zum Login bei der Bank. */
async function bankWahl() {
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button><span class="needs">Bank verbinden</span></div>
    <h1>Welche ${scrib("Bank", "var(--p-blue)")}?</h1>
    <p class="lead small-lead">Du meldest dich gleich direkt bei deiner Bank an. Pearl sieht nur deine Umsätze, nie dein Passwort, und kann nichts überweisen. Die Freigabe gilt 180 Tage.</p>
    <input id="bsuche" type="search" placeholder="Bank suchen, z. B. Sparkasse Köln" autocomplete="off">
    <div id="blist" class="banklist"><p class="muted">Lade Banken …</p></div>`;
  document.getElementById("back").onclick = () => go("vertraege");
  let banken = [];
  try { banken = (await api("/api/bank/banken?land=DE")).banken; } catch (err) { document.getElementById("blist").innerHTML = `<p class="err">${esc(err.message)}</p>`; return; }
  const TOP = ["Sparkasse", "Volksbank", "DKB", "ING", "Deutsche Bank", "Commerzbank", "Postbank", "comdirect", "N26", "Revolut", "Trade Republic"];
  const list = document.getElementById("blist");
  const render = (q) => {
    const t = q.trim().toLowerCase();
    const hits = (t ? banken.filter((b) => b.name.toLowerCase().includes(t)) : banken.filter((b) => TOP.some((x) => b.name.toLowerCase().startsWith(x.toLowerCase())))).slice(0, 40);
    list.innerHTML = hits.map((b) => `<button class="bankrow" data-bank="${esc(b.name)}" data-land="${esc(b.country || "DE")}"><span class="initial">${esc(b.name.charAt(0))}</span><span>${esc(b.name)}${b.country && b.country !== "DE" ? ` <small class="muted">${esc(b.country)}</small>` : ""}</span><span class="chev">›</span></button>`).join("")
      || `<p class="muted">Keine Bank gefunden. Versuch einen kürzeren Namen.</p>`;
    list.querySelectorAll("[data-bank]").forEach((el) => el.onclick = async () => {
      haptic(); el.disabled = true;
      try { const { url } = await api("/api/bank/verbinden", { method: "POST", body: { bank: el.dataset.bank, land: el.dataset.land || "DE" } }); location.href = url; }
      catch (err) { el.disabled = false; alert(err.message); }
    });
  };
  render("");
  document.getElementById("bsuche").oninput = (e) => render(e.target.value);
}

// ---------- Suche über alles ----------
const SUCH_TYP = { dokument: "Post", vertrag: "Vertrag", aufgabe: "Aufgabe" };
const SUCH_ICON = {
  dokument: `<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg>`,
  vertrag: `<svg viewBox="0 0 24 24"><path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>`,
  aufgabe: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/></svg>`,
};
let sucheLetzte = "";
function suche(alsTab = false) {
  const back = location.hash.slice(1) || "jetzt";
  $app.innerHTML = `${alsTab ? `<div class="top"><b>Suche</b><div class="row"><button class="avatar" data-avatar aria-label="Profil und Einstellungen">${esc((me?.displayName || me?.email || "?").trim().charAt(0).toUpperCase())}</button></div></div>` : `<div class="top"><button class="back" id="back">‹ Zurück</button><span class="needs">Suche</span></div>`}
    ${alsTab ? "" : `<h1>Was ${scrib("suchst", "var(--p-lav)")} du?</h1>`}
    <input id="squery" type="search" placeholder="Absender, Betrag, Vertragsnummer, Stichwort" autocomplete="off" enterkeyhint="search" value="${esc(sucheLetzte)}">
    <div id="sres" class="sres"></div>${alsTab ? `<div id="sammlungen"></div>` : ""}`;
  document.getElementById("back")?.addEventListener("click", () => go(back));
  if (alsTab) sammlungen(document.getElementById("sammlungen")).catch(() => {});
  const input = document.getElementById("squery");
  const res = document.getElementById("sres");
  const leer = `<div class="chips">${["Versicherung", "Rechnung", "Kündigung", "Finanzamt"].map((x) => `<button class="chip" data-q="${esc(x)}">${esc(x)}</button>`).join("")}</div>`;
  const hl = (text, q) => {
    let out = esc(text);
    for (const w of q.toLowerCase().split(/\s+/).filter((x) => x.length >= 2).slice(0, 6)) {
      const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"), "gi");
      out = out.replace(re, (m) => `<mark>${m}</mark>`);
    }
    return out;
  };
  const zeile = (t, q) => {
    const meta = t.typ === "dokument" ? [t.art, t.von && t.von !== t.titel ? t.von : null, fmtDate(t.datum), t.aussortiert ? "aussortiert" : t.bereich, t.aehnlich ? "passt inhaltlich" : null]
      : t.typ === "vertrag" ? [t.von && t.von !== t.titel ? t.von : null, t.betragCents ? `${eur(t.betragCents)} ${BILLING[t.takt] ?? ""}`.trim() : null, t.status === "aktiv" ? null : t.status === "gekuendigt" ? "gekündigt" : "beendet"]
      : [t.datum ? `fällig ${fmtDate(t.datum)}` : null, t.status === "offen" ? null : t.status, t.betragCents ? eur(t.betragCents) : null, t.bereich];
    return `<button class="srow" data-typ="${t.typ}" data-id="${esc(t.id)}"${t.dokument ? ` data-dok="${esc(t.dokument)}"` : ""}>
      <span class="sico s-${t.typ}" aria-hidden="true">${SUCH_ICON[t.typ]}</span>
      <span class="grow"><span class="stitle">${hl(t.titel, q)}</span>
        <span class="muted small">${esc([SUCH_TYP[t.typ], ...meta].filter(Boolean).join(" · "))}</span>
        ${t.ausschnitt ? `<span class="ssnip">${hl(t.ausschnitt, q)}</span>` : ""}</span>
      <span class="chev">›</span></button>`;
  };
  let timer = null, nr = 0;
  const run = async () => {
    const q = input.value.trim();
    sucheLetzte = q;
    if (q.length < 2) { res.innerHTML = leer; wire(); return; }
    const my = ++nr;
    let r;
    try { r = await api(`/api/suche?q=${encodeURIComponent(q)}`); } catch (err) { res.innerHTML = `<p class="err">${esc(err.message)}</p>`; return; }
    if (my !== nr) return;
    const n = r.treffer.length;
    res.innerHTML = n ? `<p class="muted small">${n === 50 ? "Die 50 besten Treffer" : n === 1 ? "Ein Treffer" : `${n} Treffer`}</p>${r.treffer.map((t) => zeile(t, q)).join("")}`
      : `<p class="muted">Nichts gefunden zu „${esc(q)}". Versuch ein einzelnes Stichwort.</p>`;
    wire();
    stagger();
  };
  const wire = () => {
    res.querySelectorAll("[data-q]").forEach((el) => el.onclick = () => { input.value = el.dataset.q; run(); });
    res.querySelectorAll(".srow").forEach((el) => el.onclick = () => {
      haptic();
      const { typ, id, dok } = el.dataset;
      if (typ === "dokument") window.open(`/api/documents/${id}/file`, "_blank");
      else if (typ === "vertrag") { pendingVertrag = id; go("vertraege"); }
      else if (dok) window.open(`/api/documents/${dok}/file`, "_blank");
      else go("zeit");
    });
  };
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 220); };
  input.onkeydown = (e) => { if (e.key === "Enter") { clearTimeout(timer); run(); input.blur(); } };
  run();
  if (!alsTab) setTimeout(() => input.focus(), 50);
}

/** Unter der Suche: alle Sammlungen über alle Bereiche, je mit einer Zeile Stand. */
async function sammlungen(host) {
  const [vt, zl, vl, tr, hh, rd] = await Promise.all([api("/api/vertraege").catch(() => null), an("ziele") ? api("/api/ziele").catch(() => null) : null, api("/api/vorhaben").catch(() => null),
    an("tresor") ? api("/api/tresor").catch(() => null) : null, an("haushalt") ? api("/api/haushalt").catch(() => null) : null, an("radar") && frei("radar") ? api("/api/radar").catch(() => null) : null]);
  if (!host?.isConnected) return;
  const zeile = (go_, titel, sub) => `<button class="item sammelzeile" data-go="${go_}"><span class="grow"><b>${esc(titel)}</b><span class="muted small">${esc(sub)}</span></span><span class="chev" aria-hidden="true">›</span></button>`;
  const vf = vt?.naechsteFrist;
  const zeilen = [
    zeile("eingang", "Eingang", "Post und Dokumente, auch Aussortiertes"),
    zeile("vertraege", "Verträge und Fixkosten", vt?.summe.anzahl ? `${vt.summe.anzahl} laufend, ${Math.round(vt.summe.monatlichCents / 100)} € im Monat${vf ? `, nächste Frist ${fristText(vf)}` : ""}` : "Noch keine eingetragen"),
    zl ? zeile("ziele", "Ziele und Wünsche", (() => { const n = zl.ziele.filter((z) => !z.archiviert && !z.erreicht).length; return n ? `${n} aktiv` : "Aufschreiben, dranbleiben"; })()) : "",
    vl ? zeile("vorhaben", "Vorhaben", (() => { const a = vl.vorhaben.filter((v) => !v.archiviert); return a.length ? a.map((v) => v.titel).slice(0, 2).join(", ") : "Gemeinsam etwas planen"; })()) : "",
    tr ? zeile("tresor", "Tresor", tr.items.length ? `${tr.items.length} ${tr.items.length === 1 ? "Dokument" : "Dokumente"} sicher verwahrt` : "Ausweis, Pass, Führerschein") : "",
    hh ? zeile("haushalt", "Haushalt", hh.haushalt ? hh.haushalt.name : "Kosten und Aufgaben teilen") : "",
    rd ? zeile("radar", "Geld-Radar", "Geld, das dir zusteht") : "",
  ].filter(Boolean).join("");
  host.innerHTML = `<h2 class="plain">Über alle Bereiche</h2><div class="card list sammel">${zeilen}</div>`;
  host.querySelectorAll("[data-go]").forEach((el) => el.onclick = () => { haptic(); go(el.dataset.go); });
}

// ---------- Geld-Radar ----------
const RADAR_MINI = `<span class="radar mini" aria-hidden="true"><i class="sweep"></i><i class="blip" style="--x:64%;--y:30%"></i><i class="blip" style="--x:30%;--y:62%;--d:1.1s"></i></span>`;
const FUND_ART = {
  doppelt: ["Doppelt abgebucht", "var(--rose)", "var(--i-rose)"],
  preiserhoehung: ["Teurer geworden", "var(--lav)", "var(--i-lav)"],
  gebuehren: ["Kontogebühren", "var(--blue)", "var(--i-blue)"],
  mahngebuehr: ["Mahngebühren", "var(--rose)", "var(--i-rose)"],
  bestandskunde: ["Lange dabei", "var(--mint)", "var(--i-mint)"],
  anspruch: ["Könnte dir zustehen", "var(--mint)", "var(--i-mint)"],
};
const fundBetrag = (f) => f.art === "anspruch" ? "Prüfen lohnt" : f.betragCents ? (f.proJahr ? `${eur(f.betragCents)} im Jahr` : `${eur(f.betragCents)} zurück`) : "Preis prüfen";
const TRESOR_ICON = `<svg class="tresoricon" viewBox="0 0 48 48" aria-hidden="true"><rect x="6" y="8" width="36" height="32" rx="7" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="24" cy="24" r="7" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M24 17v3M24 28v3M17 24h3M28 24h3" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M12 40v3M36 40v3" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;
const HAUS_ICON = `<svg class="tresoricon hausicon" viewBox="0 0 48 48" aria-hidden="true"><path d="M8 22 24 9l16 13v16a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><circle cx="19" cy="28" r="3.4" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="29" cy="28" r="3.4" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M14 39c.8-3.5 2.6-5.3 5-5.3s4.2 1.8 5 5.3M24 39c.8-3.5 2.6-5.3 5-5.3s4.2 1.8 5 5.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
function haushaltTeaser(hh) {
  if (!hh.haushalt) return `<button class="card radarteaser hhteaser" data-go="haushalt">${HAUS_ICON}<span class="grow"><span class="label">Gemeinsamer Haushalt</span><b>WG oder zu zweit?</b><span class="muted small">Teilt Fixkosten und Putzplan. Alles andere bleibt privat.</span></span><span class="chev" aria-hidden="true">›</span></button>`;
  const ich = hh.anteile.find((a) => a.userId === hh.ich);
  const offen = hh.aufgaben.filter((a) => !a.erledigt && a.zustaendig === hh.ich).length;
  return `<button class="card radarteaser hhteaser" data-go="haushalt">${HAUS_ICON}<span class="grow"><span class="label">${esc(hh.haushalt.name)}</span><b>${ich ? `Dein Anteil: ${esc(eur(ich.anteilCents))} im Monat` : "Euer Haushalt"}</b><span class="muted small">${esc(hh.mitglieder.map((m) => m.ich ? "du" : m.name).join(", "))}${hh.alle.length > 1 ? ` · ${hh.alle.length} Haushalte` : ""}${offen ? ` · ${offen} ${offen === 1 ? "Aufgabe" : "Aufgaben"} bei dir` : ""}</span></span><span class="chev" aria-hidden="true">›</span></button>`;
}
const TAKT_TEXT = { monat: "im Monat", quartal: "im Quartal", halbjahr: "im Halbjahr", jahr: "im Jahr" };
const WDH_TEXT = { woche: "jede Woche", zwei_wochen: "alle 2 Wochen", monat: "jeden Monat" };
let hhAktiv = null;
const HH_ART = { wg: "WG", paar: "Zu zweit", familie: "Familie" };
async function haushalt(state, { neu = false } = {}) {
  const r = state ?? await api(`/api/haushalt${hhAktiv ? `?haushalt=${encodeURIComponent(hhAktiv)}` : ""}`);
  hhAktiv = r.haushalt?.id ?? null;
  const back = () => { if (neu && r.haushalt) return haushalt(); go(hub); };
  if (!r.haushalt || neu) {
    $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button></div>
      <h1>${neu ? "Noch ein" : "Gemeinsamer"} ${scrib("Haushalt", "var(--p-mint)")}</h1>
      <p class="lead small-lead">${neu ? "Zum Beispiel die WG und daneben ein Haushalt mit deinem Partner. Jeder Haushalt sieht nur seine eigenen Posten und Aufgaben." : "Für die WG, für euch zwei oder die Familie. Ihr teilt nur, was ihr hier eintragt: Fixkosten und Aufgaben. Briefe, Verträge und alles andere bleiben bei jedem privat."}</p>
      <section class="card"><h3>Haushalt gründen</h3><form id="hhneu" class="vform"><div class="chips">${Object.entries(HH_ART).map(([k, v], i) => `<label class="chip"><input type="radio" name="art" value="${k}" ${i === 0 ? "checked" : ""} hidden>${v}</label>`).join("")}</div>
        <div class="row nowrap"><input name="name" maxlength="60" placeholder="z. B. WG Südstadt"><button class="primary">Gründen</button></div></form></section>
      <section class="card"><h3>Du hast einen Code bekommen?</h3><form id="hhjoin" class="row nowrap"><input name="code" maxlength="12" placeholder="CODE" autocapitalize="characters" autocomplete="off"><button>Beitreten</button></form></section>
      <div class="err" id="hherr"></div>`;
    document.getElementById("back").onclick = back;
    const syncArt = () => $app.querySelectorAll("#hhneu label.chip").forEach((l) => l.classList.toggle("on", l.querySelector("input").checked));
    $app.querySelectorAll('#hhneu [name="art"]').forEach((i) => i.onchange = () => { haptic(); syncArt(); }); syncArt();
    document.getElementById("hhneu").onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target); try { haptic(); haushalt(await api("/api/haushalt", { method: "POST", body: { name: f.get("name"), art: f.get("art") } })); } catch (err) { document.getElementById("hherr").textContent = err.message; } };
    document.getElementById("hhjoin").onsubmit = async (e) => { e.preventDefault(); try { const n = await api("/api/haushalt/beitreten", { method: "POST", body: { code: new FormData(e.target).get("code") } }); haptic("leicht"); chime("fertig"); haushalt(n); } catch (err) { document.getElementById("hherr").textContent = err.message; } };
    return;
  }
  const name = (id) => id === r.ich ? "du" : r.mitglieder.find((m) => m.id === id)?.name ?? "jemand";
  const Name = (id) => { const n = name(id); return n.charAt(0).toUpperCase() + n.slice(1); };
  const ich = r.anteile.find((a) => a.userId === r.ich);
  const ausgleich = r.ausgleich.filter((x) => x.von === r.ich || x.an === r.ich);
  const offen = r.aufgaben.filter((a) => !a.erledigt), erledigt = r.aufgaben.filter((a) => a.erledigt);
  const heuteIso = new Date().toISOString().slice(0, 10);
  const aufgabe = (a) => `<div class="item hhtask ${a.erledigt ? "done" : ""}">
      <button class="hhcheck" data-hhdone="${esc(a.id)}" aria-label="${a.erledigt ? "Wieder öffnen" : "Erledigt"}">${a.erledigt ? "✓" : ""}</button>
      <div class="grow"><b>${esc(a.titel)}</b><div class="muted small">${esc([a.faellig ? (a.faellig < heuteIso && !a.erledigt ? `überfällig seit ${fmtDate(a.faellig)}` : fmtDate(a.faellig)) : null, a.wiederholung ? WDH_TEXT[a.wiederholung] : null, a.erledigt ? `erledigt von ${name(a.erledigtVon)}` : null].filter(Boolean).join(" · "))}</div></div>
      ${a.erledigt ? "" : `<button class="chip small ${a.zustaendig === r.ich ? "on" : ""}" data-hhwer="${esc(a.id)}">${esc(a.zustaendig ? Name(a.zustaendig) : "Wer?")}</button>`}</div>`;
  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button></div>
    ${r.alle.length > 1 ? `<div class="chips hhwahl">${r.alle.map((h) => `<button class="chip ${h.id === r.haushalt.id ? "on" : ""}" data-hhwahl="${esc(h.id)}">${esc(h.name)}</button>`).join("")}</div>` : ""}
    <h1>${esc(r.haushalt.name)}</h1>
    <div class="hhleute">${r.mitglieder.map((m) => `<span class="hhperson ${m.ich ? "ich" : ""}"><span class="initial">${esc(m.name.charAt(0).toUpperCase())}</span>${esc(m.ich ? "Du" : m.name)}</span>`).join("")}<button class="chip" id="hhinvite">+ Einladen</button></div>
    <div id="hhcode"></div>
    <section class="card hhgeld">
      <span class="label">Gemeinsame Fixkosten</span>
      <div class="vsum small"><b>${esc(eur(r.summeCents))}</b><span>im Monat</span></div>
      ${ich ? `<p>Dein Anteil: <b>${esc(eur(ich.anteilCents))}</b> im Monat${r.mitglieder.length > 1 ? `, gleich geteilt durch ${r.mitglieder.length}` : ""}.</p>` : ""}
      ${ausgleich.map((x) => `<p class="hhausgleich">${x.von === r.ich ? `Du überweist ${esc(Name(x.an))} <b>${esc(eur(x.cents))}</b> im Monat.` : `${esc(Name(x.von))} überweist dir <b>${esc(eur(x.cents))}</b> im Monat.`}</p>`).join("")}
      <div class="list">${r.posten.map((p) => `<div class="item"><div class="grow"><b>${esc(p.titel)}</b><div class="muted small">${esc([p.anbieter, `${eur(p.betragCents)} ${TAKT_TEXT[p.takt]}`, p.bezahltVon ? `zahlt ${name(p.bezahltVon)}` : null].filter(Boolean).join(" · "))}</div></div><button class="ghost small" data-hhpdel="${esc(p.id)}" aria-label="Entfernen">×</button></div>`).join("") || `<p class="muted">Noch nichts eingetragen. Miete, Strom, Internet, Rundfunkbeitrag?</p>`}</div>
      <details class="hhadd"><summary>Posten hinzufügen</summary>
        <form id="hhposten" class="vform">
          <label>Wofür?<input name="titel" maxlength="120" required placeholder="z. B. Miete"></label>
          <div class="two"><label>Betrag in €<input name="betrag" inputmode="decimal" required placeholder="900"></label>
            <label>Takt<select name="takt"><option value="monat">monatlich</option><option value="quartal">vierteljährlich</option><option value="halbjahr">halbjährlich</option><option value="jahr">jährlich</option></select></label></div>
          <label>Wer zahlt?<select name="bezahltVon">${r.mitglieder.map((m) => `<option value="${esc(m.id)}" ${m.ich ? "selected" : ""}>${esc(m.ich ? "Ich" : m.name)}</option>`).join("")}</select></label>
          <button class="primary">Eintragen</button></form>
        <div id="hhvertraege"></div></details>
    </section>
    <h2 class="plain">Aufgaben</h2>
    <section class="card list">${offen.map(aufgabe).join("") || `<p class="muted">Nichts offen. Ein Putzplan reihum?</p>`}
      <details class="hhadd"><summary>Aufgabe hinzufügen</summary>
        <form id="hhaufgabe" class="vform">
          <label>Was?<input name="titel" maxlength="120" required placeholder="z. B. Bad putzen"></label>
          <div class="two"><label>Wann?<input type="date" name="faellig"></label>
            <label>Wiederholen<select name="wiederholung"><option value="">einmalig</option><option value="woche">jede Woche, reihum</option><option value="zwei_wochen">alle 2 Wochen, reihum</option><option value="monat">jeden Monat, reihum</option></select></label></div>
          <button class="primary">Hinzufügen</button></form></details></section>
    ${erledigt.length ? `<h2 class="plain">Zuletzt erledigt</h2><section class="card list">${erledigt.map(aufgabe).join("")}</section>` : ""}
    <p class="muted small vnote">Pearl rechnet nur aus, wer wem wie viel schuldet. Überweisen tut ihr selbst. Du kannst den Haushalt jederzeit verlassen, deine privaten Daten sind davon nie betroffen.</p>
    <div class="row small">${r.alle.length < 5 ? `<button id="hhnoch">Weiteren Haushalt gründen oder beitreten</button>` : ""}<button class="ghost" id="hhleave">Haushalt verlassen</button></div>
    <div class="err" id="hherr"></div>`;
  const err = (e) => { document.getElementById("hherr").textContent = e.message; };
  const run = async (fn) => { try { haptic(); haushalt(await fn()); } catch (e) { err(e); } };
  document.getElementById("back").onclick = back;
  const hid = r.haushalt.id;
  $app.querySelectorAll("[data-hhwahl]").forEach((b) => b.onclick = () => { haptic(); hhAktiv = b.dataset.hhwahl; haushalt(); });
  document.getElementById("hhnoch")?.addEventListener("click", () => { haptic(); haushalt(r, { neu: true }); });
  document.getElementById("hhinvite").onclick = async () => {
    try {
      const c = await api("/api/haushalt/einladung", { method: "POST", body: { haushalt: hid } }); haptic();
      document.getElementById("hhcode").innerHTML = `<section class="card hhcodebox"><p class="muted">Gib diesen Code der Person, die mit einziehen soll. Er gilt 7 Tage und nur einmal.</p><b class="bcode">${esc(c.code)}</b></section>`;
    } catch (e) { err(e); }
  };
  document.getElementById("hhposten").onsubmit = (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    const cents = Math.round(parseFloat(String(f.betrag).replace(/\./g, "").replace(",", ".")) * 100);
    run(() => api("/api/haushalt/posten", { method: "POST", body: { haushalt: hid, titel: f.titel, betragCents: cents, takt: f.takt, bezahltVon: f.bezahltVon } })); };
  document.getElementById("hhaufgabe").onsubmit = (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    run(() => api("/api/haushalt/aufgaben", { method: "POST", body: { haushalt: hid, titel: f.titel, faellig: f.faellig || null, wiederholung: f.wiederholung || null } })); };
  $app.querySelectorAll("[data-hhpdel]").forEach((b) => b.onclick = () => run(() => api(`/api/haushalt/posten/${b.dataset.hhpdel}`, { method: "DELETE" })));
  $app.querySelectorAll("[data-hhdone]").forEach((b) => b.onclick = () => { const a = r.aufgaben.find((x) => x.id === b.dataset.hhdone); if (!a.erledigt) chime("erledigt");
    run(() => api(`/api/haushalt/aufgaben/${a.id}`, { method: "PATCH", body: { erledigt: !a.erledigt } })); });
  $app.querySelectorAll("[data-hhwer]").forEach((b) => b.onclick = () => {
    const a = r.aufgaben.find((x) => x.id === b.dataset.hhwer);
    const ids = r.mitglieder.map((m) => m.id), i = ids.indexOf(a.zustaendig);
    run(() => api(`/api/haushalt/aufgaben/${a.id}`, { method: "PATCH", body: { zustaendig: ids[(i + 1) % ids.length] } }));
  });
  document.getElementById("hhleave").onclick = (e) => { const b = e.currentTarget; if (b.dataset.sicher !== "1") { b.dataset.sicher = "1"; b.textContent = "Sicher? Nochmal tippen"; return; }
    hhAktiv = null; run(() => api("/api/haushalt/verlassen", { method: "POST", body: { haushalt: hid } })); };
  // Eigene Verträge mit Betrag zum Teilen anbieten
  api("/api/vertraege").then((v) => {
    const host = document.getElementById("hhvertraege"); if (!host) return;
    const list = v.vertraege.filter((k) => k.status === "aktiv" && k.amountCents);
    if (!list.length) return;
    host.innerHTML = `<p class="muted small">Oder einen deiner Verträge teilen. Nur Name und Betrag werden sichtbar.</p><div class="chips">${list.map((k) => `<button class="chip" data-hhv="${esc(k.id)}">+ ${esc(k.name)}</button>`).join("")}</div>`;
    host.querySelectorAll("[data-hhv]").forEach((b) => b.onclick = () => run(() => api("/api/haushalt/posten", { method: "POST", body: { haushalt: hid, vertragId: b.dataset.hhv } })));
  }).catch(() => {});
}

// ---------- Gemeinsame Vorhaben ----------
const VORHABEN_ICON = `<svg class="tresoricon vhicon" viewBox="0 0 48 48" aria-hidden="true"><path d="M10 38c6-1 9-5 12-10s6-11 16-14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1 5.2"/><circle cx="10" cy="38" r="3.6" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M33 7h8v8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M41 7 31 17" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;
const VH_SVG = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const VH_TYP = {
  umzug: ["Umzug", VH_SVG('<path d="M3.5 8 12 4l8.5 4v8L12 20l-8.5-4Z"/><path d="M3.5 8 12 12l8.5-4M12 12v8"/>')],
  urlaub: ["Urlaub", VH_SVG('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.3 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.3-3.5-8.5s1.1-6.1 3.5-8.5Z"/>')],
  sonstiges: ["Etwas anderes", VH_SVG('<path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>')],
};
const zeitraum = (s, e) => !s ? "Noch kein Datum" : e && e !== s ? `${fmtDate(s)} bis ${fmtDate(e)}` : fmtDate(s);
const bisDahin = (s) => { if (!s) return ""; const d = Math.round((new Date(`${s}T00:00:00`) - new Date(new Date().toDateString())) / 86_400_000); return d > 1 ? `noch ${d} Tage` : d === 1 ? "morgen" : d === 0 ? "heute" : ""; };
function vorhabenTeaser(vl) {
  const aktiv = vl.vorhaben.filter((v) => !v.archiviert);
  if (!aktiv.length) return `<button class="card radarteaser vhteaser" data-go="vorhaben">${VORHABEN_ICON}<span class="grow"><span class="label">Gemeinsame Vorhaben</span><b>Umzug oder Urlaub mit anderen?</b><span class="muted small">Ein Plan für alle, per Link. Pearl denkt für dich an Ummelden, Verträge und Ausweis.</span></span><span class="chev" aria-hidden="true">›</span></button>`;
  const v = aktiv[0];
  return `<button class="card radarteaser vhteaser" data-go="vorhaben">${VORHABEN_ICON}<span class="grow"><span class="label">${aktiv.length > 1 ? `${aktiv.length} Vorhaben` : esc(v.typName)}</span><b>${esc(v.titel)}</b><span class="muted small">${esc([zeitraum(v.start, v.ende), bisDahin(v.start), v.leute > 1 ? `${v.leute} Leute` : null, v.offen ? `${v.offen} offen` : null].filter(Boolean).join(" · "))}</span></span><span class="chev" aria-hidden="true">›</span></button>`;
}
async function vorhaben() {
  const vl = await api("/api/vorhaben");
  const karte = (v) => `<button class="card vhkarte ${v.archiviert ? "alt" : ""}" data-vh="${esc(v.id)}"><span class="vhtyp">${VH_TYP[v.typ][1]}</span>
      <span class="grow"><b>${esc(v.titel)}</b><span class="muted small">${esc([zeitraum(v.start, v.ende), v.archiviert ? null : bisDahin(v.start), v.leute > 1 ? `${v.leute} Leute` : "nur du"].filter(Boolean).join(" · "))}</span></span>
      ${v.archiviert ? `<span class="zpill">abgeschlossen</span>` : ""}</button>`;
  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button></div>
    <h1>Gemeinsame ${scrib("Vorhaben", "var(--p-blue)")}</h1>
    <p class="lead small-lead vhlead">Ein Umzug, ein Urlaub: ein Plan für alle Beteiligten, per Link geteilt. Was nur dich betrifft, wie deine Verträge oder dein Ausweis, bleibt bei dir.</p>
    ${vl.vorhaben.map(karte).join("")}
    <section class="card"><h3>Neues Vorhaben</h3>
      <form id="vhneu" class="vform">
        <div class="chips">${Object.entries(VH_TYP).map(([k, [l, e]], i) => `<label class="chip ${i === 0 ? "on" : ""}"><input type="radio" name="typ" value="${k}" ${i === 0 ? "checked" : ""} hidden>${e} ${l}</label>`).join("")}</div>
        <label>Wie heißt es?<input name="titel" maxlength="120" placeholder="z. B. Umzug nach Köln"></label>
        <label>Wohin?<input name="ort" maxlength="120" placeholder="Ort, optional"></label>
        <div class="two"><label><span id="vhstartl">Umzugstag</span><input type="date" name="start"></label><label id="vhendel" hidden>Bis<input type="date" name="ende"></label></div>
        <button class="primary">Anlegen</button>
      </form></section>
    <p class="muted small vnote">Kosten werden hier nur notiert und fair aufgeteilt. Überweisen tut ihr selbst.</p>
    <div class="err" id="vherr"></div>`;
  document.getElementById("back").onclick = () => go(hub);
  $app.querySelectorAll("[data-vh]").forEach((b) => b.onclick = () => { haptic(); go(`vorhaben/${b.dataset.vh}`); });
  const f = document.getElementById("vhneu");
  const sync = () => {
    const typ = f.typ.value;
    f.querySelectorAll("label.chip").forEach((l) => l.classList.toggle("on", l.querySelector("input").checked));
    document.getElementById("vhstartl").textContent = typ === "umzug" ? "Umzugstag" : typ === "urlaub" ? "Abreise" : "Wann?";
    document.getElementById("vhendel").hidden = typ === "umzug";
    f.titel.placeholder = typ === "umzug" ? "z. B. Umzug nach Köln" : typ === "urlaub" ? "z. B. Lissabon mit Jonas" : "z. B. Hochzeit von Lea";
  };
  f.querySelectorAll('[name="typ"]').forEach((i) => i.onchange = () => { haptic(); sync(); });
  sync();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    try {
      haptic();
      const r = await api("/api/vorhaben", { method: "POST", body: { typ: d.typ, titel: d.titel || undefined, ort: d.ort || undefined, start: d.start || null, ende: d.typ === "umzug" ? null : d.ende || null } });
      chime("fertig");
      history.replaceState(null, "", `#vorhaben/${r.vorhaben.id}`);
      vorhabenDetail(r.vorhaben.id, r);
    } catch (err) { document.getElementById("vherr").textContent = err.message; }
  };
}
/** Album im Vorhaben: Fotos nur für die, die dabei sind. */
async function vhAlbum(vid, leute) {
  const box = document.getElementById("vhalbum");
  if (!box) return;
  let d;
  try { d = await api(`/api/vorhaben/${vid}/fotos`); } catch (e) { box.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; return; }
  if (!document.body.contains(box)) return;
  box.innerHTML = `${d.fotos.length ? `<div class="vhfotos">${d.fotos.map((f) => `<button class="vhfoto" data-foto="${esc(f.id)}" data-mein="${f.vonMir ? 1 : 0}" aria-label="Foto ansehen"><img src="/api/vorhaben/fotos/${esc(f.id)}" alt="" loading="lazy"></button>`).join("")}</div>` : ""}
    <div class="row vhalbumfuss"><span class="muted small grow">${d.fotos.length ? `${d.fotos.length} ${d.fotos.length === 1 ? "Foto" : "Fotos"} · ` : ""}${leute > 1 ? "nur für euch sichtbar" : "nur für die, die dabei sind"}</span>
      <label class="chip vhfotoplus">Fotos hinzufügen<input type="file" accept="image/*" multiple hidden id="vhfotoin"></label></div><div class="err" id="vhfotoerr"></div>`;
  document.getElementById("vhfotoin").onchange = async (e) => {
    const files = [...e.target.files].slice(0, 30);
    const label = box.querySelector(".vhfotoplus");
    for (let i = 0; i < files.length; i++) {
      label.firstChild.textContent = `Lädt ${i + 1} von ${files.length} …`;
      const fd = new FormData(); fd.append("file", files[i]);
      const res = await fetch(`/api/vorhaben/${vid}/fotos`, { method: "POST", headers: { "x-lotse": "1" }, body: fd });
      if (!res.ok) { document.getElementById("vhfotoerr").textContent = (await res.json().catch(() => ({}))).error ?? "Das Foto ließ sich nicht hochladen."; break; }
    }
    haptic(); vhAlbum(vid, leute);
  };
  for (const b of box.querySelectorAll("[data-foto]")) b.onclick = () => {
    haptic();
    const o = document.createElement("div");
    o.className = "vhgross";
    o.innerHTML = `<img src="/api/vorhaben/fotos/${esc(b.dataset.foto)}" alt=""><div class="row">${b.dataset.mein === "1" ? `<button class="ghost" data-weg>Löschen</button>` : ""}<button class="primary" data-zu>Schließen</button></div>`;
    document.body.appendChild(o);
    o.querySelector("[data-zu]").onclick = () => o.remove();
    o.querySelector("[data-weg]")?.addEventListener("click", async () => { await api(`/api/vorhaben/fotos/${b.dataset.foto}`, { method: "DELETE" }); o.remove(); vhAlbum(vid, leute); });
  };
}

async function vorhabenDetail(vid, state) {
  const r = state ?? await api(`/api/vorhaben/${encodeURIComponent(vid)}`);
  const v = r.vorhaben;
  const name = (id) => id === r.ich ? "du" : r.mitglieder.find((m) => m.id === id)?.name ?? "jemand";
  const Name = (id) => { const n = name(id); return n.charAt(0).toUpperCase() + n.slice(1); };
  const heuteIso = new Date().toISOString().slice(0, 10);
  const offen = r.schritte.filter((s) => !s.erledigt), erledigt = r.schritte.filter((s) => s.erledigt);
  const ausgleich = r.ausgleich.filter((x) => x.von === r.ich || x.an === r.ich);
  const ich = r.anteile.find((a) => a.userId === r.ich);
  const hOffen = r.meineHinweise.filter((h) => !h.erledigt);
  const gefragt = localStorage.getItem(`vh-hinweise-${v.id}`) === "1";
  const hinweis = (h) => `<details class="item vhhinweis"><summary><b>${esc(h.titel)}</b><span class="muted small">${esc(h.faellig ? `bis ${fmtDate(h.faellig)}` : "")}</span></summary>${h.text ? `<div class="small">${esc(h.text.replace(/ \(Aus dem Vorhaben.*\)$/, ""))}</div>` : ""}</details>`;
  const schritt = (s) => `<div class="item hhtask ${s.erledigt ? "done" : ""}">
      <button class="hhcheck" data-vhdone="${esc(s.id)}" aria-label="${s.erledigt ? "Wieder öffnen" : "Erledigt"}">${s.erledigt ? "✓" : ""}</button>
      <div class="grow"><b>${esc(s.titel)}</b><div class="muted small">${esc([s.faellig ? (s.faellig < heuteIso && !s.erledigt ? `überfällig seit ${fmtDate(s.faellig)}` : fmtDate(s.faellig)) : null, s.erledigt ? `erledigt von ${name(s.erledigtVon)}` : null].filter(Boolean).join(" · "))}</div></div>
      ${s.erledigt ? "" : `<button class="chip small ${s.zustaendig === r.ich ? "on" : ""}" data-vhwer="${esc(s.id)}">${esc(s.zustaendig ? Name(s.zustaendig) : "Wer?")}</button>`}</div>`;
  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button></div>
    <span class="label vhkopf">${VH_TYP[v.typ][1]} ${esc(v.typName)}${v.ort ? ` · ${esc(v.ort)}` : ""}</span>
    <h1>${esc(v.titel)}</h1>
    <p class="muted vhzeit">${esc(zeitraum(v.start, v.ende))}${bisDahin(v.start) ? ` · <b>${esc(bisDahin(v.start))}</b>` : ""}</p>
    <div class="hhleute">${r.mitglieder.map((m) => `<span class="hhperson ${m.ich ? "ich" : ""}"><span class="initial">${esc(m.name.charAt(0).toUpperCase())}</span>${esc(m.ich ? "Du" : m.name)}</span>`).join("")}${v.archiviert ? "" : `<button class="chip" id="vhinvite">+ Einladen</button>`}</div>
    <div id="vhlink"></div>
    <section class="card vhprivat">
      <span class="label">Nur für dich, von Pearl</span>
      ${hOffen.length ? `<div class="list">${hOffen.slice(0, 3).map(hinweis).join("")}</div>${hOffen.length > 3 ? `<details class="vhmehr"><summary>${hOffen.length - 3} weitere</summary><div class="list">${hOffen.slice(3).map(hinweis).join("")}</div></details>` : ""}
        <p class="muted small">Steht auch in deinen Aufgaben und deinem Kalender. Die anderen sehen davon nichts.</p>`
      : r.meineHinweise.length ? `<p>Alles erledigt, was nur dich betrifft.</p>`
      : gefragt ? `<p class="muted">Gerade nichts, woran ich für dich denken müsste.</p>`
      : `<p>Soll ich schauen, was davon nur dich betrifft? Ich nehme dafür deine eigenen Verträge, ${v.typ === "umzug" ? "zum Beispiel Ummelden, Strom und Internet" : v.typ === "urlaub" ? "zum Beispiel ob dein Ausweis bis nach der Reise gilt" : "zum Beispiel Fristen"}. Die anderen sehen davon nichts.</p><button class="primary" id="vhmit">Ja, denk mit</button>`}
      ${r.gespraeche ? `<details class="vhgespr" id="vhgespr"><summary>${r.gespraeche === 1 ? "Ein Gespräch" : `${r.gespraeche} Gespräche`} mit Pearl liegen hier</summary><div class="chat mini" id="vhchat"><p class="muted small">Lädt …</p></div></details>` : ""}
    </section>
    <h2 class="plain">Gemeinsame Schritte</h2>
    <section class="card list">${offen.map(schritt).join("") || `<p class="muted">Alles erledigt.</p>`}
      <details class="hhadd"><summary>Schritt hinzufügen</summary>
        <form id="vhschritt" class="vform">
          <label>Was?<input name="titel" maxlength="160" required placeholder="z. B. Schlüssel abholen"></label>
          <div class="two"><label>Bis wann?<input type="date" name="faellig"></label>
            <label>Wer?<select name="zustaendig"><option value="">offen</option>${r.mitglieder.map((m) => `<option value="${esc(m.id)}">${esc(m.ich ? "Ich" : m.name)}</option>`).join("")}</select></label></div>
          <button class="primary">Hinzufügen</button></form></details></section>
    ${erledigt.length ? `<details class="vherledigt"><summary class="muted">${erledigt.length} erledigt</summary><section class="card list">${erledigt.map(schritt).join("")}</section></details>` : ""}
    <h2 class="plain">Album</h2>
    <section class="card vhalbum" id="vhalbum"><p class="muted small">Lädt …</p></section>
    <h2 class="plain">Kosten</h2>
    <section class="card hhgeld">
      <div class="vsum small"><b>${esc(eur(r.summeCents))}</b><span>zusammen</span></div>
      ${ich && r.mitglieder.length > 1 && r.summeCents ? `<p>Pro Kopf: <b>${esc(eur(ich.anteilCents))}</b>.</p>` : ""}
      ${ausgleich.map((x) => `<p class="hhausgleich">${x.von === r.ich ? `Du überweist ${esc(Name(x.an))} <b>${esc(eur(x.cents))}</b>.` : `${esc(Name(x.von))} überweist dir <b>${esc(eur(x.cents))}</b>.`}</p>`).join("")}
      <div class="list">${r.kosten.map((k) => `<div class="item"><div class="grow"><b>${esc(k.titel)}</b><div class="muted small">${esc(`${eur(k.betragCents)} · bezahlt von ${name(k.bezahltVon)}`)}</div></div><button class="ghost small" data-vhkdel="${esc(k.id)}" aria-label="Entfernen">×</button></div>`).join("") || `<p class="muted">Wer etwas auslegt, trägt es hier ein. Am Ende rechne ich aus, wer wem was schuldet.</p>`}</div>
      <details class="hhadd"><summary>Ausgabe eintragen</summary>
        <form id="vhkosten" class="vform">
          <label>Wofür?<input name="titel" maxlength="120" required placeholder="${v.typ === "umzug" ? "z. B. Transporter" : "z. B. Ferienwohnung"}"></label>
          <div class="two"><label>Betrag in €<input name="betrag" inputmode="decimal" required placeholder="120"></label>
            <label>Wer hat bezahlt?<select name="bezahltVon">${r.mitglieder.map((m) => `<option value="${esc(m.id)}" ${m.ich ? "selected" : ""}>${esc(m.ich ? "Ich" : m.name)}</option>`).join("")}</select></label></div>
          <button class="primary">Eintragen</button></form></details>
    </section>
    <p class="muted small vnote">Pearl rechnet nur aus. Bezahlt wird nie über Pearl. Wenn du gehst, nimmst du nur deine privaten Hinweise mit, der Plan bleibt für die anderen.</p>
    <div class="row small">${v.archiviert ? `<button id="vharch" data-arch="0">Wieder öffnen</button>` : `<button id="vharch" data-arch="1">Abschließen</button>`}<button class="ghost" id="vhleave">Verlassen</button></div>
    <div class="err" id="vherr"></div>`;
  const err = (e) => { document.getElementById("vherr").textContent = e.message; };
  const run = async (fn) => { try { haptic(); vorhabenDetail(v.id, await fn()); } catch (e) { err(e); } };
  document.getElementById("back").onclick = () => go("vorhaben");
  vhAlbum(v.id, r.mitglieder.length);
  document.getElementById("vhgespr")?.addEventListener("toggle", async (e) => {
    const box = document.getElementById("vhchat");
    if (!e.currentTarget.open || box.dataset.da) return;
    box.dataset.da = "1";
    try { box.innerHTML = (await api(`/api/chat?vorhaben=${encodeURIComponent(v.id)}`)).map(renderMsg).join(""); wireAblage(box); } catch (x) { box.textContent = x.message; }
  });
  document.getElementById("vhmit")?.addEventListener("click", () => { localStorage.setItem(`vh-hinweise-${v.id}`, "1"); chime("fertig"); run(() => api(`/api/vorhaben/${v.id}/hinweise`, { method: "POST", body: {} })); });
  document.getElementById("vhinvite")?.addEventListener("click", async () => {
    try {
      const c = await api(`/api/vorhaben/${v.id}/einladung`, { method: "POST", body: {} }); haptic();
      const host = document.getElementById("vhlink");
      host.innerHTML = `<section class="card hhcodebox vhlinkbox"><p class="muted">Schick diesen Link an alle, die mitmachen. Wer noch kein Konto hat, kann sich damit kostenlos anmelden. Gilt 14 Tage.</p>
        <input class="vhurl" readonly value="${esc(c.link)}" aria-label="Einladungslink"><div class="row nowrap"><button class="primary" id="vhshare">${navigator.share ? "Teilen" : "Kopieren"}</button><button class="ghost" id="vhrevoke">Link zurückziehen</button></div></section>`;
      host.querySelector(".vhurl").onclick = (e) => e.target.select();
      document.getElementById("vhshare").onclick = async () => {
        haptic();
        if (navigator.share) { try { await navigator.share({ title: v.titel, text: `Mach mit bei „${v.titel}“:`, url: c.link }); } catch {} return; }
        await navigator.clipboard?.writeText(c.link).catch(() => {}); document.getElementById("vhshare").textContent = "Kopiert";
      };
      document.getElementById("vhrevoke").onclick = () => run(async () => { await api(`/api/vorhaben/${v.id}/einladung`, { method: "DELETE" }); return api(`/api/vorhaben/${v.id}`); });
    } catch (e) { err(e); }
  });
  document.getElementById("vhschritt").onsubmit = (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    run(() => api(`/api/vorhaben/${v.id}/schritte`, { method: "POST", body: { titel: f.titel, faellig: f.faellig || null, zustaendig: f.zustaendig || null } })); };
  document.getElementById("vhkosten").onsubmit = (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    const cents = Math.round(parseFloat(String(f.betrag).replace(/\./g, "").replace(",", ".")) * 100);
    run(() => api(`/api/vorhaben/${v.id}/kosten`, { method: "POST", body: { titel: f.titel, betragCents: cents, bezahltVon: f.bezahltVon } })); };
  $app.querySelectorAll("[data-vhkdel]").forEach((b) => b.onclick = () => run(() => api(`/api/vorhaben/kosten/${b.dataset.vhkdel}`, { method: "DELETE" })));
  $app.querySelectorAll("[data-vhdone]").forEach((b) => b.onclick = () => { const s = r.schritte.find((x) => x.id === b.dataset.vhdone); if (!s.erledigt) chime("erledigt");
    run(() => api(`/api/vorhaben/schritte/${s.id}`, { method: "PATCH", body: { erledigt: !s.erledigt } })); });
  $app.querySelectorAll("[data-vhwer]").forEach((b) => b.onclick = () => {
    const s = r.schritte.find((x) => x.id === b.dataset.vhwer);
    const ids = [null, ...r.mitglieder.map((m) => m.id)], i = ids.indexOf(s.zustaendig);
    run(() => api(`/api/vorhaben/schritte/${s.id}`, { method: "PATCH", body: { zustaendig: ids[(i + 1) % ids.length] } }));
  });
  document.getElementById("vharch").onclick = (e) => run(() => api(`/api/vorhaben/${v.id}`, { method: "PATCH", body: { archiviert: e.currentTarget.dataset.arch === "1" } }));
  document.getElementById("vhleave").onclick = async (e) => { const b = e.currentTarget; if (b.dataset.sicher !== "1") { b.dataset.sicher = "1"; b.textContent = "Sicher? Nochmal tippen"; return; }
    try { await api(`/api/vorhaben/${v.id}/verlassen`, { method: "POST", body: {} }); haptic(); go("vorhaben"); } catch (e2) { err(e2); } };
}
/** Einladungslink #v/<code>, angemeldet: Vorschau und beitreten. */
async function vorhabenLink(code) {
  let p;
  try { p = await api(`/api/vorhaben/link/${encodeURIComponent(code)}`); }
  catch (e) { $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button></div><h1>Link abgelaufen</h1><p class="lead small-lead">${esc(e.message)}</p>`; document.getElementById("back").onclick = () => go("jetzt"); return; }
  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button></div>
    <span class="label vhkopf">${VH_TYP[p.typ][1]} ${esc(p.typName)}</span>
    <h1>${esc(p.titel)}</h1>
    <p class="lead small-lead">${esc(p.von)} lädt dich ein. ${esc(zeitraum(p.start, p.ende))}.</p>
    <section class="card"><p>Ihr teilt nur den Plan: Schritte, wer was macht und die Kosten. Deine Post, Verträge und alles andere bleiben privat.</p>
      <button class="primary" id="vhjoin">Mitmachen</button></section><div class="err" id="vherr"></div>`;
  document.getElementById("back").onclick = () => go("jetzt");
  document.getElementById("vhjoin").onclick = async () => {
    try { const r = await api("/api/vorhaben/beitreten", { method: "POST", body: { code } }); haptic("leicht"); chime("fertig"); history.replaceState(null, "", `#vorhaben/${r.vorhaben.id}`); vorhabenDetail(r.vorhaben.id, r); }
    catch (e) { document.getElementById("vherr").textContent = e.message; }
  };
}

function tresorTeaser(tr) {
  const n = tr.items.length, bald = tr.items.filter((i) => i.zustand === "bald" || i.zustand === "abgelaufen");
  const text = bald.length ? `${bald[0].titel}${bald[0].fuer ? ` (${bald[0].fuer})` : ""} ${bald[0].zustand === "abgelaufen" ? "ist abgelaufen" : `läuft in ${bald[0].tage} Tagen ab`}`
    : n ? `${n} ${n === 1 ? "Dokument" : "Dokumente"} sicher verwahrt` : "Ausweis, Pass, Führerschein: ich erinnere dich, bevor etwas abläuft.";
  return `<button class="card radarteaser tresorteaser ${bald.length ? "hot" : ""}" data-go="tresor">${TRESOR_ICON}
    <span class="grow"><span class="label">Dokumenten-Tresor</span><b>${esc(text)}</b>
      ${tr.fehlt.length && !bald.length ? `<span class="muted small">Noch nicht drin: ${esc(tr.fehlt.map((f) => f.name).join(", "))}</span>` : ""}</span><span class="chev" aria-hidden="true">›</span></button>`;
}
const TRESOR_ZUSTAND = { abgelaufen: ["Abgelaufen", "var(--rose)", "var(--i-rose)"], bald: ["Bald neu beantragen", "var(--lav)", "var(--i-lav)"], ok: ["Gültig", "var(--mint)", "var(--i-mint)"], ohne: ["Ohne Ablauf", "var(--tile-soft)", "var(--quiet)"] };
const datumKurz = (s) => new Date(`${s}T00:00:00`).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
async function tresor() {
  const tr = await api("/api/tresor");
  const item = (t) => {
    const [l, bg, fg] = TRESOR_ZUSTAND[t.zustand];
    return `<button class="card tresoritem z-${t.zustand}" data-tresor="${esc(t.id)}">
      <span class="row nowrap"><span class="fundtag" style="background:${bg};color:${fg}">${esc(l)}</span>${t.datei ? `<span class="muted small dateihinweis"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-2.8-2.8l7.8-7.8"/></svg>Datei</span>` : ""}</span>
      <b>${esc(t.titel)}${t.fuer ? ` <span class="muted">· ${esc(t.fuer)}</span>` : ""}</b>
      <span class="muted small">${t.ablauf ? `${t.zustand === "abgelaufen" ? "Abgelaufen am" : "Gültig bis"} ${esc(datumKurz(t.ablauf))}${t.zustand === "bald" ? `, noch ${t.tage} Tage` : ""}` : esc(t.artName)}</span>
      ${t.zustand === "bald" || t.zustand === "abgelaufen" ? `<span class="small">${esc(t.tipp ?? "")}</span>` : ""}</button>`;
  };
  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button></div>
    <h1>Dein ${scrib("Tresor", "var(--p-lav)")}</h1>
    <p class="lead small-lead">Die wichtigen Papiere an einem Ort. Ich erinnere dich so früh, dass ein Termin beim Amt noch drin ist.</p>
    <div class="tresorgrid">${tr.items.map(item).join("")}</div>
    ${tr.fehlt.length ? `<h2 class="plain">Fehlt noch</h2><div class="chips">${tr.fehlt.map((f) => `<button class="chip" data-neu="${esc(f.art)}">+ ${esc(f.name)}</button>`).join("")}</div>` : ""}
    <div class="row small" style="margin-top:16px"><button class="primary" data-neu="">Dokument hinzufügen</button></div>
    <p class="muted small vnote">Dateien im Tresor liegen verschlüsselt auf unserem Server in Deutschland. Sie gehen nie an die KI und tauchen nicht im Eingang auf.</p>`;
  document.getElementById("back").onclick = () => go(hub);
  $app.querySelectorAll("[data-neu]").forEach((el) => el.onclick = () => { haptic(); tresorForm(null, tr.arten, el.dataset.neu || "personalausweis"); });
  $app.querySelectorAll("[data-tresor]").forEach((el) => el.onclick = () => { haptic(); tresorForm(tr.items.find((t) => t.id === el.dataset.tresor), tr.arten); });
}
function tresorForm(t, arten, art = "personalausweis") {
  let cur = t?.art ?? art;
  const val = (x) => x === null || x === undefined ? "" : esc(String(x));
  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button>${t ? `<button class="ghost" id="del">Löschen</button>` : ""}</div>
    <h1>${t ? esc(t.titel) : `Neu im ${scrib("Tresor", "var(--p-lav)")}`}</h1>
    <form id="tf" class="vform">
      <div class="chips">${arten.map((a) => `<button type="button" class="chip ${a.art === cur ? "on" : ""}" data-art="${esc(a.art)}">${esc(a.name)}</button>`).join("")}</div>
      <label>Bezeichnung<input name="titel" maxlength="120" value="${val(t?.titel)}" placeholder="${esc(arten.find((a) => a.art === cur)?.name ?? "")}"></label>
      <label>Für wen? <span class="muted small">(leer lassen, wenn es deins ist)</span><input name="fuer" maxlength="60" value="${val(t?.fuer)}" placeholder="z. B. Mia"></label>
      <label>Gültig bis<input type="date" name="ablauf" value="${val(t?.ablauf)}"></label>
      <label>Notiz<input name="notiz" maxlength="500" value="${val(t?.notiz)}" placeholder="z. B. liegt in der blauen Mappe"></label>
      <label>Foto oder PDF<input type="file" name="datei" accept="image/*,application/pdf"></label>
      ${t?.datei ? `<a class="srcchip" href="/api/tresor/${esc(t.id)}/datei" target="_blank" rel="noopener">Gespeicherte Datei ansehen</a>` : ""}
      <div class="err" id="terr"></div>
      <div class="decide sticky"><button class="primary">${t ? "Speichern" : "In den Tresor"}</button></div>
    </form>`;
  document.getElementById("back").onclick = () => tresor();
  $app.querySelectorAll("[data-art]").forEach((b) => b.onclick = () => {
    haptic(); cur = b.dataset.art;
    $app.querySelectorAll("[data-art]").forEach((x) => x.classList.toggle("on", x === b));
    $app.querySelector('[name="titel"]').placeholder = arten.find((a) => a.art === cur)?.name ?? "";
  });
  document.getElementById("del")?.addEventListener("click", async (e) => {
    const b = e.currentTarget;
    if (b.dataset.sicher !== "1") { b.dataset.sicher = "1"; b.textContent = "Sicher?"; return; }
    await api(`/api/tresor/${t.id}`, { method: "DELETE" }); haptic(); tresor();
  });
  const form = document.getElementById("tf");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const body = { art: cur, titel: f.titel || null, fuer: f.fuer || null, ablauf: f.ablauf || null, notiz: f.notiz || null };
    if (!body.titel) delete body.titel;
    const btn = form.querySelector("button.primary"); btn.disabled = true;
    try {
      const saved = await api(t ? `/api/tresor/${t.id}` : "/api/tresor", { method: t ? "PATCH" : "POST", body });
      const file = form.querySelector('[name="datei"]').files[0];
      if (file) {
        const fd = new FormData(); const klein = await verkleinern(file); fd.append("file", klein, klein.name);
        const res = await fetch(`/api/tresor/${saved.id}/datei`, { method: "POST", headers: { "x-lotse": "1" }, body: fd });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Die Datei hat nicht geklappt.");
      }
      haptic("leicht"); chime("fertig"); tresor();
    } catch (err) { document.getElementById("terr").textContent = err.message; btn.disabled = false; }
  };
}

function radarTeaser(rd) {
  const n = rd.offen;
  return `<button class="card radarteaser ${n ? "hot" : ""}" data-go="radar">${RADAR_MINI}
    <span class="grow"><span class="label">Geld-Radar</span><b>${n ? (rd.potenzialCents ? `${esc(eur(rd.potenzialCents))} für dich gefunden` : `${n} ${n === 1 ? "Fund" : "Funde"} für dich`) : rd.gespartCents ? `${esc(eur(rd.gespartCents))} zurückgeholt` : "Ich suche Geld für dich"}</b>
      <span class="muted small">${n ? `${n} ${n === 1 ? "Sache" : "Sachen"} zum Anschauen` : "Lies einen Kontoauszug ein, dann schaue ich nach doppelten Abbuchungen, Preiserhöhungen und Gebühren."}</span></span><span class="chev" aria-hidden="true">›</span></button>`;
}
async function geldRadar() {
  const [r, ck] = await Promise.all([api("/api/radar"), api("/api/radar/check").catch(() => ({ fragen: [] }))]);
  const checkOffen = ck.fragen.filter((q) => q.antwort === null);
  const offen = r.funde.filter((f) => f.status === "offen");
  const done = r.funde.filter((f) => f.status === "erledigt");
  const geld = offen.filter((f) => f.art !== "anspruch"), anspr = offen.filter((f) => f.art === "anspruch");
  const blips = offen.slice(0, 7).map((f, i) => { const a = (i * 137.5 + 40) * Math.PI / 180, d = 22 + (i * 11) % 22; return `<i class="blip" style="--x:${50 + Math.cos(a) * d}%;--y:${50 + Math.sin(a) * d}%;--d:${(i * 0.37) % 2}s;--c:${FUND_ART[f.art]?.[2] ?? "var(--i-lav)"}"></i>`; }).join("");
  const card = (f) => {
    const [label, bg, fg] = FUND_ART[f.art] ?? ["Fund", "var(--tile-soft)", "inherit"];
    const tage = f.frist ? Math.round((new Date(f.frist) - new Date(new Date().toISOString().slice(0, 10))) / 86400000) : null;
    return `<article class="card fund ${f.status}" data-fund="${esc(f.id)}" data-swipe>
      <div class="row nowrap"><span class="fundtag" style="background:${bg};color:${fg}">${esc(label)}</span>
        <span class="fundeur" style="color:${fg}">${f.status === "erledigt" ? `${PENCHECK.replace('class="pencheck"', 'class="pencheck mini"')} ${esc(eur(f.gespartCents ?? f.betragCents ?? 0))}` : esc(fundBetrag(f))}</span></div>
      <h3>${esc(f.titel)}</h3>
      <p>${esc(f.text)}</p>${f.weil ? `<p class="muted small fweil">Warum ich drauf komme: ${esc(f.weil)}</p>` : ""}
      ${f.status === "offen" && tage !== null ? `<div class="vline ${tage <= 14 ? "soon" : ""}"><span>Geht noch bis <b>${esc(datum(f.frist))}</b>${tage <= 14 ? ` · noch ${tage} ${tage === 1 ? "Tag" : "Tage"}` : ""}</span></div>` : ""}
      ${f.status === "offen" ? `<div class="row small">${f.brief ? `<button class="srcchip primarychip" data-brief="${esc(f.id)}">Brief vorbereiten</button>` : ""}${f.link ? `<a class="srcchip primarychip" href="${esc(f.link)}" target="_blank" rel="noopener noreferrer" title="${esc(f.linkText ?? "")}">${f.brief ? "Mehr dazu" : "Offiziell prüfen"}</a>` : ""}
        <button class="srcchip" data-geholt="${esc(f.id)}">Erledigt</button><button class="srcchip" data-passt="${esc(f.id)}">Passt so</button></div>` : ""}
    </article>`;
  };
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button><span class="needs">Geld-Radar</span></div>
    <section class="radarhero">
      <div class="radar big ${offen.length ? "" : "calm"}" aria-hidden="true"><i class="ring r1"></i><i class="ring r2"></i><i class="ring r3"></i><i class="sweep"></i>${blips}</div>
      <div class="radarnum">${offen.length && r.potenzialCents ? `<b data-count="${Math.round(r.potenzialCents / 100)}">${Math.round(r.potenzialCents / 100)}</b><span>€ für dich gefunden</span>`
        : offen.length ? `<b>${offen.length}</b><span>${offen.length === 1 ? "Fund" : "Funde"} für dich</span>` : `<b class="quiet">Alles ruhig</b>`}</div>
      ${r.gespartCents ? `<div class="bilanz"><p class="saved">Pearl hat dir ${scrib(eur(r.gespartCents), "var(--p-mint)")} zurückgeholt</p>
        <button class="srcchip primarychip" id="bilanzteilen">Teilen</button></div>` : ""}
    </section>
    ${checkOffen.length ? `<section class="card checkcard" id="geldcheck"><div class="label">Kurzer Check</div>
      <b>${checkOffen.length === 1 ? "Noch eine Frage" : `${checkOffen.length} Fragen, eine Minute`}</b>
      <p class="muted small">Flug verspätet, Kaution nicht zurück, Rundfunkbeitrag doppelt? Manches sehe ich nicht im Konto. Du antwortest nur mit Ja oder Nein.</p>
      <div class="row small"><button class="srcchip primarychip" id="checkstart">Los geht's</button></div></section>` : ""}
    ${offen.length ? `${geld.length ? `<p class="lead small-lead">Ich habe deine Abbuchungen und Verträge durchgesehen. Briefe schreibe ich dir vor, schicken tust du sie selbst, mit deinem Namen.</p>${geld.map(card).join("")}` : ""}
      ${anspr.length ? `<h2 class="plain">Könnte dir zustehen</h2><p class="muted">Aus dem, was du mir erzählt hast. Ob es wirklich passt, sagt dir der offizielle Rechner oder die Stelle selbst, ich prüfe deinen Fall nicht.</p>${anspr.map(card).join("")}` : ""}`
      : `<section class="card"><p class="muted">Gerade nichts gefunden. Lies einen aktuellen Kontoauszug ein oder gleich deine Bank ab, dann schaue ich nach doppelten Abbuchungen, Preiserhöhungen, Gebühren und Verträgen, bei denen Nachfragen lohnt.</p>
        <div class="row small"><button class="srcchip primarychip" data-go="vertraege">Zu Verträgen und Konto</button></div></section>`}
    ${done.length ? `<h2 class="plain">Schon geholt</h2>${done.map(card).join("")}` : ""}
    <p class="muted small vnote">Pearl sieht sich die Buchungen nur an und vergisst sie gleich wieder. Gespeichert wird nur der Fund. Beträge sind aus deinen Buchungen gerechnet, nichts ist geschätzt.</p>`;
  document.getElementById("back").onclick = () => go("vertraege");
  $app.querySelectorAll("[data-go]").forEach((el) => el.onclick = () => go(el.dataset.go));
  $app.querySelectorAll("[data-brief]").forEach((el) => el.onclick = () => { haptic(); radarBriefZeigen(r.funde.find((f) => f.id === el.dataset.brief)); });
  $app.querySelectorAll("[data-geholt]").forEach((el) => el.onclick = async () => {
    const f = r.funde.find((x) => x.id === el.dataset.geholt);
    const cents = await betragFragen(f);
    if (cents === undefined) return;
    el.disabled = true;
    try { await api(`/api/radar/${f.id}`, { method: "PATCH", body: { status: "erledigt", gespartCents: cents } }); } catch (err) { el.disabled = false; return alert(err.message); }
    el.closest(".fund")?.classList.add("vanish");
    haptic("stark"); chime("fertig");
    reward(cents ? `${eur(cents)} geholt.` : "Erledigt.", cents && f.proJahr ? "Jedes Jahr. Das bleibt bei dir." : cents ? "Das bleibt bei dir." : "Gut gemacht.", {
      undo: async () => { await api(`/api/radar/${f.id}`, { method: "PATCH", body: { status: "offen" } }); },
      after: () => geldRadar(),
    });
  });
  $app.querySelectorAll("[data-passt]").forEach((el) => el.onclick = async () => {
    el.disabled = true;
    try { await api(`/api/radar/${el.dataset.passt}`, { method: "PATCH", body: { status: "verworfen" } }); haptic(); el.closest(".fund")?.classList.add("vanish"); setTimeout(() => geldRadar(), 320); }
    catch (err) { el.disabled = false; alert(err.message); }
  });
  const bt = document.getElementById("bilanzteilen");
  if (bt) bt.onclick = () => { haptic(); bilanzTeilen(r); };
  const cs = document.getElementById("checkstart");
  if (cs) cs.onclick = () => { haptic(); geldCheck(checkOffen); };
  countUp(); stagger();
}

/** Fragt beim Erledigen, wie viel wirklich zurückkam. undefined = abgebrochen, null = ohne Betrag. */
function betragFragen(f) {
  return new Promise((resolve) => {
    const vor = f.betragCents ? (f.betragCents / 100).toLocaleString("de-DE", { minimumFractionDigits: f.betragCents % 100 ? 2 : 0 }) : "";
    const el = document.createElement("div");
    el.className = "reward betragsheet";
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "btitel");
    el.innerHTML = `<form class="reward-in"><p class="reward-title" id="btitel">${f.proJahr ? "Wie viel sparst du im Jahr?" : "Wie viel ist zurückgekommen?"}</p>
      <p class="reward-sub">Das zählt für deine Bilanz. Nur für dich, außer du teilst sie.</p>
      <label class="betragfeld"><input id="bbetrag" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(vor)}" aria-label="Betrag in Euro"><span>€</span></label>
      <p class="err" id="berr"></p>
      <button class="primary" type="submit">Speichern</button><button class="ghost" type="button" data-ohne>Ohne Betrag erledigt</button><button class="ghost" type="button" data-weg>Abbrechen</button></form>`;
    document.body.appendChild(el);
    const inp = el.querySelector("#bbetrag"); inp.focus(); inp.select();
    const done = (v) => { el.classList.add("out"); setTimeout(() => el.remove(), 200); resolve(v); };
    el.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      const raw = inp.value.trim().replace(/\s|€/g, "");
      if (!raw) return done(null);
      const n = Number(raw.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
      if (!Number.isFinite(n) || n < 0 || n > 1_000_000) { el.querySelector("#berr").textContent = "Das sieht nicht nach einem Betrag aus."; return; }
      done(Math.round(n * 100));
    };
    el.querySelector("[data-ohne]").onclick = () => done(null);
    el.querySelector("[data-weg]").onclick = () => done(undefined);
    el.onkeydown = (e) => { if (e.key === "Escape") done(undefined); };
  });
}

/** Kurzer Check: eine Frage nach der anderen, Ja oder Nein, am Ende ein Rutsch an die API. */
function geldCheck(fragen) {
  const antworten = {};
  let i = 0;
  const zeige = () => {
    const q = fragen[i];
    $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button><span class="needs">Kurzer Check · ${i + 1} von ${fragen.length}</span></div>
      <div class="checkbar" aria-hidden="true"><i style="width:${Math.round((i / fragen.length) * 100)}%"></i></div>
      <h1 class="checkfrage">${esc(q.frage)}</h1>
      <div class="decide checkdecide"><button class="primary" data-a="ja">Ja</button><button data-a="nein">Nein</button></div>
      <p class="muted small vnote">Ich prüfe deinen Fall nicht. Ich zeige dir nur, wo es sich lohnen kann nachzuhaken, und wie das offiziell geht.</p>`;
    document.getElementById("back").onclick = () => { if (i > 0) { i--; zeige(); } else geldRadar(); };
    $app.querySelectorAll("[data-a]").forEach((b) => b.onclick = async () => {
      haptic(); antworten[q.id] = b.dataset.a; i++;
      if (i < fragen.length) return zeige();
      $app.querySelectorAll("[data-a]").forEach((x) => x.disabled = true);
      try { await api("/api/radar/check", { method: "POST", body: { antworten } }); } catch (err) { return alert(err.message); }
      const ja = Object.values(antworten).filter((v) => v === "ja").length;
      if (ja) reward(ja === 1 ? "Ein Hinweis für dich." : `${ja} Hinweise für dich.`, "Steht jetzt im Geld-Radar, mit dem offiziellen Weg dazu.", { after: () => geldRadar() });
      else geldRadar();
    });
  };
  zeige();
}

const BILANZ_ART = { doppelt: "Doppelte Abbuchung", preiserhoehung: "Preiserhöhung", gebuehren: "Kontogebühren", mahngebuehr: "Mahngebühren", bestandskunde: "Besserer Tarif", anspruch: "Ansprüche" };
/** Teilbares Bild: nur Summe und Arten, nie Anbieter, Daten oder Namen. */
async function bilanzBild(r) {
  await document.fonts?.ready;
  const W = 1080, H = 1350, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#F4F1EC"); g.addColorStop(1, "#E6F4EE");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // Ruhiges Radar als Marke, oben über dem Text
  const cx = W / 2, cy = 330;
  const glow = x.createRadialGradient(cx, cy, 0, cx, cy, 220);
  glow.addColorStop(0, "rgba(63,179,151,.20)"); glow.addColorStop(1, "rgba(63,179,151,0)");
  x.fillStyle = glow; x.beginPath(); x.arc(cx, cy, 220, 0, Math.PI * 2); x.fill();
  x.strokeStyle = "rgba(63,179,151,.45)"; x.lineWidth = 3; x.setLineDash([10, 12]);
  for (const rad of [70, 135, 200]) { x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.stroke(); }
  x.setLineDash([]);
  for (const [ang, d, col] of [[-50, 135, "#3FB397"], [200, 110, "#9B8BEA"], [20, 190, "#6E95E6"], [-130, 175, "#EA8DB1"]]) {
    const bx = cx + Math.cos(ang * Math.PI / 180) * d, by = cy + Math.sin(ang * Math.PI / 180) * d;
    x.fillStyle = col; x.globalAlpha = .2; x.beginPath(); x.arc(bx, by, 30, 0, Math.PI * 2); x.fill();
    x.globalAlpha = .95; x.beginPath(); x.arc(bx, by, 14, 0, Math.PI * 2); x.fill();
  }
  x.globalAlpha = 1;
  x.textAlign = "center"; x.fillStyle = "#1C1D20";
  x.font = '500 46px Inter, -apple-system, sans-serif';
  x.fillText("Pearl hat mir", W / 2, 650);
  const betrag = eur(r.gespartCents);
  let size = 200; x.font = `400 ${size}px "Instrument Serif", Georgia, serif`;
  while (x.measureText(betrag).width > W - 140 && size > 90) { size -= 8; x.font = `400 ${size}px "Instrument Serif", Georgia, serif`; }
  const base = 650 + size * 0.92;
  x.fillText(betrag, W / 2, base);
  // Pinselstrich unter dem Betrag
  const bw = x.measureText(betrag).width + 40, ly = base + 34;
  x.strokeStyle = "#3FB397"; x.lineWidth = 10; x.lineCap = "round";
  x.beginPath(); x.moveTo(W / 2 - bw / 2, ly + 6); x.bezierCurveTo(W / 2 - bw / 6, ly - 10, W / 2 + bw / 6, ly + 14, W / 2 + bw / 2, ly - 2); x.stroke();
  x.font = '500 46px Inter, -apple-system, sans-serif';
  x.fillText("zurückgeholt.", W / 2, ly + 92);
  const arten = (r.geholt?.arten ?? []).map((a) => BILANZ_ART[a]).filter(Boolean);
  x.fillStyle = "#6B6E75"; x.font = '400 34px Inter, -apple-system, sans-serif';
  if (arten.length) x.fillText(arten.slice(0, 3).join(" · "), W / 2, 1130);
  x.fillText("Geld, das sonst liegen geblieben wäre.", W / 2, arten.length ? 1182 : 1150);
  x.fillStyle = "#1C1D20"; x.font = '600 34px Inter, -apple-system, sans-serif';
  x.fillText(location.host || "Pearl", W / 2, 1280);
  return new Promise((res) => c.toBlob(res, "image/png"));
}
async function bilanzTeilen(r) {
  const text = `Pearl hat mir ${eur(r.gespartCents)} zurückgeholt.`;
  const blob = await bilanzBild(r).catch(() => null);
  const file = blob ? new File([blob], "unnoise-bilanz.png", { type: "image/png" }) : null;
  if (file && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], text }); } catch {} return; }
  if (navigator.share) { try { await navigator.share({ text, url: location.origin }); } catch {} return; }
  if (file) { const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
}

async function radarBriefZeigen(f) {
  if (!f) return geldRadar();
  const r = await api(`/api/radar/${f.id}/brief`);
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button><span class="needs">Brief</span></div>
    <h1>An ${esc(f.anbieter === "Vermieter" ? "deinen Vermieter" : f.anbieter ?? "den Anbieter")} ${scrib("schreiben", "var(--p-lav)")}</h1>
    <p class="lead small-lead">Ich habe ihn vorgeschrieben. Lies drüber, ändere, was du willst, und schick ihn selbst ab. Die Antwort lese ich mit, wenn sie in deinem Postfach landet.</p>
    <section class="card"><input id="rbetreff" value="${esc(r.betreff)}" aria-label="Betreff"><textarea id="rtext" class="letter" rows="13">${esc(r.text)}</textarea></section>
    ${f.art === "doppelt" && f.frist ? `<section class="card hint"><div class="label">Schneller geht's über die Bank</div><p class="muted">Eine Lastschrift kannst du bis ${esc(datum(f.frist))} in deiner Banking-App zurückgeben. Dann ist das Geld sofort wieder da, und der Brief erklärt dem Anbieter, warum.</p></section>` : ""}
    <div class="decide sticky"><button class="primary" id="rcopy">Text kopieren</button>
      <a class="btnlike" id="rmail" href="#">Als Mail öffnen</a></div>`;
  document.getElementById("back").onclick = () => geldRadar();
  const text = () => document.getElementById("rtext").value;
  document.getElementById("rcopy").onclick = async (e) => { try { await navigator.clipboard.writeText(text()); haptic(); e.target.textContent = "Kopiert"; } catch { document.getElementById("rtext").select(); } };
  const m = document.getElementById("rmail");
  m.onclick = () => { m.href = `mailto:${r.an ? encodeURIComponent(r.an) : ""}?subject=${encodeURIComponent(document.getElementById("rbetreff").value)}&body=${encodeURIComponent(text())}`; };
}

// ---------- Begleiten: für die, die du liebst ----------
const HERZ = `<svg viewBox="0 0 24 24" class="herz" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>`;
const ROLLE = { familie: "Familie", partner: "Partner:in", freund: "Freund:in", sonstige: "Vertraute Person" };
const UMFANG = { wichtiges: ["Nur Wichtiges", "Fristen, Zahlungen und worum es in Briefen mit Aufgaben geht. Keine Briefe selbst."], alles: ["Alles", "Auch alle Briefe selbst, zum Beispiel für Eltern, die Hilfe beim Lesen brauchen."] };
function kuemmertChip(o) {
  return o.kuemmert ? `<div class="kchip">${HERZ}<span><b>${esc(o.kuemmert)}</b> kümmert sich${o.kuemmertNotiz ? `: ${esc(o.kuemmertNotiz)}` : ""}</span></div>` : "";
}
/** Jetzt: Haushaltsaufgaben, die bei mir liegen und heute oder morgen dran sind. */
async function haushaltJetzt() {
  const host = document.getElementById("haushaltjetzt"); if (!host) return;
  let first; try { first = await api("/api/haushalt"); } catch { return; }
  if (!first.haushalt) return;
  const alle = [first, ...await Promise.all(first.alle.filter((h) => h.id !== first.haushalt.id).map((h) => api(`/api/haushalt?haushalt=${encodeURIComponent(h.id)}`).catch(() => null)))].filter(Boolean);
  const morgen = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const r = alle.find((x) => x.aufgaben.some((a) => !a.erledigt && a.zustaendig === x.ich && a.faellig && a.faellig <= morgen));
  if (!r) return;
  const meine = r.aufgaben.filter((a) => !a.erledigt && a.zustaendig === r.ich && a.faellig && a.faellig <= morgen);
  host.innerHTML = `<button class="card radarteaser hhteaser hot" data-go="haushalt">${HAUS_ICON}<span class="grow"><span class="label">${esc(r.haushalt.name)}</span><b>${esc(meine[0].titel)}${meine.length > 1 ? ` und ${meine.length - 1} mehr` : ""}</b><span class="muted small">Du bist dran${meine[0].faellig < new Date().toISOString().slice(0, 10) ? ", schon überfällig" : ""}</span></span><span class="chev">›</span></button>`;
  host.querySelector("[data-go]").onclick = () => { haptic(); hhAktiv = r.haushalt.id; go("haushalt"); };
}

async function begleitTeaser() {
  const host = document.getElementById("begleitjetzt");
  if (!host) return;
  let r; try { r = await api("/api/begleitung"); } catch { return; }
  if (!r.ichBegleite.length) return;
  host.innerHTML = r.ichBegleite.map((l) => `<button class="card begleitteaser ${l.dringend ? "hot" : ""}" data-begleit="${esc(l.id)}">
      <span class="initial bavatar" aria-hidden="true">${esc(l.name.charAt(0).toUpperCase())}${HERZ}</span>
      <span class="grow"><span class="label">Du begleitest</span><b>${esc(l.name)}</b><span class="muted small">${l.dringend ? `${l.dringend === 1 ? "Eine Sache eilt" : `${l.dringend} Sachen eilen`}` : l.offen ? `${l.offen} offen, nichts eilt` : "Alles ruhig"}</span></span><span class="chev">›</span></button>`).join("");
  host.querySelectorAll("[data-begleit]").forEach((el) => el.onclick = () => { haptic(); begleitLage(el.dataset.begleit); });
}
async function begleitLage(id) {
  const r = await api(`/api/begleitung/${id}/lage`);
  const eilt = r.aufgaben.filter((a) => a.urgency === "rot");
  const task = (a) => `<article class="card btask ${a.urgency}">
      <div class="row spread"><span class="pill ${a.urgency}">${esc(a.dueLabel ?? "Offen")}</span>${a.amountCents ? `<b class="bamount">${esc(eur(a.amountCents))}</b>` : ""}</div>
      <h3>${esc(a.title)}</h3>${a.sourceExcerpt ? `<p class="muted">${esc(a.sourceExcerpt)}</p>` : ""}
      ${a.kuemmert ? kuemmertChip(a) : ""}
      <div class="row small">${a.kuemmert ? `<button class="srcchip" data-loslassen="${esc(a.id)}">Doch nicht</button>` : `<button class="srcchip primarychip" data-kuemmern="${esc(a.id)}">${HERZ}Ich kümmere mich</button>`}
        ${r.scope === "alles" && a.sourceDocumentId ? `<button class="srcchip" data-bdoc="${esc(a.sourceDocumentId)}">Brief ansehen</button>` : ""}</div></article>`;
  const post = (p) => `<div class="item bpost"><div class="grow"><b>${esc(p.titel || p.von || "Brief")}</b><div class="muted small">${esc([p.art, p.von && p.von !== p.titel ? p.von : null, fmtDate(p.datum)].filter(Boolean).join(" · "))}</div>
      ${p.summary ? `<p>${esc(p.summary)}</p>` : ""}</div>${p.ansehen ? `<button class="srcchip" data-bdoc="${esc(p.id)}">Ansehen</button>` : ""}</div>`;
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button><span class="needs">Begleiten</span></div>
    <section class="bhero"><span class="initial bavatar big" aria-hidden="true">${esc(r.name.charAt(0).toUpperCase())}${HERZ}</span>
      <h1>Bei ${scrib(r.name, "var(--p-rose)")}</h1>
      <p class="lead small-lead">${eilt.length ? `${eilt.length === 1 ? "Eine Sache eilt" : `${eilt.length} Sachen eilen`}. Wenn du dich drum kümmerst, sieht ${esc(r.name)} das sofort und muss sich keine Sorgen machen.` : r.aufgaben.length ? "Nichts eilt gerade. Hier ist, was ansteht." : "Alles ruhig. Nichts ist offen."}${r.erledigtWoche ? ` Diese Woche schon ${r.erledigtWoche} erledigt.` : ""}</p></section>
    ${r.aufgaben.map(task).join("")}
    ${r.post.length ? `<h2 class="plain">${r.scope === "alles" ? "Post" : "Briefe, die etwas brauchen"}</h2><div class="card list">${r.post.map(post).join("")}</div>` : ""}
    <p class="muted small vnote">${esc(r.name)} hat dir „${esc(UMFANG[r.scope][0])}“ freigegeben und sieht, wann du reinschaust. Du kannst hier nichts abschicken oder bezahlen, nur helfen.</p>`;
  document.getElementById("back").onclick = () => go("jetzt");
  $app.querySelectorAll("[data-kuemmern]").forEach((el) => el.onclick = async () => {
    const note = prompt(`Kurze Nachricht an ${r.name}? (freiwillig)`, "");
    if (note === null) return;
    el.disabled = true;
    try { await api(`/api/begleitung/${id}/kuemmern`, { method: "POST", body: { obligationId: el.dataset.kuemmern, note: note.trim() || null } }); }
    catch (err) { el.disabled = false; return alert(err.message); }
    haptic("stark"); chime("fertig");
    reward("Danke dir.", `${r.name} sieht jetzt, dass du dich kümmerst.`, { after: () => begleitLage(id) });
  });
  $app.querySelectorAll("[data-loslassen]").forEach((el) => el.onclick = async () => {
    el.disabled = true;
    try { await api(`/api/begleitung/${id}/kuemmern/${el.dataset.loslassen}`, { method: "DELETE" }); haptic(); begleitLage(id); } catch (err) { el.disabled = false; alert(err.message); }
  });
  $app.querySelectorAll("[data-bdoc]").forEach((el) => el.onclick = () => window.open(`/api/begleitung/${id}/dokument/${el.dataset.bdoc}`, "_blank"));
  stagger();
}
async function wireBegleiten() {
  const host = document.getElementById("begleitcard");
  if (!host) return;
  let r; try { r = await api("/api/begleitung"); } catch (err) { host.innerHTML = `<h3>Begleiten</h3><p class="err">${esc(err.message)}</p>`; return; }
  const seit = (d) => new Date(d).toLocaleDateString("de-DE", { day: "numeric", month: "long" });
  host.innerHTML = `<h3>${HERZ}Begleiten</h3>
    <p class="muted">Für die Menschen, die dir wichtig sind. Wer dich begleitet, sieht, was bei dir ansteht, und kann sagen „Ich kümmere mich“. Du bestimmst, wie viel, und kannst es jederzeit beenden.</p>
    ${r.begleitenMich.length ? `<div class="list blist">${r.begleitenMich.map((l) => `<div class="item"><span class="initial bavatar" aria-hidden="true">${esc(l.name.charAt(0).toUpperCase())}</span>
        <div class="grow"><b>${esc(l.name)}</b> begleitet dich<div class="muted small"><select class="rollesel" data-rolle-link="${esc(l.id)}" aria-label="Rolle von ${esc(l.name)}">${Object.entries(ROLLE).map(([k, v]) => `<option value="${k}" ${k === l.rolle ? "selected" : ""}>${v}</option>`).join("")}</select> · seit ${esc(seit(l.seit))}</div>
          <div class="tiers small" role="radiogroup" aria-label="Wie viel darf ${esc(l.name)} sehen?">${Object.entries(UMFANG).map(([k, [lab]]) => `<button role="radio" aria-checked="${k === l.scope}" class="filter ${k === l.scope ? "on" : ""}" data-umfang="${k}" data-link="${esc(l.id)}">${lab}</button>`).join("")}</div></div>
        <button class="srcchip" data-ende="${esc(l.id)}" data-name="${esc(l.name)}">Beenden</button></div>`).join("")}</div>` : ""}
    ${r.zugriffe.length ? `<details class="zugriffe"><summary>Wer hat reingeschaut</summary>${r.zugriffe.map((z) => `<div class="muted small">${esc(z.wer)} ${esc(z.was)} · ${esc(new Date(z.am).toLocaleString("de-DE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}</div>`).join("")}</details>` : ""}
    <div class="row small"><button class="primary" id="beinladen">Jemanden dazuholen</button></div>
    <div id="bcodebox"></div>
    <h3 class="bsub">Ich begleite</h3>
    ${r.ichBegleite.length ? `<div class="list blist">${r.ichBegleite.map((l) => `<div class="item"><span class="initial bavatar" aria-hidden="true">${esc(l.name.charAt(0).toUpperCase())}</span>
        <div class="grow"><b>${esc(l.name)}</b><div class="muted small">${esc([ROLLE[l.rolle], UMFANG[l.scope][0]].filter(Boolean).join(" · "))}${l.dringend ? ` · ${l.dringend} eilt` : ""}</div></div>
        <button class="srcchip primarychip" data-begleit="${esc(l.id)}">Öffnen</button><button class="srcchip" data-ende="${esc(l.id)}" data-name="${esc(l.name)}">Beenden</button></div>`).join("")}</div>` : `<p class="muted small">Hat dir jemand einen Code gegeben? Hier eintragen.</p>`}
    <form id="bcode" class="row nowrap bcodeform"><input name="code" placeholder="Code" autocomplete="off" autocapitalize="characters" maxlength="12" required><button>Verbinden</button></form>`;
  document.getElementById("beinladen").onclick = () => {
    const box = document.getElementById("bcodebox");
    let rolle = "familie";
    box.innerHTML = `<div class="bwahl"><p><b>Wer ist die Person für dich?</b></p><div class="chips">${Object.entries(ROLLE).map(([k, v]) => `<button class="chip ${k === rolle ? "on" : ""}" data-brolle="${k}">${v}</button>`).join("")}</div>
      <p><b>Wie viel darf sie sehen?</b></p>${Object.entries(UMFANG).map(([k, [lab, txt]]) => `<button class="card bopt" data-scope="${k}"><b>${lab}</b><span class="muted small">${txt}</span></button>`).join("")}</div>`;
    box.querySelectorAll("[data-brolle]").forEach((el) => el.onclick = () => { haptic(); rolle = el.dataset.brolle; box.querySelectorAll("[data-brolle]").forEach((x) => x.classList.toggle("on", x === el)); });
    box.querySelectorAll("[data-scope]").forEach((el) => el.onclick = async () => {
      let inv; try { inv = await api("/api/begleitung/einladung", { method: "POST", body: { scope: el.dataset.scope, rolle } }); } catch (err) { return alert(err.message); }
      haptic("stark");
      const text = `Ich möchte, dass du mich in Pearl begleitest. Öffne Pearl, geh auf Einstellungen > Begleiten und gib diesen Code ein: ${inv.code} (gilt 48 Stunden).`;
      box.innerHTML = `<div class="bcode"><span class="label">Dein Code</span><b>${esc(inv.code)}</b><span class="muted small">Gilt 48 Stunden und nur einmal. Gib ihn nur jemandem, dem du vertraust.</span>
        <div class="row small">${navigator.share ? `<button class="primary" id="bshare">Teilen</button>` : ""}<button id="bcopy">Kopieren</button></div></div>`;
      const sh = document.getElementById("bshare"); if (sh) sh.onclick = () => navigator.share({ text }).catch(() => {});
      document.getElementById("bcopy").onclick = async (e) => { try { await navigator.clipboard.writeText(text); e.target.textContent = "Kopiert"; } catch {} };
    });
  };
  host.querySelectorAll("[data-rolle-link]").forEach((el) => el.onchange = async () => {
    try { await api(`/api/begleitung/${el.dataset.rolleLink}`, { method: "PATCH", body: { rolle: el.value } }); haptic(); } catch (err) { alert(err.message); }
  });
  document.getElementById("bcode").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button"); btn.disabled = true;
    try {
      const l = await api("/api/begleitung/annehmen", { method: "POST", body: { code: e.target.code.value.trim() } });
      haptic("stark"); chime("fertig");
      reward(`Du begleitest jetzt ${l.name}.`, l.scope === "alles" ? "Du siehst, was ansteht, und auch die Briefe." : "Du siehst, was ansteht und was eilt.", { after: () => begleitLage(l.id) });
    } catch (err) { btn.disabled = false; alert(err.message); }
  };
  host.querySelectorAll("[data-begleit]").forEach((el) => el.onclick = () => begleitLage(el.dataset.begleit));
  host.querySelectorAll("[data-umfang]").forEach((el) => el.onclick = async () => {
    try { await api(`/api/begleitung/${el.dataset.link}`, { method: "PATCH", body: { scope: el.dataset.umfang } }); haptic(); wireBegleiten(); } catch (err) { alert(err.message); }
  });
  host.querySelectorAll("[data-ende]").forEach((el) => el.onclick = async () => {
    if (!confirm(`Begleitung mit ${el.dataset.name} beenden? Der Zugriff endet sofort.`)) return;
    try { await api(`/api/begleitung/${el.dataset.ende}`, { method: "DELETE" }); haptic(); wireBegleiten(); } catch (err) { alert(err.message); }
  });
}


// ---------- Beta 1 ----------
/** Jetzt: höchstens eine Frage, mit einem Tippen beantwortet. */
async function betaKarte() {
  const host = document.getElementById("betajetzt"); if (!host) return;
  let r; try { r = await api("/api/beta/frage"); } catch { return; }
  const f = r.frage;
  if (!f) {
    if (r.tester && !r.gruenderplatz) {
      host.innerHTML = `<button class="card haette rmjetzt" data-go="rueckmeldung"><span class="grow"><b>Etwas aufgefallen?</b><span class="muted small">Ein Satz an Niklas reicht. Er liest jede Nachricht selbst.</span></span><span class="chev" aria-hidden="true">›</span></button>`;
      host.querySelector("[data-go]").onclick = () => { haptic(); sessionStorage.setItem("rmzurueck", "jetzt"); go("rueckmeldung"); };
      return;
    }
    return;
  }
  host.innerHTML = `<section class="card betafrage"><span class="label">Kurze Frage</span><h3>${esc(f.text)}</h3>${f.bezugTitel ? `<p class="muted">${esc(f.bezugTitel)}</p>` : ""}
    ${f.art === "wahl" ? `<div class="chips">${f.optionen.map((o) => `<button class="chip" data-antwort="${esc(o.value)}">${esc(o.label)}</button>`).join("")}</div>`
      : `<form class="betatext"><textarea name="t" rows="3" maxlength="2000" placeholder="Ein Satz reicht"></textarea><button class="primary">Senden</button></form>`}
    <button class="quiet small" data-spaeter>Nicht jetzt</button></section>`;
  const senden = async (antwort) => {
    host.querySelectorAll("button").forEach((b) => b.disabled = true);
    try { await api("/api/beta/antwort", { method: "POST", body: { frage: f.id, antwort, bezug: f.bezug ?? undefined } }); }
    catch (e) { host.querySelectorAll("button").forEach((b) => b.disabled = false); return alert(e.message); }
    host.innerHTML = antwort === "uebersprungen" ? "" : `<section class="card ok"><div class="check">${PENCHECK}</div><div><h3>Danke.</h3><div class="muted">Niklas liest jede Antwort selbst.</div></div></section>`;
    if (antwort !== "uebersprungen") setTimeout(() => { host.innerHTML = ""; }, 2500);
  };
  host.querySelectorAll("[data-antwort]").forEach((b) => b.onclick = () => { haptic(); senden(b.dataset.antwort); });
  host.querySelector("[data-spaeter]").onclick = () => senden("uebersprungen");
  const form = host.querySelector(".betatext");
  if (form) form.onsubmit = (e) => { e.preventDefault(); const t = form.t.value.trim(); if (t) senden(t); };
}

/** Rückmeldung an Niklas: ein freier Satz, jederzeit. */
async function rueckmeldung() {
  const zurueck = sessionStorage.getItem("rmzurueck") || "mehr";
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button></div>
    <h1>Deine ${scrib("Rückmeldung", "var(--p-mint)")}.</h1>
    <p class="lead small-lead">Was hat geholfen, was hat gestört, was fehlt dir? Ein Satz reicht. Niklas baut Pearl und liest jede Nachricht selbst.</p>
    <form id="rmform" class="card" style="display:grid;gap:10px"><textarea name="t" rows="5" maxlength="2000" placeholder="Zum Beispiel: Pearl hat mich falsch verstanden, oder mir fehlt etwas." required></textarea>
      <button class="primary">Senden</button><p class="err" id="rmerr"></p></form>`;
  document.getElementById("back").onclick = () => go(zurueck);
  const form = document.getElementById("rmform");
  setTimeout(() => form.t.focus({ preventScroll: true }), 200);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const text = form.t.value.trim(); if (!text) return;
    form.querySelector("button").disabled = true;
    try { await api("/api/rueckmeldung", { method: "POST", body: { text, ort: zurueck } }); }
    catch (err) { form.querySelector("button").disabled = false; document.getElementById("rmerr").textContent = err.message; return; }
    haptic("stark");
    form.outerHTML = `<section class="card ok"><div class="check">${PENCHECK}</div><div><h3>Danke.</h3><div class="muted">Kommt direkt bei Niklas an.</div></div></section>`;
    setTimeout(() => go(zurueck), 2200);
  };
}

/** Pearl vormerken (früher Gründerplatz): ohne Zahlung, nur als Zeichen. */
async function gruenderplatz() {
  const r = await api("/api/beta/reservierung");
  const zeile = (p) => `<label class="item gpstufe ${r.plan === p.id ? "on" : ""}"><input type="radio" name="plan" value="${esc(p.id)}" ${r.plan === p.id ? "checked" : ""}>
      <span class="grow"><b>${esc(p.name)}</b><span class="muted small">${esc(p.text)}</span></span>
      <span class="gppreis"><b>${euro(p.preis)}</b><span class="muted small">im Monat</span></span></label>`;
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button><span class="needs">Beta</span></div>
    <h1>Pearl ${scrib("vormerken", "var(--p-mint)")}.</h1>
    <p class="lead small-lead">Vormerken kostet nichts und verpflichtet zu nichts. Bezahlt wird erst, wenn Pearl startet, und nur, wenn du dann zusagst. Wer dabei ist, behält seinen Preis.</p>
    ${!r.darf ? `<div class="card note">Vormerken gibt es gerade nur in der Beta.</div>` : `
    <form id="gpform"><div class="card list">${r.plaene.map(zeile).join("")}</div>
      <div class="row"><button class="primary">${r.plan ? "Ändern" : "Vormerken"}</button>${r.plan ? `<button type="button" class="quiet" id="gpweg">Nicht mehr vormerken</button>` : ""}</div>
      <p class="muted small">Preise inklusive Umsatzsteuer.${r.plan ? ` Vorgemerkt: ${esc(r.plaene.find((p) => p.id === r.plan)?.name ?? r.plan)}.` : ""}</p></form>`}`;
  document.getElementById("back").onclick = () => go("jetzt");
  const form = document.getElementById("gpform"); if (!form) return;
  form.querySelectorAll("input[name=plan]").forEach((i) => i.onchange = () => form.querySelectorAll(".gpstufe").forEach((l) => l.classList.toggle("on", l.querySelector("input").checked)));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const plan = form.querySelector("input[name=plan]:checked")?.value; if (!plan) return;
    try { await api("/api/beta/reservierung", { method: "PUT", body: { plan } }); } catch (err) { return alert(err.message); }
    reward("Vorgemerkt.", "Danke. Du hörst von uns, bevor irgendetwas kostet.", { after: () => go("jetzt") });
  };
  const weg = document.getElementById("gpweg");
  if (weg) weg.onclick = async () => { await api("/api/beta/reservierung", { method: "DELETE" }); gruenderplatz(); };
}

/** Betreiber: Codes je Welle anlegen, Liste, Wochenzahlen. */
async function betaAdmin(neu = null) {
  const [codes, alle, rm] = await Promise.all([api("/api/admin/beta/codes"), api("/api/admin/beta/woche"), api("/api/admin/rueckmeldungen").catch(() => ({ rueckmeldungen: [] }))]);
  const pct = (q) => q.anteil === null ? "–" : `${q.anteil} %`;
  const zahl = (label, q, ziel) => `<div class="item"><div class="grow">${esc(label)}<div class="muted small">Ziel ${esc(ziel)} · Basis ${q.basis}</div></div><b>${pct(q)}</b></div>`;
  const STATUS = { offen: "offen", eingeloest: "eingelöst", gesperrt: "gesperrt", abgelaufen: "abgelaufen" };
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button><span class="needs">Beta</span></div>
    <h1>Erste Tester</h1>
    <div class="card"><h3>Rückmeldungen</h3>${rm.rueckmeldungen.length ? `<div class="list">${rm.rueckmeldungen.map((x) => `<div class="item"><div class="grow">${esc(x.text)}<div class="muted small">${esc(x.name ?? x.email)} · <a href="mailto:${esc(x.email)}">${esc(x.email)}</a> · ${esc(new Date(x.at).toLocaleString("de-DE", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }))}</div></div></div>`).join("")}</div>` : `<p class="muted">Noch keine. Jede neue kommt auch als Mitteilung.</p>`}</div>
    <div class="card"><h3>Diese Woche</h3><p class="muted">${alle.tester} Tester, ${alle.aktiv7} in den letzten 7 Tagen aktiv. Wer sich ohne Code registriert, zählt als Welle 0 (die ersten 50).</p>
      <div class="list">${zahl("Pearl an 4 von 7 Tagen", alle.pearlVierTage, "40 %")}${zahl("Brief in Woche 1", alle.briefWoche1, "70 %")}${zahl("5 Dokumente oder Verträge in Woche 1", alle.fuenfDokumenteWoche1, "70 %")}
        ${zahl("Brief richtig verstanden", alle.briefRichtig, "85 %")}${zahl("Aktiv nach 4 Wochen", alle.aktivNach4Wochen, "50 %")}${zahl("Sehr enttäuscht ohne Pearl", alle.sehrEnttaeuscht, "40 %")}
        ${zahl(`Pearl vorgemerkt (${alle.reserviert.pearl})`, alle.reserviert, "30 %")}</div>
      ${alle.genervt.length ? `<h3>Was genervt hat</h3><ul>${alle.genervt.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}</div>
    ${neu ? `<div class="card note"><b>Neue Codes, nur jetzt sichtbar</b><ul>${neu.map((c) => `<li><code>${esc(c.code)}</code>${c.notiz ? ` · ${esc(c.notiz)}` : ""}</li>`).join("")}</ul></div>` : ""}
    <div class="card"><h3>Codes anlegen</h3><form id="bcform" style="display:grid;gap:10px">
      <label>Welle <input name="welle" type="number" min="0" max="20" value="1" required></label>
      <label>Namen, einer pro Zeile <textarea name="namen" rows="5" placeholder="Anna&#10;Jonas"></textarea></label>
      <button class="primary">Codes anlegen</button></form></div>
    <div class="card"><h3>Alle Codes</h3>${codes.codes.length ? `<div class="list">${codes.codes.map((c) => `<div class="item"><div class="grow">Welle ${c.welle}${c.notiz ? ` · ${esc(c.notiz)}` : ""}<div class="muted small">${esc(STATUS[c.status] ?? c.status)}${c.email ? ` · ${esc(c.email)}` : ""}</div></div>${c.status === "offen" ? `<button class="quiet" data-sperren="${esc(c.id)}">Sperren</button>` : ""}</div>`).join("")}</div>` : `<p class="muted">Noch keine.</p>`}</div>`;
  document.getElementById("back").onclick = () => go("mehr");
  const f = document.getElementById("bcform");
  f.onsubmit = async (e) => {
    e.preventDefault();
    const namen = f.namen.value.split("\n").map((s) => s.trim()).filter(Boolean);
    try { const r = await api("/api/admin/beta/codes", { method: "POST", body: { welle: Number(f.welle.value), anzahl: Math.max(1, namen.length), notizen: namen } }); betaAdmin(r.codes); }
    catch (err) { alert(err.message); }
  };
  $app.querySelectorAll("[data-sperren]").forEach((b) => b.onclick = async () => { await api(`/api/admin/beta/codes/${b.dataset.sperren}`, { method: "DELETE" }); betaAdmin(); });
}

/** Betreiber: KI-Kosten, Budget und wer wie viel nutzt. */
async function kiKosten() {
  const k = await api("/api/admin/ki-kosten");
  const eur = (v) => v.toLocaleString("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: v < 0.1 ? 4 : 2 });
  const tok = (n) => n >= 1e6 ? `${(n / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 })} Mio.` : n >= 1e3 ? `${Math.round(n / 1e3).toLocaleString("de-DE")} Tsd.` : String(n);
  const ART = { gespraech: "Gespräch", lesen: "Post lesen", entwurf: "Entwürfe", kennenlernen: "Kennenlernen" };
  const TARIF = { betreiber: "Betreiber", kennenlernen: "Kennenlernen", probe: "Probezeit", free: "Free", pearl: "Pearl" };
  const balken = (label, b) => { const p = b.limit ? Math.min(100, Math.round((b.eur / b.limit) * 100)) : 100;
    return `<div class="item"><div class="grow">${esc(label)}<div class="muted small">${eur(b.eur)} von ${eur(b.limit)}</div>
      <div style="height:6px;border-radius:3px;background:var(--line);margin-top:6px"><div style="height:6px;border-radius:3px;width:${p}%;background:${p >= 100 ? "var(--p-rose)" : p >= 80 ? "var(--p-lav)" : "var(--p-mint)"}"></div></div></div><b>${p} %</b></div>`; };
  const zeile = (titel, z, extra = "") => `<div class="item"><div class="grow">${titel}<div class="muted small">${z.aufrufe} Aufrufe · ${tok(z.tokensEin)} rein · ${tok(z.tokensAus)} raus${extra}</div></div><b>${eur(z.eur)}</b></div>`;
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button><span class="needs">KI-Kosten</span></div>
    <h1>KI-Kosten</h1>
    <p class="lead small-lead">${k.modell ? `Modell ${esc(k.modell)}. ` : ""}Ist ein Budget aufgebraucht, macht Pearl Pause, bis Tag oder Monat vorbei sind. Grenzen in der .env: KI_BUDGET_TAG_EUR, KI_BUDGET_MONAT_EUR, KI_BUDGET_FREE_MONAT_EUR.</p>
    <div class="card"><h3>Budget</h3><div class="list">${balken("Heute, alle", k.budget.tag)}${balken("Dieser Monat, alle", k.budget.monat)}${balken("Dieser Monat, Free und Probezeit", k.budget.free)}</div></div>
    <div class="card"><h3>Wofür, diesen Monat</h3>${k.arten.length ? `<div class="list">${k.arten.map((a) => zeile(esc(ART[a.art] ?? a.art), a)).join("")}</div>` : `<p class="muted">Noch nichts.</p>`}</div>
    <div class="card"><h3>Wer, diesen Monat</h3>${k.nutzer.length ? `<div class="list">${k.nutzer.map((n) => zeile(esc(n.email), n, ` · ${esc(TARIF[n.tarif] ?? n.tarif)}`)).join("")}</div>` : `<p class="muted">Noch niemand.</p>`}</div>
    <div class="card"><h3>Letzte 30 Tage</h3>${k.tage.length ? `<div class="list">${k.tage.slice().reverse().map((t) => zeile(esc(new Date(t.tag).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" })), t)).join("")}</div>` : `<p class="muted">Noch nichts.</p>`}</div>`;
  document.getElementById("back").onclick = () => go("mehr");
}

/** Betreiber: Creator anlegen, Zahlen, Auszahlung markieren, pausieren. */
async function partnerAdmin(neu = null) {
  const { partner } = await api("/api/admin/partner");
  const eur = (c) => (c / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
  $app.innerHTML = `<div class="top"><button class="back" id="back">‹ Zurück</button><span class="needs">Creator</span></div>
    <h1>Creator</h1>
    <p class="lead small-lead">Keine Gage. Follower sparen 10 % in den ersten 12 Monaten, Creator bekommen 10 % davon, was diese Menschen in ihren ersten 12 Monaten netto zahlen.</p>
    ${neu ? `<div class="card note"><b>${esc(neu.code)} angelegt.</b> Einblick-Link für den Creator, nur jetzt sichtbar:<br><code>${esc(neu.einblick)}</code><br>Link für Follower: <code>${esc(location.origin)}/#code/${esc(neu.code)}</code></div>` : ""}
    <div class="card"><h3>Creator anlegen</h3><form id="paform" style="display:grid;gap:10px">
      <input name="name" placeholder="Name, wie er in der App steht" required maxlength="80">
      <input name="code" placeholder="Code, z. B. LENA" required maxlength="20">
      <input name="kontakt" placeholder="Kontakt (E-Mail oder Handle)">
      <label>Beta-Plätze über diesen Code <input name="betaPlaetze" type="number" min="0" max="1000" value="0"></label>
      <button class="primary">Anlegen</button></form></div>
    <div class="card"><h3>Alle Creator</h3>${partner.length ? `<div class="list">${partner.map((p) => `<div class="item"><div class="grow"><b>${esc(p.name)}</b> · ${esc(p.code)}${p.pausiert ? " · pausiert" : ""}
        <div class="muted small">${p.anmeldungen} angemeldet${p.betaPlaetze ? `, ${p.beta} von ${p.betaPlaetze} Beta-Plätzen` : ""}, ${p.zahlend} zahlen · wartet ${eur(p.provision.wartetCent)} · fällig ${eur(p.provision.faelligCent)} · ausgezahlt ${eur(p.provision.ausgezahltCent)}${p.vertragAm ? ` · Vertrag ${esc(p.vertragAm)}` : " · ohne Vertrag"}</div></div>
        <div class="row small">${p.provision.faelligCent ? `<button data-auszahlen="${esc(p.id)}">Ausgezahlt</button>` : ""}${p.vertragAm ? "" : `<button class="quiet" data-vertrag="${esc(p.id)}">Vertrag heute</button>`}<button class="quiet" data-pause="${esc(p.id)}" data-an="${p.pausiert ? "0" : "1"}">${p.pausiert ? "Fortsetzen" : "Pausieren"}</button></div></div>`).join("")}</div>` : `<p class="muted">Noch keine.</p>`}</div>`;
  document.getElementById("back").onclick = () => go("mehr");
  const f = document.getElementById("paform");
  f.onsubmit = async (e) => {
    e.preventDefault();
    try { partnerAdmin(await api("/api/admin/partner", { method: "POST", body: { name: f.name.value, code: f.code.value, kontakt: f.kontakt.value || undefined, betaPlaetze: Number(f.betaPlaetze.value || 0) } })); }
    catch (err) { alert(err.message); }
  };
  $app.querySelectorAll("[data-auszahlen]").forEach((b) => b.onclick = async () => {
    const referenz = prompt("Referenz der Überweisung oder Gutschrift-Nummer");
    if (!referenz) return;
    await api(`/api/admin/partner/${b.dataset.auszahlen}/auszahlung`, { method: "POST", body: { referenz } }); partnerAdmin();
  });
  $app.querySelectorAll("[data-vertrag]").forEach((b) => b.onclick = async () => { await api(`/api/admin/partner/${b.dataset.vertrag}`, { method: "PATCH", body: { vertragAm: new Date().toISOString().slice(0, 10) } }); partnerAdmin(); });
  $app.querySelectorAll("[data-pause]").forEach((b) => b.onclick = async () => { await api(`/api/admin/partner/${b.dataset.pause}`, { method: "PATCH", body: { pausiert: b.dataset.an === "1" } }); partnerAdmin(); });
}
