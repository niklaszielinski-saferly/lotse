import { bereichPunkt, bereichHue } from "/farben.js";
import { lookNetz, netzDim, aktuellerLook, LOOKS } from "/looks.js";
import { szene } from "/pearlkarte.js";
// Das Netz des Lebens in 3D: kräftebasiertes Layout im Raum, auf Canvas 2D projiziert (kein WebGL, läuft auf jedem Handy).
// Ein Finger dreht, zwei Finger zoomen und verschieben, Punkte lassen sich ziehen. Hinten wird es blasser und kleiner.
// Dreht sich langsam von selbst, außer bei reduzierter Bewegung oder einem reizarmen Look.
import { haptic, calm, ton } from "/flow.js";

/** Brennweite der Kamera: kleiner = stärkere Perspektive. */
const F = 700;
const KAMERA = { yaw: 0.35, pitch: -0.5 };
/** Die Bereiche liegen auf einer Umlaufbahn um dich, an ihrem Platz auf dem Farbkreis (farben.js). */
const BAHN = 105;
const DREH = 0.08; // rad/s, eine Runde in gut einer Minute

const STYLE = {
  ich:          { r: 22, ring: true },
  bereich:      { r: 11 },
  person:       { r: 6.5 },
  organisation: { r: 6.5 },
  aufgabe:      { r: 5.5 },
  post:         { r: 4 },
  wissen:       { r: 3.5 },
};
const REST = { ich: 95, bereich: 46, person: 34, organisation: 34, aufgabe: 28, post: 24, wissen: 22 };
const TYPE_LABEL = { ich: "Du", bereich: "Lebensbereich", person: "Mensch", organisation: "Firma oder Amt", aufgabe: "Aufgabe", post: "Post", wissen: "Was ich über dich weiß" };

function palette() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim();
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  return {
    dark, bg: v("--bg"), ink: v("--ink"), quiet: v("--quiet"), line: v("--line"), accent: v("--p-blue"),
    rot: v("--p-rose"), gelb: v("--p-lav"), gruen: v("--p-mint"),
    person: v("--p-lav"), organisation: v("--p-mint"),
    post: dark ? "#9aa0a8" : "#a3a7ae", wissen: v("--p-rose"),
  };
}

