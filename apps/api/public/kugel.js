// Die Pearl als Kugel: eine Hülle aus feinen Punkten, darin eine bunte Wolke aus dir und allen, mit denen du verbunden bist.
// Kein Du in der Mitte: alles mischt sich. Von anderen fließen nur die Farben ihrer Bereiche ein, nie Inhalte.
// Dreht sich langsam in 3D; die Hülle nimmt leise die Farben der Wolke an. Leitmotiv: Rauschen wird Ordnung,
// die Punkte kommen aus dem Rauschen und finden ihren Platz. Bei Ruhe (reduzierte Bewegung, reizarmer Look) steht sie still.
// eintauchen() fliegt durch die Hülle hinein und öffnet dabei die nächste Ansicht.
import { calm } from "/flow.js";

const HUELLE = 760, WOLKE_MAX = 1500, KAMERA = 8;
const dunkelModus = () => matchMedia("(prefers-color-scheme: dark)").matches;

// Zufall mit festem Startwert: dieselben Quellen ergeben immer dieselbe Kugel
const zufall = (seed) => { let s = seed >>> 0 || 11; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };

function aufbauen(quellen, leer = false) {
  const rnd = zufall(11);
  const gauss = (r) => { const u = Math.max(1e-6, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
  // leer: eine Pearl, in der noch nichts liegt. Nur die Hülle und ein Hauch Staub, ohne Farbe.
  const qs = quellen.length ? quellen : leer ? [] : [{ hue: 250, n: 1, wer: 0 }];
  const max = Math.max(1, ...qs.map((q) => q.n));
  // Schwärme: Platz in der Kugel nach Farbton, deine näher an der Mitte, die der anderen weiter außen.
  // Jeder Schwarm hat seinen eigenen Zufall: kommt ein Bereich dazu, bleiben die anderen, wo sie sind.
  const schwaerme = qs.map((q) => {
    const r = zufall(Math.round(q.hue * 97 + (q.wer || 0) * 7919 + 1));
    const g = Math.sqrt(q.n / max), lon = (q.hue - 90) * Math.PI / 180 + (q.wer ? q.wer * 0.7 : 0), lat = (r() - 0.5) * 1.3;
    const d = (q.wer ? 0.5 : 0.36) * (0.8 + r() * 0.35);
    return { hue: q.hue, g, r, x: Math.cos(lat) * Math.cos(lon) * d, y: Math.sin(lat) * d, z: Math.cos(lat) * Math.sin(lon) * d, sig: 0.15 + g * 0.12, anteil: 0.3 + g };
  });
  const summe = schwaerme.reduce((a, q) => a + q.anteil, 0);
  const wolke = [];
  for (const q of schwaerme) {
    const anzahl = Math.round(Math.min(260, WOLKE_MAX * q.anteil / summe) + 40), r = q.r;
    for (let i = 0; i < anzahl; i++) {
      let x = q.x + gauss(r) * q.sig, y = q.y + gauss(r) * q.sig, z = q.z + gauss(r) * q.sig;
      const l = Math.hypot(x, y, z); if (l > 0.86) { x *= 0.86 / l; y *= 0.86 / l; z *= 0.86 / l; }
      wolke.push({ key: `${q.hue}:${i}`, x, y, z, hue: q.hue, r: 0.5 + r() * 1.1, o: 0.35 + r() * 0.65, ph: r() * 6.283, rx: r() * 2 - 1, ry: r() * 2 - 1 });
    }
  }
  // Feiner Staub, der alle Schwärme verbindet: hier treffen sich alle
  for (let i = 0; i < 260; i++) {
    const q = schwaerme.length ? schwaerme[Math.floor(rnd() * schwaerme.length)] : null, d = Math.cbrt(rnd()) * 0.8, a = rnd() * 6.283, b = Math.acos(2 * rnd() - 1);
    wolke.push({ key: `s:${i}`, x: d * Math.sin(b) * Math.cos(a), y: d * Math.cos(b), z: d * Math.sin(b) * Math.sin(a), hue: q ? q.hue : 250, grau: !q, r: 0.4, o: (q ? 0.18 : 0.12) + rnd() * 0.2, ph: rnd() * 6.283, rx: rnd() * 2 - 1, ry: rnd() * 2 - 1 });
  }
  // Hülle: gleichmäßig verteilte Punkte auf der Kugel, gefärbt nach dem nächsten Schwarm
  const huelle = [];
  for (let i = 0; i < HUELLE; i++) {
    const y = 1 - 2 * (i + 0.5) / HUELLE, rr = Math.sqrt(1 - y * y), th = i * 2.39996;
    const x = rr * Math.cos(th), z = rr * Math.sin(th);
    let best = schwaerme[0], bd = 9;
    for (const q of schwaerme) { const dd = (x - q.x) ** 2 + (y - q.y) ** 2 + (z - q.z) ** 2; if (dd < bd) { bd = dd; best = q; } }
    huelle.push({ x, y, z, hue: best ? best.hue : 250, nah: best ? Math.max(0, 1 - bd / 1.6) : 0, s: 0.8 + rnd() * 1.2, rx: rnd() * 2 - 1, ry: rnd() * 2 - 1 });
  }
  return { schwaerme, wolke, huelle };
}

/**
 * Zeichnet die Kugel in ein Canvas. quellen: [{ hue, n, wer }] (wer: 0 = du, sonst Index der Verbindung).
 * Gibt eine Steuerung zurück: stop(), sowie mittelpunkt/radius/kamera zum Verstellen (für den Flug).
 */
export function kugel(canvas, quellen, { dunkel = dunkelModus(), kraft = 0.85, intro = true, voll = false, leer = false } = {}) {
  const ctx = canvas.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = voll ? innerWidth : canvas.clientWidth || 300, H = voll ? innerHeight : canvas.clientHeight || W;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  let { schwaerme, wolke, huelle } = aufbauen(quellen, leer);
  const st = { cx: W / 2, cy: H / 2, R: Math.min(W, H) / 2 * 0.9, kamera: KAMERA, licht: 1, aus: false, winkel: 0 };
  const still = calm(), t0 = performance.now();
  const hell = dunkel ? 0.86 : 0.62, hellW = dunkel ? 0.8 : 0.55;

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

  // Ein Punkt: klein als Quadrat (scharf), nah als runde Scheibe
  const punkt = (p, sz, farbe) => {
    ctx.fillStyle = farbe;
    if (sz > 2.2) { ctx.beginPath(); ctx.arc(p.sx, p.sy, Math.min(3.5, sz / 2), 0, 6.283); ctx.fill(); }
    else ctx.fillRect(p.sx - sz / 2, p.sy - sz / 2, sz, sz);
  };
  // Die Haut der Perle: Perlmutt-Schimmer, der mit der Drehung wandert, Fresnel-Kante, Glanzlicht. Die Wolke scheint durch.
  const PERLMUTT = [[330, 0.0], [200, 2.1], [85, 4.2]];
  const haut = (staerke) => {
    if (staerke <= 0.01) return;
    const Rs = st.R * (KAMERA - 1) / Math.sqrt(Math.max(1.01, st.kamera ** 2 - 1)), x0 = st.cx, y0 = st.cy;
    ctx.save(); ctx.beginPath(); ctx.arc(x0, y0, Rs, 0, 6.283); ctx.clip();
    // Perlmutt: drei zarte Farbschleier am Rand, sie wandern mit der Drehung
    ctx.globalCompositeOperation = dunkel ? "screen" : "source-over";
    for (const [h, off] of PERLMUTT) {
      const w = st.winkel * 1.3 + off, px = x0 + Math.cos(w) * Rs * 0.62, py = y0 + Math.sin(w) * Rs * 0.45;
      const g = ctx.createRadialGradient(px, py, 0, px, py, Rs * 0.95);
      g.addColorStop(0, `oklch(${dunkel ? 0.8 : 0.9} 0.07 ${h} / ${(dunkel ? 0.16 : 0.22) * staerke})`); g.addColorStop(1, `oklch(0.8 0.07 ${h} / 0)`);
      ctx.fillStyle = g; ctx.fillRect(x0 - Rs, y0 - Rs, Rs * 2, Rs * 2);
    }
    ctx.globalCompositeOperation = "source-over";
    // Fresnel: zum Rand hin heller, so liest man eine Oberfläche
    const fr = ctx.createRadialGradient(x0, y0, Rs * 0.7, x0, y0, Rs);
    fr.addColorStop(0, "rgba(255,255,255,0)"); fr.addColorStop(0.8, `rgba(255,255,255,${(dunkel ? 0.05 : 0.18) * staerke})`); fr.addColorStop(1, `rgba(255,255,255,${(dunkel ? 0.2 : 0.55) * staerke})`);
    ctx.fillStyle = fr; ctx.fillRect(x0 - Rs, y0 - Rs, Rs * 2, Rs * 2);
    // Glanzlicht oben links, weich, und ein kleiner klarer Kern
    const gx = x0 - Rs * 0.38, gy = y0 - Rs * 0.44;
    ctx.save(); ctx.translate(gx, gy); ctx.rotate(-0.6); ctx.scale(1, 0.62);
    const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, Rs * 0.42);
    gl.addColorStop(0, `rgba(255,255,255,${(dunkel ? 0.3 : 0.75) * staerke})`); gl.addColorStop(0.35, `rgba(255,255,255,${(dunkel ? 0.08 : 0.25) * staerke})`); gl.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, 0, Rs * 0.42, 0, 6.283); ctx.fill();
    const kern = ctx.createRadialGradient(-Rs * 0.02, 0, 0, -Rs * 0.02, 0, Rs * 0.07);
    kern.addColorStop(0, `rgba(255,255,255,${(dunkel ? 0.38 : 0.8) * staerke})`); kern.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = kern; ctx.beginPath(); ctx.arc(-Rs * 0.02, 0, Rs * 0.07, 0, 6.283); ctx.fill();
    ctx.restore();
    // Rückstrahlung unten rechts: ein schmaler Bogen Licht von innen
    const rx = x0 + Rs * 0.35, ry = y0 + Rs * 0.4, rb = ctx.createRadialGradient(rx, ry, 0, rx, ry, Rs * 0.5);
    rb.addColorStop(0, `oklch(0.85 0.06 250 / ${(dunkel ? 0.1 : 0.15) * staerke})`); rb.addColorStop(1, "oklch(0.85 0.06 250 / 0)");
    ctx.fillStyle = rb; ctx.fillRect(x0 - Rs, y0 - Rs, Rs * 2, Rs * 2);
    ctx.restore();
    // Feine Kante: oben heller, unten kaum
    const kante = ctx.createLinearGradient(x0, y0 - Rs, x0, y0 + Rs);
    kante.addColorStop(0, `rgba(255,255,255,${(dunkel ? 0.45 : 0.9) * staerke})`); kante.addColorStop(0.55, `rgba(255,255,255,${(dunkel ? 0.08 : 0.3) * staerke})`); kante.addColorStop(1, `rgba(255,255,255,${(dunkel ? 0.18 : 0.5) * staerke})`);
    ctx.strokeStyle = kante; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x0, y0, Rs - 0.5, 0, 6.283); ctx.stroke();
    if (!dunkel) { ctx.strokeStyle = `rgba(0,0,0,${0.08 * staerke})`; ctx.beginPath(); ctx.arc(x0, y0, Rs + 0.5, 0, 6.283); ctx.stroke(); }
  };
  const bild = (now) => {
    const t = (now - t0) / 1000;
    const auf = still || !intro ? 1 : Math.min(1, 1 - Math.pow(1 - Math.min(1, t / 1.6), 3));
    st.winkel = still ? 0.6 : 0.6 + now / 1000 * 0.09; // überall gleich, damit zwei Kugeln deckungsgleich drehen
    const ca = Math.cos(st.winkel), sa = Math.sin(st.winkel);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const innen = st.kamera < 1.3;
    // Nicht sichtbar (weggescrollt): nur weiterlaufen, nicht zeichnen
    if (!voll && !still) { const r = canvas.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) { if (!st.aus && canvas.isConnected) requestAnimationFrame(bild); return; } }
    ctx.clearRect(0, 0, W, H);
    // Außen: alles bleibt sauber in der Haut, nichts franst über den Rand
    ctx.save();
    if (!innen) { const Rs = st.R * (KAMERA - 1) / Math.sqrt(Math.max(1.01, st.kamera ** 2 - 1)); ctx.beginPath(); ctx.arc(st.cx, st.cy, Rs + 0.5, 0, 6.283); ctx.clip(); }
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
      const wa = w.geb ? (still ? 1 : Math.min(auf, 1 - Math.pow(1 - Math.min(1, Math.max(0, (now - w.geb) / 1400)), 3))) : auf;
      const p = projizieren(w, ca, sa, wa); if (!p) continue;
      const tief = (p.z + 1) / 2, flimmer = still ? 1 : 0.75 + 0.25 * Math.sin(t * 0.8 + w.ph);
      const nahe = p.tiefe < 0.9 ? p.tiefe / 0.9 : 1;
      ctx.globalAlpha = Math.min(1, w.o * (0.3 + 0.7 * tief) * flimmer * nahe * st.licht * (0.25 + 0.75 * wa));
      punkt(p, w.r * p.f * 1.1, `oklch(${hellW} ${(w.grau ? 0.02 : 0.15 * kraft).toFixed(3)} ${w.hue})`);
    }
    ctx.globalCompositeOperation = "source-over";
    // Hülle: hinten leise, vorne klar
    for (const h of huelle) {
      const p = projizieren(h, ca, sa, auf); if (!p) continue;
      const tief = (p.z + 1) / 2, nahe = p.tiefe < 0.9 ? p.tiefe / 0.9 : 1;
      ctx.globalAlpha = (0.08 + 0.52 * tief) * nahe * st.licht;
      punkt(p, h.s * (0.65 + 0.55 * tief) * Math.min(6, p.f), `oklch(${hell} ${((0.025 + 0.06 * h.nah) * kraft).toFixed(3)} ${h.hue})`);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (st.kamera > 1.25) haut(Math.min(1, (st.kamera - 1.25) / 2.5) * st.licht * auf);
    if (!still && !st.aus && canvas.isConnected) requestAnimationFrame(bild);
  };
  requestAnimationFrame(bild);
  st.stop = () => { st.aus = true; };
  // Neue Quellen, ohne neu anzufangen: Was schon da ist, bleibt; Neues kommt aus dem Rauschen und findet seinen Platz.
  st.quellen = (neu) => {
    const alt = new Map(wolke.map((w) => [w.key, w])), jetzt = performance.now();
    const n = aufbauen(neu, leer);
    for (const w of n.wolke) {
      const a = alt.get(w.key);
      if (a && a.hue === w.hue) { Object.assign(w, { x: a.x, y: a.y, z: a.z, geb: a.geb }); }
      else w.geb = jetzt;
    }
    ({ schwaerme, wolke, huelle } = n);
    if (still) requestAnimationFrame(bild);
  };
  st.neu = () => { if (still) requestAnimationFrame(bild); };
  return st;
}

