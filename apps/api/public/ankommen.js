// Ankommen: der erste Weg nach der Registrierung. Leitmotiv „Rauschen wird Ordnung“:
// Aus Punkten entsteht die Pearl, jeder Bereich, den du antippst, fließt als Farbe in ihre Wolke.
// Bewusst ohne KI-Aufrufe: Kennenlernen passiert danach im Gespräch, nicht in einem Fragebogen.
// Bekommt die Helfer der App über ctx: { $app, $tabs, api, esc, haptic, chime, me, fertig }.
import { kugel, hinueber } from "/kugel.js";
import { bereichHue, bereichVon } from "/farben.js";
import { LOOKS, aktuellerLook } from "/looks.js";
import { entrausche } from "/partikel.js";
import { calm } from "/flow.js";

/** Bereiche aus ganz verschiedenen Leben. Kurze Wörter statt Sätze; der Name wird so angelegt, wie er hier steht. */
export const BEREICHE = [
  "Arbeit", "Studium", "Firma", "Schule", "Familie", "Kinder", "Partnerschaft", "Freunde", "Zuhause", "Umzug",
  "Geld", "Sport", "Gesundheit", "Musik", "Reisen", "Haustier", "Verein", "Garten", "Pflege", "Auto",
];
const MAX = 10;

const BEISPIELE = [
  "z. B. Abgabe der Masterarbeit im März",
  "z. B. Kita-Platz finden und Umzug planen",
  "z. B. Rechnungen meiner Kunden im Blick behalten",
  "z. B. Halbmarathon im Frühjahr",
  "z. B. Geburtstage in der Familie nicht vergessen",
  "z. B. erste eigene Wohnung einrichten",
];

const svg = (d) => `<svg viewBox="0 0 28 28" aria-hidden="true">${d}</svg>`;
const ICON = {
  ort: svg('<rect x="4.5" y="6.5" width="19" height="15" rx="4"/><path d="M4.5 15h5.5l1.5 2.5h5l1.5-2.5h5.5"/>'),
  ordnung: svg('<circle cx="14" cy="14" r="9.5"/><circle cx="11" cy="12" r="1.6"/><circle cx="17" cy="11" r="1.6"/><circle cx="15.5" cy="17" r="1.6"/>'),
  ja: svg('<rect x="6.5" y="12.5" width="15" height="10.5" rx="3"/><path d="M10 12.5V9.5a4 4 0 0 1 8 0v3"/>'),
  post: svg('<rect x="4.5" y="7" width="19" height="14" rx="3.5"/><path d="M5.5 8.5l8.5 6.5 8.5-6.5"/>'),
  kal: svg('<rect x="4.5" y="6.5" width="19" height="16" rx="3.5"/><path d="M4.5 11.5h19M10 4.5v4M18 4.5v4"/>'),
  brief: svg('<path d="M8 4.5h8.5l4 4v15h-12.5z"/><path d="M16.5 4.5v4h4M11 14h6M11 18h4"/>'),
};
const HAKEN = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const PLUS = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>`;
const SCHLOSS = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="11" width="12" height="9" rx="2.5"/><path d="M9 11V8.5a3 3 0 0 1 6 0V11"/></svg>`;
const privat = (n) => bereichVon(n) === "Gesundheit";


/** Farbton eines Bereichs, Unbekanntes bekommt einen festen Ton aus dem Namen (wie auf der Karte). */
export function farbton(name) {
  const h = bereichHue(name);
  if (h != null) return h;
  let x = 0; for (const ch of name) x = (x * 31 + ch.charCodeAt(0)) % 360;
  return x;
}