export class Netz {
  constructor(canvas, { onSelect, onGame, onFokus } = {}) {
    this.c = canvas;
    this.onFokus = onFokus;
    this.fokus = null; // Bereich, in den man eingetaucht ist
    this.innen = null; // Ids, die im Bereich sichtbar sind
    this.flug = null;
    this.onGame = onGame;
    this.ctx = canvas.getContext("2d");
    this.nodes = new Map();
    this.links = [];
    this.view = { x: 0, y: 0, k: 1 };
    this.cam = { ...KAMERA, vy: 0, vp: 0 };
    this.flat = false; // im Spiel flach
    this.zweiD = netzDim() === "2d"; // Einstellung: flaches Netz
    this.lastTouch = performance.now();
    this.alpha = 1;
    this.sel = null;
    this.onSelect = onSelect;
    this.pal = palette();
    this.t0 = performance.now();
    this.pointers = new Map();
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.onTheme = () => { this.pal = palette(); this.setzeDim(netzDim()); };
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", this.onTheme);
    window.addEventListener("look", this.onTheme);
    this.bind();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() { cancelAnimationFrame(this.raf); this.ro.disconnect(); window.removeEventListener("look", this.onTheme); window.removeEventListener("keydown", this.onKey); clearTimeout(this.holdTimer); clearTimeout(this.spielEndeTimer); }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.c.getBoundingClientRect();
    this.w = r.width; this.h = r.height;
    this.c.width = Math.round(r.width * dpr); this.c.height = Math.round(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Neue Daten einmischen: Bestehendes bleibt, wo es ist; Neues wächst aus dem Nachbarn heraus. */
  set(data) {
    const incoming = new Map(data.nodes.map((n) => [n.id, n]));
    for (const id of [...this.nodes.keys()]) if (!incoming.has(id)) this.nodes.delete(id);
    const neighbor = new Map();
    for (const l of data.links) { if (!neighbor.has(l.b)) neighbor.set(l.b, l.a); if (!neighbor.has(l.a)) neighbor.set(l.a, l.b); }
    let fresh = 0;
    for (const n of data.nodes) {
      const old = this.nodes.get(n.id);
      if (old) { Object.assign(old, n); continue; }
      const p = this.nodes.get(neighbor.get(n.id));
      // Zufällige Richtung im Raum, damit das Netz von Anfang an Tiefe hat
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, rr = Math.sqrt(1 - u * u);
      const me = n.id === "me";
      let x = me ? 0 : (p ? p.x : 0) + Math.cos(a) * rr * 8;
      let y = me ? 0 : (p ? p.y : 0) + Math.sin(a) * rr * 8;
      let z = me ? 0 : (p ? p.z : 0) + u * 8;
      const h = n.type === "bereich" ? bereichHue(n.label) : null;
      if (h != null) [x, y, z] = this.bahn((h * Math.PI) / 180, BAHN * 0.3);
      if (this.zweiD) z = 0;
      this.nodes.set(n.id, { ...n, x, y, z, vx: 0, vy: 0, vz: 0, born: performance.now() + fresh * 45, phase: Math.random() * 6.28 });
      fresh++;
    }
    this.links = data.links.filter((l) => this.nodes.has(l.a) && this.nodes.has(l.b));
    // Gespräche je Bereich als Wolke aus feinen Punkten (fester Zufall je Bereich, damit sie beim Nachladen nicht springt)
    this.wolken = new Map();
    for (const n of this.nodes.values()) {
      if (n.type !== "bereich" || !(n.gespraeche > 0)) continue;
      let s = 0; for (const ch of n.id) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
      const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
      const gauss = () => { const u = Math.max(1e-6, rnd()), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
      const sig = 10 + Math.sqrt(n.gespraeche) * 3.6, m = Math.min(220, 24 + n.gespraeche * 12);
      n.wolkeSig = sig;
      this.wolken.set(n.id, Array.from({ length: m }, () => ({ dx: gauss() * sig, dy: gauss() * sig * 0.7, dz: gauss() * sig, r: 0.7 + rnd() * 1.3, o: 0.35 + rnd() * 0.5, w: 0.6 + rnd() * 0.8 })));
    }
    this.feldKey = null;
    this.deg = new Map();
    for (const l of this.links) { this.deg.set(l.a, (this.deg.get(l.a) ?? 0) + 1); this.deg.set(l.b, (this.deg.get(l.b) ?? 0) + 1); }
    if (this.fokus) { this.fokus = this.nodes.get(this.fokus.id) ?? null; if (this.fokus) this.innen = this.inhalt(this.fokus); else { this.innen = null; this.onFokus?.(null); } }
    if (fresh) this.alpha = Math.max(this.alpha, 0.8);
    return fresh;
  }

  // ---------- Physik ----------
  step() {
    if (this.game || this.flug || this.alpha < 0.002) return;
    const ns = [...this.nodes.values()].filter((n) => this.sichtbar(n));
    const mitte = this.fokus ?? this.nodes.get("me");
    const a = this.alpha;
    for (let i = 0; i < ns.length; i++) {
      const p = ns[i];
      for (let j = i + 1; j < ns.length; j++) {
        const q = ns[j];
        let dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z;
        let d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 0.01) { dx = Math.random() - .5; dy = Math.random() - .5; dz = Math.random() - .5; d2 = .75; }
        if (d2 > 90000) continue;
        const f = (p.type === "bereich" || q.type === "bereich" ? 1300 : 650) / d2 * a;
        const d = Math.sqrt(d2);
        p.vx -= dx / d * f; p.vy -= dy / d * f; p.vz -= dz / d * f; q.vx += dx / d * f; q.vy += dy / d * f; q.vz += dz / d * f;
      }
    }
    for (const l of this.links) {
      const p = this.nodes.get(l.a), q = this.nodes.get(l.b);
      if (!this.sichtbar(p) || !this.sichtbar(q)) continue;
      const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = Math.hypot(dx, dy, dz) || 1;
      const rest = (REST[q.type] ?? 30) * (this.fokus ? 1.7 : 1); // im Bereich mehr Luft
      const k = 0.06 * a * (d - rest) / d;
      const bp = 1 / (1 + (this.deg.get(l.a) ?? 1) * 0.15), bq = 1 / (1 + (this.deg.get(l.b) ?? 1) * 0.15);
      if (p !== mitte) { p.vx += dx * k * bp; p.vy += dy * k * bp; p.vz += dz * k * bp; }
      if (q !== mitte) { q.vx -= dx * k * bq; q.vy -= dy * k * bq; q.vz -= dz * k * bq; }
    }
    for (const n of ns) {
      if (n.type === "bereich" && n !== this.drag && !this.fokus) {
        // Bereiche zieht es an ihren Platz auf der Bahn: Winkel = Farbton, also liegen Verwandte nebeneinander
        const h = bereichHue(n.label);
        if (h != null) {
          const w = (h * Math.PI) / 180;
          const [bx, by, bz] = this.bahn(w);
          n.vx += (bx - n.x) * 0.05 * a; n.vy += (by - n.y) * 0.05 * a; n.vz += (bz - n.z) * 0.05 * a;
        }
      }
      if (n === mitte) { n.x *= 0.9; n.y *= 0.9; n.z *= 0.9; n.vx = n.vy = n.vz = 0; continue; }
      if (n === this.drag) continue;
      n.vx -= n.x * 0.004 * a; n.vy -= n.y * 0.004 * a; n.vz -= n.z * 0.004 * a;
      n.vx *= 0.82; n.vy *= 0.82; n.vz *= 0.82;
      n.x += n.vx; n.y += n.vy; n.z += n.vz;
      if (this.zweiD) { n.z = 0; n.vz = 0; }
    }
    this.alpha *= 0.985;
  }

  /** Platz eines Bereichs auf der Bahn: im Raum waagerecht um dich, flach als Kreis (beides der Farbkreis). */
  bahn(w, R = BAHN) { return this.zweiD ? [Math.cos(w) * R, Math.sin(w) * R, 0] : [Math.cos(w) * R, 0, Math.sin(w) * R]; }
  get eben() { return this.flat || this.zweiD; }

  /** Zwischen 2D und 3D wechseln, ohne dass etwas verloren geht: die Physik ordnet neu. */
  /**
   * Fingerabdruck-Feld unter dem Netz: Höhenlinien aus den Bereichen an ihrem tatsächlichen Platz, in der Ebene der Umlaufbahn.
   * Wird neu berechnet, wenn sich das Netz beruhigt hat und die Bereiche merklich gewandert sind.
   */
  feldBauen() {
    const me = this.nodes.get("me");
    const B = [...this.nodes.values()].filter((n) => n.type === "bereich");
    if (!me || !B.length) { this.feld = null; return; }
    const ebene = (n) => [n.x - me.x, this.zweiD ? n.y - me.y : n.z - me.z];
    const R = Math.max(60, ...B.map((n) => Math.hypot(...ebene(n))));
    const f = R / 100; // Weltmaß je Kartenmaß: der äußerste Bereich liegt bei 100 von 150
    const menge = (n) => (this.deg.get(n.id) ?? 1) + (n.gespraeche ?? 0) * 0.5;
    const key = `${this.zweiD}|${this.pal.dark}|${aktuellerLook()}|` + B.map((n) => `${n.id}:${Math.round(ebene(n)[0] / 6)},${Math.round(ebene(n)[1] / 6)}:${Math.round(menge(n))}`).join(";");
    if (key === this.feldKey) return;
    this.feldKey = key;
    const L = LOOKS[aktuellerLook()] ?? { kraft: 0.85, ruhig: false };
    const sz = szene({ bereiche: B.map((n) => ({ name: n.label, hue: bereichHue(n.label, n.grundart) ?? 0, n: menge(n) })),
      lage: B.map((n) => { const [a, b] = ebene(n); return { x: 150 + a / f, y: 150 + b / f }; }),
      dunkel: this.pal.dark, kraft: L.kraft, ruhig: true, name: "netz", raster: 64, stufen: 24, roh: true });
    this.feld = { f, gruppen: sz.konturen.filter((k) => k.z.length) };
  }

  setzeDim(d) {
    const zwei = d === "2d";
    if (zwei === this.zweiD) return;
    this.zweiD = zwei;
    for (const n of this.nodes.values()) {
      if (zwei) n.z = 0; else if (n.id !== "me" && n !== this.fokus) n.z = (Math.random() - 0.5) * 40;
      n.vx = n.vy = n.vz = 0;
    }
    this.cam = { ...KAMERA, vy: 0, vp: 0 };
    this.alpha = Math.max(this.alpha, 0.8);
    this.feldKey = null;
  }

  // ---------- Eintauchen: ein Bereich wird zum eigenen Netz ----------
  sichtbar(n) { return !this.innen || this.innen.has(n.id); }

  /** Alles, was an einem Bereich hängt: von ihm aus weiter, aber nicht zurück zu dir oder in andere Bereiche. */
  inhalt(b) {
    const nach = new Map();
    for (const l of this.links) { (nach.get(l.a) ?? nach.set(l.a, []).get(l.a)).push(l.b); (nach.get(l.b) ?? nach.set(l.b, []).get(l.b)).push(l.a); }
    const set = new Set([b.id]), q = [b.id];
    while (q.length) for (const id of nach.get(q.shift()) ?? []) {
      const n = this.nodes.get(id);
      if (!n || set.has(id) || n.type === "ich" || n.type === "bereich") continue;
      set.add(id); q.push(id);
    }
    return set;
  }

  /** In einen Bereich hineinfliegen. Ruhig (reduzierte Bewegung, reizarmer Look): ohne Flug. */
  eintauchen(b) {
    if (!b || b.type !== "bereich" || this.fokus || this.game) return;
    this.sel = null; this.onSelect?.(null);
    if (calm()) { this.wechseln(b); return; }
    const [px, py] = b._p, k = 2.8;
    this.flug = { art: "rein", b, t0: performance.now(), dauer: 650, von: { ...this.view }, nach: { x: -px * k, y: -py * k, k } };
    haptic();
  }
  wechseln(b) {
    this.uebersicht = new Map([...this.nodes.values()].map((n) => [n.id, [n.x, n.y, n.z]]));
    this.innen = this.inhalt(b);
    // Inhalte gleichmäßig um den Bereich verteilen (Fibonacci-Kugel), dann ordnet die Physik den Rest
    const ids = [...this.innen].filter((id) => id !== b.id), G = Math.PI * (3 - Math.sqrt(5));
    ids.forEach((id, i) => {
      const n = this.nodes.get(id), yy = 1 - (2 * (i + 0.5)) / ids.length, r = Math.sqrt(1 - yy * yy), w = i * G, R = 55;
      if (this.zweiD) { const u = (i / ids.length) * 6.2832; n.x = Math.cos(u) * R; n.y = Math.sin(u) * R; n.z = 0; }
      else { n.x = Math.cos(w) * r * R; n.y = yy * R * 0.7; n.z = Math.sin(w) * r * R; }
      n.vx = n.vy = n.vz = 0;
    });
    b.x = b.y = b.z = 0;
    // Inhalte wachsen nacheinander aus der Mitte heraus (bei Ruhe sofort da)
    const t0 = performance.now() + 260;
    ids.forEach((id, i) => { this.nodes.get(id).born = t0 + i * 35; });
    this.fokus = b;
    this.cam = { ...KAMERA, vy: 0, vp: 0 };
    this.alpha = Math.max(this.alpha, 0.6);
    this.lastTouch = performance.now();
    // Ein Bereich hat weniger Punkte als die Übersicht: näher heran, damit er den Platz füllt
    const k = Math.max(1.2, Math.min(1.9, 2.1 - this.innen.size * 0.02));
    this.kInnen = k;
    // Etwas nach unten gerückt, damit oben der Pfad Platz hat
    if (calm()) this.view = { x: 0, y: 22, k };
    else { this.view = { x: 0, y: 22, k: k * 0.4 }; this.flug = { art: "an", t0: performance.now(), dauer: 560, von: { ...this.view }, nach: { x: 0, y: 22, k } }; }
    this.onFokus?.({ label: b.label, anzahl: this.innen.size - 1, farbe: this.color(b) });
  }
  /** Zurück zur Übersicht: der Bereich schrumpft wieder an seinen Platz auf der Bahn. */
  auftauchen() {
    if (!this.fokus) return;
    if (this.uebersicht) for (const n of this.nodes.values()) { const p = this.uebersicht.get(n.id); if (p) [n.x, n.y, n.z] = p; n.vx = n.vy = n.vz = 0; }
    this.fokus = null; this.innen = null; this.uebersicht = null; this.sel = null; this.onSelect?.(null);
    this.cam = { ...KAMERA, vy: 0, vp: 0 };
    this.lastTouch = performance.now();
    if (calm()) this.view = { x: 0, y: 0, k: 1 };
    else { this.view = { x: 0, y: 0, k: 2.2 }; this.flug = { art: "raus", t0: performance.now(), dauer: 520, von: { ...this.view }, nach: { x: 0, y: 0, k: 1 } }; haptic(); }
    this.onFokus?.(null);
  }
  fliegen(now) {
    const f = this.flug; if (!f) return 1;
    const x = Math.min(1, (now - f.t0) / f.dauer), e = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    // Zoom logarithmisch, damit der Flug gleichmäßig wirkt
    this.view = { x: f.von.x + (f.nach.x - f.von.x) * e, y: f.von.y + (f.nach.y - f.von.y) * e, k: f.von.k * Math.pow(f.nach.k / f.von.k, e) };
    if (x >= 1) { this.flug = null; if (f.art === "rein") this.wechseln(f.b); }
    return f.art === "rein" ? 1 - e : 1;
  }

  // ---------- Kamera ----------
  /** Punkt im Raum auf die Ebene: [x, y, Maßstab, Tiefe]. Im Spiel flach, ohne Drehung. */
  project(x, y, z) {
    if (this.eben) return [x, y, 1, 0];
    const { yaw, pitch } = this.cam, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
    const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    const s = F / Math.max(80, F + z2);
    return [x1 * s, y2 * s, s, z2];
  }
  /** Umkehrung: Bildpunkt in gegebener Tiefe zurück in den Raum (zum Ziehen von Punkten). */
  unproject(sx, sy, z2) {
    if (this.eben) return [sx, sy, 0];
    const { yaw, pitch } = this.cam, cy = Math.cos(yaw), sy_ = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const s = F / Math.max(80, F + z2), x1 = sx / s, y2 = sy / s;
    const y = y2 * cp + z2 * sp, z1 = -y2 * sp + z2 * cp;
    return [x1 * cy - z1 * sy_, y, x1 * sy_ + z1 * cy];
  }
  /** Dreht von selbst, wenn niemand tippt: nicht im Spiel, nicht bei Ruhe, nicht während ein Punkt gewählt ist. */
  drehen(now, dt) {
    const c = this.cam, ruhig = calm();
    if (this.pointers.size === 0 && !ruhig) {
      c.yaw += c.vy; c.pitch = Math.max(-1.25, Math.min(1.25, c.pitch + c.vp));
      c.vy *= 0.94; c.vp *= 0.94;
    }
    if (!ruhig && !this.eben && !this.sel && !this.flug && this.pointers.size === 0 && lookNetz().drehen && now - this.lastTouch > 4000 && now - this.lastTouch < 60000) c.yaw += DREH * dt;
  }
  get bewegt() { const c = this.cam; return Math.abs(c.vy) > 1e-4 || Math.abs(c.vp) > 1e-4 || (!calm() && !this.eben && !this.sel && lookNetz().drehen && performance.now() - this.lastTouch < 60000); }

  // ---------- Easter Egg: Entwirren ----------
  /** Zählt, wie viele Verbindungen sich kreuzen (gerade Linien, gemeinsame Punkte zählen nicht). */
  kreuzungen() {
    const L = this.fäden;
    const hot = new Set(); let n = 0;
    const ccw = (a, b, c) => (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const [p1, p2] = L[i], [q1, q2] = L[j];
      if (p1 === q1 || p1 === q2 || p2 === q1 || p2 === q2) continue;
      const d1 = ccw(p1, p2, q1), d2 = ccw(p1, p2, q2), d3 = ccw(q1, q2, p1), d4 = ccw(q1, q2, p2);
      if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) { n++; hot.add(i); hot.add(j); }
    }
    return { n, hot };
  }

  /** Ein lösbares Rätsel aus den eigenen Punkten: zufällig verteilen, dann nur Fäden spannen, die sich nicht kreuzen (also immer lösbar). */
  fädenBauen(ns) {
    const pts = ns.map((n) => ({ n, x: Math.random(), y: Math.random() }));
    const kand = [];
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) kand.push([Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y), pts[i], pts[j]]);
    kand.sort((a, b) => a[0] - b[0]);
    const ccw = (a, b, c) => (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
    const kreuzt = (a, b, c, d) => a !== c && a !== d && b !== c && b !== d && ((ccw(a, b, c) > 0) !== (ccw(a, b, d) > 0)) && ((ccw(c, d, a) > 0) !== (ccw(c, d, b) > 0));
    const grad = new Map(), max = 4, kanten = [];
    for (const [, a, b] of kand) {
      if ((grad.get(a) ?? 0) >= max || (grad.get(b) ?? 0) >= max) continue;
      if (kanten.some(([c, d]) => kreuzt(a, b, c, d))) continue;
      kanten.push([a, b]); grad.set(a, (grad.get(a) ?? 0) + 1); grad.set(b, (grad.get(b) ?? 0) + 1);
    }
    this.lösung = new Map(pts.map((p) => [p.n.id, [p.x - 0.5, p.y - 0.5]]));
    return kanten.map(([a, b]) => [a.n, b.n]);
  }

