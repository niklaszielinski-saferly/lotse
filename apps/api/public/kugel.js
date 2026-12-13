// Die Pearl als Kugel: eine Hülle aus feinen Punkten, darin eine bunte Wolke aus dir und allen, mit denen du verbunden bist.
// Kein Du in der Mitte: alles mischt sich. Von anderen fließen nur die Farben ihrer Bereiche ein, nie Inhalte.
// Dreht sich langsam in 3D; die Hülle nimmt leise die Farben der Wolke an. Leitmotiv: Rauschen wird Ordnung,
// die Punkte kommen aus dem Rauschen und finden ihren Platz. Bei Ruhe (reduzierte Bewegung, reizarmer Look) steht sie still.
// eintauchen() fliegt durch die Hülle hinein und öffnet dabei die nächste Ansicht.
import { calm } from "/flow.js";

const HUELLE = 760, WOLKE_MAX = 1500, KAMERA = 8;
const dunkelModus = () => matchMedia("(prefers-color-scheme: dark)").matches;

function aufbauen(quellen) {
  let s = 11; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const gauss = () => { const u = Math.max(1e-6, rnd()), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
  const qs = quellen.length ? quellen : [{ hue: 250, n: 1, wer: 0 }];
  const max = Math.max(1, ...qs.map((q) => q.n));
  // Schwärme: Platz in der Kugel nach Farbton, deine näher an der Mitte, die der anderen weiter außen
  const schwaerme = qs.map((q) => {
    const g = Math.sqrt(q.n / max), w = (q.hue - 90) * Math.PI / 180 + (q.wer ? q.wer * 0.7 : 0);
    const d = (q.wer ? 0.52 : 0.34) * (0.75 + rnd() * 0.4), hoehe = (rnd() - 0.5) * 1.5;
    return { hue: q.hue, g, x: Math.cos(w) * d, y: hoehe * d, z: Math.sin(w) * d, sig: 0.1 + g * 0.11, anteil: 0.3 + g };
  });
  const summe = schwaerme.reduce((a, q) => a + q.anteil, 0);
  const wolke = [];
  for (const q of schwaerme) {
    const anzahl = Math.round(Math.min(260, WOLKE_MAX * q.anteil / summe) + 40);
    for (let i = 0; i < anzahl; i++) {
      let x = q.x + gauss() * q.sig, y = q.y + gauss() * q.sig, z = q.z + gauss() * q.sig;
      const l = Math.hypot(x, y, z); if (l > 0.86) { x *= 0.86 / l; y *= 0.86 / l; z *= 0.86 / l; }
      wolke.push({ x, y, z, hue: q.hue, r: 0.5 + rnd() * 1.1, o: 0.35 + rnd() * 0.65, ph: rnd() * 6.283, rx: rnd() * 2 - 1, ry: rnd() * 2 - 1 });
    }
  }
  // Feiner Staub, der alle Schwärme verbindet: hier treffen sich alle
  for (let i = 0; i < 260; i++) {
    const q = schwaerme[Math.floor(rnd() * schwaerme.length)], d = Math.cbrt(rnd()) * 0.8, a = rnd() * 6.283, b = Math.acos(2 * rnd() - 1);
    wolke.push({ x: d * Math.sin(b) * Math.cos(a), y: d * Math.cos(b), z: d * Math.sin(b) * Math.sin(a), hue: q.hue, r: 0.4, o: 0.18 + rnd() * 0.2, ph: rnd() * 6.283, rx: rnd() * 2 - 1, ry: rnd() * 2 - 1 });
  }
  // Hülle: gleichmäßig verteilte Punkte auf der Kugel, gefärbt nach dem nächsten Schwarm
  const huelle = [];
  for (let i = 0; i < HUELLE; i++) {
    const y = 1 - 2 * (i + 0.5) / HUELLE, rr = Math.sqrt(1 - y * y), th = i * 2.39996;
    const x = rr * Math.cos(th), z = rr * Math.sin(th);
    let best = schwaerme[0], bd = 9;
    for (const q of schwaerme) { const dd = (x - q.x) ** 2 + (y - q.y) ** 2 + (z - q.z) ** 2; if (dd < bd) { bd = dd; best = q; } }
    huelle.push({ x, y, z, hue: best.hue, nah: Math.max(0, 1 - bd / 1.6), s: 0.8 + rnd() * 1.2, rx: rnd() * 2 - 1, ry: rnd() * 2 - 1 });
  }
  return { schwaerme, wolke, huelle };
}

/**
 * Zeichnet die Kugel in ein Canvas. quellen: [{ hue, n, wer }] (wer: 0 = du, sonst Index der Verbindung).
 * Gibt eine Steuerung zurück: stop(), sowie mittelpunkt/radius/kamera zum Verstellen (für den Flug).
 */
export function kugel(canvas, quellen, { dunkel = dunkelModus(), kraft = 0.85, intro = true, voll = false } = {}) {
  const ctx = canvas.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = voll ? innerWidth : canvas.clientWidth || 300, H = voll ? innerHeight : canvas.clientHeight || W;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const { schwaerme, wolke, huelle } = aufbauen(quellen);
  const st = { cx: W / 2, cy: H / 2, R: Math.min(W, H) / 2 * 0.9, kamera: KAMERA, licht: 1, aus: false, winkel: 0, flug: 0 };
  const still = calm(), t0 = performance.now();
  const hell = dunkel ? 0.86 : 0.5, hellW = dunkel ? 0.8 : 0.55;

  // Drehung um eine leicht geneigte Achse, dann Perspektive
  const neig = 0.32, cn = Math.cos(neig), sn = Math.sin(neig);
  const projizieren = (p, ca, sa, auf) => {
    let x = p.x, y = p.y, z = p.z;
    if (auf < 1) { const k = 1 - auf; x += p.rx * k * 1.6; y += p.ry * k * 1.6; }
    const x1 = x * ca + z * sa, z1 = -x * sa + z * ca;
    const y2 = y * cn - z1 * sn, z2 = y * sn + z1 * cn;
    const tiefe = st.kamera - z2;
    if (tiefe < 0.06) return null;
    const f = (KAMERA - 1) / tiefe;
    return { sx: st.cx + x1 * st.R * f, sy: st.cy + y2 * st.R * f, f, z: z2, tiefe };
  };

  // Ein Punkt; im Flug ein Lichtstreif von dort, wo er eben war, nach dort, wo er jetzt ist
  const punkt = (p, q, sz, farbe) => {
    if (st.flug && q) {
      ctx.globalAlpha *= 0.6; ctx.strokeStyle = farbe; ctx.lineWidth = Math.min(1.4, Math.max(0.5, sz * 0.45)); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(q.sx, q.sy); ctx.lineTo(p.sx, p.sy); ctx.stroke();
    } else if (sz > 2.2) {
      ctx.fillStyle = farbe; ctx.beginPath(); ctx.arc(p.sx, p.sy, Math.min(4, sz / 2), 0, 6.283); ctx.fill();
    } else { ctx.fillStyle = farbe; ctx.fillRect(p.sx - sz / 2, p.sy - sz / 2, sz, sz); }
  };
  const vorher = (pt, ca, sa) => { const k = st.kamera; st.kamera = k + st.flug; const q = projizieren(pt, ca, sa, 1); st.kamera = k; return q; };
  const bild = (now) => {
    const t = (now - t0) / 1000;
    const auf = still || !intro ? 1 : Math.min(1, 1 - Math.pow(1 - Math.min(1, t / 1.6), 3));
    st.winkel = still ? 0.6 : 0.6 + t * 0.09;
    const ca = Math.cos(st.winkel), sa = Math.sin(st.winkel);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const innen = st.kamera < 1.3;
    // Glas: ein Hauch Licht in der Kugel
    if (!innen) {
      const f = (KAMERA - 1) / st.kamera, R = st.R * f;
      const gl = ctx.createRadialGradient(st.cx - R * 0.35, st.cy - R * 0.4, R * 0.05, st.cx, st.cy, R);
      gl.addColorStop(0, dunkel ? "rgba(255,255,255,.055)" : "rgba(255,255,255,.6)"); gl.addColorStop(1, dunkel ? "rgba(255,255,255,.01)" : "rgba(255,255,255,.15)");
      ctx.globalAlpha = st.licht * auf; ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(st.cx, st.cy, R, 0, 6.283); ctx.fill();
    }
    if (dunkel) ctx.globalCompositeOperation = "lighter";
    // Auren der Schwärme
    for (const q of schwaerme) {
      const p = projizieren(q, ca, sa, 1); if (!p) continue;
      const rr = q.sig * 3 * st.R * p.f;
      if (rr > Math.max(W, H) * 3) continue;
      const au = ctx.createRadialGradient(p.sx, p.sy, 0, p.sx, p.sy, rr);
      au.addColorStop(0, `oklch(${hellW} ${(0.13 * kraft).toFixed(3)} ${q.hue} / ${((dunkel ? 0.16 : 0.2) * (0.5 + 0.5 * q.g) * auf).toFixed(3)})`);
      au.addColorStop(1, `oklch(${hellW} ${(0.13 * kraft).toFixed(3)} ${q.hue} / 0)`);
      ctx.globalAlpha = st.licht; ctx.fillStyle = au; ctx.beginPath(); ctx.arc(p.sx, p.sy, rr, 0, 6.283); ctx.fill();
    }
    // Wolke
    for (const w of wolke) {
      const p = projizieren(w, ca, sa, auf); if (!p) continue;
      const tief = (p.z + 1) / 2, flimmer = still ? 1 : 0.75 + 0.25 * Math.sin(t * 0.8 + w.ph);
      const nahe = p.tiefe < 0.9 ? p.tiefe / 0.9 : 1;
      ctx.globalAlpha = Math.min(1, w.o * (0.3 + 0.7 * tief) * flimmer * nahe * st.licht * (0.25 + 0.75 * auf));
      punkt(p, st.flug ? vorher(w, ca, sa) : null, w.r * p.f * 1.1, `oklch(${hellW} ${(0.15 * kraft).toFixed(3)} ${w.hue})`);
    }
    ctx.globalCompositeOperation = "source-over";
    // Hülle: hinten leise, vorne klar
    for (const h of huelle) {
      const p = projizieren(h, ca, sa, auf); if (!p) continue;
      const tief = (p.z + 1) / 2, nahe = p.tiefe < 0.9 ? p.tiefe / 0.9 : 1;
      ctx.globalAlpha = (0.12 + 0.68 * tief) * nahe * st.licht;
      punkt(p, st.flug ? vorher(h, ca, sa) : null, h.s * (0.65 + 0.55 * tief) * Math.min(6, p.f), `oklch(${hell} ${((0.025 + 0.06 * h.nah) * kraft).toFixed(3)} ${h.hue})`);
    }
    ctx.globalAlpha = 1;
    if (!still && !st.aus && canvas.isConnected) requestAnimationFrame(bild);
  };
  requestAnimationFrame(bild);
  st.stop = () => { st.aus = true; };
  st.neu = () => { if (still) requestAnimationFrame(bild); };
  return st;
}

/** Quellen für die Kugel aus /api/karte: deine Bereiche (ohne Privates) und die Farben deiner Verbindungen. */
export function kugelQuellen(d, hue) {
  return [
    ...(d.bereiche || []).filter((b) => !b.privat && b.n > 0).map((b) => ({ hue: hue(b), n: b.n, wer: 0 })),
    ...(d.verbindungen || []).flatMap((v, i) => v.karte.bereiche.map((b) => ({ hue: hue(b), n: b.n, wer: i + 1 }))),
  ];
}

/**
 * Eintauchen: die Kugel löst sich vom Knopf, wandert in die Mitte und die Kamera fliegt durch die Hülle hinein.
 * Auf halbem Weg wird die nächste Ansicht geöffnet (weiter), danach blendet der Flug aus.
 */
export function eintauchen(knopf, quellen, weiter, opts = {}) {
  if (calm() || !knopf) { weiter(); return; }
  const r = knopf.getBoundingClientRect();
  const schicht = document.createElement("div");
  schicht.className = "eintauchen";
  schicht.innerHTML = `<div class="eintauchen-grund"></div><canvas></canvas>`;
  document.body.appendChild(schicht);
  const cv = schicht.querySelector("canvas");
  const k = kugel(cv, quellen, { ...opts, intro: false, voll: true });
  const start = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, R: r.width / 2 * 0.9 };
  const ziel = { cx: innerWidth / 2, cy: innerHeight * 0.42, R: Math.min(innerWidth, innerHeight) * 0.36 };
  Object.assign(k, start);
  knopf.style.visibility = "hidden";
  const t0 = performance.now(), DAUER = 1250;
  let geoeffnet = false;
  const ease = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  const schritt = (now) => {
    const x = Math.min(1, (now - t0) / DAUER);
    const a = ease(Math.min(1, x / 0.45));                       // in die Mitte, etwas größer
    k.cx = start.cx + (ziel.cx - start.cx) * a; k.cy = start.cy + (ziel.cy - start.cy) * a; k.R = start.R + (ziel.R - start.R) * a;
    const b = Math.max(0, (x - 0.3) / 0.7);                      // Flug durch die Hülle
    const kam = KAMERA * Math.pow(0.02, Math.pow(b, 1.6));
    k.flug = b > 0 && b < 1 ? Math.min(1.2, Math.max(0, (k.kamera - kam) * 3)) : 0;
    k.kamera = kam;
    schicht.style.setProperty("--grund", Math.min(1, x / 0.35).toFixed(3));
    k.licht = x > 0.78 ? Math.max(0, 1 - (x - 0.78) / 0.22) : 1;
    if (!geoeffnet && x > 0.6) { geoeffnet = true; weiter(); }
    if (x < 1) requestAnimationFrame(schritt);
    else { k.stop(); schicht.classList.add("weg"); setTimeout(() => schicht.remove(), 450); }
  };
  requestAnimationFrame(schritt);
}
