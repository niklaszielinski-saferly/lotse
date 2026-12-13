// Ankommen: der erste Weg nach der Registrierung. Leitmotiv „Rauschen wird Ordnung“:
// Aus Punkten entsteht die Pearl, jeder Bereich, den du antippst, fließt als Farbe in ihre Wolke.
// Bewusst ohne KI-Aufrufe: Kennenlernen passiert danach im Gespräch, nicht in einem Fragebogen.
// Bekommt die Helfer der App über ctx: { $app, $tabs, api, esc, haptic, chime, me, mitPearl, stufeHinweis, fertig }.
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
};
const PLUS = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>`;
const SCHLOSS = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="11" width="12" height="9" rx="2.5"/><path d="M9 11V8.5a3 3 0 0 1 6 0V11"/></svg>`;
const privat = (n) => bereichVon(n) === "Gesundheit";
const HAKEN = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9"/></svg>`;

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
  const wahl = { bereiche: [], eigene: [], anliegen: "", anrede: "du", ruhe: "normal", tier: me.tier ?? "versteht" };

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
    const stufen = [
      ["versteht", "Verstehen", "Ich lese mit, erkläre und erinnere."],
      ["organisiert", "Organisieren", "Dazu lege ich ab, trage ein und schlage Antworten vor."],
      ["managt", "Erledigen", "Dazu bereite ich Schritte fertig vor, du gibst nur frei."],
    ];
    return zeige(4, `
      <div class="ank-text"><h1>Wie soll ich sein?</h1><p class="ank-lead">Alles lässt sich später in den Einstellungen ändern.</p></div>
      <div class="ank-gruppe">
        <div class="ank-reihe"><span>Anrede</span>${seg("anrede", [["du", "Du"], ["sie", "Sie"]])}</div>
        <div class="ank-reihe"><span>Melden</span>${seg("ruhe", [["wenig", "Selten"], ["normal", "Normal"], ["viel", "Öfter"]])}</div>
      </div>
      ${c.mitPearl ? `<p class="ank-kopf">Wie viel ich für dich tun darf</p><div class="ank-gruppe" id="ankstufen">${stufen.map(([v, l, h]) => {
        const hin = c.stufeHinweis(v);
        return `<button type="button" class="ank-wahl${wahl.tier === v ? " an" : ""}" data-tier="${v}"><div><b>${l}</b><span>${h}${hin ? ` ${esc(hin)}` : ""}</span></div>${HAKEN}</button>`;
      }).join("")}</div>` : ""}
      ${knoepfe("Fertig")}`, (s) => {
      s.querySelectorAll(".ank-seg").forEach((g) => g.onclick = (e) => {
        const b = e.target.closest("[data-v]"); if (!b) return;
        haptic(); wahl[g.dataset.feld] = b.dataset.v;
        g.querySelectorAll("button").forEach((x) => x.classList.toggle("an", x === b));
      });
      s.querySelector("#ankstufen")?.addEventListener("click", (e) => {
        const b = e.target.closest("[data-tier]"); if (!b) return;
        haptic(); wahl.tier = b.dataset.tier;
        s.querySelectorAll("[data-tier]").forEach((x) => x.classList.toggle("an", x === b));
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
          fertig();
        } catch (err) { haupt.disabled = false; haupt.textContent = "Nochmal versuchen"; s.querySelector(".ank-unten").insertAdjacentHTML("afterbegin", `<p class="ank-fein err">${esc(err.message)}</p>`); }
      };
    });
  };

  // 5 · Fertig: die Pearl mit deinen Farben, dann fliegt sie an ihren Platz
  const fertig = () => zeige(5, `
      <div class="ank-text mitte"><h1>Deine Pearl ist bereit.</h1>
      <p class="ank-lead">${wahl.bereiche.length ? `${wahl.bereiche.length === 1 ? "Ein Bereich" : `${wahl.bereiche.length} Bereiche`} für den Anfang. Sie wächst mit allem, was du ihr gibst.` : "Noch ist sie leer. Sie füllt sich mit allem, was du ihr gibst."}</p>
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
      hinueber(knopf, quellen(), ende, "#startpearl", { kraft, hue });
    };
  });

  erwachen();
}