  spielStart() {
    // Höchstens 22 Punkte, damit es auf dem Handy spielbar bleibt: du und deine wichtigsten Punkte
    const RANG = { ich: 0, bereich: 1, person: 2, organisation: 2, aufgabe: 3, post: 4, wissen: 5 };
    const ns = [...this.nodes.values()].sort((a, b) => (RANG[a.type] ?? 9) - (RANG[b.type] ?? 9)).slice(0, 22);
    if (ns.length < 6) { this.onGame?.({ type: "klein" }); return; }
    this.saved = new Map([...this.nodes.values()].map((n) => [n.id, [n.x, n.y, n.z]]));
    this.flat = true;
    this.spielPunkte = new Set(ns);
    this.fäden = this.fädenBauen(ns);
    // Die Infokarte liegt unten über dem Netz: Spielfeld etwas nach oben rücken
    this.view = { x: 0, y: -66, k: 1 };
    const R = Math.max(80, Math.min(this.w - 60, this.h - 200) * 0.5);
    let best = null;
    for (let tries = 0; tries < 40; tries++) {
      const order = ns.map((n) => [Math.random(), n]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      order.forEach((n, i) => { const a = (i / order.length) * Math.PI * 2; n.x = Math.cos(a) * R; n.y = Math.sin(a) * R; });
      const k = this.kreuzungen().n;
      if (!best || k > best.k) best = { k, pos: order.map((n) => [n, n.x, n.y]) };
    }
    if (best.k < 2) { for (const n of ns) [n.x, n.y, n.z] = this.saved.get(n.id); this.saved = null; this.fäden = null; this.flat = false; this.onGame?.({ type: "klein" }); return; }
    for (const [n, x, y] of best.pos) { n.x = x; n.y = y; n.vx = n.vy = 0; }
    this.sel = null; this.onSelect?.(null);
    const k = this.kreuzungen();
    this.game = { t0: performance.now(), start: k.n, cur: k.n, hot: k.hot, solved: 0, done: null };
    haptic("stark");
    this.onGame?.({ type: "start", kreuzungen: k.n });
  }

  spielZug() {
    const g = this.game; if (!g || g.done) return;
    const k = this.kreuzungen();
    g.hot = k.hot;
    if (k.n < g.cur) {
      // Pentatonik aufwärts: jede gelöste Kreuzung klingt ein bisschen heller
      const PENTA = [0, 2, 4, 7, 9];
      for (let i = 0; i < g.cur - k.n; i++) {
        g.solved++;
        const st = PENTA[g.solved % 5] + 12 * Math.floor(g.solved / 5);
        setTimeout(() => ton(440 * Math.pow(2, Math.min(st, 30) / 12), 0.045), i * 70);
      }
      haptic();
    }
    g.cur = k.n;
    this.onGame?.({ type: "zug", kreuzungen: k.n, start: g.start });
    if (k.n === 0) {
      g.done = performance.now();
      this.drag = null;
      setTimeout(() => { haptic("stark"); }, 120);
      this.onGame?.({ type: "geschafft", ms: g.done - g.t0, start: g.start, links: this.fäden.length });
      this.spielEndeTimer = setTimeout(() => this.spielEnde(), 3800);
    }
  }

  spielEnde() {
    clearTimeout(this.spielEndeTimer);
    if (!this.game) return;
    if (this.saved) for (const n of this.nodes.values()) { const p = this.saved.get(n.id); if (p) [n.x, n.y, n.z] = p; n.vx = n.vy = n.vz = 0; }
    this.flat = false;
    this.saved = null; this.game = null; this.fäden = null; this.spielPunkte = null;
    this.alpha = Math.max(this.alpha, 0.2);
    this.onGame?.({ type: "ende" });
  }

  // ---------- Zeichnen ----------
  color(n) {
    const P = this.pal;
    if (n.type === "aufgabe") return n.urgency === "rot" ? P.rot : n.urgency === "gelb" ? P.gelb : P.gruen;
    if (n.type === "ich") return P.dark ? "#f1f2f6" : "#ffffff";
    if (n.type === "bereich") return bereichPunkt(n.label, P.dark) ?? P.quiet;
    return P[n.type] ?? P.quiet;
  }

  loop(now) {
    // Sparsam: steht das Netz still und niemand tippt, reichen 24 Bilder pro Sekunde (beim langsamen Drehen 30); unsichtbar gar keins
    const ruhig = this.alpha < 0.01 && this.pointers.size === 0 && !this.game && !this.hold && !this.flug;
    const takt = this.bewegt ? 33 : 41;
    if (document.hidden || (ruhig && now - (this.last ?? 0) < takt)) { this.raf = requestAnimationFrame(this.loop); return; }
    const dt = Math.min(0.1, (now - (this.last ?? now)) / 1000);
    this.last = now;
    this.step();
    this.drehen(now, dt);
    const aussen = this.fliegen(now); // beim Hineinfliegen verblasst, was nicht zum Bereich gehört
    const zielInnen = this.flug?.art === "rein" ? this.inhalt(this.flug.b) : null;
    const ctx = this.ctx, P = this.pal, v = this.view, look = lookNetz();
    const t = (now - this.t0) / 1000;
    const still = calm();
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.save();
    ctx.translate(this.w / 2 + v.x, this.h / 2 + v.y);
    ctx.scale(v.k, v.k);

    const near = this.sel ? new Set([this.sel.id, ...this.links.filter((l) => l.a === this.sel.id || l.b === this.sel.id).flatMap((l) => [l.a, l.b])]) : null;
    const grow = (n) => {
      if (still) return 1;
      const x = Math.min(1, Math.max(0, (now - n.born) / 650));
      return 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2); // easeOutBack
    };
    // Einmal pro Bild projizieren: Position auf dem Schirm, Maßstab und Tiefe
    const drift = still || this.game ? 0 : 1.6;
    for (const n of this.nodes.values()) {
      n._p = this.project(n.x + Math.sin(t * 0.6 + n.phase) * drift, n.y + Math.cos(t * 0.5 + n.phase) * drift, n.z);
    }
    /** Hinten blasser: 1 vorn, etwa 0,3 ganz hinten. */
    const nebel = (s) => this.eben ? 1 : Math.max(0.28, Math.min(1, 0.3 + (s - 0.72) * 1.25));

    // Im Bereich: ein weicher Schein in seiner Farbe hinter der Mitte, damit man spürt, wo man ist
    if (this.fokus && this.fokus._p) {
      const col = this.color(this.fokus), [fx, fy] = this.fokus._p, R = BAHN * 1.6;
      const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, R);
      g.addColorStop(0, col + (P.dark ? "33" : "26")); g.addColorStop(1, col + "00");
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(fx, fy, R, 0, 6.283); ctx.fill();
    }
    // Orientierung: ein ganz leiser Ring um dich, wie die Umlaufbahn von Pearls Kugel
    if (!this.flat) {
      const R = this.fokus ? BAHN * 0.62 : BAHN;
      ctx.globalAlpha = 0.14; ctx.strokeStyle = P.quiet; ctx.lineWidth = 1 / Math.sqrt(v.k);
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) { const a = (i / 64) * 6.2832, [x, y] = this.project(...this.bahn(a, R)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
    }

    // Das Feld darunter: dein Fingerabdruck, in der Ebene der Umlaufbahn. Im Bereich und im Spiel tritt es zurück.
    if (!this.game && !this.flug && this.alpha < 0.05 && now - (this.feldZeit ?? 0) > 1200) { this.feldZeit = now; this.feldBauen(); }
    const me = this.nodes.get("me");
    if (this.feld && me && !this.game) {
      const { f, gruppen } = this.feld, sichtbar = (this.fokus ? 0.25 : 1) * (this.flug ? aussen : 1);
      if (sichtbar > 0.02) {
        const zu = this.zweiD ? (a, b) => this.project(me.x + (a - 150) * f, me.y + (b - 150) * f, me.z) : (a, b) => this.project(me.x + (a - 150) * f, me.y, me.z + (b - 150) * f);
        for (const g of gruppen) {
          ctx.globalAlpha = g.o * (P.dark ? 0.5 : 0.42) * sichtbar; ctx.strokeStyle = g.c; ctx.lineWidth = g.w / Math.sqrt(v.k);
          ctx.beginPath();
          const z = g.z;
          for (let i = 0; i < z.length; i += 4) { const p = zu(z[i], z[i + 1]), q = zu(z[i + 2], z[i + 3]); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
          ctx.stroke();
        }
      }
    }
    // Wolken: deine Gespräche zu einem Bereich, als feine Punkte, die sich langsam um ihn drehen
    if (!this.game && this.wolken?.size) {
      const dreh = still ? 0 : t * 0.12;
      for (const [id, punkte] of this.wolken) {
        const b = this.nodes.get(id);
        if (!b || !this.sichtbar(b)) continue;
        const g = grow(b) * (zielInnen && !zielInnen.has(id) ? aussen : 1);
        if (g <= 0.02) continue;
        const col = this.color(b), dim = near && !near.has(id) ? 0.25 : 1, inne = this.fokus === b ? 1.8 : 1;
        // Ein weicher Dunst in der Farbe des Bereichs, darin die Punkte
        const [hx, hy, hs] = b._p, hr = (b.wolkeSig ?? 14) * 1.9 * hs * inne;
        const dunst = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr);
        dunst.addColorStop(0, col + (P.dark ? "2e" : "22")); dunst.addColorStop(1, col + "00");
        ctx.globalAlpha = g * dim; ctx.fillStyle = dunst; ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 6.283); ctx.fill();
        ctx.fillStyle = col;
        for (const p of punkte) {
          const w = dreh * p.w, c = Math.cos(w), sn = Math.sin(w);
          const dx = (p.dx * c - p.dz * sn) * inne, dz = (p.dx * sn + p.dz * c) * inne;
          const [x, y, sc] = this.zweiD ? this.project(b.x + dx, b.y + p.dy * inne, 0) : this.project(b.x + dx, b.y + p.dy * inne, b.z + dz);
          ctx.globalAlpha = p.o * g * dim * nebel(sc) * (P.dark ? 1 : 0.8);
          ctx.beginPath(); ctx.arc(x, y, p.r * sc / Math.sqrt(v.k), 0, 6.283); ctx.fill();
        }
      }
    }

