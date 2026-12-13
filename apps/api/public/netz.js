import { bereichPunkt, bereichHue } from "/farben.js";
import { WolkenGL } from "/wolken-gl.js";
import { lookNetz, netzDim, aktuellerLook, LOOKS } from "/looks.js";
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
  pearl:        { r: 9 },
  geteilt:      { r: 4.5 },
  vertrag:      { r: 4.5 },
};
const REST = { ich: 95, bereich: 46, person: 34, organisation: 34, aufgabe: 28, post: 24, wissen: 22, pearl: 150, geteilt: 70, vertrag: 26 };
const TYPE_LABEL = { ich: "Du", bereich: "Lebensbereich", person: "Mensch", organisation: "Firma oder Amt", aufgabe: "Aufgabe", post: "Post", wissen: "Was ich über dich weiß", pearl: "Verbundene Pearl", geteilt: "Geteilt", vertrag: "Vertrag oder Dokument" };

/**
 * Wie ein Gehirn (nur die Funktionsweise): Aktivität verblasst mit der Zeit, Wichtigkeit bleibt.
 * Präsenz = wie hell und nah ein Ding gerade ist. Wichtiges bleibt hell, auch wenn man es lange nicht angefasst hat.
 */
const praesenz = (n) => (n?.aktiv == null ? 1 : Math.max((n.wichtig ?? 0) * 0.95, 0.3 + 0.7 * n.aktiv));
/** Stärke einer Verbindung: Querlinien haben ihre eigene, sonst folgt sie dem Ding, an dem sie hängt. */
const staerke = (l, b) => (l.quer ? l.w ?? 0.4 : b?.aktiv == null ? 0.7 : 0.35 + 0.65 * Math.max(b.aktiv, (b.wichtig ?? 0) * 0.6));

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
    if (netzDim() === "wolke") this.glAn();
    this.nodes = new Map();
    this.links = [];
    this.view = { x: 0, y: 0, k: 1 };
    this.cam = { ...KAMERA, vy: 0, vp: 0 };
    this.flat = false; // im Spiel flach
    this.fluss = ["fluss", "wolke"].includes(netzDim()); // Standard: Linien wie die Pearl-Karte, immer flach
    this.wolkig = netzDim() === "wolke"; // statt Linien eine Wolke aus feinen Punkten
    try { this.linien = localStorage.getItem("unnoise-netzlinien") === "1"; } catch { this.linien = false; } // Netzlinien in der Wolke
    this.zweiD = !["3d", "wolke"].includes(netzDim()); // Einstellung: flaches Netz (die Wolke ist räumlich, wie ein Gehirn)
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

  destroy() { this.gc?.remove(); this.gc = this.G = null; cancelAnimationFrame(this.raf); this.ro.disconnect(); window.removeEventListener("look", this.onTheme); window.removeEventListener("keydown", this.onKey); clearTimeout(this.holdTimer); clearTimeout(this.spielEndeTimer); }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.c.getBoundingClientRect();
    this.w = r.width; this.h = r.height;
    this.c.width = Math.round(r.width * dpr); this.c.height = Math.round(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.G?.size(r.width, r.height, dpr);
  }
  /** Wolke auf der Grafikkarte: eine zweite Fläche unter dem Netz für Auren, Hülle und Schwärme. Punkte und Schilder bleiben oben in 2D. */
  glAn() {
    if (this.G || !this.c.parentNode) return;
    const gc = document.createElement("canvas"); gc.className = "netzgl"; gc.setAttribute("aria-hidden", "true");
    this.c.parentNode.insertBefore(gc, this.c);
    this.G = WolkenGL.create(gc);
    if (!this.G) { gc.remove(); return; }
    this.gc = gc;
    if (this.w) { const dpr = Math.min(window.devicePixelRatio || 1, 2); this.G.size(this.w, this.h, dpr); }
  }
  /** Farbe wie farbe(h), als RGB für die Grafikkarte. */
  rgbVon(h) {
    const key = `${h}|${this.pal.dark}|${aktuellerLook()}`;
    this.rgbs ??= new Map();
    let c = this.rgbs.get(key);
    if (!c) { const k = LOOKS[aktuellerLook()]?.kraft ?? 0.85; c = h == null ? (this.pal.dark ? [0.62, 0.63, 0.66] : [0.36, 0.37, 0.4]) : WolkenGL.oklch(this.pal.dark ? 0.78 : 0.56, 0.13 * k, h); this.rgbs.set(key, c); }
    return c;
  }

  /** Aura: satter und etwas dunkler als die Punkte, damit sie farbig leuchtet statt milchig zu wirken (HDR statt Nebel). */
  auraRgb(h) {
    const key = `aura|${h}|${this.pal.dark}|${aktuellerLook()}`;
    this.rgbs ??= new Map();
    let c = this.rgbs.get(key);
    if (!c) { const k = LOOKS[aktuellerLook()]?.kraft ?? 0.85; c = WolkenGL.oklch(this.pal.dark ? 0.64 : 0.6, 0.2 * k, h); this.rgbs.set(key, c); }
    return c;
  }
  auraCss(h, a) { const k = LOOKS[aktuellerLook()]?.kraft ?? 0.85; return `oklch(${this.pal.dark ? 0.64 : 0.6} ${(0.2 * k).toFixed(3)} ${h} / ${a})`; }

  /** Neue Daten einmischen: Bestehendes bleibt, wo es ist; Neues wächst aus dem Nachbarn heraus. */
  set(data) {
    const incoming = new Map(data.nodes.map((n) => [n.id, n]));
    for (const id of [...this.nodes.keys()]) if (!incoming.has(id)) this.nodes.delete(id);
    const neighbor = new Map();
    for (const l of data.links) {
      if (l.quer) continue; if (!neighbor.has(l.b)) neighbor.set(l.b, l.a); if (!neighbor.has(l.a)) neighbor.set(l.a, l.b); }
    let fresh = 0;
    // Bereiche mit gleichem Farbton (z. B. Arbeit und Firma) sollen nicht übereinander starten: Mindestabstand auf der Bahn
    const platz = new Map(), bs = data.nodes.filter((n) => n.type === "bereich"), luecke = Math.max(40, Math.min(100, 288 / Math.max(1, bs.length)));
    for (const b of bs) {
      let h = bereichHue(b.label) ?? 0;
      for (let i = 0; i < 12 && [...platz.values()].some((x) => Math.abs(((h - x + 540) % 360) - 180) < luecke); i++) h = (h + luecke * (i % 2 ? -1 : 1) * Math.ceil((i + 1) / 2) + 360) % 360;
      platz.set(b.id, h);
    }
    for (const n of data.nodes) {
      const old = this.nodes.get(n.id);
      if (old) { Object.assign(old, n, platz.has(n.id) ? { platz: platz.get(n.id) } : {}); continue; }
      const p = this.nodes.get(neighbor.get(n.id));
      // Zufällige Richtung im Raum, damit das Netz von Anfang an Tiefe hat
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, rr = Math.sqrt(1 - u * u);
      const me = n.id === "me";
      let x = me ? 0 : (p ? p.x : 0) + Math.cos(a) * rr * 8;
      let y = me ? 0 : (p ? p.y : 0) + Math.sin(a) * rr * 8;
      let z = me ? 0 : (p ? p.z : 0) + u * 8;
      const h = n.type === "bereich" ? platz.get(n.id) : null;
      if (h != null) [x, y, z] = this.bahn((h * Math.PI) / 180, BAHN * 0.3);
      if (this.zweiD) z = 0;
      this.nodes.set(n.id, { ...n, ...(h != null ? { platz: h } : {}), x, y, z, vx: 0, vy: 0, vz: 0, born: performance.now() + fresh * 45, phase: Math.random() * 6.28 });
      fresh++;
    }
    this.links = data.links.filter((l) => this.nodes.has(l.a) && this.nodes.has(l.b));
    // Gerüst (woran etwas hängt) ohne Querlinien: bestimmt Farbe, Bereich und Größe
    this.struktur = this.links.filter((l) => !l.quer);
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
    this.deg = new Map();
    for (const l of this.struktur) { this.deg.set(l.a, (this.deg.get(l.a) ?? 0) + 1); this.deg.set(l.b, (this.deg.get(l.b) ?? 0) + 1); }
    // Heimat: jeder Punkt trägt den Farbton des Bereichs, an dem er hängt (über Verbindungen, ohne Umweg über dich)
    this.heimat = new Map();
    const nach = new Map();
    for (const l of this.struktur) { (nach.get(l.a) ?? nach.set(l.a, []).get(l.a)).push(l.b); (nach.get(l.b) ?? nach.set(l.b, []).get(l.b)).push(l.a); }
    const q = [];
    for (const n of this.nodes.values()) if (n.type === "bereich") { const h = bereichHue(n.label, n.grundart); if (h != null) { this.heimat.set(n.id, h); q.push(n.id); } }
    while (q.length) { const id = q.shift(), h = this.heimat.get(id); for (const m of nach.get(id) ?? []) { const o = this.nodes.get(m); if (!o || o.type === "ich" || o.type === "pearl" || this.heimat.has(m)) continue; this.heimat.set(m, h); q.push(m); } }
    // Verbundene Pearls tragen die Farben ihrer Bereiche; was ihr teilt, die Farbe der Pearl
    for (const n of this.nodes.values()) if (n.type === "pearl") {
      n.hues = (n.farben ?? []).map((f) => bereichHue(f.name || "", f.grundart)).filter((h) => h != null);
      if (!n.hues.length) n.hues = [220];
      this.heimat.set(n.id, n.hues[0]);
      for (const m of nach.get(n.id) ?? []) if (!this.heimat.has(m)) this.heimat.set(m, n.hues[0]);
    }
    const menge = (n) => (this.deg.get(n.id) ?? 1) + (n.gespraeche ?? 0) * 0.5;
    this.mengeMax = Math.max(1, ...[...this.nodes.values()].filter((n) => n.type === "bereich").map(menge));
    for (const n of this.nodes.values()) n.menge = menge(n);
    // Signale: auf manchen Fäden wandert ab und zu ein Lichtpunkt, fest je Faden
    for (const l of this.links) { let h = 0; for (const ch of l.a + l.b) h = (h * 31 + ch.charCodeAt(0)) >>> 0; l.ph = (h % 1000) / 1000; l.puls = h % 3 === 0; l.bog = ((h >> 4) % 2 ? 1 : -1) * (0.08 + ((h >> 6) % 10) / 100); }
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
      // Aktives liegt nah, Ruhendes rückt etwas nach außen. Querlinien ziehen nur sanft, je nach Stärke.
      const rest = l.quer ? 70 : (REST[q.type] ?? 30) * (this.fokus ? 1.7 : 1) * (q.aktiv == null ? 1 : 1.3 - 0.5 * Math.max(q.aktiv, (q.wichtig ?? 0) * 0.5));
      const k = 0.06 * a * (d - rest) / d * (l.quer ? 0.2 * (l.w ?? 0.4) : 1);
      const bp = 1 / (1 + (this.deg.get(l.a) ?? 1) * 0.15), bq = 1 / (1 + (this.deg.get(l.b) ?? 1) * 0.15);
      if (p !== mitte) { p.vx += dx * k * bp; p.vy += dy * k * bp; p.vz += dz * k * bp; }
      if (q !== mitte) { q.vx -= dx * k * bq; q.vy -= dy * k * bq; q.vz -= dz * k * bq; }
    }
    for (const n of ns) {
      if (n.type === "bereich" && n !== this.drag && !this.fokus) {
        // Bereiche zieht es an ihren Platz auf der Bahn: Winkel = Farbton (mit Abstand bei gleichem Ton), Verwandte liegen nebeneinander
        const h = n.platz ?? bereichHue(n.label);
        if (h != null) {
          const w = (h * Math.PI) / 180;
          const [bx, by, bz] = this.bahn(w);
          n.vx += (bx - n.x) * 0.05 * a; n.vy += (by - n.y) * 0.05 * a; n.vz += (bz - n.z) * 0.05 * a;
        }
      }
      if (n.type === "pearl" && n !== this.drag && !this.fokus) {
        let hh = 0; for (const ch of n.id) hh = (hh * 31 + ch.charCodeAt(0)) >>> 0;
        const [bx, by, bz] = this.bahn((hh % 628) / 100, BAHN * 2.1);
        n.vx += (bx - n.x) * 0.1 * a; n.vy += (by - n.y) * 0.1 * a; n.vz += (bz - n.z) * 0.1 * a;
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

  /** Zwischen Fluss, 2D und 3D wechseln, ohne dass etwas verloren geht: die Physik ordnet neu. */
  setzeDim(d) {
    this.fluss = d === "fluss" || d === "wolke"; this.wolkig = d === "wolke";
    if (this.wolkig) this.glAn(); else if (this.G) this.G.clear();
    const zwei = d !== "3d" && d !== "wolke";
    this.flussKey = null;
    if (zwei === this.zweiD) return;
    this.zweiD = zwei;
    for (const n of this.nodes.values()) {
      if (zwei) n.z = 0; else if (n.id !== "me" && n !== this.fokus) n.z = (Math.random() - 0.5) * 40;
      n.vx = n.vy = n.vz = 0;
    }
    this.cam = { ...KAMERA, vy: 0, vp: 0 };
    this.alpha = Math.max(this.alpha, 0.8);
  }

  /** Netzlinien in der Wolke an oder aus. */
  setLinien(an) { this.linien = !!an; try { localStorage.setItem("unnoise-netzlinien", an ? "1" : "0"); } catch {} }

  // ---------- Fluss: das Netz als Höhenlinien, wie die Pearl-Karte ----------
  /** Farbe wie auf der Karte: gleiche Helligkeit, Sättigung nach Look, Farbton des Bereichs. */
  /** Weicher Schein in einer Farbe, einmal vorgezeichnet und dann nur noch kopiert (statt in jedem Bild neu zu verlaufen). */
  schein(h) {
    const key = `${h}|${this.pal.dark}|${aktuellerLook()}`;
    this.scheine ??= new Map();
    let c = this.scheine.get(key);
    if (!c) {
      c = document.createElement("canvas"); c.width = c.height = 64;
      const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, this.farbe(h, this.pal.dark ? 0.35 : 0.25)); g.addColorStop(1, this.farbe(h, 0));
      x.fillStyle = g; x.fillRect(0, 0, 64, 64); this.scheine.set(key, c);
    }
    return c;
  }
  farbe(h, a = 1) {
    const key = `${h}|${a}|${this.pal.dark}|${aktuellerLook()}`;
    this.farben ??= new Map();
    let c = this.farben.get(key);
    if (!c) { const k = LOOKS[aktuellerLook()]?.kraft ?? 0.85; c = `oklch(${this.pal.dark ? 0.78 : 0.56} ${(0.13 * k).toFixed(3)} ${h}${a < 1 ? ` / ${a}` : ""})`; this.farben.set(key, c); }
    return c;
  }
  /**
   * Jeder sichtbare Punkt ist eine Erhebung im Feld: du in der Mitte am größten, Bereiche je nach Menge, Dinge klein.
   * Gespräche legen sich als kleine Wirbel um ihren Bereich. Die Linien fließen langsam (außer bei Ruhe).
   * Rechnet nur in der Nähe jeder Erhebung, deshalb reicht es für jedes Bild.
   */
  flussBauen(t, wiegen, wolken) {
    const Q = [];
    for (const n of this.nodes.values()) {
      if (!this.sichtbar(n) || !n._p) continue;
      const g = wiegen(n); if (g <= 0.02) continue;
      const [x, y] = n._p;
      let amp, sig;
      if (n.type === "ich" || n === this.fokus) { amp = 0.9; sig = 24; }
      else if (n.type === "pearl") { amp = 0.55; sig = 16; }
      else if (n.type === "bereich") { const gg = Math.sqrt((n.menge ?? 1) / this.mengeMax); amp = 0.5 + 0.4 * gg; sig = 14 + gg * 20; }
      else { amp = 0.2; sig = n.type === "post" || n.type === "wissen" ? 6 : 8; }
      Q.push([x, y, amp * Math.min(1, g), sig, this.heimat.get(n.id) ?? -1]);
    }
    for (const w of wolken) Q.push(w);
    if (!Q.length) { this.flussSeg = null; return; }
    // Gitter über alles, was zu sehen ist
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y, , s] of Q) { x0 = Math.min(x0, x - 3 * s); y0 = Math.min(y0, y - 3 * s); x1 = Math.max(x1, x + 3 * s); y1 = Math.max(y1, y + 3 * s); }
    const span = Math.max(x1 - x0, y1 - y0), st = Math.max(3.4, span / 100);
    const NX = Math.ceil((x1 - x0) / st), NY = Math.ceil((y1 - y0) / st), W = NX + 1, G = W * (NY + 1);
    if (!this.fb || this.fb.v.length < G) this.fb = { v: new Float32Array(G), hx: new Float32Array(G), hy: new Float32Array(G), hw: new Float32Array(G), u: new Float32Array(G) };
    const { v, hx, hy, hw, u } = this.fb;
    v.fill(0, 0, G); hx.fill(0, 0, G); hy.fill(0, 0, G); hw.fill(0, 0, G);
    for (const [x, y, amp, sig, hue] of Q) {
      const reich = (hue >= 0 ? 2.2 : 1) * sig, R = 3 * reich;
      const i0 = Math.max(0, Math.floor((x - R - x0) / st)), i1 = Math.min(NX, Math.ceil((x + R - x0) / st));
      const j0 = Math.max(0, Math.floor((y - R - y0) / st)), j1 = Math.min(NY, Math.ceil((y + R - y0) / st));
      const a1 = 1 / (2 * sig * sig), a2 = 1 / (2 * reich * reich), c = hue >= 0 ? Math.cos(hue * Math.PI / 180) : 0, sn = hue >= 0 ? Math.sin(hue * Math.PI / 180) : 0;
      for (let j = j0; j <= j1; j++) {
        const dy = y0 + j * st - y;
        for (let i = i0; i <= i1; i++) {
          const dx = x0 + i * st - x, d2 = dx * dx + dy * dy, k = j * W + i;
          if (d2 < 9 * sig * sig) v[k] += amp * Math.exp(-d2 * a1);
          if (hue >= 0) { const w2 = amp * Math.exp(-d2 * a2); hx[k] += w2 * c; hy[k] += w2 * sn; hw[k] += w2; }
        }
      }
    }
    // Leichtes Fließen: verbogen durch ein sich langsam drehendes Wellenfeld, nur dort, wo etwas ist
    const werte = [];
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const k = j * W + i, x = x0 + i * st, y = y0 + j * st, f = v[k];
      const fl = Math.sin(x * 0.05 + t * 0.3 + 1.7 * Math.sin(y * 0.034 - t * 0.2)) * Math.cos(y * 0.043 - t * 0.24 + 1.3 * Math.sin(x * 0.029 + t * 0.16));
      u[k] = Math.log(f + 0.004) + 0.22 * fl * Math.min(1, f * 5);
      if (f > 0.03 && (i + j) % 2 === 0) werte.push(u[k]);
    }
    werte.sort((a, b) => a - b);
    const STUFEN = 20, quant = (q) => werte[Math.min(werte.length - 1, Math.floor(q * werte.length))];
    const seg = this.flussSeg ?? (this.flussSeg = Array.from({ length: 46 * 5 }, () => []));
    for (const a of seg) a.length = 0;
    if (!werte.length) return;
    for (let s = 0; s < STUFEN; s++) {
      const L = quant(0.06 + 0.93 * (s + 0.5) / STUFEN);
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const k = j * W + i, a = u[k], b = u[k + 1], c = u[k + W + 1], d = u[k + W];
        const idx = (a > L ? 8 : 0) | (b > L ? 4 : 0) | (c > L ? 2 : 0) | (d > L ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        const f = v[k], band = f < 0.05 ? 0 : f < 0.1 ? 1 : f < 0.2 ? 2 : f < 0.4 ? 3 : 4;
        const ton = hw[k] > 0.03 ? Math.round(((Math.atan2(hy[k], hx[k]) * 180 / Math.PI + 360) % 360) / 8) % 45 : 45;
        const x = x0 + i * st, y = y0 + j * st, q = (p, r) => (L - p) / (r - p || 1e-9);
        const T = [x + st * q(a, b), y], R = [x + st, y + st * q(b, c)], B = [x + st * q(d, c), y + st], Le = [x, y + st * q(a, d)];
        const sg = { 1: [Le, B], 2: [B, R], 3: [Le, R], 4: [T, R], 5: [Le, T, B, R], 6: [T, B], 7: [Le, T], 8: [Le, T], 9: [T, B], 10: [T, R, Le, B], 11: [T, R], 12: [Le, R], 13: [B, R], 14: [Le, B] }[idx];
        const ziel = seg[ton * 5 + band];
        for (let m = 0; m < sg.length; m += 2) ziel.push(sg[m][0], sg[m][1], sg[m + 1][0], sg[m + 1][1]);
      }
    }
  }
  /**
   * Wolke: jeder Punkt des Netzes ist ein Schwarm feiner Lichtpunkte, die langsam um ihn kreisen.
   * Auf den Verbindungen fließen ein paar Punkte hin und her, wie Signale in einem Nervennetz.
   */
  wolkeMalen(ctx, t, still, wiegen, near, G = null) {
    const P = this.pal, k = this.view.k, tinte = P.dark ? "#F1F2F6" : "#16171C";
    // Ein Punkt: auf der Grafikkarte gesammelt (in Bildschirm-Koordinaten), sonst direkt in 2D
    const gx = this.w / 2 + this.view.x, gy = this.h / 2 + this.view.y;
    let farbe = null;
    const setz = (h, css) => { if (G) farbe = h === "tinte" ? (P.dark ? [0.95, 0.95, 0.97] : [0.09, 0.09, 0.11]) : this.rgbVon(h); else ctx.fillStyle = css; };
    const dot = (px, py, r, a) => { if (G) G.pt(gx + px * k, gy + py * k, r * k, 0, farbe[0], farbe[1], farbe[2], a); else { ctx.globalAlpha = a; ctx.fillRect(px - r, py - r, r * 2, r * 2); } };
    this.schwarm ??= new Map();
    const saat = (id) => { let s = 0; for (const ch of id) s = (s * 31 + ch.charCodeAt(0)) >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
    const gauss = (r) => { const u = Math.max(1e-6, r()), w = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * w); };
    // Die Hülle der Pearl, von innen gesehen: ganz leise Punkte auf einer großen Kugel um alles herum
    if (!this.eben) {
      let weit = 0; for (const n of this.nodes.values()) if (this.sichtbar(n)) weit = Math.max(weit, Math.hypot(n.x, n.y, n.z));
      const RH = Math.max(BAHN * 1.2, weit * 1.3), N = 520;
      this.huelle ??= Array.from({ length: N }, (_, i) => { const y = 1 - 2 * (i + 0.5) / N, rr = Math.sqrt(1 - y * y), th = i * 2.39996; return [rr * Math.cos(th), y, rr * Math.sin(th), 0.6 + ((i * 7919) % 97) / 97]; });
      if (G) farbe = WolkenGL.oklch(P.dark ? 0.86 : 0.55, 0.02, 250); else ctx.fillStyle = P.dark ? "oklch(0.86 0.02 250)" : "oklch(0.55 0.02 250)";
      for (const [hx, hy, hz, hs] of this.huelle) {
        const [px, py, sc] = this.project(hx * RH, hy * RH, hz * RH);
        const tief = Math.max(0, Math.min(1, (sc - 0.6) * 1.6));
        dot(px, py, hs * (0.5 + 0.5 * tief) / Math.sqrt(k) / 2, (0.035 + 0.13 * tief) * (P.dark ? 1 : 0.8));
      }
      if (G) G.flush("over");
    }
    if (P.dark) ctx.globalCompositeOperation = "lighter";
    for (const n of this.nodes.values()) {
      if (!this.sichtbar(n) || !n._p || n.type === "ich") continue; // die Wolke bist du: kein Punkt in der Mitte
      const g = wiegen(n); if (g <= 0.02) continue;
      const mitte = n.type === "ich" || n === this.fokus;
      const gg = n.type === "bereich" ? Math.sqrt((n.menge ?? 1) / this.mengeMax) : 0;
      const sig = mitte ? (n.type === "pearl" ? 34 : 20) : n.type === "pearl" ? 20 : n.type === "bereich" ? 13 + gg * 18 : 6.5, anzahl = mitte ? (n.type === "pearl" ? 320 : 140) : n.type === "pearl" ? 240 : n.type === "bereich" ? Math.round(90 + gg * 190) : 9;
      let sw = this.schwarm.get(n.id);
      if (!sw || sw.length !== anzahl) {
        const r = saat(n.id);
        sw = Array.from({ length: anzahl }, () => { const a = r() * 6.2832, d = Math.abs(gauss(r)) * sig; const uy = r() * 2 - 1; return { a, d, uy: uy * 0.8, ur: Math.sqrt(1 - uy * uy), w: (0.25 + r() * 0.5) * (r() < 0.5 ? -1 : 1) / Math.sqrt(1 + d / 6), r: 0.3 + r() * 0.75, o: 0.25 + r() * 0.6 }; });
        this.schwarm.set(n.id, sw);
      }
      const h = this.heimat.get(n.id), col = n.type === "ich" ? tinte : h != null ? this.farbe(h) : P.quiet;
      const dim = (near && !near.has(n.id) ? 0.25 : 1) * (n.type === "bereich" || n.type === "pearl" ? 1 : praesenz(n));
      setz(n.type === "ich" ? "tinte" : h, col);
      const [x, y] = n._p, raum = !this.eben;
      const bunt = n.type === "pearl" && n.hues?.length > 1 ? n.hues : null;
      for (let pi = 0; pi < sw.length; pi++) {
        const p = sw[pi];
        if (bunt) setz(bunt[pi % bunt.length], this.farbe(bunt[pi % bunt.length]));
        const a = p.a + (still ? 0 : t * p.w * 0.35), wob = still ? 0 : Math.sin(t * 0.5 + p.a * 3) * 1.2, dd = (p.d + wob) * g;
        let px, py, sc = 1;
        if (raum) [px, py, sc] = this.project(n.x + Math.cos(a) * p.ur * dd, n.y + p.uy * dd, n.z + Math.sin(a) * p.ur * dd);
        else { px = x + Math.cos(a) * dd; py = y + Math.sin(a) * dd * 0.92; }
        const nb = raum ? Math.max(0.25, Math.min(1, 0.3 + (sc - 0.72) * 1.25)) : 1;
        dot(px, py, p.r * sc / Math.sqrt(k) * 0.9, p.o * dim * nb * Math.min(1, g) * (P.dark ? 0.75 : 0.85) * (1 - Math.min(0.7, p.d / (sig * 3.2)))); // Quadrate statt Kreise: bei dieser Größe gleich, aber viel schneller
      }
    }
    // Signale auf den Verbindungen: viele auf starken, wenige auf ruhenden. Was Pearl gerade gebraucht hat, sendet hinaus.
    for (const l of this.links) {
      let a = this.nodes.get(l.a), b = this.nodes.get(l.b);
      if (b?.jetzt && !a?.jetzt) [a, b] = [b, a];
      const s = staerke(l, b), heiss = !!(a?.jetzt || b?.jetzt);
      if (!a?._p || !b?._p || !this.sichtbar(a) || !this.sichtbar(b)) continue;
      const g = Math.min(wiegen(a), wiegen(b)); if (g <= 0.02) continue;
      const lit = (near && near.has(a.id) && near.has(b.id)) || (!near && heiss);
      const [x1, y1] = a._p, [x2, y2] = b._p, cx = (x1 + x2) / 2 - (y2 - y1) * l.bog, cy = (y1 + y2) / 2 + (x2 - x1) * l.bog;
      const h = l.quer ? this.heimat.get(a.id) ?? this.heimat.get(b.id) : this.heimat.get(b.id) ?? this.heimat.get(a.id);
      setz(h, h != null ? this.farbe(h) : P.quiet);
      const m = lit ? 14 : Math.max(1, Math.round(1 + s * 6));
      for (let i = 0; i < m; i++) {
        // Ein Lichtpunkt mit kurzem Schweif, wie in deiner Pearl
        for (let j = 0; j < (still ? 1 : 4); j++) {
          const u = (((still ? 0 : t * 0.05) + l.ph + i / m - j * 0.012) % 1 + 1) % 1, e = Math.sin(u * Math.PI), q = 1 - u;
          const px = q * q * x1 + 2 * q * u * cx + u * u * x2 + Math.sin(i * 7.1 + t * 0.6) * 1.4, py = q * q * y1 + 2 * q * u * cy + u * u * y2 + Math.cos(i * 5.3 + t * 0.5) * 1.4;
          dot(px, py, (lit ? 0.9 : 0.6) * (1 - j * 0.15) / Math.sqrt(k), (lit ? 0.8 : near ? 0.05 : 0.2 + 0.35 * s) * e * Math.min(1, g) * (1 - j / 4));
        }
      }
    }
    ctx.globalCompositeOperation = "source-over";
    if (G) G.flush(P.dark ? "add" : "over");
  }
  flussMalen(ctx, k, dim) {
    if (!this.flussSeg) return;
    const O = [0.08, 0.22, 0.45, 0.7, 0.88], Wd = [0.5, 0.55, 0.6, 0.65, 0.7], tinte = this.pal.dark ? "#F1F2F6" : "#16171C";
    for (let band = 0; band < 5; band++) for (let ton = 0; ton <= 45; ton++) {
      const z = this.flussSeg[ton * 5 + band]; if (!z.length) continue;
      ctx.globalAlpha = O[band] * dim * (ton === 45 ? 0.5 : 1) * (this.pal.dark ? 0.9 : 0.8);
      ctx.strokeStyle = ton === 45 ? tinte : this.farbe(ton * 8);
      ctx.lineWidth = Wd[band] * 1.15 / Math.sqrt(k);
      ctx.beginPath();
      for (let i = 0; i < z.length; i += 4) { ctx.moveTo(z[i], z[i + 1]); ctx.lineTo(z[i + 2], z[i + 3]); }
      ctx.stroke();
    }
  }

  // ---------- Eintauchen: ein Bereich wird zum eigenen Netz ----------
  sichtbar(n) { return !this.innen || this.innen.has(n.id); }

  /** Alles, was an einem Bereich hängt: von ihm aus weiter, aber nicht zurück zu dir oder in andere Bereiche. */
  inhalt(b) {
    const nach = new Map();
    for (const l of this.struktur ?? this.links) { (nach.get(l.a) ?? nach.set(l.a, []).get(l.a)).push(l.b); (nach.get(l.b) ?? nach.set(l.b, []).get(l.b)).push(l.a); }
    const set = new Set([b.id]), q = [b.id];
    while (q.length) for (const id of nach.get(q.shift()) ?? []) {
      const n = this.nodes.get(id);
      if (!n || set.has(id) || n.type === "ich" || n.type === "bereich" || n.type === "pearl") continue;
      set.add(id); q.push(id);
    }
    return set;
  }

  /** Für die Reihe unter der Wolke: die Bereiche (größte zuerst) und, eingetaucht, was darin ist. */
  bereicheListe() {
    return [...this.nodes.values()].filter((n) => n.type === "bereich" || n.type === "pearl")
      .sort((a, b) => (a.type === "pearl") - (b.type === "pearl") || (b.menge ?? 0) - (a.menge ?? 0) || a.label.localeCompare(b.label, "de"))
      .map((n) => ({ id: n.id, label: n.label, farbe: this.color(n), type: n.type, menge: n.menge ?? 0 }));
  }
  innenListe() {
    if (!this.innen) return [];
    return [...this.innen].map((id) => this.nodes.get(id)).filter((n) => n && n !== this.fokus && n.type !== "ich")
      .sort((a, b) => (b.wichtig ?? 0) - (a.wichtig ?? 0) || (b.aktiv ?? 0) - (a.aktiv ?? 0) || a.label.localeCompare(b.label, "de"))
      .map((n) => ({ id: n.id, label: n.label, type: n.type, typeLabel: TYPE_LABEL[n.type] ?? "", farbe: this.color(n) }));
  }
  /** Nur eine Art hervorheben (null = alles). */
  setFilter(type) { this.filter = type || null; if (this.sel && type && this.sel.type !== type) this.select(null); this.lastTouch = performance.now(); }
  /** Einen Punkt aus der Liste wählen, als hätte man ihn angetippt. */
  waehle(id) { const n = this.nodes.get(id); if (n) { if (this.sel === n) return; this.select(n); this.lastTouch = performance.now(); } }
  /** Aus der Reihe in einen Bereich: steckt man schon in einem anderen, erst heraus, dann hinein. */
  zuBereich(id) {
    const b = this.nodes.get(id); if (!b || b === this.fokus) return;
    if (!this.fokus) { this.eintauchen(b); return; }
    this.auftauchen();
    setTimeout(() => this.eintauchen(this.nodes.get(id)), calm() ? 0 : 560);
  }

  /** In einen Bereich hineinfliegen. Ruhig (reduzierte Bewegung, reizarmer Look): ohne Flug. */
  eintauchen(b) {
    if (!b || (b.type !== "bereich" && b.type !== "pearl") || this.fokus || this.game) return;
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
      const n = this.nodes.get(id), yy = 1 - (2 * (i + 0.5)) / ids.length, r = Math.sqrt(1 - yy * yy), w = i * G, R = ids.length < 4 ? 32 : 55;
      if (this.zweiD) { const u = (i / ids.length) * 6.2832; n.x = Math.cos(u) * R; n.y = Math.sin(u) * R; n.z = 0; }
      else { n.x = Math.cos(w) * r * R; n.y = yy * R * 0.7; n.z = Math.sin(w) * r * R; }
      n.vx = n.vy = n.vz = 0;
    });
    b.x = b.y = b.z = 0;
    // Inhalte wachsen nacheinander aus der Mitte heraus (bei Ruhe sofort da)
    const t0 = performance.now() + 260;
    ids.forEach((id, i) => { this.nodes.get(id).born = t0 + i * 35; });
    this.fokus = b; this.filter = null;
    this.cam = { ...KAMERA, vy: 0, vp: 0 };
    this.alpha = Math.max(this.alpha, 0.6);
    this.lastTouch = performance.now();
    // Ein Bereich hat weniger Punkte als die Übersicht: näher heran, damit er den Platz füllt
    const k = Math.max(1.2, Math.min(1.9, 2.1 - this.innen.size * 0.02));
    this.kInnen = k;
    // Etwas nach unten gerückt, damit oben der Pfad Platz hat
    if (calm()) this.view = { x: 0, y: 22, k };
    else { this.view = { x: 0, y: 22, k: k * 0.4 }; this.flug = { art: "an", t0: performance.now(), dauer: 560, von: { ...this.view }, nach: { x: 0, y: 22, k } }; }
    this.onFokus?.({ label: b.label, anzahl: this.innen.size - 1, farbe: this.color(b), verbindung: b.type === "pearl" ? b.verbindung : null });
  }
  /** Zurück zur Übersicht: der Bereich schrumpft wieder an seinen Platz auf der Bahn. */
  auftauchen() {
    if (!this.fokus) return;
    if (this.uebersicht) for (const n of this.nodes.values()) { const p = this.uebersicht.get(n.id); if (p) [n.x, n.y, n.z] = p; n.vx = n.vy = n.vz = 0; }
    this.fokus = null; this.innen = null; this.uebersicht = null; this.sel = null; this.filter = null; this.onSelect?.(null);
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
    if (n.type === "pearl" || n.type === "geteilt") return this.heimat?.has(n.id) ? this.farbe(this.heimat.get(n.id)) : P.quiet;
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
    const G = this.wolkig && this.G?.ok ? this.G : null, gx = this.w / 2 + v.x, gy = this.h / 2 + v.y;
    if (G) G.clear();
    ctx.save();
    ctx.translate(this.w / 2 + v.x, this.h / 2 + v.y);
    ctx.scale(v.k, v.k);

    // Hervorgehoben: der gewählte Punkt mit seinen Nachbarn, sonst die unten gewählte Art (z. B. nur Verträge)
    const near = this.sel ? new Set([this.sel.id, ...this.links.filter((l) => l.a === this.sel.id || l.b === this.sel.id).flatMap((l) => [l.a, l.b])])
      : this.filter && this.innen ? new Set([...this.innen].filter((id) => id === this.fokus?.id || this.nodes.get(id)?.type === this.filter)) : null;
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
    const fl = this.fluss && !this.game;
    if (this.fokus && this.fokus._p && !fl) {
      const col = this.color(this.fokus), [fx, fy] = this.fokus._p, R = BAHN * 1.6;
      const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, R);
      g.addColorStop(0, col + (P.dark ? "33" : "26")); g.addColorStop(1, col + "00");
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(fx, fy, R, 0, 6.283); ctx.fill();
    }
    // Orientierung: ein ganz leiser Ring um dich, wie die Umlaufbahn von Pearls Kugel
    if (!this.flat && !fl) {
      const R = this.fokus ? BAHN * 0.62 : BAHN;
      ctx.globalAlpha = 0.14; ctx.strokeStyle = P.quiet; ctx.lineWidth = 1 / Math.sqrt(v.k);
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) { const a = (i / 64) * 6.2832, [x, y] = this.project(...this.bahn(a, R)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
    }

    // Fluss: das ganze Netz als Höhenlinien, wie deine Pearl-Karte. Gespräche bilden kleine Wirbel um ihren Bereich.
    if (fl) {
      const wiegen = (n) => grow(n) * (zielInnen && !zielInnen.has(n.id) ? aussen : 1);
      const dreh = still ? 0 : t * 0.12, wirbel = [];
      for (const [id, punkte] of this.wolken ?? []) {
        const b = this.nodes.get(id);
        if (!b || !this.sichtbar(b) || !b._p) continue;
        const g = wiegen(b), hue = this.heimat.get(id) ?? -1, inne = this.fokus === b ? 1.8 : 1;
        b._wolke = [];
        for (let i = 0; i < punkte.length; i++) {
          const p = punkte[i], w = dreh * p.w, c = Math.cos(w), sn = Math.sin(w);
          const x = b._p[0] + (p.dx * c - p.dz * sn) * inne * 1.15, y = b._p[1] + (p.dx * sn + p.dz * c) * inne * 1.15;
          b._wolke.push(x, y, p.r, p.o);
          if (i < 14 && g > 0.02) wirbel.push([x, y, 0.13 * Math.min(1, g), 4.5, hue]);
        }
      }
      // Bewegt sich nichts, wird nicht neu gerechnet
      let key = still ? `${this.nodes.size}|${this.fokus?.id}|${this.pal.dark}|${aktuellerLook()}|${aussen.toFixed(2)}` : null;
      if (key) for (const n of this.nodes.values()) if (n._p) key += `|${Math.round(n._p[0])},${Math.round(n._p[1])},${grow(n).toFixed(2)}`;
      if (this.wolkig) this.flussSeg = null;
      else if (key ? key !== this.flussKey : now - (this.flussZeit ?? 0) > 60) { this.flussZeit = now; this.flussKey = key; this.flussBauen(still ? 0 : t, wiegen, wirbel); }
      // Aura: deine Pearl strahlt in den Farben dessen, was in deinem Leben los ist
      const mitte = this.fokus ?? this.nodes.get("me");
      if (mitte?._p) for (const b of this.nodes.values()) {
        if (b.type === "pearl" && this.sichtbar(b) && b._p) {
          const g = wiegen(b); if (g <= 0.02) continue;
          b.hues.slice(0, 4).forEach((hh, i) => {
            const w = i * 2.1 + b.phase, ax = b._p[0] + Math.cos(w) * 10 * (i > 0), ay = b._p[1] + Math.sin(w) * 10 * (i > 0), R = (60 - i * 8) * (b === this.fokus ? 1.8 : 1);
            if (G) { G.pt(gx + ax * v.k, gy + ay * v.k, R * v.k, 2, ...this.auraRgb(hh), (P.dark ? 0.24 : 0.15) * Math.min(1, g)); return; }
            const au = ctx.createRadialGradient(ax, ay, 0, ax, ay, R);
            au.addColorStop(0, this.auraCss(hh, P.dark ? 0.24 : 0.15)); au.addColorStop(1, this.auraCss(hh, 0));
            ctx.globalAlpha = Math.min(1, g); ctx.fillStyle = au; ctx.beginPath(); ctx.arc(ax, ay, R, 0, 6.283); ctx.fill();
          });
          continue;
        }
        if (b.type !== "bereich" || b === this.fokus || !this.sichtbar(b) || !b._p) continue;
        const h = this.heimat.get(b.id); if (h == null) continue;
        const g = wiegen(b); if (g <= 0.02) continue;
        const gg = Math.sqrt((b.menge ?? 1) / this.mengeMax), atem = still ? 1 : 1 + 0.06 * Math.sin(t * 0.4 + b.phase);
        // Auf dem Bereich statt zur Mitte gerückt: weniger Überlagerung, damit sich die Farben nicht zu einem milchigen Weiß mischen
        const ax = mitte._p[0] + (b._p[0] - mitte._p[0]) * 0.97, ay = mitte._p[1] + (b._p[1] - mitte._p[1]) * 0.97, R = (44 + gg * 56) * atem;
        if (G) { G.pt(gx + ax * v.k, gy + ay * v.k, R * v.k, 2, ...this.auraRgb(h), (P.dark ? 0.26 : 0.16) * (0.5 + 0.5 * gg) * Math.min(1, g) * (near ? 0.6 : 1)); continue; }
        const au = ctx.createRadialGradient(ax, ay, 0, ax, ay, R);
        au.addColorStop(0, this.auraCss(h, (P.dark ? 0.26 : 0.16) * (0.5 + 0.5 * gg))); au.addColorStop(1, this.auraCss(h, 0));
        ctx.globalAlpha = Math.min(1, g) * (near ? 0.6 : 1); ctx.fillStyle = au; ctx.beginPath(); ctx.arc(ax, ay, R, 0, 6.283); ctx.fill();
      }
      if (G) G.flush("over");
      if (this.wolkig) this.wolkeMalen(ctx, t, still, wiegen, near, G);
      else this.flussMalen(ctx, v.k, near ? 0.55 : 1);
    }
    // Wolken: deine Gespräche zu einem Bereich, als feine Punkte, die sich langsam um ihn drehen
    if (!this.game && !fl && this.wolken?.size) {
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
      if (fl && this.wolkig) {
        if (!this.linien && !lit) continue;
        const farbe = this.heimat.has(q.id) ? this.farbe(this.heimat.get(q.id)) : P.quiet;
        const cx = (x1 + x2) / 2 - (y2 - y1) * l.bog, cy = (y1 + y2) / 2 + (x2 - x1) * l.bog;
        const s = staerke(l, q);
        ctx.globalAlpha = (near ? (lit ? 0.7 : 0.05) : 0.12 + 0.3 * s) * Math.min(1, g);
        ctx.strokeStyle = farbe; ctx.lineWidth = (lit ? 1.1 : 0.4 + 0.5 * s) / Math.sqrt(v.k);
        if (l.quer) ctx.setLineDash([2 / Math.sqrt(v.k), 3 / Math.sqrt(v.k)]);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cx, cy, x2, y2); ctx.stroke();
        if (l.quer) ctx.setLineDash([]);
        continue;
      }
      if (fl) {
        // Feine, leicht gebogene Fäden wie Nervenbahnen; ab und zu wandert ein Lichtpunkt hinaus
        const cx = (x1 + x2) / 2 - (y2 - y1) * l.bog, cy = (y1 + y2) / 2 + (x2 - x1) * l.bog;
        const farbe = this.heimat.has(q.id) ? this.farbe(this.heimat.get(q.id)) : P.quiet;
        const s = staerke(l, q);
        ctx.globalAlpha = (near ? (lit ? 0.7 : 0.03) : 0.06 + 0.16 * s) * Math.min(1, g);
        ctx.strokeStyle = lit ? farbe : P.quiet; ctx.lineWidth = (lit ? 1.1 : 0.4 + 0.4 * s) / Math.sqrt(v.k);
        if (l.quer) ctx.setLineDash([2 / Math.sqrt(v.k), 3 / Math.sqrt(v.k)]);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cx, cy, x2, y2); ctx.stroke();
        if (l.quer) ctx.setLineDash([]);
        if (l.puls && !still && !near) {
          const u = (t * 0.07 + l.ph) % 1, e = Math.sin(u * Math.PI), m = 1 - u;
          const px = m * m * x1 + 2 * m * u * cx + u * u * x2, py = m * m * y1 + 2 * m * u * cy + u * u * y2;
          ctx.globalAlpha = 0.7 * e * e * Math.min(1, g); ctx.fillStyle = farbe;
          ctx.beginPath(); ctx.arc(px, py, 1.3 / Math.sqrt(v.k), 0, 6.283); ctx.fill();
        }
        continue;
      }
      const s = staerke(l, q);
      ctx.globalAlpha = (near ? (lit ? 0.75 : 0.06) : 0.12 + 0.3 * s) * Math.min(1, g) * nebel((s1 + s2) / 2);
      ctx.strokeStyle = lit ? this.color(q) : P.quiet;
      ctx.lineWidth = (lit ? 1.6 : 0.6 + 0.6 * s) * Math.sqrt((s1 + s2) / 2) / Math.sqrt(v.k);
      if (l.quer) ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      if (l.quer) ctx.setLineDash([]);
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
      if (fl) {
        // Wie die Knoten auf der Karte: ein Kern mit weichem Hof, du als Punkt mit feinem Ring
        if (this.wolkig && n.type === "ich") continue;
        const mitte = n.type === "ich" || n === this.fokus, h = this.heimat.get(n.id);
        const gg = n.type === "bereich" ? Math.sqrt((n.menge ?? 1) / this.mengeMax) : 0;
        const tinte = P.dark ? "#F1F2F6" : "#16171C", gross = this.sel === n ? 1.3 : 1;
        const kern = mitte ? 5.5 : n.type === "bereich" ? 2.6 + gg * 2.8 : n.type === "person" || n.type === "organisation" ? 2.4 : n.type === "aufgabe" ? 2.2 : 1.7;
        const rr = kern * g * gross;
        const fc = n.type === "aufgabe" && n.urgency === "rot" ? P.rot : mitte && n.type === "ich" ? tinte : h != null ? this.farbe(h) : P.quiet;
        if (n.type === "pearl" && !mitte) { /* Kern und Ring oben */ } else if (n.type === "bereich" || n === this.fokus) {
          const hof = (9 + gg * 14) * g * gross * (mitte ? 1.6 : 1);
          const glow = ctx.createRadialGradient(x, y, 0, x, y, hof);
          glow.addColorStop(0, this.farbe(h ?? 0, 0.22)); glow.addColorStop(1, this.farbe(h ?? 0, 0));
          ctx.globalAlpha = dim ? 0.3 : 1; ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, hof, 0, 6.283); ctx.fill();
        }
        if (mitte) { ctx.globalAlpha = (dim ? 0.1 : 0.3) * g; ctx.strokeStyle = n.type === "ich" ? tinte : fc; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(x, y, 12 * g, 0, 6.283); ctx.stroke(); }
        if (n.type === "pearl" && !mitte) {
          ctx.globalAlpha = (dim ? 0.12 : 0.4) * g; ctx.strokeStyle = tinte; ctx.lineWidth = 0.8; ctx.setLineDash([2, 3]);
          ctx.beginPath(); ctx.arc(x, y, 22 * g, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
          ctx.globalAlpha = dim ? 0.25 : 1; ctx.fillStyle = tinte; ctx.beginPath(); ctx.arc(x, y, 3.4 * g, 0, 6.283); ctx.fill();
        }
        if (this.wolkig && n.type !== "pearl" && n.type !== "bereich" && !mitte) {
          // Wie in deiner Pearl: jedes Ding ein klarer kleiner Lichtkern mit Schein in der Farbe seines Bereichs
          // Präsenz: Aktives leuchtet, Ruhendes wird leiser; Wichtiges behält seinen klaren Kern
          const pr = praesenz(n), sr = 7 * g * gross * (0.75 + 0.35 * pr);
          if (G) { G.pt(gx + x * v.k, gy + y * v.k, sr * v.k, 2, ...this.rgbVon(h ?? 250), (P.dark ? 0.35 : 0.25) * (dim ? 0.25 : 1) * (0.3 + 0.7 * pr)); }
          else { ctx.globalAlpha = (dim ? 0.25 : 1) * (0.3 + 0.7 * pr); ctx.drawImage(this.schein(h ?? 250), x - sr, y - sr, sr * 2, sr * 2); }
          ctx.globalAlpha = (dim ? 0.3 : 0.95) * Math.max(0.45 + 0.55 * pr, n.wichtig ?? 0);
          ctx.fillStyle = n.type === "aufgabe" && n.urgency === "rot" ? P.rot : `oklch(${P.dark ? 0.94 : 0.42} ${P.dark ? 0.05 : 0.09} ${h ?? 250})`;
          ctx.beginPath(); ctx.arc(x, y, Math.max(1, rr * 0.7), 0, 6.283); ctx.fill();
        } else if (n.type !== "pearl" || mitte) {
          ctx.globalAlpha = (dim ? 0.25 : n.type === "bereich" || mitte ? 1 : 0.85 * (0.4 + 0.6 * praesenz(n)));
          ctx.fillStyle = fc; ctx.beginPath(); ctx.arc(x, y, rr, 0, 6.283); ctx.fill();
        }
        if (this.sel === n) { ctx.globalAlpha = 0.55; ctx.strokeStyle = fc; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, rr + 5, 0, 6.283); ctx.stroke(); }
        // Wolke: die Gespräche als feine Punkte um den Bereich
        if (n._wolke && n.type === "bereich") {
          ctx.fillStyle = fc;
          for (let i = 0; i < n._wolke.length; i += 4) { ctx.globalAlpha = n._wolke[i + 3] * 0.45 * g * (dim ? 0.3 : 1); const wr = n._wolke[i + 2] * 0.5 / Math.sqrt(v.k); ctx.fillRect(n._wolke[i] - wr, n._wolke[i + 1] - wr, wr * 2, wr * 2); }
        }
        const vorn = false, innenLabel = this.fokus && (n.type !== "post" || this.innen.size <= 16);
        // Wolke: keine Schrift im Bild. Die Namen stehen in der Reihe darunter, der gewählte Punkt in der Karte unten.
        const showLabel = this.wolkig ? false : n.type === "ich" || n.type === "bereich" || n.type === "pearl" || n.type === "geteilt" || innenLabel || this.sel === n || (near && near.has(n.id)) || v.k > 1.9 || vorn;
        if (showLabel && g > 0.6) {
          const fs = (mitte ? 13 : n.type === "bereich" || n.type === "pearl" ? 12 : 10.5) / Math.max(1, v.k * 0.8);
          const prio = mitte ? 9 : this.sel === n ? 8 : n.type === "bereich" || n.type === "pearl" ? 2 : 0;
          schilder.push({ n, x, ny: y, y: y + Math.max(rr, mitte ? 12 : n.type === "pearl" ? 22 : n.type === "bereich" ? 6 : 0) + 13 / Math.max(1, v.k * 0.8), fs, prio, a: dim ? 0.2 : (mitte || n.type === "bereich" ? 0.9 : 0.75) });
        }
        continue;
      }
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
        schilder.push({ n, x, ny: y, y: y + r + 13 / Math.max(1, v.k * 0.8), fs, prio, a: (dim ? 0.2 : (n.type === "ich" || n.type === "bereich" ? 0.95 : 0.8)) * Math.max(0.45, fog) });
      }
    }
    // Beschriftungen zuletzt und ohne Überlappung: Wichtiges und Vorderes zuerst, was sich überdecken würde, bleibt weg
    if (G) G.flush(P.dark ? "add" : "over"); // Schein der Lichtkerne
    schilder.sort((a, b) => b.prio - a.prio);
    const belegt = [];
    ctx.textAlign = "center"; ctx.fillStyle = P.ink;
    for (const L of schilder) {
      ctx.font = `${L.n.type === "ich" || L.n.type === "bereich" ? 600 : 500} ${L.fs}px -apple-system, system-ui, sans-serif`;
      const label = L.n.label.length > 26 ? L.n.label.slice(0, 25) + "…" : L.n.label;
      const w = ctx.measureText(label).width;
      // Wichtige Schilder (Bereiche, Pearls) weichen aus: erst unter dem Punkt, dann darüber, dann etwas tiefer
      const versuche = L.prio >= 2 && L.ny != null ? [L.y, L.ny - (L.y - L.ny) + L.fs * 0.7, L.y + L.fs + 2] : [L.y];
      let box = null;
      for (const yy of versuche) {
        const b2 = [L.x - w / 2 - 2, yy - L.fs, L.x + w / 2 + 2, yy + 3];
        if (!belegt.some((b) => b2[0] < b[2] && b2[2] > b[0] && b2[1] < b[3] && b2[3] > b[1])) { box = b2; L.y = yy; break; }
      }
      if (!box) continue;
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
      if (!this.sichtbar(n) || (n.type === "ich" && this.fluss && this.wolkig && !this.game)) continue;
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
        if ((start.node?.type === "bereich" || start.node?.type === "pearl") && !this.fokus) this.eintauchen(start.node);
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
