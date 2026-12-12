// Pearl aus Punkten: das Leitmotiv „Rauschen wird Ordnung“.
// Die Punkte kommen aus dem Rauschen und ordnen sich zu einer ruhigen Kugel.
// Bewusst still: kaum Farbe, langsame Drehung, kein Glühen. Bei „Weniger Bewegung“
// und in reizarmen Looks steht die Kugel einfach da (ein einziges Bild, keine Animation).
import { calm } from "/flow.js";

const N = 900;
const dunkel = () => matchMedia("(prefers-color-scheme: dark)").matches;

function palette() {
  const d = dunkel();
  const out = [];
  for (let b = 0; b < 24; b++) out.push(d ? `oklch(0.9 0.035 ${b * 15})` : `oklch(0.45 0.045 ${b * 15})`);
  return out;
}

/**
 * Startet die Punkt-Kugel in einem <canvas>. Hört von selbst auf, sobald das Canvas
 * nicht mehr im Dokument ist (Ansicht gewechselt).
 */
export function pearlPunkte(cv, { radius = 0.42 } = {}) {
  if (!cv || !cv.getContext) return;
  const ctx = cv.getContext("2d");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let W = 0, H = 0;
  const groesse = () => {
    const r = cv.getBoundingClientRect();
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  };
  groesse();
  const P = [];
  for (let i = 0; i < N; i++) {
    const y = 1 - 2 * (i + 0.5) / N;
    P.push({ th: i * 2.39996, ph: Math.acos(y), s: 0.8 + Math.random() * 1.3,
      x: Math.random() * W, y: Math.random() * H, vx: 0, vy: 0, nx: Math.random() * W, ny: Math.random() * H });
  }
  let farben = palette(), start = performance.now() / 1000, still = calm();
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const umfaerben = () => { farben = palette(); if (still) bild(start + 9); };
  mq.addEventListener?.("change", umfaerben);
  window.addEventListener("look", () => { still = calm(); farben = palette(); if (still) bild(start + 9); });

  function bild(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const r = Math.min(W, H) * radius, ox = W / 2, oy = H / 2;
    const imRauschen = !still && t - start < 0.5;
    const spin = 0.06;
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      let tx, ty, a, sz = p.s;
      if (imRauschen) { tx = p.nx; ty = p.ny; a = 0.22; }
      else {
        const th = p.th + t * spin, sp = Math.sin(p.ph);
        const x3 = r * sp * Math.cos(th), z3 = r * sp * Math.sin(th), y3 = r * Math.cos(p.ph);
        const yy = y3 * 0.95 - z3 * 0.3, zz = z3 * 0.95 + y3 * 0.3;
        tx = ox + x3; ty = oy + yy;
        const dep = (zz / r + 1) / 2;
        a = (0.2 + 0.8 * dep) * 0.75; sz = p.s * (0.7 + 0.6 * dep);
      }
      if (still) { p.x = tx; p.y = ty; }
      else {
        p.vx = (p.vx + (tx - p.x) * 0.022) * 0.86; p.vy = (p.vy + (ty - p.y) * 0.022) * 0.86;
        p.x += p.vx; p.y += p.vy;
      }
      ctx.globalAlpha = a;
      ctx.fillStyle = farben[(((p.th * 57.3 + p.ph * 80) % 360 + 360) % 360 / 15) | 0];
      ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  if (still) { bild(start + 9); return; }
  const tick = () => {
    if (!cv.isConnected) { mq.removeEventListener?.("change", umfaerben); return; }
    if (still) { bild(start + 9); return; }
    bild(performance.now() / 1000);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Text kommt aus dem Rauschen: Zeichen, die noch nicht da sind, stehen als leise Punkte.
 * Nur für kurze Zeilen und Pearls Antworten. Ruhig: Text ist sofort ganz da.
 */
export function entrausche(el, { proZeichen = 5, verzoegerung = 0 } = {}) {
  if (!el || calm()) return;
  const text = el.textContent;
  if (!text || text.length > 1200) return;
  el.setAttribute("aria-label", text);
  const G = "··:·.·";
  const fertig = document.createElement("span"), rest = document.createElement("span");
  rest.className = "rauschen"; rest.setAttribute("aria-hidden", "true"); fertig.setAttribute("aria-hidden", "true");
  el.textContent = ""; el.append(fertig, rest);
  const t0 = performance.now() + verzoegerung;
  const schritt = () => {
    if (!el.isConnected) return;
    const now = performance.now();
    const n = Math.max(0, Math.min(text.length, Math.floor((now - t0) / proZeichen)));
    const tb = Math.floor(now / 120);
    fertig.textContent = text.slice(0, n);
    rest.textContent = text.slice(n).replace(/\S/g, (c, o) => G[(o * 7 + tb * 3) % G.length]);
    if (n < text.length) requestAnimationFrame(schritt);
    else { el.textContent = text; el.removeAttribute("aria-label"); }
  };
  requestAnimationFrame(schritt);
}
