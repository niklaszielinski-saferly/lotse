// Farblogik von Unnoise
// 1. Du bist neutral: weiß im Hellen, fast weiß im Dunkeln. Nur du hast keine Farbe.
// 2. Jeder Lebensbereich hat einen festen Platz auf dem Farbkreis. Verwandte Bereiche liegen nebeneinander:
//    Pflichten im kühlen Teil (Arbeit, Unterwegs, Geld), Persönliches im warmen (Wohnen, Gesundheit, Menschen),
//    Freizeit und Ziele verbinden beide Hälften.
// 3. Alle Bereiche sind gleich hell und gleich kräftig (OKLCH). Es ändert sich nur der Farbton.
//    Jede Farbe gibt es in drei Stufen: Fläche (Kacheln), Schrift (Text auf der Fläche) und Punkt (Netz, Linien, Badges).
export const BEREICH_HUE = { Arbeit: 255, Unterwegs: 215, Geld: 165, Freizeit: 120, Wohnen: 75, Gesundheit: 30, Menschen: 350, Lernen: 300, Ziele: 300 };
// Ein Bereichssystem: Jeder eigene Bereich (Promotion, Kunden, Garten …) gehört auf dem Server zu einer Grundart.
const GRUNDART = { arbeit: "Arbeit", lernen: "Lernen", geld: "Geld", wohnen: "Wohnen", gesundheit: "Gesundheit", menschen: "Menschen", freizeit: "Freizeit", unterwegs: "Unterwegs" };
let eigene = {};
/** Name → Grundart der eigenen Bereiche (aus /api/me). Hat Vorrang vor dem Raten aus dem Namen. */
export function setzeBereichArten(map) { if (map && typeof map === "object") eigene = { ...eigene, ...Object.fromEntries(Object.entries(map).map(([k, v]) => [k.trim().toLowerCase(), v])) }; }

/** Freie Namen auf die acht Bereiche abbilden. Unbekanntes bleibt neutral. */
const ALIAS = {
  arbeit: "Arbeit", "arbeit & steuern": "Arbeit", steuern: "Geld", karriere: "Arbeit", kunden: "Arbeit",
  ausbildung: "Lernen", uni: "Lernen", studium: "Lernen", schule: "Lernen", promotion: "Lernen", lernen: "Lernen", rente: "Geld",
  unterwegs: "Unterwegs", mobilität: "Unterwegs", auto: "Unterwegs", reisen: "Unterwegs", dokumente: "Unterwegs",
  geld: "Geld", finanzen: "Geld", sparen: "Geld", versicherung: "Geld", versicherungen: "Geld", kredit: "Geld",
  freizeit: "Freizeit", hobby: "Freizeit", haustier: "Freizeit", urlaub: "Freizeit",
  wohnen: "Wohnen", haushalt: "Wohnen", miete: "Wohnen", energie: "Wohnen",
  gesundheit: "Gesundheit", sport: "Gesundheit", fitness: "Gesundheit", ernährung: "Gesundheit", vorsorge: "Gesundheit",
  menschen: "Menschen", familie: "Menschen", pflege: "Menschen", freunde: "Menschen", eltern: "Menschen",
  ziele: "Ziele",
  // Bereiche der Ziele
  "fitness & gesundheit": "Gesundheit", "arbeit & karriere": "Arbeit", zuhause: "Wohnen", "reisen & erleben": "Freizeit", erleben: "Freizeit",
};
export function bereichVon(name, grundart) {
  if (grundart && GRUNDART[grundart]) return GRUNDART[grundart];
  if (!name) return null;
  const k = String(name).trim().toLowerCase();
  if (GRUNDART[eigene[k]]) return GRUNDART[eigene[k]];
  return ALIAS[k] ?? (BEREICH_HUE[name] != null ? name : null);
}
export const bereichHue = (name, grundart) => { const b = bereichVon(name, grundart); return b ? BEREICH_HUE[b] : null; };

/** OKLCH nach Hex, damit auch Canvas (Netz) dieselben Farben zeichnet. */
export function oklchHex(L, C, H) {
  const h = H * Math.PI / 180, a = C * Math.cos(h), b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b, m_ = L - 0.1055613458 * a - 0.0638541728 * b, s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  return "#" + lin.map((x) => { const v = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0"); }).join("");
}
/** Stufen: [Helligkeit, Kraft] für hell und dunkel. */
export const STUFE = {
  hell: { flaeche: [0.955, 0.035], schrift: [0.47, 0.12], punkt: [0.72, 0.13] },
  dunkel: { flaeche: [0.29, 0.045], schrift: [0.86, 0.08], punkt: [0.74, 0.12] },
};
/** Wie kräftig die Bereichsfarben sind, kommt vom Look (looks.js): 1 = normal, kleiner = reizärmer. Der Farbton bleibt immer gleich. */
let kraft = 1;
const cache = new Map();
export function setzeKraft(k) {
  kraft = Math.max(0, Math.min(1.6, Number(k) || 1)); cache.clear();
  document.documentElement.style.setProperty("--kraft", String(kraft));
}
export const bereichPunkt = (name, dark) => {
  const h = bereichHue(name); if (h == null) return null;
  const key = `${h}|${dark ? 1 : 0}`;
  if (!cache.has(key)) { const [L, C] = STUFE[dark ? "dunkel" : "hell"].punkt; cache.set(key, oklchHex(L, C * kraft, h)); }
  return cache.get(key);
};