export async function ankommen(c) {
  const { $app, $tabs, esc, haptic, chime, me } = c;
  $tabs.hidden = true;
  document.documentElement.classList.add("ank-an");
  const kraft = LOOKS[aktuellerLook()]?.kraft ?? 0.85;
  const name = (me.displayName ?? "").trim().split(/\s+/)[0] || "";
  const wahl = { bereiche: [], eigene: [], anliegen: "", anrede: "du", ruhe: "normal", tier: "organisiert" }; // ablegen, eintragen, vorschlagen; nach außen nur mit Ja

  $app.innerHTML = `<div class="ank" data-schritt="0">
    <div class="ank-kugel" id="ankkugel"><canvas></canvas></div>
    <div class="ank-buehne" id="ankbuehne"></div>
  </div>`;
  const wurzel = $app.querySelector(".ank"), buehne = document.getElementById("ankbuehne"), kugelEl = document.getElementById("ankkugel");
  // Scrollt der Inhalt nach oben, tritt die Kugel leise zurück, damit nichts übereinander liegt
  buehne.addEventListener("scroll", () => { kugelEl.style.opacity = String(Math.max(0, 1 - buehne.scrollTop / 120)); }, { passive: true });
  // Während du antippst: Farben deiner Bereiche. Am Ende: deine echte Wolke aus dem Netz, wie auf der Startseite.
  let quellen = () => wahl.bereiche.map((n) => ({ hue: farbton(n), n: 1, wer: 0 }));
  const hue = (b) => bereichHue(b.name, b.grundart) ?? farbton(b.name || b.grundart || "");
  const pk = kugel(document.querySelector("#ankkugel canvas"), [], { kraft, leer: true, intro: true, hue });

  /** Ein Schritt: Inhalt weich austauschen, Kugel an ihren Platz für diesen Schritt. */
  const zeige = async (nr, html, wire) => {
    const alt = buehne.firstElementChild;
    if (alt && !calm()) { alt.classList.add("weg"); await new Promise((r) => setTimeout(r, 260)); }
    wurzel.dataset.schritt = String(nr);
    buehne.innerHTML = `<section class="ank-seite">${html}</section>`;
    buehne.scrollTop = 0; kugelEl.style.opacity = "";
    wire(buehne.firstElementChild);
  };
  const knoepfe = (haupt, neben = "") => `<div class="ank-unten"><button class="ank-haupt" data-weiter>${haupt}</button>${neben ? `<button class="ank-neben" data-neben>${neben}</button>` : ""}</div>`;

  // 0 · Erwachen: die Punkte finden zur Pearl
  const erwachen = () => zeige(0, `
      <div class="ank-text mitte"><h1 id="ankhallo">${name ? `Hallo, ${esc(name)}.` : "Hallo."}</h1>
      <p class="ank-lead spaet">Ich bin Pearl. Ich ordne, was in deinem Leben ansteht, und richte mich dabei nach dir.</p></div>
      ${knoepfe("Weiter")}`, (s) => {
    if (!calm()) entrausche(s.querySelector("#ankhallo"), { proZeichen: 40, verzoegerung: 700 });
    s.querySelector("[data-weiter]").onclick = () => { haptic(); versprechen(); };
  });

  // 1 · Was Pearl tut, in drei Zeilen
  const versprechen = () => zeige(1, `
      <div class="ank-text"><h1>So arbeite ich</h1></div>
      <ul class="ank-zeilen">
        <li>${ICON.ort}<div><b>Alles an einem Ort</b><span>Ein Gedanke, ein Termin, ein Foto, eine Mail. Gib mir einfach, was gerade ansteht.</span></div></li>
        <li>${ICON.ordnung}<div><b>Geordnet nach deinem Leben</b><span>Ich lege alles in deine Bereiche. Sie entstehen aus deinem Alltag, nicht aus einer Vorlage.</span></div></li>
        <li>${ICON.ja}<div><b>Nichts ohne dein Ja</b><span>Nach außen passiert nur, was du freigibst. Deine Daten kannst du jederzeit mitnehmen oder löschen.</span></div></li>
      </ul>
      ${knoepfe("Weiter")}`, (s) => {
    s.querySelector("[data-weiter]").onclick = () => { haptic(); bereiche(); };
  });

  // 2 · Dein Leben: Bereiche antippen, die Pearl füllt sich
  const bereiche = () => {
    const alle = [...new Set([...BEREICHE, ...wahl.eigene])];
    const chip = (n) => { const an = wahl.bereiche.includes(n); return `<button class="ank-chip${an ? " an" : ""}${privat(n) ? " privat" : ""}" data-b="${esc(n)}" style="--h:${farbton(n)}" aria-pressed="${an}"><i></i>${privat(n) ? SCHLOSS : ""}${esc(n)}</button>`; };
    return zeige(2, `
      <div class="ank-text"><h1>Was gehört zu deinem Leben?</h1><p class="ank-lead">Tipp an, was passt. Jeder Bereich wird ein Teil deiner Pearl.</p></div>
      <div class="ank-chips" id="ankchips">${alle.map(chip).join("")}<button class="ank-chip eigen" data-eigen>${PLUS}Eigener Bereich</button></div>
      <form class="ank-eigen" id="ankeigen" hidden><input name="n" maxlength="40" placeholder="z. B. Promotion, Band, Ehrenamt" autocomplete="off" enterkeyhint="done"><button>Hinzufügen</button></form>
      <p class="ank-fein" id="ankzahl"></p>
      ${knoepfe("Weiter")}`, (s) => {
      const haupt = s.querySelector("[data-weiter]"), zahl = s.querySelector("#ankzahl");
      const stand = () => {
        haupt.textContent = wahl.bereiche.length ? "Weiter" : "Überspringen";
        zahl.textContent = wahl.bereiche.length >= MAX ? `Für den Anfang reichen ${MAX}. Weitere kommen im Gespräch dazu.`
          : wahl.bereiche.some(privat) ? "Gesundheit bleibt privat und erscheint nie auf deiner Karte für andere." : "";
      };
      const umschalten = (b) => {
        const n = b.dataset.b, an = wahl.bereiche.includes(n);
        if (!an && wahl.bereiche.length >= MAX) { stand(); return; }
        wahl.bereiche = an ? wahl.bereiche.filter((x) => x !== n) : [...wahl.bereiche, n];
        b.classList.toggle("an", !an); b.setAttribute("aria-pressed", String(!an));
        haptic(); if (!an) chime("tick");
        pk.quellen(quellen()); stand();
      };
      s.querySelector("#ankchips").onclick = (e) => {
        const b = e.target.closest("[data-b]"); if (b) return umschalten(b);
        if (e.target.closest("[data-eigen]")) { const f = s.querySelector("#ankeigen"); f.hidden = false; f.n.focus(); }
      };
      s.querySelector("#ankeigen").onsubmit = (e) => {
        e.preventDefault();
        const n = e.target.n.value.replace(/\s+/g, " ").trim();
        e.target.n.value = ""; e.target.hidden = true;
        if (n.length < 2) return;
        const da = [...s.querySelectorAll("[data-b]")].find((x) => x.dataset.b.toLowerCase() === n.toLowerCase());
        if (da) { if (!da.classList.contains("an")) umschalten(da); return; }
        wahl.eigene.push(n);
        s.querySelector("[data-eigen]").insertAdjacentHTML("beforebegin", chip(n));
        umschalten(s.querySelector(`[data-b="${CSS.escape(n)}"]`));
      };
      haupt.onclick = () => { haptic(); anliegen(); };
      stand();
    });
  };

  // 3 · Was gerade ansteht: ein Satz, den Pearl im Gespräch aufgreift
  const anliegen = () => zeige(3, `
      <div class="ank-text"><h1>Was steht gerade an?</h1><p class="ank-lead">Ein Satz reicht. Wir fangen gleich damit an.</p></div>
      <textarea class="ank-feld" id="ankfeld" rows="3" maxlength="2000" placeholder="${esc(BEISPIELE[Math.floor(Math.random() * BEISPIELE.length)])}">${esc(wahl.anliegen)}</textarea>
      ${knoepfe("Weiter", "Gerade nichts")}`, (s) => {
    const f = s.querySelector("#ankfeld"), haupt = s.querySelector("[data-weiter]");
    const stand = () => { haupt.textContent = f.value.trim() ? "Weiter" : "Überspringen"; };
    f.oninput = stand; stand();
    haupt.onclick = () => { haptic(); wahl.anliegen = f.value.trim(); einstellen(); };
    s.querySelector("[data-neben]").onclick = () => { haptic(); wahl.anliegen = ""; einstellen(); };
  });

  // 4 · Wie Pearl sein soll: eine Seite statt drei Fragen
  const einstellen = () => {
    const seg = (feld, opts) => `<div class="ank-seg" data-feld="${feld}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${wahl[feld] === v ? "an" : ""}">${l}</button>`).join("")}</div>`;
    return zeige(4, `
      <div class="ank-text"><h1>Wie soll ich sein?</h1><p class="ank-lead">Alles lässt sich später in den Einstellungen ändern.</p></div>
      <div class="ank-gruppe">
        <div class="ank-reihe"><span>Anrede</span>${seg("anrede", [["du", "Du"], ["sie", "Sie"]])}</div>
        <div class="ank-reihe"><span>Melden</span>${seg("ruhe", [["wenig", "Selten"], ["normal", "Normal"], ["viel", "Öfter"]])}</div>
      </div>
      <p class="ank-fein">Nach außen passiert nichts ohne dein Ja. Wie frei ich sonst sein darf, stellst du jederzeit in den Einstellungen ein.</p>
      ${knoepfe("Weiter")}`, (s) => {
      s.querySelectorAll(".ank-seg").forEach((g) => g.onclick = (e) => {
        const b = e.target.closest("[data-v]"); if (!b) return;
        haptic(); wahl[g.dataset.feld] = b.dataset.v;
        g.querySelectorAll("button").forEach((x) => x.classList.toggle("an", x === b));
      });
      const haupt = s.querySelector("[data-weiter]");
      haupt.onclick = async () => {
        haptic(); haupt.disabled = true; haupt.textContent = "Einen Moment …";
        try {
          await c.api("/api/onboarding", { method: "POST", body: { situations: [], eigene: wahl.bereiche, antworten: {}, anliegen: "", tier: wahl.tier, ruhe: wahl.ruhe, anrede: wahl.anrede, displayName: me.displayName ?? "" } });
          // Was ansteht, bleibt auf dem Gerät, bis du es Pearl auf der Übersicht gibst: dann antwortet sie wirklich darauf
          // Die echte Wolke aus dem Netz holen, damit die Kugel am Ende genau so aussieht wie gleich auf der Startseite
          const netz = await c.api("/api/netz").catch(() => null);
          if (netz?.nodes?.some((n) => n.type === "bereich")) { const w = netz; quellen = () => w; pk.quellen(w); }
          try { if (wahl.anliegen) localStorage.setItem("pearl-erstes-anliegen", wahl.anliegen); else localStorage.removeItem("pearl-erstes-anliegen"); } catch {}
          verbinden();
        } catch (err) { haupt.disabled = false; haupt.textContent = "Nochmal versuchen"; s.querySelector(".ank-unten").insertAdjacentHTML("afterbegin", `<p class="ank-fein err">${esc(err.message)}</p>`); }
      };
    });
  };

  // 6 · Verbinden: was Pearl sich ansehen darf. Ehrlich, was jede Verbindung bringt; alles lässt sich überspringen.
  const verbunden = { postfach: false, kalender: false, briefe: 0 };
  const verbinden = () => zeige(6, `
      <div class="ank-text"><h1>Was darf ich mir ansehen?</h1>
      <p class="ank-lead">Je mehr ich von Anfang an sehe, desto mehr kann ich dir abnehmen. Alles geht auch später und lässt sich jederzeit trennen.</p></div>
      <div class="ank-verb">
        <section class="ank-vk" id="vkpost">${ICON.post}<div class="grow"><b>Postfach</b><span>Ich lese deine iCloud-Mails der letzten 30 Tage, finde Rechnungen, Fristen und Verträge und sortiere Werbung aus. Ich markiere nichts als gelesen und verschicke nichts.</span>
          <button class="ank-vk-knopf" data-vk="post">Verbinden</button>
          <form class="ank-vk-form" id="vkpostform" hidden><input name="email" type="email" placeholder="deine@icloud.com" required autocomplete="email"><input name="appPassword" placeholder="App-Passwort" autocomplete="off" required>
            <p class="ank-fein">Das App-Passwort erstellst du auf <a href="https://account.apple.com" target="_blank" rel="noopener">account.apple.com</a> unter „Anmeldung und Sicherheit“. Dein normales Passwort brauche ich nicht.</p>
            <button class="ank-vk-knopf an">Postfach verbinden</button><p class="ank-fein err" id="vkposterr"></p></form></div></section>
        <section class="ank-vk" id="vkkal">${ICON.kal}<div class="grow"><b>Kalender</b><span>Deine Fristen und Termine erscheinen in Apple oder Google Kalender, mit Erinnerung am Vortag.</span>
          <button class="ank-vk-knopf" data-vk="kal">Verbinden</button><div id="vkkalbox"></div></div></section>
        <section class="ank-vk" id="vkbrief">${ICON.brief}<div class="grow"><b>Ein Brief, der gerade wichtig ist</b><span>Fotografier ihn oder lade ein PDF hoch. Ich lese ihn sofort.</span>
          <button class="ank-vk-knopf" data-vk="brief">Fotografieren</button><input type="file" id="vkdatei" accept="image/*,application/pdf" hidden></div></section>
      </div>
      <p class="ank-fein" id="vkfein">Mit deinem Postfach habe ich in wenigen Minuten ein erstes Bild. Ohne fange ich mit dem an, was du mir gibst.</p>
      ${knoepfe("Später")}`, (s) => {
    const haupt = s.querySelector("[data-weiter]");
    const stand = () => {
      const etwas = verbunden.postfach || verbunden.kalender || verbunden.briefe > 0;
      haupt.textContent = etwas ? "Weiter" : "Später";
    };
    const fertigMarke = (id, text) => {
      const k = s.querySelector(`#${id} .ank-vk-knopf[data-vk]`);
      if (k) k.outerHTML = `<p class="ank-vk-ok">${HAKEN}<span>${esc(text)}</span></p>`;
      s.querySelector(`#${id}`).classList.add("ok"); chime("tick"); haptic(); stand();
    };
    s.querySelector("[data-vk=post]").onclick = (e) => { e.target.hidden = true; const f = s.querySelector("#vkpostform"); f.hidden = false; f.email.focus(); };
    s.querySelector("#vkpostform").onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target, b = f.querySelector("button"), err = s.querySelector("#vkposterr");
      b.disabled = true; b.textContent = "Ich verbinde …"; err.textContent = "";
      try {
        await c.api("/api/mail-accounts", { method: "POST", body: { email: f.email.value, appPassword: f.appPassword.value } });
        verbunden.postfach = true; f.remove(); fertigMarke("vkpost", "Verbunden. Ich hole gerade deine Mails.");
      } catch (x) { b.disabled = false; b.textContent = "Postfach verbinden"; err.textContent = x.message; }
    };
    s.querySelector("[data-vk=kal]").onclick = async (e) => {
      const b = e.target; b.disabled = true;
      try {
        const r = await c.api("/api/calendar/token", { method: "POST" });
        verbunden.kalender = true; fertigMarke("vkkal", "Verbunden.");
        s.querySelector("#vkkalbox").innerHTML = `<a class="ank-vk-knopf" href="${esc(r.webcal)}">In Apple Kalender abonnieren</a>
          <p class="ank-fein">Für Google Kalender: „Andere Kalender“, „Per URL“ und den Link aus den Einstellungen einfügen.</p>`;
      } catch (x) { b.disabled = false; s.querySelector("#vkfein").textContent = x.message; }
    };
    const datei = s.querySelector("#vkdatei");
    s.querySelector("[data-vk=brief]").onclick = () => datei.click();
    datei.onchange = async () => {
      const f = datei.files?.[0]; if (!f) return;
      const b = s.querySelector("[data-vk=brief]"); if (b) { b.disabled = true; b.textContent = "Ich lade hoch …"; }
      try {
        const fd = new FormData(); fd.append("file", f, f.name || "Brief.jpg");
        await c.api("/api/documents", { method: "POST", form: fd });
        verbunden.briefe++;
        if (verbunden.briefe === 1) fertigMarke("vkbrief", "Hochgeladen. Noch einer?");
        s.querySelector("#vkbrief .ank-vk-ok").innerHTML = `${HAKEN}<span>${verbunden.briefe === 1 ? "Ein Brief" : `${verbunden.briefe} Briefe`} hochgeladen.</span> <button class="link" id="vknoch">Noch einer</button>`;
        s.querySelector("#vknoch").onclick = () => datei.click();
      } catch (x) { if (b) { b.disabled = false; b.textContent = "Fotografieren"; } s.querySelector("#vkfein").textContent = x.message; }
      datei.value = "";
    };
    haupt.onclick = () => { haptic(); (verbunden.postfach || verbunden.briefe) ? lernen() : fertig(); };
    stand();
  });

  // 7 · Kennenlernen: Pearl liest das Wichtige zuerst und zeigt ehrlich, wie weit sie ist. In die App geht es erst, wenn das
  // erste Bild steht. Damit niemand festhängt: Stockt es mehrere Minuten oder antwortet der Server nicht, darf man trotzdem rein.
  // Man kann die App jederzeit schließen; mit Mitteilungen sagt Pearl Bescheid, sobald sie fertig ist.
  let ergebnis = null;
  const lernen = () => zeige(7, `
      <div class="ank-text mitte"><h1 id="lerntitel">Ich lerne dich gerade kennen</h1>
      <p class="ank-lead" id="lernsatz">Ich hole deine Mails und lese das Wichtige zuerst.</p></div>
      <div class="ank-lern" aria-live="polite">
        <div class="ank-lern-balken"><i id="lernbalken"></i></div>
        <div class="ank-lern-zahlen" id="lernzahlen"></div>
        <div class="ank-lern-beispiele" id="lernbeispiele"></div>
      </div>
      ${knoepfe("Weiter", c.pushAn ? "Bescheid geben, wenn du fertig bist" : "")}
      <p class="ank-fein mitte" id="lernfein">Das dauert meist ein paar Minuten. Du kannst die App solange auch schließen.</p>`, (s) => {
    const haupt = s.querySelector("[data-weiter]"), neben = s.querySelector("[data-neben]"), fein = s.querySelector("#lernfein");
    haupt.hidden = true;
    let aus = false, runde = 0, fehlversuche = 0, letzterStand = -1, seit = Date.now();
    const start = Date.now();
    const notausgang = (text) => {
      if (!haupt.hidden) return;
      haupt.textContent = "Schon mal umsehen"; haupt.hidden = false;
      fein.textContent = text;
    };
    if (neben) neben.onclick = async () => {
      haptic(); neben.disabled = true;
      const ok = await c.pushAn().catch(() => false);
      if (ok) { neben.remove(); fein.textContent = "Ich sage dir Bescheid, sobald ich fertig bin. Du kannst die App jetzt schließen."; }
      else { neben.disabled = false; fein.textContent = "Mitteilungen sind für Pearl in den Einstellungen des Geräts ausgeschaltet. Schau einfach später wieder rein."; }
    };
    const zahl = (n) => Number(n).toLocaleString("de-DE");
    const zeile = (n, text) => `<div><b>${zahl(n)}</b><span>${esc(text)}</span></div>`;
    const tick = async () => {
      if (aus || !document.body.contains(s)) return;
      let st; try { st = await c.api("/api/ankommen/stand"); fehlversuche = 0; } catch { st = null; fehlversuche++; }
      if (!st && fehlversuche >= 5) notausgang("Ich erreiche gerade den Server nicht. Du kannst schon rein, ich lese im Hintergrund weiter.");
      if (st && !st.fertig) {
        const fortschritt = st.gelesen + st.post + st.aussortiert;
        if (fortschritt !== letzterStand) { letzterStand = fortschritt; seit = Date.now(); }
        if (Date.now() - seit > 3 * 60_000 || Date.now() - start > 15 * 60_000) notausgang("Das dauert länger als gedacht. Du kannst schon rein, ich lese im Hintergrund weiter und sage dir Bescheid.");
      }
      if (st) {
        const abgeholt = st.post + st.aussortiert;
        const teil = st.ziel ? Math.min(100, Math.round((st.gelesen / st.ziel) * 100)) : 0;
        s.querySelector("#lernbalken").style.width = `${st.fertig ? 100 : Math.max(4, teil)}%`;
        s.querySelector("#lernsatz").textContent = st.fertig ? "Fertig für den Anfang. Das habe ich gefunden."
          : !abgeholt ? (st.postfaecher ? "Ich hole gerade deine Mails der letzten 30 Tage." : "Ich lese deinen Brief.")
          : `Ich lese das Wichtige zuerst. ${zahl(st.gelesen)} von ${zahl(st.ziel)} sind fertig.`;
        s.querySelector("#lernzahlen").innerHTML = [
          abgeholt ? zeile(abgeholt, abgeholt === 1 ? "Mail und Brief da" : "Mails und Briefe da") : "",
          st.aussortiert ? zeile(st.aussortiert, "Werbung aussortiert") : "",
          zeile(st.gelesen, "geordnet"),
          zeile(st.fristen, st.fristen === 1 ? "Frist gefunden" : "Fristen gefunden"),
          st.absender ? zeile(st.absender, "Absender kennengelernt") : "",
        ].join("");
        s.querySelector("#lernbeispiele").innerHTML = st.beispiele?.length ? `<p class="ank-fein">Schon erkannt</p>${st.beispiele.map((t) => `<p class="ank-lern-bsp">${esc(t)}</p>`).join("")}` : "";
        if (++runde % 4 === 1) c.api("/api/netz").then((w) => { if (w?.nodes?.length) { quellen = () => w; pk.quellen(w); } }).catch(() => {});
        if (st.fertig) {
          ergebnis = st; aus = true; chime("fertig"); haptic("stark");
          s.querySelector("#lerntitel").textContent = "Ich kenne dich jetzt ein Stück";
          haupt.textContent = "Weiter"; haupt.hidden = false; neben?.remove();
          s.querySelector("#lernfein").textContent = st.wartet ? `Den Rest (${zahl(st.wartet)}) lese ich ${st.heuteRest ? "gleich" : "ab morgen"} in Ruhe weiter.` : "";
          return;
        }
      }
      setTimeout(tick, 2000);
    };
    haupt.onclick = () => { haptic(); aus = true; enthuellen(); };
    tick();
  });

  // 8 · Die Enthüllung: was Pearl über dein Leben herausgefunden hat. Jede Aussage belegt, antippen zeigt woraus.
  // Danach drei Dinge, die schon vorbereitet sind. Gibt es zu wenig zu sagen, geht es direkt weiter.
  const enthuellen = async () => {
    const [en, netz] = await Promise.all([c.api("/api/enthuellung").catch(() => null), c.api("/api/netz").catch(() => null)]);
    if (!en || (en.erkenntnisse?.length ?? 0) < 2) return fertig();
    // Die Kugel ordnet sich: aus den Farben der Bereiche wird die echte Wolke
    if (netz?.nodes?.some((n) => n.type === "bereich")) { quellen = () => netz; pk.quellen(netz); }
    const kurz = (t) => new Date(`${t}T12:00:00`).toLocaleDateString("de-DE", { day: "numeric", month: "short" });
    const beleg = (b) => `<li>${esc(b.titel)}${b.datum ? `<span> · ${esc(kurz(b.datum))}</span>` : ""}</li>`;
    zeige(8, `
      <div class="ank-text"><h1>Das habe ich herausgefunden.</h1><p class="ank-lead">Aus deiner Post, Satz für Satz belegt. Tipp einen an, dann siehst du, woraus.</p></div>
      <ol class="ank-funde">${en.erkenntnisse.map((e, i) => `<li class="ank-fund" style="--i:${i}" ${e.belege.length ? `data-fund="${i}" role="button" tabindex="0" aria-expanded="false"` : ""}>
          <p>${esc(e.text)}</p>${e.belege.length ? `<ul class="ank-belege" hidden>${e.belege.map(beleg).join("")}</ul>` : ""}</li>`).join("")}</ol>
      ${en.vorbereitet.length ? `<h2 class="ank-zwischen" style="--i:${en.erkenntnisse.length}">${en.vorbereitet.length === 1 ? "Eins habe ich schon vorbereitet" : `${en.vorbereitet.length === 2 ? "Zwei" : "Drei"} Dinge habe ich schon vorbereitet`}</h2>
      <div class="ank-vorbereitet" style="--i:${en.erkenntnisse.length + 1}">${en.vorbereitet.map((v) => `<button class="ank-bereit" data-bereit="${esc(v.id)}"><span><b>${esc(v.titel)}</b><small>${esc(v.handlung)}${v.von ? ` · ${esc(v.von)}` : ""}</small></span><i aria-hidden="true">›</i></button>`).join("")}</div>
      <p class="ank-fein" style="--i:${en.erkenntnisse.length + 2}">Du schaust drüber und gibst frei. Nach außen geht nichts ohne dein Ja.</p>` : ""}
      ${knoepfe("Weiter")}`, (s) => {
      haptic("stark"); chime("fertig");
      s.querySelectorAll("[data-fund]").forEach((el) => {
        const auf = () => { const ul = el.querySelector(".ank-belege"); const zu = ul.hidden; ul.hidden = !zu; el.setAttribute("aria-expanded", String(zu)); haptic(); };
        el.onclick = auf; el.onkeydown = (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); auf(); } };
      });
      // Ein vorbereitetes Ding antippen: Ankommen abschließen und direkt dort weitermachen
      s.querySelectorAll("[data-bereit]").forEach((el) => el.onclick = () => {
        haptic(); document.documentElement.classList.remove("ank-an"); pk.stop(); c.fertig(`handeln/${el.dataset.bereit}`);
      });
      s.querySelector("[data-weiter]").onclick = () => { haptic(); fertig(); };
    });
  };

  // 5 · Fertig: die Pearl mit deinen Farben, dann fliegt sie an ihren Platz
  const fertig = () => zeige(5, `
      <div class="ank-text mitte"><h1>Deine Pearl ist bereit.</h1>
      <p class="ank-lead">${ergebnis ? `Ich habe ${Number(ergebnis.gelesen).toLocaleString("de-DE")} Mails und Briefe gelesen${ergebnis.fristen ? ` und ${ergebnis.fristen === 1 ? "eine Frist" : `${ergebnis.fristen} Fristen`} gefunden` : ""}. ` : ""}${wahl.bereiche.length ? `${wahl.bereiche.length === 1 ? "Ein Bereich" : `${wahl.bereiche.length} Bereiche`} für den Anfang. Sie wächst mit allem, was du ihr gibst.` : ergebnis ? "Sie wächst mit allem, was du ihr gibst." : "Noch ist sie leer. Sie füllt sich mit allem, was du ihr gibst."}</p>
      ${wahl.bereiche.length ? `<div class="ank-namen">${wahl.bereiche.map((n) => `<span style="--h:${farbton(n)}"><i></i>${esc(n)}</span>`).join("")}</div>` : ""}</div>
      ${knoepfe("Los geht’s")}`, (s) => {
    haptic("stark"); chime("fertig");
    s.querySelector("[data-weiter]").onclick = () => {
      haptic();
      const wartet = location.hash.match(/^#(vorhaben\/[0-9a-f-]{36})$/)?.[1];
      const ziel = wartet ?? "jetzt";
      const knopf = kugelEl;
      const ende = () => { document.documentElement.classList.remove("ank-an"); pk.stop(); c.fertig(ziel); };
      if (wartet || calm()) return ende();
      hinueber(knopf, quellen(), ende, "#kopfpearl, #startpearl", { kraft, hue });
    };
  });

  // Wer die App während des Kennenlernens geschlossen hat, landet beim Öffnen wieder hier
  if (c.start === "lernen") lernen(); else if (c.start === "enthuellung") enthuellen(); else erwachen();
}