/** Quellen für die Kugel aus /api/karte: deine Bereiche (ohne Privates) und die Farben deiner Verbindungen. */
export function kugelQuellen(d, hue) {
  // Ganz am Anfang liegt in den Bereichen noch nichts: dann zählt jeder Bereich gleich, damit die Pearl schon deine Farben hat
  const eigene = (d.bereiche || []).filter((b) => !b.privat), voll = eigene.filter((b) => b.n > 0);
  return [
    ...(voll.length ? voll : eigene).map((b) => ({ hue: hue(b), n: Math.max(1, b.n), wer: 0 })),
    ...(d.verbindungen || []).flatMap((v, i) => v.karte.bereiche.map((b) => ({ hue: hue(b), n: b.n, wer: i + 1 }))),
  ];
}

const ease = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const schichtAuf = () => {
  const schicht = document.createElement("div");
  schicht.className = "eintauchen";
  schicht.innerHTML = `<div class="eintauchen-grund"></div><canvas></canvas>`;
  document.body.appendChild(schicht);
  return schicht;
};
const kreis = (el) => { const r = el.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, R: r.width / 2 * 0.9 }; };

/**
 * Hinüberfliegen: die Kugel löst sich vom Knopf, die Seite blendet weich um, und die Kugel landet genau an ihrem Platz
 * in der nächsten Ansicht (ziel: Selektor des Knopfs dort). Beide drehen gleich, darum ist der Wechsel unsichtbar.
 */
