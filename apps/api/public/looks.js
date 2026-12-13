// Looks: Vorlagen für das Aussehen der App, in drei Kategorien.
// Sie bauen auf der Farblogik aus farben.js auf: Du bleibst neutral, jeder Bereich behält seinen Farbton.
// Ein Look ändert nur Flächen, Schrift, Rundungen, Tiefe und wie kräftig die Bereichsfarben sind (kraft).
// Reizarme Looks schalten außerdem alle Bewegung ab (wie „Weniger Bewegung“), auch im Netz.
import { setzeKraft } from "/farben.js";

export const KATEGORIEN = [
  { id: "reizarm", name: "Reizarm", text: "Wenig Farbe, nichts bewegt sich." },
  { id: "klar", name: "Klar", text: "Aufgeräumt und gut lesbar." },
  { id: "ausdruck", name: "Ausdrucksstark", text: "Mehr Farbe, mehr Tiefe." },
];

/** muster: [Hintergrund, Karte, Schrift] für die kleine Vorschau, hell und dunkel. */
export const LOOKS = {
  still: { kat: "reizarm", name: "Still", text: "Grau in Grau, ohne Hintergrund und ohne Bewegung.", kraft: 0.35, ruhig: true, netz: { glanz: false, drehen: false },
    muster: { hell: ["#F6F6F4", "#FFFFFF", "#1E1F22"], dunkel: ["#141414", "#1C1C1D", "#E6E6E4"] } },
  papier: { kat: "reizarm", name: "Papier", text: "Warmes Papier und Tinte, wie ein Notizbuch.", kraft: 0.6, ruhig: true, netz: { glanz: false, drehen: false },
    muster: { hell: ["#F4EFE6", "#FBF8F2", "#2B2620"], dunkel: ["#1B1915", "#24211C", "#ECE5D8"] } },
  unnoise: { kat: "klar", name: "Unnoise", text: "Ruhig und hochwertig: Glas, klare Schrift, Pearl aus feinen Punkten.", kraft: 0.85, ruhig: false, netz: { glanz: true, drehen: true },
    muster: { hell: ["#F4F3EF", "#FFFFFF", "#14151A"], dunkel: ["#06070B", "#15171E", "#F1F2F6"] } },
  kontrast: { kat: "klar", name: "Kontrast", text: "Klare Kanten und kräftige Schrift, gut lesbar auch in der Sonne.", kraft: 1.15, ruhig: false, netz: { glanz: false, drehen: true },
    muster: { hell: ["#FFFFFF", "#FFFFFF", "#000000"], dunkel: ["#000000", "#0E0E10", "#FFFFFF"] } },
  aurora: { kat: "ausdruck", name: "Aurora", text: "Polarlicht im Hintergrund, Glas im Vordergrund.", kraft: 1.35, ruhig: false, netz: { glanz: true, drehen: true },
    muster: { hell: ["#EEF0FB", "#FFFFFFA0", "#12131A"], dunkel: ["#070812", "#181A28A0", "#F3F4FA"] } },
  magazin: { kat: "ausdruck", name: "Magazin", text: "Große Schrift und feine Linien, wie ein Heft.", kraft: 1.1, ruhig: false, netz: { glanz: false, drehen: true },
    muster: { hell: ["#F7F5F0", "#F7F5F0", "#111111"], dunkel: ["#0D0D0D", "#141414", "#F2EFE8"] } },
};
export const STANDARD = "unnoise";
/** Was gerade zur Wahl steht. Die übrigen Looks kommen zurück, sobald sie zum neuen Aufbau passen. */
export const ANGEBOTEN = ["unnoise"];
const KEY = "unnoise-look";

export const aktuellerLook = () => { const id = document.documentElement.dataset.look; return LOOKS[id] ? id : STANDARD; };
export const lookNetz = () => LOOKS[aktuellerLook()].netz;

