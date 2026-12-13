// Pearl-Karte: ein Fingerabdruck aus dem eigenen Netz.
// Jeder Bereich liegt an seinem Platz auf dem Farbkreis (farben.js) und zieht Linien um sich, je mehr darin los ist, desto weiter.
// Wo Bereiche sich nahe kommen, laufen ihre Linien ineinander. Ein leichter, fester Zufall aus den eigenen Daten macht jede Karte einzigartig.
// Es fließen nur Namen, Farbton und Menge der freigegebenen Bereiche ein, nie Inhalte.
// Reine Funktion ohne DOM: liefert SVG-Pfade, die im Browser auf Canvas (Path2D) oder als SVG gezeichnet werden.

/** Formen der Karte. */
export const FORMEN = [["linien", "Linien"], ["bahn", "Bahn"], ["ringe", "Ringe"]];

function zufall(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** Glattes Rauschen auf einem Gitter, für organische Linien. */
function rauschfeld(rnd, n = 7) {
  const g = Array.from({ length: (n + 1) * (n + 1) }, () => rnd() * 2 - 1);
  const s = (t) => t * t * (3 - 2 * t);
  return (x, y) => { // x, y in 0..1
    const fx = x * n, fy = y * n, ix = Math.min(n - 1, Math.floor(fx)), iy = Math.min(n - 1, Math.floor(fy));
    const tx = s(fx - ix), ty = s(fy - iy), v = (i, j) => g[(iy + j) * (n + 1) + ix + i];
    return (v(0, 0) * (1 - tx) + v(1, 0) * tx) * (1 - ty) + (v(0, 1) * (1 - tx) + v(1, 1) * tx) * ty;
  };
}

/**
 * bereiche: [{ name, hue, n }]; form: linien | bahn | ringe; dunkel, kraft wie in looks.js.
 * Ergebnis in Koordinaten 0..300.
 */
export function szene({ bereiche = [], form = "linien", dunkel = true, kraft = 0.85, ruhig = false, name = "", lage = null, raster = 120, stufen = null, roh = false } = {}) {
  // lage: feste Plätze je Bereich (0..300, gleiche Reihenfolge wie bereiche), etwa aus dem Netz. roh: Linien zusätzlich als Zahlenreihen.
  const B = bereiche.map((b, i) => ({ ...b, lage: lage?.[i] ?? null })).filter((b) => b && b.n > 0).sort((a, b) => a.hue - b.hue);
  const seed = hash(name + "|" + B.map((b) => `${b.name}:${b.n}`).join(","));
  const rnd = zufall(seed);
  const farbe = (h, a = 1) => `oklch(${dunkel ? 0.78 : 0.56} ${(0.13 * kraft).toFixed(3)} ${h}${a < 1 ? ` / ${a}` : ""})`;
  const max = Math.max(1, ...B.map((b) => b.n));
  const nachN = B.slice().sort((a, b) => b.n - a.n);

  // Lage der Bereiche
  const P = B.map((b) => {
    const ang = (b.hue - 90) * Math.PI / 180 + (rnd() - 0.5) * 0.18;
    const g = Math.sqrt(b.n / max);
    let rad = form === "ringe" ? 38 + nachN.indexOf(b) * (78 / Math.max(1, B.length - 1)) : form === "bahn" ? 92 : 104 - g * 46;
    if (b.lage) { const dx = b.lage.x - 150, dy = b.lage.y - 150; return { ...b, ang: Math.atan2(dy, dx), g, cos: Math.cos(b.hue * Math.PI / 180), sin: Math.sin(b.hue * Math.PI / 180), x: b.lage.x, y: b.lage.y, sig: 16 + g * 30 }; }
    return { ...b, ang, g, cos: Math.cos(b.hue * Math.PI / 180), sin: Math.sin(b.hue * Math.PI / 180), x: 150 + Math.cos(ang) * rad, y: 150 + Math.sin(ang) * rad, sig: 16 + g * 30 };
  });

  // Feld: jede Stelle gehört dem Bereich, der dort am stärksten zieht. Die Mitte (Du) zieht leicht mit.
  const N = raster, st = 300 / N, noise = rauschfeld(rnd), noise2 = rauschfeld(rnd, 13);
  const feld = new Float32Array((N + 1) * (N + 1)), wem = new Int16Array((N + 1) * (N + 1)); // wem: Farbton der Stelle, gemischt aus den Bereichen, in 8°-Stufen
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = i * st, y = j * st;
    const dx0 = x - 150, dy0 = y - 150;
    let v = 0.55 * Math.exp(-(dx0 * dx0 + dy0 * dy0) / (2 * 70 * 70)), hx = 0, hy = 0;
    for (let k = 0; k < P.length; k++) {
      const p = P[k], dx = x - p.x, dy = y - p.y;
      const w = (0.5 + p.g) * Math.exp(-(dx * dx + dy * dy) / (2 * p.sig * p.sig));
      const w2 = (0.5 + p.g) * Math.exp(-(dx * dx + dy * dy) / (2 * 55 * 55)); // breiter, damit die Farben weich ineinanderlaufen
      v += w; hx += w2 * p.cos; hy += w2 * p.sin;
    }
    const best = P.length ? Math.round(((Math.atan2(hy, hx) * 180 / Math.PI + 360) % 360) / 8) % 45 : -1;
    // Wirbel wie Papillarleisten: leicht verbogen durch festes Rauschen
    let u = Math.log(v + 0.004) + 0.22 * noise(x / 300, y / 300) + 0.07 * noise2(x / 300, y / 300);
    feld[j * (N + 1) + i] = u; wem[j * (N + 1) + i] = best;
  }

  // Höhenlinien (Marching Squares), gesammelt nach Bereich und Stufe
  // Nur innerhalb des runden Abdrucks; die Stufen verteilen sich über die Werte darin, so liegen die Linien überall gleich dicht.
  const RAND = 134, STUFEN = stufen ?? (ruhig ? 34 : 52);
  const innen = [];
  for (let j = 0; j <= N; j += 2) for (let i = 0; i <= N; i += 2) if (Math.hypot(i * st - 150, j * st - 150) < RAND) innen.push(feld[j * (N + 1) + i]);
  innen.sort((a, b) => a - b);
  const quant = (q) => innen[Math.min(innen.length - 1, Math.floor(q * innen.length))];
  const pfade = new Map();
  const add = (k, band, seg, a, b) => { const key = `${k}|${band}`; let p = pfade.get(key); if (!p) pfade.set(key, (p = { k, band, d: [], z: [] })); if (roh) p.z.push(a[0], a[1], b[0], b[1]); else p.d.push(seg); };
  const f1 = (n) => n.toFixed(1);
  for (let s = 0; s < STUFEN; s++) {
    const L = quant(0.02 + 0.975 * (s + 0.5) / STUFEN);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const rz = Math.hypot((i + 0.5) * st - 150, (j + 0.5) * st - 150);
      if (rz > RAND) continue;
      const band = rz > RAND - 10 ? 0 : rz > RAND - 24 ? 1 : rz > RAND - 42 ? 2 : rz > RAND - 64 ? 3 : 4;
      const a = feld[j * (N + 1) + i], b = feld[j * (N + 1) + i + 1], c = feld[(j + 1) * (N + 1) + i + 1], d = feld[(j + 1) * (N + 1) + i];
      const idx = (a > L ? 8 : 0) | (b > L ? 4 : 0) | (c > L ? 2 : 0) | (d > L ? 1 : 0);
      if (idx === 0 || idx === 15) continue;
      const x = i * st, y = j * st, q = (u, v) => (L - u) / (v - u || 1e-9);
      const T = [x + st * q(a, b), y], R = [x + st, y + st * q(b, c)], Bo = [x + st * q(d, c), y + st], Le = [x, y + st * q(a, d)];
      const segs = { 1: [Le, Bo], 2: [Bo, R], 3: [Le, R], 4: [T, R], 5: [Le, T, Bo, R], 6: [T, Bo], 7: [Le, T], 8: [Le, T], 9: [T, Bo], 10: [T, R, Le, Bo], 11: [T, R], 12: [Le, R], 13: [Bo, R], 14: [Le, Bo] }[idx];
      const k = wem[j * (N + 1) + i];
      for (let m = 0; m < segs.length; m += 2) add(k, band, roh ? null : `M${f1(segs[m][0])} ${f1(segs[m][1])}L${f1(segs[m + 1][0])} ${f1(segs[m + 1][1])}`, segs[m], segs[m + 1]);
    }
  }
  const tinte = dunkel ? "#F1F2F6" : "#16171C";
  const konturen = [...pfade.values()].map(({ k, band, d, z }) => ({
    d: d.join(""), ...(roh ? { z: Float32Array.from(z) } : {}), c: k >= 0 ? farbe(k * 8) : tinte,
    o: [0.12, 0.3, 0.55, 0.78, 0.92][band] * (k >= 0 ? 1 : 0.5), w: [0.5, 0.5, 0.6, 0.65, 0.7][band],
  })).sort((a, b) => a.o - b.o);

  // Kerne: ein heller Punkt pro Bereich mit weichem Hof
  const knoten = P.map((p) => ({ x: +f1(p.x), y: +f1(p.y), r: +(2.2 + p.g * 2.6).toFixed(2), hof: +(8 + p.g * 14).toFixed(1), c: farbe(p.hue), ch: farbe(p.hue, 0.16) }));
  const namen = P.map((p) => {
    const cx = Math.cos(p.ang), off = p.sig * 0.9 + 8;
    return { t: p.name, x: +f1(Math.max(10, Math.min(290, p.x + cx * off))), y: +f1(Math.max(14, Math.min(292, p.y + Math.sin(p.ang) * off + 3))), a: cx > 0.35 ? "start" : cx < -0.35 ? "end" : "middle" };
  });
  // Rauschen am Rand: Rauschen wird Ordnung
  const rauschen = [];
  if (!ruhig) for (let k = 0; k < 110; k++) {
    const x = rnd() * 300, y = rnd() * 300, d = Math.hypot(x - 150, y - 150);
    if (d > 132) rauschen.push({ x: +f1(x), y: +f1(y), r: +(0.4 + rnd() * 0.6).toFixed(2), o: +(0.07 + rnd() * 0.12).toFixed(2) });
  }
  // Aura: ein weicher Schein um den Abdruck, gefärbt von den Bereichen an ihrem Platz. Je mehr in einem Bereich los ist, desto stärker.
  const aura = P.map((p) => {
    const a = Math.atan2(p.y - 150, p.x - 150), d = Math.max(60, Math.min(128, Math.hypot(p.x - 150, p.y - 150) + 34));
    return { x: +f1(150 + Math.cos(a) * d), y: +f1(150 + Math.sin(a) * d), r: +(70 + p.g * 70).toFixed(1), c: farbe(p.hue, +((dunkel ? 0.2 : 0.16) * (0.45 + 0.55 * p.g)).toFixed(3)) };
  });
  return { konturen, knoten, namen, rauschen, aura, tinte, mitte: { x: 150, y: 150 } };
}