export function hinueber(knopf, quellen, weiter, ziel, opts = {}) {
  if (calm() || !knopf) { weiter(); return; }
  const schicht = schichtAuf();
  const k = kugel(schicht.querySelector("canvas"), quellen, { ...opts, intro: false, voll: true });
  const start = kreis(knopf);
  Object.assign(k, start);
  knopf.style.visibility = "hidden";
  const t0 = performance.now(), AUS = 200, FLUG = 760;
  let geoeffnet = false, flugStart = 0, zielEl = null, s0 = null;
  const schritt = (now) => {
    const t = now - t0;
    if (!geoeffnet) {
      schicht.style.setProperty("--grund", ease(Math.min(1, t / AUS)).toFixed(3));
      k.R = start.R * (1 + 0.06 * ease(Math.min(1, t / AUS)));     // hebt sich leicht ab und schwebt los
      k.cx += (innerWidth / 2 - k.cx) * 0.04; k.cy += (innerHeight * 0.3 - k.cy) * 0.04;
      if (t >= AUS) { geoeffnet = true; weiter(); }
      return requestAnimationFrame(schritt);
    }
    zielEl ||= document.querySelector(ziel);
    if (!zielEl) {
      // Ziel noch nicht da: schon mal sanft Richtung Mitte schweben, damit nichts stehen bleibt
      if (t > 4000) return fertig();
      k.cx += (innerWidth / 2 - k.cx) * 0.04; k.cy += (innerHeight * 0.3 - k.cy) * 0.04;
      return requestAnimationFrame(schritt);
    }
    if (!flugStart) { flugStart = now; s0 = { cx: k.cx, cy: k.cy, R: k.R }; }
    const x = Math.min(1, (now - flugStart) / FLUG), e = ease(x), z = kreis(zielEl);
    // Bogen statt gerader Linie: wirkt wie Gewicht
    k.cx = s0.cx + (z.cx - s0.cx) * e + Math.sin(e * Math.PI) * 18; k.cy = s0.cy + (z.cy - s0.cy) * e; k.R = s0.R + (z.R - s0.R) * e;
    schicht.style.setProperty("--grund", (1 - ease(Math.min(1, x * 1.15))).toFixed(3));
    if (x < 1) return requestAnimationFrame(schritt);
    fertig();
  };
  const fertig = () => { if (zielEl) zielEl.classList.remove("pkwartet"); k.stop(); schicht.remove(); };
  requestAnimationFrame(schritt);
}