    // Verbindungen (im Spiel gerade Linien, Kreuzungen leuchten)
    ctx.lineCap = "round";
    if (this.game) {
      const g = this.game, fertig = g.done ? Math.min(1, (now - g.done) / 900) : 0;
      this.fäden.forEach(([p, q], i) => {
        const heiss = g.hot.has(i);
        ctx.globalAlpha = heiss ? 0.9 : 0.55 + fertig * 0.3;
        ctx.strokeStyle = heiss ? P.rot : g.done ? this.color(q) : P.quiet;
        ctx.lineWidth = heiss ? 2.2 : 1.4 + fertig;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      });
      if (g.done) {
        const t2 = (now - g.done) / 1000;
        for (const n of this.spielPunkte) {
          const rr = (STYLE[n.type]?.r ?? 4) + t2 * 60;
          ctx.globalAlpha = Math.max(0, 0.5 - t2 * 0.4);
          ctx.strokeStyle = this.color(n); ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(n.x, n.y, rr, 0, 6.283); ctx.stroke();
        }
      }
    }
    for (const l of this.game ? [] : this.links) {
      const p = this.nodes.get(l.a), q = this.nodes.get(l.b);
      if (!this.sichtbar(p) || !this.sichtbar(q)) continue;
      const g = Math.min(grow(p), grow(q)) * (zielInnen && !(zielInnen.has(p.id) && zielInnen.has(q.id)) ? aussen : 1);
      if (g <= 0.02) continue;
      const [x1, y1, s1] = p._p, [x2, y2, s2] = q._p;
      const lit = near && near.has(p.id) && near.has(q.id);
      ctx.globalAlpha = (near ? (lit ? 0.75 : 0.06) : 0.34) * Math.min(1, g) * nebel((s1 + s2) / 2);
      ctx.strokeStyle = lit ? this.color(q) : P.quiet;
      ctx.lineWidth = (lit ? 1.6 : 1) * Math.sqrt((s1 + s2) / 2) / Math.sqrt(v.k);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }

