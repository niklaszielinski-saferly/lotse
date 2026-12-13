// Ankommen als Gespräch (keine Auswahl von Bereichen: Pearl bildet sie selbst aus dem, was sie liest und hört). Wer neu ist, landet direkt im Chat mit Pearl. Sie stellt sich in zwei Sätzen vor, das Postfach
// wird im Gespräch verbunden (das Formular kommt als ruhiges Blatt von unten), sie fragt das Wenige, was sie braucht,
// als Auswahl mit Empfehlung, und lernt dich dann kennen. Ihre erste richtige Nachricht danach ist, was sie gefunden hat.
// Was hier gesagt wurde, wird der Anfang deines Chats (POST /api/ankommen/verlauf). Ohne eigene KI-Aufrufe.
// Bekommt die Helfer der App über ctx: { $app, api, esc, haptic, chime, me, start, pushAn, fertig }.
import { kugel } from "/kugel.js";
import { bereichHue } from "/farben.js";
import { LOOKS, aktuellerLook } from "/looks.js";
import { entrausche } from "/partikel.js";
import { calm } from "/flow.js";

const BEISPIELE = [
  "z. B. Abgabe der Masterarbeit im März",
  "z. B. Kita-Platz finden und Umzug planen",
  "z. B. Rechnungen meiner Kunden im Blick behalten",
  "z. B. Halbmarathon im Frühjahr",
  "z. B. Geburtstage in der Familie nicht vergessen",
  "z. B. erste eigene Wohnung einrichten",
];
const DOK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg>`;
const zahl = (n) => Number(n).toLocaleString("de-DE");
const pause = (ms) => new Promise((ok) => setTimeout(ok, calm() ? 0 : ms));

/** Farbton eines Bereichs, Unbekanntes bekommt einen festen Ton aus dem Namen (wie auf der Karte). */
export function farbton(name) {
  const h = bereichHue(name);
  if (h != null) return h;
  let x = 0; for (const ch of name) x = (x * 31 + ch.charCodeAt(0)) % 360;
  return x;
}

export async function ankommen(c) {
  const { $app, api, esc, haptic, chime, me } = c;
  document.body.dataset.view = "gespraech";
  const kraft = LOOKS[aktuellerLook()]?.kraft ?? 0.85;
  const name = (me.displayName ?? "").trim().split(/\s+/)[0] || "";
  const wahl = { anliegen: "", ruhe: "normal" };
  /** Was gesagt wurde, in Reihenfolge. Wird am Ende der Anfang des Chats. */
  const verlauf = [];
  let gespeichert = false;

  $app.innerHTML = `<div class="top chathead ak-kopf"><div class="chatkopf"><span class="pearlpunkte kopfpearl" id="akkopfpearl"><canvas></canvas></span><span><b>Pearl</b><span class="kennt" id="akkennt">lernt dich kennen</span></span></div></div>
    <div class="chat ak-chat" id="chat" aria-live="polite">
      <div class="ak-intro"><div class="ak-pearl" id="akpearl"><canvas></canvas></div><h1 id="akhallo">${name ? `Hallo, ${esc(name)}.` : "Hallo."}</h1></div>
    </div>
    <div class="composer2 pg-schreiben ak-unten"><div class="pg-vorschlaege" id="pgvorschlaege"></div>
      <form class="row nowrap" id="aksend"><label class="sr" for="akm">Nachricht an Pearl</label><input id="akm" dir="auto" placeholder="Pearl schreibt …" autocomplete="off" enterkeyhint="send" disabled>
        <button class="pg-senden" aria-label="Senden" disabled><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></form>
    </div>`;
  const chat = document.getElementById("chat"), leiste = document.getElementById("pgvorschlaege");
  const form = document.getElementById("aksend"), feld = document.getElementById("akm");
  const kennt = document.getElementById("akkennt"), kopf = $app.querySelector(".ak-kopf");
  const hue = (b) => bereichHue(b.name, b.grundart) ?? farbton(b.name || b.grundart || "");
  // Die große Pearl oben ist der Anfang des Gesprächs. Scrollt sie weg, übernimmt die kleine im Kopf.
  const gross = kugel(document.querySelector("#akpearl canvas"), [], { kraft, leer: true, intro: true, hue });
  const klein = kugel(document.querySelector("#akkopfpearl canvas"), [], { kraft, leer: true, intro: false, hue });
  let quellen = [];
  const fuellen = (q) => { quellen = q; gross.quellen(q); klein.quellen(q); };
  if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => kopf.classList.toggle("zeigt", !e.isIntersecting), { rootMargin: "-60px 0px 0px 0px" }).observe(document.getElementById("akpearl"));
  const schwebt = () => { if (!document.body.contains(chat)) return window.removeEventListener("scroll", schwebt); kopf.classList.toggle("schwebt", window.scrollY > 4); };
  window.addEventListener("scroll", schwebt, { passive: true });

  const unten = () => requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: calm() ? "auto" : "smooth" }));
  /** Pearl tippt kurz, dann steht ihre Nachricht da. Längere Sätze brauchen etwas länger, nie hektisch. */
  const tippt = async (ms) => {
    if (calm() || !ms) return;
    const t = document.createElement("div"); t.className = "pg-msg pearl tippt"; t.innerHTML = `<span class="dots" aria-label="Pearl schreibt"><i></i><i></i><i></i></span>`;
    chat.appendChild(t); unten(); await new Promise((ok) => setTimeout(ok, ms)); t.remove();
  };
  const sag = async (text, { cls = "", merken = true, warte } = {}) => {
    await tippt(warte ?? Math.min(1500, 450 + text.length * 9));
    const d = document.createElement("div"); d.className = `pg-msg pearl ${cls}`.trim(); d.innerHTML = `<p>${esc(text)}</p>`;
    chat.appendChild(d); unten();
    if (merken) verlauf.push({ rolle: "pearl", text });
    await pause(260);
    return d;
  };
  const ich = (text, { merken = true, html } = {}) => {
    const d = document.createElement("div"); d.className = "pg-msg ich"; d.innerHTML = html ?? `<p>${esc(text)}</p>`;
    chat.appendChild(d); unten(); haptic();
    if (merken) verlauf.push({ rolle: "ich", text });
    return d;
  };
  /** Eine Entscheidung wie im Chat: jede Möglichkeit mit einem Satz, was dann passiert, die empfohlene oben. */
  const waehle = (optionen) => new Promise((ok) => {
    const box = document.createElement("div"); box.className = "pg-entscheid"; box.setAttribute("role", "group");
    const sortiert = [...optionen.filter((o) => o.empfohlen), ...optionen.filter((o) => !o.empfohlen)];
    box.innerHTML = sortiert.map((o, i) => `<button class="pg-option${o.empfohlen ? " empfohlen" : ""}" data-i="${i}"><span class="pg-otext"><b>${esc(o.text)}</b>${o.folge ? `<span>${esc(o.folge)}</span>` : ""}</span>${o.empfohlen ? `<span class="pg-oempf">Empfohlen</span>` : ""}</button>`).join("");
    chat.appendChild(box); unten();
    box.querySelectorAll(".pg-option").forEach((el) => el.onclick = () => {
      if (box.classList.contains("entschieden")) return;
      haptic(); box.classList.add("entschieden");
      box.querySelectorAll(".pg-option").forEach((x) => { if (x !== el) x.remove(); });
      el.disabled = true;
      const o = sortiert[Number(el.dataset.i)];
      verlauf.push({ rolle: "ich", text: o.text });
      ok(o);
    });
  });
  /** Antwortvorschläge als schlichte Zeile über der Eingabe, wie im Chat. */
  const vorschlaege = (liste) => new Promise((ok) => {
    leiste.innerHTML = `<div class="pg-antworten"><div class="pg-wahl">${liste.map((a, i) => `<button class="${a.haupt ? "haupt" : ""}" data-i="${i}">${esc(a.text)}</button>`).join("")}</div></div>`;
    leiste.querySelectorAll("button").forEach((b) => b.onclick = () => { leiste.innerHTML = ""; ok(liste[Number(b.dataset.i)]); });
    unten();
  });
  /** Pearl fragt frei: die Eingabe unten wird wach, ein Vorschlag steht darüber. */
  const frei = (platzhalter, ausweg) => new Promise((ok) => {
    feld.disabled = false; form.querySelector("button").disabled = false; feld.placeholder = platzhalter;
    const ende = (t) => {
      feld.disabled = true; form.querySelector("button").disabled = true; feld.placeholder = lernStatus && !lernStatus.classList.contains("fertig") ? "Pearl liest gerade …" : "Pearl schreibt …"; feld.value = ""; feld.blur();
      leiste.innerHTML = ""; form.onsubmit = null; ok(t);
    };
    form.onsubmit = (e) => { e.preventDefault(); const t = feld.value.trim(); if (t) ende(t.slice(0, 2000)); };
    if (ausweg) vorschlaege([{ text: ausweg }]).then(() => { if (form.onsubmit) ende(null); });
    if (!matchMedia("(pointer: coarse)").matches) feld.focus();
  });

  /** Einmal speichern, was Pearl wissen muss (Bereiche, wie oft sie sich meldet). Danach gilt man als angekommen. */
  const speichern = async () => {
    await api("/api/onboarding", { method: "POST", body: { situations: [], eigene: [], antworten: {}, anliegen: "", tier: "organisiert", ruhe: wahl.ruhe, anrede: "du", displayName: me.displayName ?? "" } });
    gespeichert = true;
  };

  // ---------- Das Postfach-Blatt: kommt von unten wie in iOS, Abbrechen oben links ----------
  const postfachBlatt = () => new Promise((ok) => {
    const hg = document.createElement("div"); hg.className = "ak-blatt-hg";
    hg.innerHTML = `<form class="ak-blatt" role="dialog" aria-modal="true" aria-labelledby="akblatttitel" novalidate>
        <span class="ak-griff" aria-hidden="true"></span>
        <div class="ak-blatt-nav"><button type="button" class="ak-ab" data-ab>Abbrechen</button><b id="akblatttitel">Postfach verbinden</b><span></span></div>
        <p class="ak-blatt-text">Ich lese deine iCloud-Mails der letzten 30 Tage. Ich markiere nichts als gelesen und verschicke nichts. Trennen kannst du jederzeit.</p>
        <div class="ak-gruppe"><input name="email" type="email" inputmode="email" placeholder="deine@icloud.com" autocomplete="email" required>
          <input name="appPassword" placeholder="App-Passwort" autocomplete="off" autocapitalize="off" spellcheck="false" required></div>
        <details class="ak-hilfe"><summary>So bekommst du ein App-Passwort</summary>
          <ol><li>Öffne <a href="https://account.apple.com" target="_blank" rel="noopener">account.apple.com</a> und melde dich an.</li><li>Unter „Anmeldung und Sicherheit“ auf „App-spezifische Passwörter“ tippen.</li><li>Einen Namen wie „Pearl“ vergeben und das Passwort hier einfügen.</li></ol>
          <p>Dein normales Apple-Passwort brauche ich nicht.</p></details>
        <p class="ak-fehler" id="akblattfehler" role="alert"></p>
        <button class="ak-los">Verbinden</button>
      </form>`;
    document.body.appendChild(hg);
    const f = hg.querySelector("form"), los = f.querySelector(".ak-los"), fehler = hg.querySelector("#akblattfehler");
    requestAnimationFrame(() => requestAnimationFrame(() => hg.classList.add("auf")));
    setTimeout(() => f.email.focus(), calm() ? 0 : 380);
    const zu = (wert) => { hg.classList.remove("auf"); setTimeout(() => hg.remove(), calm() ? 0 : 420); ok(wert); };
    hg.addEventListener("click", (e) => { if (e.target === hg) zu(null); });
    f.querySelector("[data-ab]").onclick = () => { haptic(); zu(null); };
    hg.addEventListener("keydown", (e) => { if (e.key === "Escape") zu(null); });
    f.onsubmit = async (e) => {
      e.preventDefault();
      const email = f.email.value.trim(), pw = f.appPassword.value.trim();
      if (!email || !pw) { fehler.textContent = !email ? "Deine iCloud-Adresse fehlt noch." : "Das App-Passwort fehlt noch."; return; }
      los.disabled = true; los.textContent = "Ich verbinde …"; fehler.textContent = "";
      try {
        const r = await api("/api/mail-accounts", { method: "POST", body: { email, appPassword: pw } });
        chime("tick"); haptic(); zu(r.email ?? email);
      } catch (x) { los.disabled = false; los.textContent = "Verbinden"; fehler.textContent = x.message; }
    };
  });

  // ---------- Ein Brief statt Postfach ----------
  const briefWaehlen = () => new Promise((ok) => {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*,application/pdf"; inp.hidden = true;
    document.body.appendChild(inp);
    let fertig = false;
    const ende = (f) => { if (fertig) return; fertig = true; inp.remove(); ok(f); };
    inp.onchange = () => ende(inp.files?.[0] ?? null);
    inp.addEventListener("cancel", () => ende(null));
    // Ältere Browser melden Abbrechen nicht: Kommt das Fenster ohne Datei zurück, gilt es als abgebrochen
    window.addEventListener("focus", () => setTimeout(() => { if (!inp.files?.length) ende(null); }, 1200), { once: true });
    inp.click();
  });

  // ---------- Kennenlernen: eine Nachricht von Pearl, die ruhig mitlebt ----------
  let lernStatus = null;
  const lernen = (art) => {
    const d = document.createElement("div"); d.className = "pg-msg pearl ak-lern";
    d.innerHTML = `<p class="ak-satz"><span class="ak-puls" aria-hidden="true"></span><span id="aksatz">${art === "brief" ? "Ich lese deinen Brief." : "Ich hole gerade deine Mails."}</span></p>
      <p class="ak-zahlen" id="akzahlen"></p><p class="ak-gesehen" id="akgesehen"></p>
      ${c.pushAn ? `<button class="ak-bescheid" id="akbescheid">Sag mir Bescheid, wenn du fertig bist</button>` : ""}`;
    chat.appendChild(d); unten();
    kennt.textContent = "liest gerade";
    if (feld.disabled) feld.placeholder = "Pearl liest gerade …";
    lernStatus = d;
    const satzEl = d.querySelector("#aksatz"), zahlenEl = d.querySelector("#akzahlen"), gesehenEl = d.querySelector("#akgesehen");
    const setze = (el, text) => {
      if (el.dataset.t === text) return; el.dataset.t = text;
      if (calm() || !el.textContent) { el.textContent = text; return; }
      el.classList.add("wechsel"); setTimeout(() => { el.textContent = text; el.classList.remove("wechsel"); }, 260);
    };
    const bescheid = d.querySelector("#akbescheid");
    if (bescheid) bescheid.onclick = async () => {
      haptic(); bescheid.disabled = true;
      const ok = await c.pushAn().catch(() => false);
      bescheid.outerHTML = `<p class="ak-gesehen">${ok ? "Mache ich. Du kannst die App solange schließen." : "Mitteilungen sind für Pearl auf diesem Gerät aus. Schau einfach später wieder rein."}</p>`;
    };
    // Kleine Zahlen zählen weich hoch statt zu springen
    const anzeige = { geholt: 0, abgelegt: 0, gelesen: 0, fristen: 0 }, ziel = { ...anzeige };
    const zahlenText = () => [
      ziel.geholt ? `${zahl(anzeige.geholt)} ${art === "brief" && ziel.geholt === 1 ? "Brief" : "Mails"}` : "",
      ziel.abgelegt ? `${zahl(anzeige.abgelegt)} still abgelegt` : "",
      ziel.gelesen ? `${zahl(anzeige.gelesen)} geordnet` : "",
      ziel.fristen ? `${zahl(anzeige.fristen)} ${ziel.fristen === 1 ? "Frist" : "Fristen"}` : "",
    ].filter(Boolean).join("  ·  ");
    let zaehlt = false;
    const zaehle = () => {
      if (zaehlt) return; zaehlt = true;
      const schritt = () => {
        let fertigGezaehlt = true;
        for (const k of Object.keys(ziel)) {
          const diff = ziel[k] - anzeige[k];
          if (diff) { anzeige[k] += calm() ? diff : Math.sign(diff) * Math.max(1, Math.round(Math.abs(diff) * 0.12)); fertigGezaehlt = false; }
        }
        zahlenEl.textContent = zahlenText();
        if (fertigGezaehlt || !document.body.contains(zahlenEl)) { zaehlt = false; return; }
        requestAnimationFrame(schritt);
      };
      requestAnimationFrame(schritt);
    };
    let aus = false, runde = 0, fehlversuche = 0, letzterStand = -1, seit = Date.now(), start = Date.now(), letzterStand2 = null;
    let loesen; const ergebnis = new Promise((ok) => { loesen = ok; });
    const tick = async () => {
      if (aus || !document.body.contains(d)) return;
      let st; try { st = await api("/api/ankommen/stand"); fehlversuche = 0; } catch { st = null; fehlversuche++; }
      if (!st && fehlversuche >= 5) { aus = true; return loesen({ haengt: "server", st: letzterStand2 }); }
      if (st) {
        letzterStand2 = st;
        const abgeholt = st.post + st.aussortiert;
        const fortschritt = st.gelesen + abgeholt;
        if (fortschritt !== letzterStand) { letzterStand = fortschritt; seit = Date.now(); }
        Object.assign(ziel, { geholt: abgeholt, abgelegt: st.aussortiert, gelesen: st.gelesen, fristen: st.fristen }); zaehle();
        setze(satzEl, st.fertig ? "Fertig für den Anfang."
          : !abgeholt ? (st.postfaecher ? "Ich hole gerade deine Mails." : "Ich lese deinen Brief.")
          : st.gelesen < 3 ? "Ich sortiere aus, was nur Rauschen ist."
          : Date.now() - seit > 25_000 ? "Das dauert gerade etwas länger. Ich bleibe dran."
          : "Ich lese das Wichtige zuerst.");
        if (st.beispiele?.length && !st.fertig) setze(gesehenEl, `Gerade gesehen: ${st.beispiele[runde % st.beispiele.length]}`);
        if (++runde % 4 === 1) api("/api/netz").then((w) => { if (w?.nodes?.some((n) => n.type === "bereich")) fuellen(w); }).catch(() => {});
        if (st.fertig) {
          aus = true; d.classList.add("fertig"); gesehenEl.textContent = ""; d.querySelector(".ak-bescheid")?.remove(); d.querySelector(".ak-gesehen")?.remove();
          chime("fertig"); haptic("stark"); kennt.textContent = "kennt dich jetzt ein Stück"; if (feld.disabled) feld.placeholder = "Pearl schreibt …";
          return loesen({ st });
        }
        // Nie hängen bleiben: Pearl liest im Hintergrund weiter, im Gespräch geht es spätestens nach wenigen Minuten mit dem weiter,
        // was sie schon hat (das Wichtige liest sie zuerst). Ganz ohne Fortschritt sagt sie es ehrlich und lässt dich rein.
        const lauf = Date.now() - start, still = Date.now() - seit;
        const genug = st.gelesen > 0 && ((lauf > 150_000 && st.gelesen >= 10) || lauf > 240_000 || still > 60_000);
        if (genug) {
          aus = true; d.classList.add("fertig"); setze(satzEl, "Genug für den Anfang. Den Rest lese ich im Hintergrund."); d.querySelector(".ak-bescheid")?.remove(); d.querySelector(".ak-gesehen")?.remove();
          chime("fertig"); haptic("stark"); kennt.textContent = "kennt dich jetzt ein Stück"; if (feld.disabled) feld.placeholder = "Pearl schreibt …";
          return loesen({ st, teil: true });
        }
        if (still > 90_000 || lauf > 5 * 60_000) { aus = true; return loesen({ haengt: "langsam", st }); }
      }
      setTimeout(tick, 2000);
    };
    tick();
    return { ergebnis, weiter: () => { aus = false; seit = Date.now(); start = Date.now(); const neu = new Promise((ok) => { loesen = ok; }); tick(); return neu; } };
  };

  /** Steckt es fest, sagt Pearl das ehrlich und lässt dich schon rein. Sie liest im Hintergrund weiter. */
  const abwarten = async (lauf) => {
    let r = await lauf.ergebnis;
    while (r.haengt) {
      await sag(r.haengt === "server" ? "Ich erreiche gerade den Server nicht. Du kannst dich schon umsehen, ich lese im Hintergrund weiter." : "Das dauert länger als gedacht. Du kannst dich schon umsehen, ich lese im Hintergrund weiter und sage dir Bescheid.");
      const w = await waehle([{ k: "rein", text: "Schon mal umsehen", folge: "Ich lese weiter, du findest alles im Gespräch.", empfohlen: true }, { k: "warten", text: "Ich warte noch", folge: "Ich bleibe hier und sage, wenn ich fertig bin." }]);
      if (w.k === "rein") return null;
      chat.appendChild(lernStatus); unten();
      r = await lauf.weiter();
    }
    return r.teil ? { ...r.st, teil: true } : r.st;
  };

  /** Die Fragen, die Pearl wirklich braucht: wie oft sie sich melden soll, und was dich gerade beschäftigt. */
  const fragen = async (einleitung, { liest = true, nurMelden = false } = {}) => {
    await sag(`${einleitung}Wie oft soll ich mich bei dir melden?`);
    const r = await waehle([
      { k: "normal", text: "Wenn es zählt", folge: "Bei Fristen, Antworten und allem, was dich betrifft. Sonst bin ich still.", empfohlen: true },
      { k: "wenig", text: "Selten", folge: "Nur, wenn etwas wirklich dringend ist." },
      { k: "viel", text: "Öfter", folge: "Auch bei Kleinigkeiten, damit du immer auf dem Stand bist." },
    ]);
    wahl.ruhe = r.k;
    const quittung = { normal: "Gut, dann melde ich mich nur, wenn es zählt.", wenig: "Gut, ich bleibe meistens still.", viel: "Gut, dann hörst du öfter von mir." }[r.k];
    if (nurMelden) { await sag(quittung); return; }
    await sag(`${quittung} Und was beschäftigt dich gerade? Ein Satz reicht.`);
    const t = await frei(BEISPIELE[Math.floor(Math.random() * BEISPIELE.length)], "Gerade nichts Bestimmtes");
    if (t) {
      // Das Anliegen geht am Ende als echte erste Nachricht an Pearl, darum hier nicht in den gespeicherten Verlauf
      ich(t, { merken: false }); wahl.anliegen = t;
      await sag(liest ? "Notiert. Darauf komme ich zurück, sobald ich durch bin." : "Notiert. Damit fangen wir gleich an.");
    } else { ich("Gerade nichts Bestimmtes"); await sag(liest ? "Auch gut. Dann schauen wir gleich, was ich finde." : "Auch gut."); }
  };

  /** Was Pearl gefunden hat: ihre erste richtige Nachricht. Konkret, mit Zahlen, jede Aussage belegt, dann womit sie anfangen würde. */
  const enthuellen = async (st) => {
    const [en, netz] = await Promise.all([api("/api/enthuellung").catch(() => null), api("/api/netz").catch(() => null)]);
    if (netz?.nodes?.some((n) => n.type === "bereich")) fuellen(netz);
    const kurz = (t) => new Date(`${t}T12:00:00`).toLocaleDateString("de-DE", { day: "numeric", month: "short" });
    const durch = st ? st.post + st.aussortiert : 0;
    // Kurz und sicher: höchstens drei Aussagen, die stärksten zuerst
    const funde = (en?.erkenntnisse ?? []).slice(0, 3);
    await pause(500);
    if (funde.length >= 2) {
      await sag(st?.teil ? `So weit bin ich für den Anfang. ${durch > 1 ? `${zahl(durch)} Mails und Briefe habe ich mir angesehen, das Wichtige zuerst. Den Rest lese ich im Hintergrund weiter. ` : ""}Das ist mir schon aufgefallen:`
        : `So, ich bin durch. ${durch > 1 ? `${zahl(durch)} Mails und Briefe habe ich mir angesehen. ` : ""}Das ist mir aufgefallen:`, { warte: 1100 });
      for (const e of funde) {
        const d = await sag(e.text, { warte: Math.min(1700, 700 + e.text.length * 6) });
        if (e.belege?.length) {
          const b = document.createElement("button"); b.className = "pg-anhang ak-woraus"; b.setAttribute("aria-expanded", "false");
          b.innerHTML = `${DOK}<span>Woraus: ${e.belege.length === 1 ? "ein Schreiben" : `${e.belege.length} ${e.belege.every((x) => x.art === "vertrag") ? "Verträge" : "Schreiben"}`}</span>`;
          const ul = document.createElement("ul"); ul.className = "ak-belege"; ul.hidden = true;
          ul.innerHTML = e.belege.map((x) => `<li>${esc(x.titel)}${x.datum ? `<span> · ${esc(kurz(x.datum))}</span>` : ""}</li>`).join("");
          b.onclick = () => { haptic(); ul.hidden = !ul.hidden; b.setAttribute("aria-expanded", String(!ul.hidden)); };
          d.append(b, ul);
        }
      }
    } else if (st && durch) {
      await sag(`${st.teil ? "So weit bin ich für den Anfang." : "So, ich bin durch."} ${zahl(durch)} ${durch === 1 ? "Schreiben habe ich gelesen" : "Mails und Briefe habe ich mir angesehen"}${st.fristen ? ` und ${st.fristen === 1 ? "eine Frist" : `${zahl(st.fristen)} Fristen`} gefunden` : ""}.${st.wartet || st.teil ? ` Den Rest lese ich ${st.heuteRest ? "im Hintergrund" : "ab morgen"} in Ruhe weiter.` : ""}`, { warte: 1100 });
    }
    // Die Bereiche hat Pearl selbst aus deinem Leben gebildet, mit eigenen Namen. Umbenennen geht einfach im Gespräch.
    const namen = (en?.bereiche ?? []).filter((n, i, l) => l.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i).slice(0, 6);
    if (namen.length >= 2) {
      const liste = `${namen.slice(0, -1).join(", ")} und ${namen.at(-1)}`;
      await sag(`Dein Leben habe ich in ${["", "", "zwei", "drei", "vier", "fünf", "sechs"][namen.length]} Bereiche geordnet: ${liste}. Passt ein Name nicht, sag es mir einfach.`);
    }
    await vielleichtOffen();
    // Nach dem Durchgehen neu holen: Was du als offen bestätigt hast, kann jetzt schon vorbereitet sein
    const vb = (await api("/api/enthuellung").catch(() => en))?.vorbereitet ?? [];
    if (vb.length) {
      await sag(`${vb.length === 1 ? "Eine Sache habe ich schon vorbereitet" : `${vb.length === 2 ? "Zwei" : "Drei"} Dinge habe ich schon vorbereitet`}. Du schaust drüber und gibst frei, nach außen geht nichts ohne dein Ja. Womit fangen wir an?`);
      const w = await waehle([...vb.map((v, i) => ({ k: v.id, text: v.titel, folge: `${v.handlung}${v.von ? ` · ${v.von}` : ""}`, empfohlen: i === 0 })),
        { k: "", text: "Erst mal umsehen", folge: "Ich zeige dir im Gespräch, was gerade ansteht." }]);
      return abschluss(w.k ? `handeln/${w.k}` : "jetzt");
    }
    await sag(wahl.anliegen ? "Das war’s für den Anfang. Jetzt zu dem, was dich beschäftigt." : "Das war’s für den Anfang. Ab jetzt schreibst du mir einfach, wenn etwas ansteht.");
    await vorschlaege([{ text: "Los geht’s", haupt: true }]);
    return abschluss("jetzt");
  };

  /** Was aus älterer Post vielleicht noch offen ist: einmal gebündelt fragen, statt es als Aufgaben in den Chat zu kippen. */
  const vielleichtOffen = async () => {
    const vo = await api("/api/ankommen/vielleicht-offen").catch(() => null);
    if (!vo?.liste?.length) return;
    const n = vo.liste.length;
    const wieviel = n === 1 ? "Eine Sache aus älterer Post könnte noch offen sein" : `${n === 2 ? "Zwei" : "Drei"} Dinge aus älterer Post könnten noch offen sein`;
    await sag(`${wieviel}. Ich habe ${n === 1 ? "sie" : "sie"} nicht als Aufgabe angelegt, weil ich nicht weiß, ob sich das schon erledigt hat. Gehen wir kurz drüber?`);
    const w = await waehle([
      { k: "ja", text: "Kurz durchgehen", folge: n === 1 ? "Eine Frage, dann ist es geklärt." : "Eins nach dem anderen, etwa eine Minute.", empfohlen: true },
      { k: "nein", text: "Lass liegen", folge: "Ich lege es still ab. Du findest es in deinen Bereichen." },
    ]);
    if (w.k === "nein") { await sag("Gut, dann bleibt es still abgelegt."); return; }
    const kurzDatum = (t) => new Date(t).toLocaleDateString("de-DE", { day: "numeric", month: "long" });
    let offen = 0;
    for (const [i, o] of vo.liste.entries()) {
      const wer = o.gegenueber ? o.gegenueber.replace(/\s*\([^)]*\)/g, "").replace(/[\s,]+(GmbH|mbH|AG|SE|KG)\b.*$/i, "") : "";
      const text = `${i === 0 ? "" : i === n - 1 ? "Und zuletzt: " : "Dann: "}„${o.title}“.${o.worum ? ` ${o.worum}` : ""}`;
      const d = await sag(text);
      if (o.sourceDocumentId) {
        const a = document.createElement("button"); a.className = "pg-anhang";
        a.innerHTML = `${DOK}<span>${esc(`${o.sourceKind === "mail" ? "Mail" : "Schreiben"}${wer ? ` von ${wer}` : ""}${o.quelleAm ? ` · ${kurzDatum(o.quelleAm)}` : ""}`)}</span>`;
        a.onclick = () => { haptic(); window.open(`/api/documents/${o.sourceDocumentId}/file`, "_blank"); };
        d.appendChild(a);
      }
      const a = await waehle([
        { k: "offen", text: "Steht noch an", folge: "Ich nehme es in deine offenen Sachen.", empfohlen: true },
        { k: "erledigt", text: "Hat sich erledigt", folge: "Ich hake es ab." },
        { k: "verworfen", text: "Brauch ich nicht", folge: "Ich lege es weg und frage nicht wieder." },
      ]);
      try { await api(`/api/ankommen/vielleicht-offen/${o.id}`, { method: "POST", body: { antwort: a.k } }); } catch {}
      if (a.k === "offen") offen++;
      if (a.k === "erledigt") chime("erledigt");
    }
    await sag(offen ? `Danke. ${offen === 1 ? "Eine Sache ist" : `${offen} Sachen sind`} jetzt bei deinen offenen Sachen, der Rest ist geklärt.` : "Danke, damit ist alles Ältere geklärt.");
  };

  /** Ende des Ankommens: speichern, das Gesagte wird der Anfang des Chats, dann weiter im echten Gespräch. */
  const abschluss = async (ziel) => {
    try { if (!gespeichert) await speichern(); } catch {}
    try { await api("/api/ankommen/verlauf", { method: "POST", body: { nachrichten: verlauf } }); } catch {}
    // Pearl hat heute schon begrüßt: Im Gespräch knüpft sie an, statt noch einmal Hallo zu sagen
    try { localStorage.setItem("pearl-begruesst", new Date().toDateString()); localStorage.removeItem("pearl-erstes-anliegen"); } catch {}
    gross.stop(); klein.stop();
    $app.querySelector(".ak-chat")?.classList.add("geht");
    await pause(320);
    c.fertig(ziel, { frage: ziel === "jetzt" ? wahl.anliegen : "" });
  };

  // ---------- Der Ablauf ----------
  const quelle = async () => {
    const w = await waehle([
      { k: "post", text: "Postfach verbinden", folge: "Mit deiner iCloud-Adresse und einem App-Passwort. Dauert etwa eine Minute.", empfohlen: true },
      { k: "brief", text: "Einen Brief fotografieren", folge: "Ich lese ihn sofort und fange damit an." },
      { k: "ohne", text: "Erst mal ohne", folge: "Wir fangen mit dem an, was du mir erzählst." },
    ]);
    if (w.k === "brief") {
      const f = await briefWaehlen();
      if (!f) { verlauf.pop(); await sag("Kein Problem. Womit wollen wir anfangen?", { merken: false }); return quelle(); }
      const bild = f.type.startsWith("image/");
      ich("", { merken: false, html: bild ? `<img class="pg-bild" alt="" src="${URL.createObjectURL(f)}">` : `<span class="pg-anhang ich">${DOK}<span>${esc(f.name || "Dokument")}</span></span>` });
      try { const fd = new FormData(); fd.append("file", f, f.name || "Brief.jpg"); await api("/api/documents", { method: "POST", form: fd }); }
      catch (x) { await sag(x.status === 413 || x.status === 415 ? x.message : "Das Hochladen hat gerade nicht geklappt. Versuchen wir es noch einmal?", { merken: false }); return quelle(); }
      await speichern().catch(() => {});
      await sag("Danke. Ich lese ihn gerade.");
      const lauf = lernen("brief");
      await fragen("Solange: ");
      if (lernStatus && !lernStatus.classList.contains("fertig")) { chat.appendChild(lernStatus); unten(); }
      const st = await abwarten(lauf);
      return st ? enthuellen(st) : abschluss("jetzt");
    }
    if (w.k === "post") {
      const email = await postfachBlatt();
      if (!email) { verlauf.pop(); await sag("Kein Problem. Das geht auch später in den Einstellungen. Womit wollen wir anfangen?", { merken: false }); return quelle(); }
      ich(`${email} ist verbunden.`);
      await speichern().catch(() => {});
      await sag("Danke. Ich hole jetzt deine Mails und lese das Wichtige zuerst. Das dauert meist ein paar Minuten.");
      const lauf = lernen("post");
      await pause(900);
      await fragen("Während ich lese, zwei kurze Fragen. ");
      // Fertig mit den Fragen, Pearl liest noch: ihre Statusnachricht rückt nach unten, damit man sieht, wie weit sie ist
      if (lernStatus && !lernStatus.classList.contains("fertig")) { chat.appendChild(lernStatus); unten(); }
      const st = await abwarten(lauf);
      return st ? enthuellen(st) : abschluss("jetzt");
    }
    // Ohne Postfach: keine Auswahl von Bereichen. Pearl fragt, und die Bereiche entstehen aus dem, was du erzählst.
    await sag("Gut. Dann erzähl mir ein bisschen von dir: Was machst du, und was gehört gerade zu deinem Leben? Ein, zwei Sätze reichen.");
    const t = await frei("z. B. Ich studiere, jobbe nebenher und ziehe bald um", "Lieber später");
    // Das geht am Ende als erste echte Nachricht an Pearl: Sie antwortet darauf und legt daraus deine Bereiche an
    if (t) { ich(t, { merken: false }); wahl.anliegen = t; await sag("Danke. Gleich antworte ich dir richtig darauf, vorher nur noch eine Frage."); }
    else { ich("Lieber später"); await sag("Klar. Dann lerne ich dich nach und nach im Gespräch kennen."); }
    await fragen("", { liest: false, nurMelden: true });
    await speichern().catch(() => {});
    await sag("Mehr brauche ich für den Anfang nicht. Schreib mir einfach, was ansteht, oder schick mir ein Foto von einem Brief. Dein Postfach kannst du jederzeit in den Einstellungen verbinden.");
    await vorschlaege([{ text: "Los geht’s", haupt: true }]);
    return abschluss("jetzt");
  };

  // Wer die App während des Kennenlernens geschlossen hat, landet wieder hier, im selben Gespräch
  if (c.start === "lernen") {
    document.getElementById("akhallo").textContent = name ? `Da bist du wieder, ${name}.` : "Da bist du wieder.";
    gespeichert = true;
    await pause(700);
    await sag("Ich bin noch dabei, dich kennenzulernen.");
    const st = await abwarten(lernen("post"));
    return st ? enthuellen(st) : abschluss("jetzt");
  }

  if (!calm()) entrausche(document.getElementById("akhallo"), { proZeichen: 40, verzoegerung: 600 });
  await pause(1700);
  await sag("Ich bin Pearl. Ich behalte im Blick, was in deinem Leben ansteht, und nehme dir ab, was ich kann.");
  await sag("Dafür lerne ich dich zuerst kennen. Am schnellsten geht das über dein Postfach: Ich lese die letzten 30 Tage, das Wichtige zuerst. Ich markiere nichts als gelesen und schicke nichts ab.");
  return quelle();
}