/** Wie das Netz aussieht. „wolke“ (Standard): räumlicher Schwarm feiner Punkte; „fluss“: Linien wie die Pearl-Karte, flach. Sonst Kugeln, flach oder räumlich. */
const NETZKEY = "unnoise-netz";
export const NETZ_WAHL = [["wolke", "Cloud"], ["fluss", "Linien"], ["2d", "Kugeln flach"], ["3d", "Kugeln 3D"]];
export const netzWahl = () => { try { const v = localStorage.getItem(NETZKEY); return ["fluss", "2d", "3d"].includes(v) ? v : "wolke"; } catch { return "wolke"; } };
export const netzDim = () => netzWahl();
export function setzeNetz(w) {
  if (!NETZ_WAHL.some(([id]) => id === w)) w = "wolke";
  try { localStorage.setItem(NETZKEY, w); } catch { /* privates Fenster */ }
  window.dispatchEvent(new CustomEvent("look", { detail: { netz: w } }));
  return w;
}

/** Look sofort anwenden. Merkt ihn sich auf dem Gerät, damit beim nächsten Start nichts aufblitzt. */
export function setzeLook(id) {
  if (!LOOKS[id] || !ANGEBOTEN.includes(id)) id = STANDARD;
  const L = LOOKS[id], html = document.documentElement;
  html.dataset.look = id;
  html.classList.toggle("look-ruhig", L.ruhig);
  setzeKraft(L.kraft);
  try { localStorage.setItem(KEY, id); } catch { /* privates Fenster */ }
  const dunkel = matchMedia("(prefers-color-scheme: dark)").matches;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", L.muster[m.media.includes("dark") ? "dunkel" : "hell"][0].slice(0, 7)));
  window.dispatchEvent(new CustomEvent("look", { detail: { id, dunkel } }));
  return id;
}

// Beim Laden gleich den zuletzt gewählten Look setzen
try { setzeLook(localStorage.getItem(KEY) ?? STANDARD); } catch { setzeLook(STANDARD); }

/** Auswahl für die Einstellungen: nach Kategorie, jede Vorlage mit kleiner Vorschau. */
export function lookAuswahl(esc) {
  const jetzt = aktuellerLook();
  const kachel = (id, L) => {
    const m = L.muster, dots = [255, 165, 75, 350].map((h) => `<i style="--h:${h}"></i>`).join("");
    return `<label class="lookwahl ${id === jetzt ? "on" : ""}" data-lookid="${id}">
      <input type="radio" name="look" value="${id}" ${id === jetzt ? "checked" : ""}>
      <span class="lookvor" style="--vb:${m.hell[0]};--vk:${m.hell[1]};--vs:${m.hell[2]};--db:${m.dunkel[0]};--dk:${m.dunkel[1]};--ds:${m.dunkel[2]};--kraft:${L.kraft}" aria-hidden="true">
        <span class="lv-karte"><span class="lv-zeile"></span><span class="lv-zeile kurz"></span><span class="lv-dots">${dots}</span></span></span>
      <b>${esc(L.name)}</b><span class="muted small">${esc(L.text)}</span></label>`;
  };
  const wahl = Object.entries(LOOKS).filter(([id]) => ANGEBOTEN.includes(id));
  return `<div class="card lookcard" id="lookcard"><h3>Aussehen</h3><p class="muted small">${wahl.length > 1 ? "Such dir aus, wie Pearl für dich aussieht. " : ""}Hell und dunkel richten sich nach deinem Gerät.</p>
    <div class="lookkat"><div class="label">Netz <span class="muted">· Wie dein Netz aussieht</span></div>
      <div class="netzwahl" role="radiogroup" aria-label="Netz">${NETZ_WAHL.map(([id, name]) => `<label class="${id === netzWahl() ? "on" : ""}"><input type="radio" name="netzdim" value="${id}" ${id === netzWahl() ? "checked" : ""}>${name}</label>`).join("")}</div>
      <p class="muted small netzwahltext">Cloud zeigt dein Netz als Schwarm aus feinen Punkten, Linien wie deine Pearl-Karte.</p></div>
    ${wahl.length > 1 ? KATEGORIEN.map((k) => { const reihe = wahl.filter(([, L]) => L.kat === k.id); return reihe.length ? `<div class="lookkat"><div class="label">${esc(k.name)} <span class="muted">· ${esc(k.text)}</span></div><div class="lookreihe">${reihe.map(([id, L]) => kachel(id, L)).join("")}</div></div>` : ""; }).join("") : ""}
  </div>`;
}
