// Effekte: was die App lebendig macht, im Geist der Website.
// Ordnung aus Rauschen beim Start, Überschriften Wort für Wort, Licht auf Karten, eine Perle, die dem Licht folgt.
// Alles nur in den Looks Unnoise und Aurora und nie bei Ruhe (reduzierte Bewegung, „Weniger Bewegung“, reizarme Looks).
// Reine Oberfläche: hängt sich von außen an #app, ändert keine Ansicht.
import { calm } from "/flow.js";
import { BEREICH_HUE, oklchHex } from "/farben.js";

const WILD = new Set(["unnoise", "aurora"]);
export const wild = () => WILD.has(document.documentElement.dataset.look) && !calm();

// ---------- Überschriften Wort für Wort ----------
const KOPF = "#app h1, #app h2.plain, #app .top > b";
function woerter(root) {
  if (!wild()) return;
  root.querySelectorAll(KOPF).forEach((h) => {
    if (h.dataset.wort) return;
    h.dataset.wort = "1";
    let i = 0;
    const walk = (node) => {
      for (const n of [...node.childNodes]) {
        if (n.nodeType === 3) {
          const teile = n.textContent.split(/(\s+)/);
          if (teile.every((t) => !t.trim())) continue;
          const frag = document.createDocumentFragment();
          for (const t of teile) {
            if (!t.trim()) { frag.append(t); continue; }
            const s = document.createElement("span");
            s.className = "w"; s.style.setProperty("--i", String(i++)); s.textContent = t;
            frag.append(s);
          }
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && !n.matches("svg, .w")) walk(n);
      }
    };
    walk(h);
    requestAnimationFrame(() => requestAnimationFrame(() => h.classList.add("wort-an")));
  });
}

// ---------- Licht folgt dem Finger ----------
const LICHT = ".card, .tile, .area, .optcard, .lookwahl";
function licht(e) {
  if (!wild()) return;
  const el = e.target.closest?.(LICHT);
  const W = window.innerWidth, H = window.innerHeight;
  // Die Perle schaut zum Licht: Glanzpunkt wandert mit
  document.documentElement.style.setProperty("--lx", `${24 + (e.clientX / W) * 22}%`);
  document.documentElement.style.setProperty("--ly", `${18 + (e.clientY / H) * 20}%`);
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty("--mx", `${e.clientX - r.left}px`);
  el.style.setProperty("--my", `${e.clientY - r.top}px`);
  el.classList.add("licht");
  clearTimeout(el._lt);
  el._lt = setTimeout(() => el.classList.remove("licht"), e.pointerType === "mouse" ? 1200 : 700);
}

// ---------- Ordnung aus Rauschen: einmal pro Sitzung beim Öffnen ----------
function ordnen() {
  if (!wild() || sessionStorage.getItem("unnoise-geordnet")) return;
  const ziel = document.querySelector("#app .hero .orb");
  if (!ziel) return;
  sessionStorage.setItem("unnoise-geordnet", "1");
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  const cv = document.createElement("canvas");
  cv.className = "rauschen"; cv.setAttribute("aria-hidden", "true");
  document.body.append(cv);
  const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  const ctx = cv.getContext("2d"); ctx.scale(dpr, dpr);
  const r = ziel.getBoundingClientRect(), zx = r.left + r.width / 2, zy = r.top + r.height / 2, R = r.width / 2;
  const farben = Object.values(BEREICH_HUE).map((h) => oklchHex(dark ? 0.74 : 0.72, 0.13, h));
  const N = Math.min(260, Math.round((W * H) / 2600));
  const ps = Array.from({ length: N }, (_, i) => {
    const w = Math.random() * 6.283, d = R * (1.25 + Math.random() * 0.5);
    return { x: Math.random() * W, y: Math.random() * H, tx: zx + Math.cos(w) * d, ty: zy + Math.sin(w) * d * 0.4,
      c: farben[i % farben.length], s: 1 + Math.random() * 2.2, j: Math.random() * 6.283, v: 0.6 + Math.random() * 0.4 };
  });
  const t0 = performance.now(), DAUER = 1500;
  const bild = (now) => {
    const t = Math.min(1, (now - t0) / DAUER);
    ctx.clearRect(0, 0, W, H);
    for (const p of ps) {
      // erst zittern, dann in die Umlaufbahn der Perle ziehen, dann verglühen
      const k = Math.min(1, Math.max(0, (t - 0.15) / 0.65) * p.v * 1.25), e = 1 - Math.pow(1 - k, 3);
      const zit = (1 - e) * 6;
      const x = p.x + (p.tx - p.x) * e + Math.sin(now / 90 + p.j) * zit, y = p.y + (p.ty - p.y) * e + Math.cos(now / 110 + p.j) * zit;
      ctx.globalAlpha = (t < 0.1 ? t / 0.1 : 1) * (t > 0.78 ? Math.max(0, 1 - (t - 0.78) / 0.22) : 1) * 0.85;
      ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(x, y, p.s * (1 - e * 0.4), 0, 6.283); ctx.fill();
    }
    if (t < 1) requestAnimationFrame(bild); else cv.remove();
  };
  requestAnimationFrame(bild);
  ziel.classList.add("erwacht");
}

// ---------- Anschluss ----------
const app = document.getElementById("app");
if (app) {
  new MutationObserver(() => { woerter(app); ordnen(); }).observe(app, { childList: true, subtree: false });
  document.addEventListener("pointermove", licht, { passive: true });
  document.addEventListener("pointerdown", licht, { passive: true });
}