/**
 * Eintauchen: die Kugel wandert in die Mitte und die Kamera fliegt ruhig durch die Hülle hinein, zwischen den Punkten hindurch.
 * Auf halbem Weg wird die nächste Ansicht geöffnet (weiter), danach blendet der Flug aus.
 */
export function eintauchen(knopf, quellen, weiter, opts = {}) {
  if (calm() || !knopf) { weiter(); return; }
  const schicht = schichtAuf();
  const k = kugel(schicht.querySelector("canvas"), quellen, { ...opts, intro: false, voll: true });
  const start = kreis(knopf), ziel = { cx: innerWidth / 2, cy: innerHeight / 2, R: Math.min(innerWidth, innerHeight) * 0.36 };
  Object.assign(k, start);
  knopf.style.visibility = "hidden";
  const t0 = performance.now(), DAUER = 1500;
  let geoeffnet = false;
  const schritt = (now) => {
    const x = Math.min(1, (now - t0) / DAUER);
    const a = ease(Math.min(1, x / 0.4));
    k.cx = start.cx + (ziel.cx - start.cx) * a; k.cy = start.cy + (ziel.cy - start.cy) * a; k.R = start.R + (ziel.R - start.R) * a;
    const b = Math.max(0, (x - 0.15) / 0.85);
    k.kamera = KAMERA * Math.pow(0.03, ease(b));
    schicht.style.setProperty("--grund", ease(Math.min(1, x / 0.35)).toFixed(3));
    k.licht = x > 0.75 ? Math.max(0, 1 - (x - 0.75) / 0.25) : 1;
    if (!geoeffnet && x > 0.7) { geoeffnet = true; weiter(); }
    if (x < 1) requestAnimationFrame(schritt);
    else { k.stop(); schicht.classList.add("weg"); setTimeout(() => schicht.remove(), 450); }
  };
  requestAnimationFrame(schritt);
}
