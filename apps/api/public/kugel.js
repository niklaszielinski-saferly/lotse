// Die Pearl als Kugel: eine Perlmutt-Hülle, darin deine echte Wolke aus dem Netz (Bereiche, Dinge, Gespräche, Verbundene).
// Kein Du in der Mitte: alles mischt sich. Von anderen fließen nur die Farben ihrer Bereiche ein, nie Inhalte.
// Dreht sich langsam in 3D; die Hülle nimmt leise die Farben der Wolke an. Leitmotiv: Rauschen wird Ordnung,
// die Punkte kommen aus dem Rauschen und finden ihren Platz. Bei Ruhe (reduzierte Bewegung, reizarmer Look) steht sie still.
// eintauchen() fliegt durch die Hülle hinein und öffnet dabei die nächste Ansicht.
import { calm } from "/flow.js";
import { WolkenGL } from "/wolken-gl.js";

const HUELLE = 640, KAMERA = 8;
const dunkelModus = () => matchMedia("(prefers-color-scheme: dark)").matches;

// Fester Zufall aus einer Zeichenkette: dieselbe Wolke sieht bei jedem Laden gleich aus
const saat = (txt) => { let s = 11; for (const ch of String(txt)) s = (s * 31 + ch.charCodeAt(0)) >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const gaussVon = (rnd) => () => { const u = Math.max(1e-6, rnd()), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
const kugelPunkt = (lon, lat, d) => ({ x: Math.cos(lat) * Math.cos(lon) * d, y: Math.sin(lat) * d, z: Math.cos(lat) * Math.sin(lon) * d });

/**
 * Schwärme aus deinem echten Netz: jeder Bereich ein Schwarm (Größe nach dem, was daran hängt), darum seine Gespräche
 * als feiner Nebel, jedes Ding im Bereich ein kleiner Lichtkern mit eigenem Schwarm, verbundene Pearls weiter außen in
 * ihren Farben, Geteiltes dazwischen. Verbindungen werden zu Signalen, die zwischen den Schwärmen fließen.
 */
function ausNetz(netz, hue) {
  const knoten = new Map(netz.nodes.map((n) => [n.id, n]));
  const nach = new Map();
  for (const l of netz.links) { if (l.quer || !knoten.has(l.a) || !knoten.has(l.b)) continue; (nach.get(l.a) ?? nach.set(l.a, []).get(l.a)).push(l.b); (nach.get(l.b) ?? nach.set(l.b, []).get(l.b)).push(l.a); }
  const sw = new Map(), liste = [];
  const bereiche = netz.nodes.filter((n) => n.type === "bereich");
  const kinder = (id) => (nach.get(id) ?? []).filter((m) => { const t = knoten.get(m)?.type; return t && !["ich", "bereich", "pearl", "geteilt"].includes(t); });
  const max = Math.max(1, ...bereiche.map((b) => kinder(b.id).length + (b.gespraeche ?? 0) * 0.5));
  // Gleicher Farbton (z. B. Arbeit und Firma): Plätze auseinanderziehen, damit nichts übereinander liegt
  const platz = [], luecke = Math.max(40, Math.min(100, 288 / Math.max(1, bereiche.length)));
  for (const b of bereiche) {
    const r = saat(b.id), h = hue({ name: b.label, grundart: b.grundart });
    let w = h;
    for (let i = 0; i < 12 && platz.some((x) => Math.abs(((w - x + 540) % 360) - 180) < luecke); i++) w = (w + luecke * (i % 2 ? -1 : 1) * Math.ceil((i + 1) / 2) + 360) % 360;
    platz.push(w);
    const g = Math.sqrt((kinder(b.id).length + (b.gespraeche ?? 0) * 0.5) / max);
    const pos = kugelPunkt((w - 90) * Math.PI / 180 + (r() - 0.5) * 0.3, (r() - 0.5) * 1.7, 0.42 + (1 - g) * 0.14);
    const q = { id: b.id, hue: h, g, ...pos, sig: 0.08 + g * 0.09, anzahl: Math.round(50 + g * 130), nebel: Math.min(180, (b.gespraeche ?? 0) * 9), aura: true };
    sw.set(b.id, q); liste.push(q);
  }
  // Dinge im Bereich: kleine Kerne rund um ihren Bereich
  for (const b of bereiche) {
    const q = sw.get(b.id), ks = kinder(b.id);
    ks.forEach((kid, i) => {
      if (sw.has(kid)) return;
      const r = saat(kid), gs = gaussVon(r);
      const a = i * 2.39996 + r(), dist = q.sig * 1.2 + 0.03 + Math.abs(gs()) * 0.09;
      let x = q.x + Math.cos(a) * dist, y = q.y + gs() * dist * 0.9, z = q.z + Math.sin(a) * dist;
      const l = Math.hypot(x, y, z); if (l > 0.8) { x *= 0.8 / l; y *= 0.8 / l; z *= 0.8 / l; }
      // Präsenz wie im Netz: Aktives hell, Ruhendes leiser, Wichtiges bleibt klar
      const kn = knoten.get(kid), pr = kn?.aktiv == null ? 1 : Math.max((kn.wichtig ?? 0) * 0.95, 0.3 + 0.7 * kn.aktiv);
      const k = { id: kid, hue: q.hue, g: 0, x, y, z, sig: 0.018, anzahl: 9, kern: true, eltern: b.id, pr };
      sw.set(kid, k); liste.push(k);
    });
  }
  // Verbundene Pearls: außen, in ihren eigenen Farben
  netz.nodes.filter((n) => n.type === "pearl").forEach((n, i) => {
    const r = saat(n.id), hs = (n.farben ?? []).map((f) => hue({ name: f.name, grundart: f.grundart })).filter((x) => x != null);
    const pos = kugelPunkt(r() * 6.283, (r() - 0.5) * 0.9, 0.62);
    const q = { id: n.id, hue: hs[0] ?? 220, hues: hs.length ? hs : [220], g: 0.6, ...pos, sig: 0.11, anzahl: 170, aura: true };
    sw.set(n.id, q); liste.push(q);
  });
  // Geteiltes: zwischen der Pearl und deinem Bereich
  for (const n of netz.nodes.filter((x) => x.type === "geteilt")) {
    const an = (nach.get(n.id) ?? []).map((m) => sw.get(m)).filter(Boolean);
    if (!an.length) continue;
    const x = an.reduce((a, q) => a + q.x, 0) / an.length, y = an.reduce((a, q) => a + q.y, 0) / an.length, z = an.reduce((a, q) => a + q.z, 0) / an.length;
    const q = { id: n.id, hue: an[0].hue, hues: an.map((a) => a.hue), g: 0, x, y, z, sig: 0.03, anzahl: 22, kern: true };
    sw.set(n.id, q); liste.push(q);
  }
  const signale = [];
  for (const l of netz.links) {
    const a = sw.get(l.a), b = sw.get(l.b);
    if (!a || !b) continue;
    signale.push({ a, b, hue: (b.kern ? b : a).hue, ph: saat(l.a + l.b)() });
  }
  return { liste, signale };
}

function ausFarben(quellen) {
  const qs = quellen.length ? quellen : [{ hue: 250, n: 1, wer: 0 }];
  const max = Math.max(1, ...qs.map((q) => q.n));
  // Jeder Schwarm hat seinen eigenen Zufall: kommt ein Bereich dazu, bleiben die anderen, wo sie sind
  const liste = qs.map((q) => {
    const rnd = saat(`farben${q.hue}/${q.wer || 0}`);
    const g = Math.sqrt(q.n / max), lon = (q.hue - 90) * Math.PI / 180 + (q.wer ? q.wer * 0.7 : 0);
    return { id: `f${q.hue}/${q.wer || 0}`, hue: q.hue, g, ...kugelPunkt(lon, (rnd() - 0.5) * 1.3, (q.wer ? 0.5 : 0.36) * (0.8 + rnd() * 0.35)), sig: 0.15 + g * 0.12, anzahl: Math.round(60 + g * 180), aura: true };
  });
  return { liste, signale: [] };
}

function aufbauen(quellen, hue, leer = false) {
  // leer: eine Pearl, in der noch nichts liegt. Trotzdem lebendig: drei kleine Schwärme in den Perlmutt-Farben, noch ohne deine Bereiche.
  const nichts = leer && Array.isArray(quellen) && !quellen.length;
  const { liste, signale } = nichts
    ? { liste: ausFarben([{ hue: 330, n: 1 }, { hue: 200, n: 1 }, { hue: 85, n: 1 }]).liste.map((q) => ({ ...q, anzahl: Math.round(q.anzahl * 0.6), sig: q.sig * 0.85 })), signale: [] }
    : Array.isArray(quellen) ? ausFarben(quellen) : ausNetz(quellen, hue);
  const schwaerme = liste.length ? liste : ausFarben([]).liste;
  const wolke = [];
  for (const q of schwaerme) {
    const r = saat(q.id + "w"), gs = gaussVon(r);
    const farben = q.hues ?? [q.hue];
    for (let i = 0; i < q.anzahl; i++) {
      wolke.push({ key: `${q.id}:${i}`, q, ox: gs() * q.sig, oy: gs() * q.sig * 0.8, oz: gs() * q.sig, w: (0.2 + r() * 0.5) * (r() < 0.5 ? -1 : 1), hue: farben[i % farben.length],
        r: 0.45 + r() * (q.kern ? 0.6 : 1.0), o: (0.35 + r() * 0.6) * (q.pr ?? 1), ph: r() * 6.283, rx: r() * 2 - 1, ry: r() * 2 - 1 });
    }
    // Gespräche als Nebel: weiter, feiner, leiser
    for (let i = 0; i < (q.nebel ?? 0); i++) {
      wolke.push({ key: `${q.id}:n${i}`, q, ox: gs() * q.sig * 2.2, oy: gs() * q.sig * 1.6, oz: gs() * q.sig * 2.2, w: (0.08 + r() * 0.2) * (r() < 0.5 ? -1 : 1), hue: q.hue, r: 0.35 + r() * 0.4, o: 0.15 + r() * 0.3, ph: r() * 6.283, rx: r() * 2 - 1, ry: r() * 2 - 1 });
    }
  }
  // Feiner Staub, der alle verbindet: hier treffen sich alle
  const r = saat("staub"), mitte = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 200; i++) {
    const q = schwaerme.length ? schwaerme[Math.floor(r() * schwaerme.length)] : null, d = Math.cbrt(r()) * 0.8, a = r() * 6.283, b = Math.acos(2 * r() - 1);
    wolke.push({ key: `s:${i}:${q ? q.hue : "-"}`, q: mitte, ox: d * Math.sin(b) * Math.cos(a), oy: d * Math.cos(b), oz: d * Math.sin(b) * Math.sin(a), w: (r() - 0.5) * 0.1, hue: q ? q.hue : 250, grau: !q, r: 0.4, o: 0.14 + r() * 0.18, ph: r() * 6.283, rx: r() * 2 - 1, ry: r() * 2 - 1 });
  }
  // Hülle: gleichmäßig verteilte Punkte auf der Kugel, gefärbt nach dem nächsten großen Schwarm
  const gross = schwaerme.filter((q) => q.aura);
  const huelle = [];
  for (let i = 0; i < HUELLE; i++) {
    const y = 1 - 2 * (i + 0.5) / HUELLE, rr = Math.sqrt(1 - y * y), th = i * 2.39996;
    const x = rr * Math.cos(th), z = rr * Math.sin(th);
    let best = gross[0] ?? schwaerme[0], bd = 9;
    for (const q of gross) { const dd = (x - q.x) ** 2 + (y - q.y) ** 2 + (z - q.z) ** 2; if (dd < bd) { bd = dd; best = q; } }
    huelle.push({ x, y, z, hue: best ? best.hue : 250, nah: best ? Math.max(0, 1 - bd / 1.6) : 0, s: 0.8 + r() * 1.2, rx: r() * 2 - 1, ry: r() * 2 - 1 });
  }
  return { schwaerme: gross, kerne: schwaerme.filter((q) => q.kern), wolke, huelle, signale };
}

/**
 * Zeichnet die Kugel in ein Canvas. quellen: dein Netz ({ nodes, links } aus /api/netz, dazu opts.hue) oder, als Rückfall,
 * nur Farben: [{ hue, n, wer }] (wer: 0 = du, sonst Index der Verbindung).
 * Gibt eine Steuerung zurück: stop(), sowie mittelpunkt/radius/kamera zum Verstellen (für den Flug).
 */
export function kugel(canvas, quellen, { dunkel = dunkelModus(), kraft = 0.85, intro = true, voll = false, hue = () => 220, leer = false } = {}) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = voll ? innerWidth : canvas.clientWidth || 300, H = voll ? innerHeight : canvas.clientHeight || W;
  // Grafikkarte, wo es geht (flüssig auch auf älteren Handys); sonst Canvas 2D
  const G = WolkenGL.create(canvas), ctx = G ? null : canvas.getContext("2d");
  if (G) G.size(W, H, dpr); else { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  let { schwaerme, kerne, wolke, huelle, signale } = aufbauen(quellen, hue, leer);
  const tmp = { x: 0, y: 0, z: 0, rx: 0, ry: 0 };
  const st = { cx: W / 2, cy: H / 2, R: Math.min(W, H) / 2 * 0.9, kamera: KAMERA, licht: 1, aus: false, winkel: 0 };
  const still = calm(), t0 = performance.now();
  const hell = dunkel ? 0.86 : 0.62, hellW = dunkel ? 0.8 : 0.55;
  // Auf hellem Grund wirken die Farben schnell milchig: dort satter malen
  if (!dunkel) kraft = Math.min(1.35, kraft * 1.3);

  // Drehung um eine leicht geneigte Achse, dann Perspektive
  const neig = 0.32, cn = Math.cos(neig), sn = Math.sin(neig);
  const projizieren = (p, ca, sa, auf) => {
    let x = p.x, y = p.y, z = p.z;
    if (auf < 1) { const k = 1 - auf; x += (p.rx || 0) * k * 1.6; y += (p.ry || 0) * k * 1.6; }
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
  const haut = (ctx, staerke, x0, y0, Rs, perlmutt = true) => {
    if (staerke <= 0.01) return;
    ctx.save(); ctx.beginPath(); ctx.arc(x0, y0, Rs, 0, 6.283); ctx.clip();
    // Perlmutt: drei zarte Farbschleier am Rand, sie wandern mit der Drehung
    ctx.globalCompositeOperation = dunkel ? "screen" : "source-over";
    if (perlmutt) for (const [h, off] of PERLMUTT) {
      const w = st.winkel * 1.3 + off, px = x0 + Math.cos(w) * Rs * 0.62, py = y0 + Math.sin(w) * Rs * 0.45;
      const g = ctx.createRadialGradient(px, py, 0, px, py, Rs * 0.95);
      g.addColorStop(0, `oklch(${dunkel ? 0.8 : 0.9} 0.07 ${h} / ${(dunkel ? 0.16 : 0.1) * staerke})`); g.addColorStop(1, `oklch(0.8 0.07 ${h} / 0)`);
      ctx.fillStyle = g; ctx.fillRect(x0 - Rs, y0 - Rs, Rs * 2, Rs * 2);
    }
    ctx.globalCompositeOperation = "source-over";
    // Fresnel: zum Rand hin heller, so liest man eine Oberfläche
    const fr = ctx.createRadialGradient(x0, y0, Rs * 0.7, x0, y0, Rs);
    fr.addColorStop(0, "rgba(255,255,255,0)"); fr.addColorStop(0.8, `rgba(255,255,255,${(dunkel ? 0.05 : 0.1) * staerke})`); fr.addColorStop(1, `rgba(255,255,255,${(dunkel ? 0.2 : 0.35) * staerke})`);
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
  // ---------- Grafikkarte: dieselbe Kugel, in wenigen Durchgängen gezeichnet ----------
  const rgbCache = new Map();
  const rgb = (L, C, h) => { const k = `${L}|${C}|${h}`; let c = rgbCache.get(k); if (!c) { c = WolkenGL.oklch(L, C, h); rgbCache.set(k, c); } return c; };
  const backen = (male) => { const Rb = Math.round(Math.min(W, H) / 2 * 0.9 * dpr) + 2, c = document.createElement("canvas"); c.width = c.height = Rb * 2; male(c.getContext("2d"), Rb); return G.tex(c, true); };
  const glasTex = G && backen((c, Rb) => {
    const gl = c.createRadialGradient(Rb * 0.65, Rb * 0.6, Rb * 0.05, Rb, Rb, Rb - 1);
    gl.addColorStop(0, dunkel ? "rgba(255,255,255,.055)" : "rgba(255,255,255,.22)"); gl.addColorStop(1, dunkel ? "rgba(255,255,255,.01)" : "rgba(255,255,255,.06)");
    c.fillStyle = gl; c.beginPath(); c.arc(Rb, Rb, Rb - 1, 0, 6.283); c.fill();
  });
  const hautTex = G && backen((c, Rb) => { c.scale(1, 1); haut(c, 1, Rb, Rb, Rb - 1, false); });
  const gBild = (now) => {
    const t = (now - t0) / 1000;
    const auf = still || !intro ? 1 : Math.min(1, 1 - Math.pow(1 - Math.min(1, t / 1.6), 3));
    st.winkel = still ? 0.6 : 0.6 + now / 1000 * 0.09;
    const ca = Math.cos(st.winkel), sa = Math.sin(st.winkel);
    if (!voll && !still) { const r = canvas.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) { if (!st.aus && canvas.isConnected) requestAnimationFrame(gBild); return; } }
    G.clear();
    const innen = st.kamera < 1.3, Rs = st.R * (KAMERA - 1) / Math.sqrt(Math.max(1.01, st.kamera ** 2 - 1));
    const clip = innen ? null : [st.cx, st.cy, Rs + 0.5], modus = dunkel ? "add" : "over";
    if (!innen) G.quad(glasTex, st.cx - Rs, st.cy - Rs, Rs * 2, Rs * 2, st.licht * auf, "over", null);
    // Auren
    for (const q of schwaerme) {
      const p = projizieren(q, ca, sa, 1); if (!p) continue;
      const rr = q.sig * 3 * st.R * p.f; if (rr > Math.max(W, H) * 3) continue;
      const [r, g, b] = rgb(hellW, +(0.13 * kraft).toFixed(3), q.hue);
      G.pt(p.sx, p.sy, rr, 2, r, g, b, (dunkel ? 0.2 : 0.5) * (0.5 + 0.5 * q.g) * auf * st.licht);
    }
    // Wolke
    const cw0 = +(0.15 * kraft).toFixed(3);
    for (const w of wolke) {
      const wa = still ? 0 : t * w.w * 0.35, cw = Math.cos(wa), sw = Math.sin(wa);
      tmp.x = w.q.x + w.ox * cw + w.oz * sw; tmp.y = w.q.y + w.oy; tmp.z = w.q.z - w.ox * sw + w.oz * cw; tmp.rx = w.rx; tmp.ry = w.ry;
      const wauf = w.geb && !still ? Math.min(auf, 1 - Math.pow(1 - Math.min(1, Math.max(0, (now - w.geb) / 1400)), 3)) : auf;
      const p = projizieren(tmp, ca, sa, wauf); if (!p) continue;
      const tief = (p.z + 1) / 2, flimmer = still ? 1 : 0.78 + 0.22 * Math.sin(t * 0.9 + w.ph), nahe = p.tiefe < 0.9 ? p.tiefe / 0.9 : 1;
      const a = Math.min(1, w.o * (0.3 + 0.7 * tief) * flimmer * nahe * st.licht * (0.25 + 0.75 * wauf));
      const sz = w.r * p.f * 1.1, [r, g, b] = rgb(hellW, w.grau ? 0.02 : cw0, w.hue);
      if (sz > 2.2) G.pt(p.sx, p.sy, Math.min(3.5, sz / 2), 1, r, g, b, a); else G.pt(p.sx, p.sy, sz / 2, 0, r, g, b, a);
    }
    // Lichtkerne
    for (const k of kerne) {
      const p = projizieren(k, ca, sa, auf); if (!p) continue;
      const tief = (p.z + 1) / 2, nahe = p.tiefe < 0.9 ? p.tiefe / 0.9 : 1, a = (0.35 + 0.65 * tief) * nahe * st.licht * auf * (0.4 + 0.6 * (k.pr ?? 1));
      const [r, g, b] = rgb(hellW, +(0.14 * kraft).toFixed(3), k.hue), [r2, g2, b2] = rgb(dunkel ? 0.93 : 0.5, +(0.07 * kraft).toFixed(3), k.hue);
      G.pt(p.sx, p.sy, Math.min(9, 3 * p.f), 2, r, g, b, 0.32 * a);
      G.pt(p.sx, p.sy, Math.min(1.8, 0.62 * p.f), 1, r2, g2, b2, a * 0.85);
    }
    // Signale
    if (!still) for (const sg of signale) {
      const u = (t * 0.12 + sg.ph) % 1, e = Math.sin(u * Math.PI), [r, g, b] = rgb(hellW, +(0.13 * kraft).toFixed(3), sg.hue);
      for (let j = 0; j < 4; j++) {
        const uu = Math.max(0, u - j * 0.018);
        tmp.x = sg.a.x + (sg.b.x - sg.a.x) * uu; tmp.y = sg.a.y + (sg.b.y - sg.a.y) * uu; tmp.z = sg.a.z + (sg.b.z - sg.a.z) * uu; tmp.rx = tmp.ry = 0;
        const p = projizieren(tmp, ca, sa, 1); if (!p) continue;
        G.pt(p.sx, p.sy, Math.min(2.4, (1.1 - j * 0.2) * p.f) / 2, 0, r, g, b, 0.55 * e * (1 - j / 4) * st.licht * auf * (p.tiefe < 0.9 ? p.tiefe / 0.9 : 1));
      }
    }
    G.flush(modus, clip);
    // Hülle
    const ch = (L, h, nah) => rgb(L, +((0.025 + 0.06 * nah) * kraft).toFixed(3), h);
    for (const h of huelle) {
      const p = projizieren(h, ca, sa, auf); if (!p) continue;
      const tief = (p.z + 1) / 2, nahe = p.tiefe < 0.9 ? p.tiefe / 0.9 : 1, sz = h.s * (0.45 + 0.4 * tief) * Math.min(6, p.f);
      const [r, g, b] = ch(hell, h.hue, Math.round(h.nah * 10) / 10);
      if (sz > 2.2) G.pt(p.sx, p.sy, Math.min(3.5, sz / 2), 1, r, g, b, (0.08 + 0.52 * tief) * nahe * st.licht); else G.pt(p.sx, p.sy, sz / 2, 0, r, g, b, (0.08 + 0.52 * tief) * nahe * st.licht);
    }
    G.flush("over", clip);
    // Haut: Perlmutt wandert mit, der Rest ist einmal vorgezeichnet
    if (st.kamera > 1.25) {
      const staerke = Math.min(1, (st.kamera - 1.25) / 2.5) * st.licht * auf, hc = [st.cx, st.cy, Rs];
      for (const [h, off] of PERLMUTT) {
        const w = st.winkel * 1.3 + off, [r, g, b] = rgb(dunkel ? 0.8 : 0.9, 0.07, h);
        G.pt(st.cx + Math.cos(w) * Rs * 0.62, st.cy + Math.sin(w) * Rs * 0.45, Rs * 0.95, 2, r, g, b, (dunkel ? 0.16 : 0.1) * staerke);
      }
      G.flush(dunkel ? "screen" : "over", hc);
      G.quad(hautTex, st.cx - Rs - 1, st.cy - Rs - 1, Rs * 2 + 2, Rs * 2 + 2, staerke, "over", null);
    }
    if (!still && !st.aus && canvas.isConnected) requestAnimationFrame(gBild);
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
      gl.addColorStop(0, dunkel ? "rgba(255,255,255,.055)" : "rgba(255,255,255,.22)"); gl.addColorStop(1, dunkel ? "rgba(255,255,255,.01)" : "rgba(255,255,255,.06)");
      ctx.globalAlpha = st.licht * auf; ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(st.cx, st.cy, R, 0, 6.283); ctx.fill();
    }
    if (dunkel) ctx.globalCompositeOperation = "lighter";
    // Auren der Schwärme
    for (const q of schwaerme) {
      const p = projizieren(q, ca, sa, 1); if (!p) continue;
      const rr = q.sig * 3 * st.R * p.f;
      if (rr > Math.max(W, H) * 3) continue;
      const au = ctx.createRadialGradient(p.sx, p.sy, 0, p.sx, p.sy, rr);
      au.addColorStop(0, `oklch(${hellW} ${(0.13 * kraft).toFixed(3)} ${q.hue} / ${((dunkel ? 0.2 : 0.5) * (0.5 + 0.5 * q.g) * auf).toFixed(3)})`);
      au.addColorStop(1, `oklch(${hellW} ${(0.13 * kraft).toFixed(3)} ${q.hue} / 0)`);
      ctx.globalAlpha = st.licht; ctx.fillStyle = au; ctx.beginPath(); ctx.arc(p.sx, p.sy, rr, 0, 6.283); ctx.fill();
    }
    // Wolke: jeder Punkt kreist langsam um seinen Schwarm
    for (const w of wolke) {
      const wa = still ? 0 : t * w.w * 0.35, cw = Math.cos(wa), sw = Math.sin(wa);
      tmp.x = w.q.x + w.ox * cw + w.oz * sw; tmp.y = w.q.y + w.oy; tmp.z = w.q.z - w.ox * sw + w.oz * cw; tmp.rx = w.rx; tmp.ry = w.ry;
      // Neu dazugekommene Punkte kommen aus dem Rauschen und finden ihren Platz
      const wauf = w.geb && !still ? Math.min(auf, 1 - Math.pow(1 - Math.min(1, Math.max(0, (now - w.geb) / 1400)), 3)) : auf;
      const p = projizieren(tmp, ca, sa, wauf); if (!p) continue;
      const tief = (p.z + 1) / 2, flimmer = still ? 1 : 0.78 + 0.22 * Math.sin(t * 0.9 + w.ph);
      const nahe = p.tiefe < 0.9 ? p.tiefe / 0.9 : 1;
      ctx.globalAlpha = Math.min(1, w.o * (0.3 + 0.7 * tief) * flimmer * nahe * st.licht * (0.25 + 0.75 * wauf));
      punkt(p, w.r * p.f * 1.1, `oklch(${hellW} ${(w.grau ? 0.02 : 0.15 * kraft).toFixed(3)} ${w.hue})`);
    }
    // Lichtkerne: jedes Ding in deinem Netz ein klarer kleiner Punkt mit Schein
    for (const k of kerne) {
      const p = projizieren(k, ca, sa, auf); if (!p) continue;
      const tief = (p.z + 1) / 2, nahe = p.tiefe < 0.9 ? p.tiefe / 0.9 : 1, a = (0.35 + 0.65 * tief) * nahe * st.licht * auf * (0.4 + 0.6 * (k.pr ?? 1));
      const rr = Math.min(9, 3 * p.f);
      const sch = ctx.createRadialGradient(p.sx, p.sy, 0, p.sx, p.sy, rr);
      sch.addColorStop(0, `oklch(${hellW} ${(0.14 * kraft).toFixed(3)} ${k.hue} / ${(0.32 * a).toFixed(3)})`); sch.addColorStop(1, `oklch(${hellW} 0.1 ${k.hue} / 0)`);
      ctx.globalAlpha = 1; ctx.fillStyle = sch; ctx.beginPath(); ctx.arc(p.sx, p.sy, rr, 0, 6.283); ctx.fill();
      ctx.globalAlpha = a * 0.85; ctx.fillStyle = `oklch(${dunkel ? 0.93 : 0.5} ${(0.07 * kraft).toFixed(3)} ${k.hue})`;
      ctx.beginPath(); ctx.arc(p.sx, p.sy, Math.min(1.8, 0.62 * p.f), 0, 6.283); ctx.fill();
    }
    // Signale: ein Lichtpunkt mit kurzem Schweif wandert zwischen verbundenen Schwärmen
    if (!still) for (const sg of signale) {
      const u = (t * 0.12 + sg.ph) % 1, e = Math.sin(u * Math.PI);
      for (let j = 0; j < 4; j++) {
        const uu = Math.max(0, u - j * 0.018);
        tmp.x = sg.a.x + (sg.b.x - sg.a.x) * uu; tmp.y = sg.a.y + (sg.b.y - sg.a.y) * uu; tmp.z = sg.a.z + (sg.b.z - sg.a.z) * uu; tmp.rx = tmp.ry = 0;
        const p = projizieren(tmp, ca, sa, 1); if (!p) continue;
        ctx.globalAlpha = 0.55 * e * (1 - j / 4) * st.licht * auf; ctx.fillStyle = `oklch(${hellW} ${(0.13 * kraft).toFixed(3)} ${sg.hue})`;
        const sz = Math.min(2.4, (1.1 - j * 0.2) * p.f); ctx.globalAlpha *= p.tiefe < 0.9 ? p.tiefe / 0.9 : 1; ctx.fillRect(p.sx - sz / 2, p.sy - sz / 2, sz, sz);
      }
    }
    ctx.globalCompositeOperation = "source-over";
    // Hülle: hinten leise, vorne klar
    for (const h of huelle) {
      const p = projizieren(h, ca, sa, auf); if (!p) continue;
      const tief = (p.z + 1) / 2, nahe = p.tiefe < 0.9 ? p.tiefe / 0.9 : 1;
      ctx.globalAlpha = (0.08 + 0.52 * tief) * nahe * st.licht;
      punkt(p, h.s * (0.45 + 0.4 * tief) * Math.min(6, p.f), `oklch(${hell} ${((0.025 + 0.06 * h.nah) * kraft).toFixed(3)} ${h.hue})`);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (st.kamera > 1.25) haut(ctx, Math.min(1, (st.kamera - 1.25) / 2.5) * st.licht * auf, st.cx, st.cy, st.R * (KAMERA - 1) / Math.sqrt(Math.max(1.01, st.kamera ** 2 - 1)));
    if (!still && !st.aus && canvas.isConnected) requestAnimationFrame(bild);
  };
  const zeichnen = G ? gBild : bild;
  requestAnimationFrame(zeichnen);
  st.stop = () => { st.aus = true; };
  st.neu = () => { if (still) requestAnimationFrame(zeichnen); };
  // Neue Quellen, ohne neu anzufangen: Was schon da ist, bleibt; Neues kommt aus dem Rauschen und findet seinen Platz.
  st.quellen = (neu) => {
    const alt = new Set(wolke.map((w) => w.key)), jetzt = performance.now();
    const n = aufbauen(neu, hue, leer);
    for (const w of n.wolke) if (!alt.has(w.key)) w.geb = jetzt;
    ({ schwaerme, kerne, wolke, huelle, signale } = n);
    if (still) requestAnimationFrame(zeichnen);
  };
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
