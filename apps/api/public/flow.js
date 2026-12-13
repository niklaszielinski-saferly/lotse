// Gesprächs-Bausteine für Intro und Kennenlernen: ruhige Blasen, antippbare Antworten, spürbares Feedback.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** Ruhig heißt: das Gerät wünscht weniger Bewegung, „Weniger Bewegung“ ist an oder ein reizarmer Look ist gewählt. */
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("ruhig") || document.documentElement.classList.contains("look-ruhig");
const sleep = (ms) => new Promise((r) => setTimeout(r, calm() ? Math.min(ms, 120) : ms));

// Haptik: Android über vibrate, iPhone (Safari 18+) über einen versteckten Schalter, der beim Umschalten leicht klickt.
// Sparsam: ein normales Tippen ist still. Spürbar wird es nur, wenn etwas einrastet (eine Handlung gewählt) oder fertig ist.
let hapticLabel = null, hapticZuletzt = 0;
export function haptic(strength = "leicht") {
  try {
    if (strength !== "einrasten" && strength !== "stark") return;
    const jetzt = Date.now(); if (jetzt - hapticZuletzt < 700) return; hapticZuletzt = jetzt;
    if (navigator.vibrate) { navigator.vibrate(strength === "stark" ? 14 : 6); return; }
    if (!hapticLabel) {
      hapticLabel = document.createElement("label");
      hapticLabel.setAttribute("aria-hidden", "true");
      hapticLabel.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("switch", "");
      hapticLabel.appendChild(input);
      document.body.appendChild(hapticLabel);
    }
    hapticLabel.click();
  } catch { /* ohne Haptik geht es auch */ }
}

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
const MIC = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>`;

/** Mikrofon-Knopf an einem Eingabefeld: Gesprochenes landet im Feld und wird abgeschickt. */
function micFor(form, field, lang) {
  const btn = form.querySelector("[data-mic]");
  if (!btn || !SpeechRec) return;
  let rec = null;
  btn.onclick = () => {
    if (rec) { rec.stop(); return; }
    haptic();
    rec = new SpeechRec();
    rec.lang = lang; rec.interimResults = true; rec.continuous = false;
    let text = "";
    btn.classList.add("listening");
    rec.onresult = (e) => { text = [...e.results].map((r) => r[0].transcript).join(" "); field.value = text; };
    rec.onerror = () => {};
    rec.onend = () => { btn.classList.remove("listening"); rec = null; if (text.trim()) form.requestSubmit(); };
    try { rec.start(); } catch { btn.classList.remove("listening"); rec = null; }
  };
}

export class Chat {
  constructor(root, { compact = false } = {}) {
    this.root = root;
    root.innerHTML = `<div class="flow ${compact ? "compact" : ""}"><div class="stream" aria-live="polite"></div><div class="dock"></div></div>`;
    this.stream = root.querySelector(".stream");
    this.dock = root.querySelector(".dock");
  }

  scroll() {
    const last = this.stream.lastElementChild;
    if (last) last.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "end" });
  }

  bubble(html, who = "lotse", extra = "") {
    const el = document.createElement("div");
    el.className = `bubble ${who} ${extra}`;
    el.innerHTML = html;
    this.stream.appendChild(el);
    // Im kompakten Modus bleibt das Gespräch kurz und ruhig: ältere Blasen verblassen und gehen
    if (this.root.querySelector(".flow.compact")) {
      const all = this.stream.querySelectorAll(".bubble:not(.typing)");
      for (let i = 0; i < all.length - 6; i++) all[i].remove();
    }
    this.scroll();
    return el;
  }

  /** Pearl schreibt: kurz Tippen anzeigen, dann die Blase. Länge bestimmt die Tipp-Dauer. */
  async say(text, { html = false, delay } = {}) {
    const dots = this.bubble(`<span class="dots"><i></i><i></i><i></i></span>`, "lotse", "typing");
    await sleep(delay ?? Math.min(300 + String(text).length * 12, 1100));
    dots.remove();
    return this.bubble(html ? text : esc(text));
  }

  /** Pearl denkt nach (z. B. während die KI antwortet): Tipp-Punkte, bis die Antwort da ist. */
  thinking(on) {
    if (on && !this.dotsEl) this.dotsEl = this.bubble(`<span class="dots"><i></i><i></i><i></i></span>`, "lotse", "typing");
    else if (!on && this.dotsEl) { this.dotsEl.remove(); this.dotsEl = null; }
  }

  note(text) { return this.bubble(esc(text), "lotse", "note"); }

  clearDock() { this.dock.innerHTML = ""; }

  /** Antwort des Nutzers als Blase, mit kleinem Hüpfer. */
  answer(text) {
    haptic();
    return this.bubble(esc(text), "me");
  }

  /**
   * Fragt und wartet auf die Antwort.
   * type: text | longtext | month | yesno | choice | multi | cards
   * free: bei choice/yesno zusätzlich ein freies Feld; bei Text ein Mikrofon (wenn das Gerät Sprache kann)
   * Gibt einen String, ein Array (multi) oder null (übersprungen) zurück.
   */
  ask({ type = "text", options = [], placeholder = "", skip = null, send = "Weiter", addOwn = false, value = "", free = false, lang = "de-DE" } = {}) {
    return new Promise((resolve) => {
      let finished = false;
      const done = (val, shown) => {
        if (finished) return;
        finished = true;
        this.dock.classList.add("leaving");
        setTimeout(() => { this.clearDock(); this.dock.classList.remove("leaving"); }, calm() ? 0 : 160);
        if (shown !== undefined) this.answer(shown);
        resolve(val);
      };
      const skipBtn = skip ? `<button type="button" class="ghost" data-skip>${esc(skip)}</button>` : "";
      if (type === "yesno") options = [{ value: "ja", label: "Ja" }, { value: "nein", label: "Nein" }];
      const opts = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));

      const micBtn = SpeechRec ? `<button type="button" class="mic" data-mic aria-label="Antwort sprechen">${MIC}</button>` : "";
      if (type === "choice" || type === "yesno") {
        // free: Knöpfe sind nur Vorschläge, darunter darf man immer selbst schreiben oder sprechen
        this.dock.innerHTML = `<div class="choices">${opts.map((o, i) => `<button type="button" class="choice" style="--i:${i}" data-v="${esc(o.value)}">${esc(o.label)}</button>`).join("")}${skipBtn}</div>
          ${free ? `<form class="say free"><input placeholder="Oder in eigenen Worten …" maxlength="300" enterkeyhint="send" aria-label="Eigene Antwort">${micBtn}<button class="primary send" aria-label="Senden">↑</button></form>` : ""}`;
        this.dock.querySelectorAll("[data-v]").forEach((b) => b.onclick = () => {
          b.classList.add("picked");
          done(b.dataset.v, opts.find((o) => o.value === b.dataset.v).label);
        });
        const ff = this.dock.querySelector("form.free");
        if (ff) {
          const field = ff.querySelector("input");
          micFor(ff, field, lang);
          ff.onsubmit = (e) => {
            e.preventDefault();
            const v = field.value.trim();
            if (!v) { field.classList.add("shake"); setTimeout(() => field.classList.remove("shake"), 300); return; }
            done(v, v);
          };
        }
      } else if (type === "cards") {
        this.dock.innerHTML = `<div class="optcards">${opts.map((o, i) => `<button type="button" class="optcard" style="--i:${i}" data-v="${esc(o.value)}"><b>${esc(o.label)}</b><span>${esc(o.hint ?? "")}</span></button>`).join("")}</div>`;
        this.dock.querySelectorAll("[data-v]").forEach((b) => b.onclick = () => { b.classList.add("picked"); done(b.dataset.v, opts.find((o) => o.value === b.dataset.v).label); });
      } else if (type === "multi") {
        const chosen = new Set(value || []);
        const own = [];
        const render = () => {
          this.dock.innerHTML = `<div class="choices multi">${opts.map((o, i) => `<button type="button" class="choice ${chosen.has(o.value) ? "on" : ""}" style="--i:${i}" data-v="${esc(o.value)}">${esc(o.label)}</button>`).join("")}
            ${own.map((x) => `<button type="button" class="choice on" data-own="${esc(x)}">${esc(x)} ✕</button>`).join("")}</div>
            ${addOwn ? `<form class="ownrow"><input placeholder="Etwas anderes …" maxlength="40"><button>+</button></form>` : ""}
            <div class="row"><button type="button" class="primary" data-send>${esc(send)}</button>${skipBtn}</div>`;
          this.dock.querySelectorAll("[data-v]").forEach((b) => b.onclick = () => {
            haptic();
            chosen.has(b.dataset.v) ? chosen.delete(b.dataset.v) : chosen.add(b.dataset.v);
            b.classList.toggle("on");
          });
          this.dock.querySelectorAll("[data-own]").forEach((b) => b.onclick = () => { own.splice(own.indexOf(b.dataset.own), 1); render(); });
          const f = this.dock.querySelector(".ownrow");
          if (f) f.onsubmit = (e) => { e.preventDefault(); const v = f.querySelector("input").value.trim(); if (v.length >= 2 && !own.includes(v)) { own.push(v); haptic(); } render(); this.dock.querySelector(".ownrow input")?.focus(); };
          this.dock.querySelector("[data-send]").onclick = () => {
            const labels = [...opts.filter((o) => chosen.has(o.value)).map((o) => o.label), ...own];
            done({ values: [...chosen], own: [...own] }, labels.length ? labels.join(", ") : "Erstmal nichts");
          };
          const sk = this.dock.querySelector("[data-skip]"); if (sk) sk.onclick = () => done(null, skip);
        };
        render();
        return;
      } else {
        const input = type === "longtext"
          ? `<textarea rows="3" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
          : `<input ${type === "month" ? 'type="month"' : ""} placeholder="${esc(placeholder)}" value="${esc(value)}" maxlength="300" enterkeyhint="send">`;
        this.dock.innerHTML = `<form class="say">${input}${free && type !== "month" ? micBtn : ""}<button class="primary send" aria-label="Senden">${type === "month" ? "OK" : "↑"}</button></form>${skip ? `<div class="row">${skipBtn}</div>` : ""}`;
        const form = this.dock.querySelector("form");
        const field = form.querySelector("input, textarea");
        micFor(form, field, lang);
        setTimeout(() => field.focus({ preventScroll: true }), calm() ? 0 : 250);
        if (field.tagName === "TEXTAREA") field.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } };
        form.onsubmit = (e) => {
          e.preventDefault();
          const v = field.value.trim();
          if (!v) { field.classList.add("shake"); setTimeout(() => field.classList.remove("shake"), 300); return; }
          const shown = type === "month" ? new Date(`${v}-01T12:00`).toLocaleDateString("de-DE", { month: "long", year: "numeric" }) : v;
          done(v, shown);
        };
      }
      const sk = this.dock.querySelector("[data-skip]");
      if (sk) sk.onclick = () => done(null, skip);
      this.scroll();
    });
  }
}

// Sanfte Töne: kurz, leise, ohne Dateien (Web Audio). Abschaltbar in den Einstellungen.
let audioCtx = null;
export const sound = { on: true };
export function chime(kind = "erledigt") {
  if (!sound.on) return;
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const notes = kind === "erledigt" ? [659.25, 987.77] : kind === "fertig" ? [523.25, 659.25, 783.99] : [880];
    const t0 = audioCtx.currentTime;
    notes.forEach((f, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = "sine"; o.frequency.value = f;
      const t = t0 + i * 0.11;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(kind === "tick" ? 0.03 : 0.07, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(g).connect(audioCtx.destination);
      o.start(t); o.stop(t + 1);
    });
  } catch { /* ohne Ton geht es auch */ }
}

/** Ein einzelner weicher Ton, z. B. fürs Entwirren-Spiel: jede gelöste Kreuzung eine Stufe höher. */
export function ton(freq, vol = 0.05) {
  if (!sound.on) return;
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime;
    o.type = "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + 0.65);
  } catch { /* still */ }
}