    // Punkte: von hinten nach vorn, damit Vorderes Hinteres verdeckt
    const order = [...this.nodes.values()].sort((a, b) => b._p[3] - a._p[3]);
    const schilder = [];
    for (const n of order) {
      if (this.game && !this.spielPunkte.has(n)) continue;
      if (!this.sichtbar(n)) continue;
      const g = grow(n) * (zielInnen && !zielInnen.has(n.id) ? aussen : 1);
      if (g <= 0.01) continue;
      const [x, y, sc] = this.game ? [n.x, n.y, 1] : n._p;
      const st = n === this.fokus ? { r: 18, ring: true } : STYLE[n.type] ?? { r: 4 };
      const breathe = still || this.game ? 1 : 1 + Math.sin(t * 1.4 + n.phase) * (n.type === "ich" ? 0.04 : 0.025);
      const r = st.r * sc * g * breathe * (this.sel === n ? 1.25 : 1);
      const col = this.color(n);
      const dim = near && !near.has(n.id);
      const fog = nebel(sc);
      ctx.globalAlpha = (dim ? 0.18 : 1) * fog;
      if (look.glanz) {
        // Schein und Kugel mit Licht oben links, wie das Pearl-Orb
        const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 2.6);
        glow.addColorStop(0, col + "55"); glow.addColorStop(1, col + "00");
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, 6.283); ctx.fill();
        const body = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
        body.addColorStop(0, "#ffffff"); body.addColorStop(0.35, col); body.addColorStop(1, col);
        ctx.fillStyle = body;
      } else ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
      if (n.type === "ich" || !look.glanz) { ctx.strokeStyle = n.type === "ich" ? (P.dark ? P.line : P.quiet) : P.bg; if (n.type === "ich" && !P.dark) ctx.globalAlpha *= 0.35; ctx.lineWidth = n.type === "ich" ? 1.5 : 1; ctx.stroke(); }
      if (st.ring && !still) {
        ctx.globalAlpha = (dim ? 0.1 : 0.35) * (0.6 + 0.4 * Math.sin(t * 1.2));
        ctx.strokeStyle = col; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, r + 6 + Math.sin(t * 1.2) * 2, 0, 6.283); ctx.stroke();
      }
      // Beschriftung: du und die Bereiche immer, der Rest wenn gewählt, verbunden, nah vorn oder hineingezoomt
      const vorn = sc > 1.12;
      const innenLabel = this.fokus && (n.type !== "post" || this.innen.size <= 16);
      const showLabel = this.game ? n.type === "ich" : n.type === "ich" || n.type === "bereich" || innenLabel || this.sel === n || (near && near.has(n.id)) || v.k * sc > 1.9 || (vorn && v.k > 1.3);
      if (showLabel && g > 0.6) {
        const fs = (n.type === "ich" || n === this.fokus ? 13 : n.type === "bereich" ? 12 : 10.5) * Math.min(1.15, Math.max(0.85, sc)) / Math.max(1, v.k * 0.8);
        const prio = n.type === "ich" || n === this.fokus ? 9 : this.sel === n ? 8 : (n.type === "bereich" ? 2 : 0) + sc;
        schilder.push({ n, x, y: y + r + 13 / Math.max(1, v.k * 0.8), fs, prio, a: (dim ? 0.2 : (n.type === "ich" || n.type === "bereich" ? 0.95 : 0.8)) * Math.max(0.45, fog) });
      }
    }
    // Beschriftungen zuletzt und ohne Überlappung: Wichtiges und Vorderes zuerst, was sich überdecken würde, bleibt weg
    schilder.sort((a, b) => b.prio - a.prio);
    const belegt = [];
    ctx.textAlign = "center"; ctx.fillStyle = P.ink;
    for (const L of schilder) {
      ctx.font = `${L.n.type === "ich" || L.n.type === "bereich" ? 600 : 500} ${L.fs}px -apple-system, system-ui, sans-serif`;
      const label = L.n.label.length > 26 ? L.n.label.slice(0, 25) + "…" : L.n.label;
      const w = ctx.measureText(label).width, box = [L.x - w / 2 - 2, L.y - L.fs, L.x + w / 2 + 2, L.y + 3];
      if (belegt.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      belegt.push(box);
      ctx.globalAlpha = L.a;
      // Feiner Rand in Hintergrundfarbe: Schrift bleibt lesbar, auch über Linien
      ctx.lineJoin = "round"; ctx.lineWidth = 3 / Math.max(1, v.k * 0.8); ctx.strokeStyle = P.bg;
      ctx.strokeText(label, L.x, L.y);
      ctx.fillText(label, L.x, L.y);
    }
    if (this.hold && !this.game) {
      const me = this.nodes.get("me");
      const k = Math.min(1, (now - this.hold) / 2600);
      if (me && k > 0.08) {
        const [mx, my, ms] = me._p;
        ctx.globalAlpha = 0.8; ctx.strokeStyle = P.accent; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(mx, my, STYLE.ich.r * ms + 12, -Math.PI / 2, -Math.PI / 2 + k * 6.283); ctx.stroke();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------- Bedienung ----------
  toWorld(px, py) {
    const v = this.view;
    return [(px - this.w / 2 - v.x) / v.k, (py - this.h / 2 - v.y) / v.k];
  }

  /** Treffer auf dem Schirm: der nächste Punkt, bei Gleichstand der vordere. */
  hit(px, py) {
    const [x, y] = this.toWorld(px, py);
    let best = null, bd = Infinity;
    for (const n of this.game ? this.spielPunkte : this.nodes.values()) {
      if (!this.sichtbar(n)) continue;
      const [sx, sy, sc, z] = this.game || !n._p ? [n.x, n.y, 1, 0] : n._p;
      const d = Math.hypot(sx - x, sy - y) - (STYLE[n.type]?.r ?? 4) * sc + z * 0.002;
      if (d < bd) { bd = d; best = n; }
    }
    return bd < 14 / this.view.k ? best : null;
  }

  select(n) {
    if (this.sel === n) n = null;
    this.sel = n;
    if (n) haptic();
    this.onSelect?.(n ? { ...n, typeLabel: TYPE_LABEL[n.type] ?? "", links: this.links.filter((l) => l.a === n.id || l.b === n.id).length } : null);
  }

  bind() {
    const c = this.c;
    c.style.touchAction = "none";
    let start = null, moved = false, pinch = null, prev = null;
    c.addEventListener("pointerdown", (e) => {
      c.setPointerCapture(e.pointerId);
      this.lastTouch = performance.now();
      const r = c.getBoundingClientRect();
      this.pointers.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
      moved = false;
      this.cam.vy = this.cam.vp = 0;
      if (this.pointers.size === 2) {
        // Zwei Finger: zoomen und verschieben
        const [a, b] = [...this.pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: this.view.k, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, vx: this.view.x, vy: this.view.y };
        this.drag = null; start = null;
        return;
      }
      const p = this.pointers.get(e.pointerId);
      const n = this.hit(p.x, p.y);
      start = { x: p.x, y: p.y, node: n };
      prev = { x: p.x, y: p.y, t: performance.now() };
      if (this.game) { if (n && !this.game.done) this.drag = n; return; }
      if (n && n.id !== "me" && n !== this.fokus) this.drag = n;
      // Geheim: Pearls Kugel lange halten startet „Entwirren“
      if (n && n.id === "me" && !this.fokus) {
        this.hold = performance.now();
        clearTimeout(this.holdTimer);
        this.holdTimer = setTimeout(() => { this.hold = null; start = null; this.spielStart(); }, 2600);
      }
    });
    c.addEventListener("pointermove", (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const r = c.getBoundingClientRect();
      const p = { x: e.clientX - r.left, y: e.clientY - r.top };
      this.pointers.set(e.pointerId, p);
      this.lastTouch = performance.now();
      if (pinch && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.view.k = Math.min(3.5, Math.max(0.4, pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
        // Im Bereich weit herauszoomen heißt: zurück zu dir
        if (this.fokus && this.view.k < (this.kInnen ?? 1) * 0.55) { pinch = null; this.auftauchen(); return; }
        this.view.x = pinch.vx + (a.x + b.x) / 2 - pinch.mx;
        this.view.y = pinch.vy + (a.y + b.y) / 2 - pinch.my;
        return;
      }
      if (!start) return;
      if (Math.hypot(p.x - start.x, p.y - start.y) > 4) { moved = true; if (this.hold) { clearTimeout(this.holdTimer); this.hold = null; } }
      if (this.drag) {
        // Punkt bleibt in seiner Tiefe und folgt dem Finger
        const [wx, wy] = this.toWorld(p.x, p.y);
        const z2 = this.drag._p?.[3] ?? 0;
        [this.drag.x, this.drag.y, this.drag.z] = this.unproject(wx, wy, z2);
        this.drag.vx = this.drag.vy = this.drag.vz = 0;
        if (this.game) this.spielZug(); else this.alpha = Math.max(this.alpha, 0.3);
      } else if (moved && !this.game && this.zweiD) {
        // Flach: ein Finger verschiebt
        this.view.x += p.x - prev.x; this.view.y += p.y - prev.y;
      } else if (moved && !this.game) {
        // Ein Finger auf freier Fläche dreht das Netz
        const dx = p.x - prev.x, dy = p.y - prev.y, now = performance.now(), dtm = Math.max(8, now - prev.t);
        this.cam.yaw += dx * 0.008;
        this.cam.pitch = Math.max(-1.25, Math.min(1.25, this.cam.pitch + dy * 0.008));
        this.cam.vy = dx * 0.008 * Math.min(1, 16 / dtm); this.cam.vp = dy * 0.008 * Math.min(1, 16 / dtm);
      }
      prev = { x: p.x, y: p.y, t: performance.now() };
    });
    const up = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) pinch = null;
      if (this.hold) { clearTimeout(this.holdTimer); this.hold = null; }
      if (start && !moved && !this.game && !this.flug) {
        // Bereich antippen = hineingehen
        if (start.node?.type === "bereich" && !this.fokus) this.eintauchen(start.node);
        else this.select(start.node);
      }
      if (calm() || (prev && performance.now() - prev.t > 80)) this.cam.vy = this.cam.vp = 0;
      this.drag = null;
      start = null;
    };
    this.onKey = (e) => { if (e.key === "Escape" && this.fokus) this.auftauchen(); };
    window.addEventListener("keydown", this.onKey);
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.lastTouch = performance.now();
      this.view.k = Math.min(3.5, Math.max(0.4, this.view.k * Math.exp(-e.deltaY * 0.0015)));
    }, { passive: false });
  }

  /** Alles wieder in die Mitte holen, Blickwinkel zurück auf Anfang. */
  recenter() { if (this.game) { this.spielEnde(); return; } if (this.fokus) { this.auftauchen(); return; } this.view = { x: 0, y: 0, k: 1 }; this.cam = { ...KAMERA, vy: 0, vp: 0 }; this.lastTouch = performance.now(); this.alpha = Math.max(this.alpha, 0.3); }
}