/** Zeichnet die Szene in einen Canvas-Kontext (Quadrat der Kantenlänge groesse). */
export function zeichne(ctx, sz, groesse, { namen = true, schrift = "-apple-system, system-ui, sans-serif" } = {}) {
  const k = groesse / 300;
  ctx.save(); ctx.scale(k, k); ctx.lineCap = "round";
  for (const a of sz.aura ?? []) {
    const g = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, a.r); g.addColorStop(0, a.c); g.addColorStop(1, "transparent");
    ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(0, 0, 300, 300);
  }
  for (const r of sz.rauschen) { ctx.globalAlpha = r.o; ctx.fillStyle = sz.tinte; ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, 7); ctx.fill(); }
  for (const c of sz.konturen) { ctx.globalAlpha = c.o; ctx.strokeStyle = c.c; ctx.lineWidth = c.w; ctx.stroke(new Path2D(c.d)); }
  ctx.globalAlpha = 1;
  for (const n of sz.knoten) {
    const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.hof); g.addColorStop(0, n.ch); g.addColorStop(1, "transparent");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(n.x, n.y, n.hof, 0, 7); ctx.fill();
    ctx.fillStyle = n.c; ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 0.28; ctx.strokeStyle = sz.tinte; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(150, 150, 12, 0, 7); ctx.stroke();
  ctx.globalAlpha = 1; ctx.fillStyle = sz.tinte; ctx.beginPath(); ctx.arc(150, 150, 5.5, 0, 7); ctx.fill();
  if (namen) {
    ctx.font = `500 9.5px ${schrift}`; ctx.fillStyle = sz.tinte; ctx.globalAlpha = 0.75;
    for (const t of sz.namen) { ctx.textAlign = t.a === "start" ? "left" : t.a === "end" ? "right" : "center"; ctx.fillText(t.t, t.x, t.y); }
  }
  ctx.restore();
}
