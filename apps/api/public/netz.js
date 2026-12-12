import { bereichPunkt } from "/farben.js";
// Das Netz des Lebens: kräftebasiertes Layout auf Canvas, ruhig animiert, mit Finger verschieb- und zoombar.
import { haptic, calm, ton } from "/flow.js";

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
  constructor(canvas, { onSelect, onGame } = {}) {
    this.c = canvas;
    this.onGame = onGame;
    this.ctx = canvas.getContext("2d");
    this.nodes = new Map();
    this.links = [];
    this.view = { x: 0, y: 0, k: 1 };
    this.alpha = 1;
    this.sel = null;
    this.onSelect = onSelect;
    this.pal = palette();
    this.t0 = performance.now();
    this.pointers = new Map();
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { this.pal = palette(); });
    this.bind();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() { cancelAnimationFrame(this.raf); this.ro.disconnect(); clearTimeout(this.holdTimer); clearTimeout(this.spielEndeTimer); }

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
      const a = Math.random() * Math.PI * 2;
      const x = n.id === "me" ? 0 : (p ? p.x : 0) + Math.cos(a) * 8;
      const y = n.id === "me" ? 0 : (p ? p.y : 0) + Math.sin(a) * 8;
      this.nodes.set(n.id, { ...n, x, y, vx: 0, vy: 0, born: performance.now() + fresh * 45, phase: Math.random() * 6.28 });
      fresh++;
    }
    this.links = data.links.filter((l) => this.nodes.has(l.a) && this.nodes.has(l.b));
    this.deg = new Map();
    for (const l of this.links) { this.deg.set(l.a, (this.deg.get(l.a) ?? 0) + 1); this.deg.set(l.b, (this.deg.get(l.b) ?? 0) + 1); }
    if (fresh) this.alpha = Math.max(this.alpha, 0.8);
    return fresh;
  }

  // ---------- Physik ----------
  step() {
    if (this.game || this.alpha < 0.002) return;
    const ns = [...this.nodes.values()];
    const a = this.alpha;
    for (let i = 0; i < ns.length; i++) {
      const p = ns[i];
      for (let j = i + 1; j < ns.length; j++) {
        const q = ns[j];
        let dx = q.x - p.x, dy = q.y - p.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) { dx = Math.random() - .5; dy = Math.random() - .5; d2 = .5; }
        if (d2 > 90000) continue;
        const f = (p.type === "bereich" || q.type === "bereich" ? 1300 : 650) / d2 * a;
        const d = Math.sqrt(d2);
        p.vx -= dx / d * f; p.vy -= dy / d * f; q.vx += dx / d * f; q.vy += dy / d * f;
      }
    }
    for (const l of this.links) {
      const p = this.nodes.get(l.a), q = this.nodes.get(l.b);
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
      const rest = REST[q.type] ?? 30;
      const k = 0.06 * a * (d - rest) / d;
      const bp = 1 / (1 + (this.deg.get(l.a) ?? 1) * 0.15), bq = 1 / (1 + (this.deg.get(l.b) ?? 1) * 0.15);
      if (p.id !== "me") { p.vx += dx * k * bp; p.vy += dy * k * bp; }
      if (q.id !== "me") { q.vx -= dx * k * bq; q.vy -= dy * k * bq; }
    }
    for (const n of ns) {
      if (n.id === "me") { n.x *= 0.9; n.y *= 0.9; n.vx = n.vy = 0; continue; }
      if (n === this.drag) continue;
      n.vx -= n.x * 0.002 * a; n.vy -= n.y * 0.002 * a;
      n.vx *= 0.82; n.vy *= 0.82;
      n.x += n.vx; n.y += n.vy;
    }
    this.alpha *= 0.985;
  }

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
    this.saved = new Map([...this.nodes.values()].map((n) => [n.id, [n.x, n.y]]));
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
    if (best.k < 2) { for (const n of ns) [n.x, n.y] = this.saved.get(n.id); this.saved = null; this.fäden = null; this.onGame?.({ type: "klein" }); return; }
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
    if (this.saved) for (const n of this.nodes.values()) { const p = this.saved.get(n.id); if (p) [n.x, n.y] = p; n.vx = n.vy = 0; }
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
    // Sparsam: wenn das Netz zur Ruhe gekommen ist und niemand tippt, reichen 24 Bilder pro Sekunde; unsichtbar gar keins
    const ruhig = this.alpha < 0.01 && this.pointers.size === 0 && !this.game && !this.hold;
    if (document.hidden || (ruhig && now - (this.last ?? 0) < 41)) { this.raf = requestAnimationFrame(this.loop); return; }
    this.last = now;
    this.step();
    const ctx = this.ctx, P = this.pal, v = this.view;
    const t = (now - this.t0) / 1000;
    const still = calm();
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.save();
    ctx.translate(this.w / 2 + v.x, this.h / 2 + v.y);
    ctx.scale(v.k, v.k);

    const near = this.sel ? new Set([this.sel.id, ...this.links.filter((l) => l.a === this.sel.id || l.b === this.sel.id).flatMap((l) => [l.a, l.b])]) : null;
    const pos = (n) => {
      if (this.game) return [n.x, n.y];
      const drift = still ? 0 : 1.6;
      return [n.x + Math.sin(t * 0.6 + n.phase) * drift, n.y + Math.cos(t * 0.5 + n.phase) * drift];
    };
    const grow = (n) => {
      if (still) return 1;
      const x = Math.min(1, Math.max(0, (now - n.born) / 650));
      return 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2); // easeOutBack
    };

    // Verbindungen: weiche Bögen (im Spiel gerade Linien, Kreuzungen leuchten)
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
        // Einmal pulsieren, in den Farben des Netzes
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
      const g = Math.min(grow(p), grow(q));
      if (g <= 0.02) continue;
      const [x1, y1] = pos(p), [x2, y2] = pos(q);
      const lit = near && near.has(p.id) && near.has(q.id);
      ctx.globalAlpha = (near ? (lit ? 0.75 : 0.08) : 0.32) * Math.min(1, g);
      ctx.strokeStyle = lit ? this.color(q) : P.quiet;
      ctx.lineWidth = (lit ? 1.6 : 1) / Math.sqrt(v.k);
      const mx = (x1 + x2) / 2 + (y2 - y1) * 0.08, my = (y1 + y2) / 2 - (x2 - x1) * 0.08;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(mx, my, x2, y2); ctx.stroke();
    }

    // Punkte
    const order = [...this.nodes.values()].sort((a, b) => (STYLE[a.type]?.r ?? 4) - (STYLE[b.type]?.r ?? 4));
    for (const n of order) {
      if (this.game && !this.spielPunkte.has(n)) continue;
      const g = grow(n);
      if (g <= 0.01) continue;
      const [x, y] = pos(n);
      const s = STYLE[n.type] ?? { r: 4 };
      const breathe = still || this.game ? 1 : 1 + Math.sin(t * 1.4 + n.phase) * (n.type === "ich" ? 0.04 : 0.025);
      const r = s.r * g * breathe * (this.sel === n ? 1.25 : 1);
      const col = this.color(n);
      const dim = near && !near.has(n.id);
      ctx.globalAlpha = dim ? 0.18 : 1;
      // Schein
      const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 2.6);
      glow.addColorStop(0, col + "55"); glow.addColorStop(1, col + "00");
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, 6.283); ctx.fill();
      // Kugel mit Licht oben links, wie das Pearl-Orb
      const body = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
      body.addColorStop(0, "#ffffff"); body.addColorStop(0.35, col); body.addColorStop(1, col);
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
      if (n.type === "ich") { ctx.strokeStyle = P.line; ctx.lineWidth = 1.5; ctx.stroke(); }
      if (s.ring) {
        ctx.globalAlpha = (dim ? 0.1 : 0.35) * (0.6 + 0.4 * Math.sin(t * 1.2));
        ctx.strokeStyle = col; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, r + 6 + Math.sin(t * 1.2) * 2, 0, 6.283); ctx.stroke();
      }
      // Beschriftung
      const showLabel = this.game ? n.type === "ich" : n.type === "ich" || n.type === "bereich" || this.sel === n || (near && near.has(n.id)) || v.k > 1.6;
      if (showLabel && g > 0.6) {
        ctx.globalAlpha = dim ? 0.2 : (n.type === "ich" || n.type === "bereich" ? 0.95 : 0.8);
        ctx.fillStyle = P.ink;
        ctx.font = `${n.type === "ich" ? 600 : n.type === "bereich" ? 600 : 500} ${(n.type === "ich" ? 13 : n.type === "bereich" ? 12 : 10.5) / Math.max(1, v.k * 0.8)}px -apple-system, system-ui, sans-serif`;
        ctx.textAlign = "center";
        const label = n.label.length > 26 ? n.label.slice(0, 25) + "…" : n.label;
        ctx.fillText(label, x, y + r + 13 / Math.max(1, v.k * 0.8));
      }
    }
    if (this.hold && !this.game) {
      const me = this.nodes.get("me");
      const k = Math.min(1, (now - this.hold) / 2600);
      if (me && k > 0.08) {
        ctx.globalAlpha = 0.8; ctx.strokeStyle = P.accent; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(me.x, me.y, (STYLE.ich.r) + 12, -Math.PI / 2, -Math.PI / 2 + k * 6.283); ctx.stroke();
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

  hit(px, py) {
    const [x, y] = this.toWorld(px, py);
    let best = null, bd = Infinity;
    for (const n of this.game ? this.spielPunkte : this.nodes.values()) {
      const d = Math.hypot(n.x - x, n.y - y) - (STYLE[n.type]?.r ?? 4);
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
    let start = null, moved = false, pinch = null;
    c.addEventListener("pointerdown", (e) => {
      c.setPointerCapture(e.pointerId);
      const r = c.getBoundingClientRect();
      this.pointers.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
      moved = false;
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: this.view.k };
        this.drag = null;
        return;
      }
      const p = this.pointers.get(e.pointerId);
      const n = this.hit(p.x, p.y);
      start = { x: p.x, y: p.y, vx: this.view.x, vy: this.view.y, node: n };
      if (this.game) { if (n && !this.game.done) this.drag = n; return; }
      if (n && n.id !== "me") this.drag = n;
      // Geheim: Pearls Kugel lange halten startet „Entwirren“
      if (n && n.id === "me") {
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
      if (pinch && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.view.k = Math.min(3.5, Math.max(0.4, pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
        return;
      }
      if (!start) return;
      if (Math.hypot(p.x - start.x, p.y - start.y) > 4) { moved = true; if (this.hold) { clearTimeout(this.holdTimer); this.hold = null; } }
      if (this.drag) {
        const [x, y] = this.toWorld(p.x, p.y);
        this.drag.x = x; this.drag.y = y; this.drag.vx = this.drag.vy = 0;
        if (this.game) this.spielZug(); else this.alpha = Math.max(this.alpha, 0.3);
      } else if (moved) {
        this.view.x = start.vx + p.x - start.x;
        this.view.y = start.vy + p.y - start.y;
      }
    });
    const up = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) pinch = null;
      if (this.hold) { clearTimeout(this.holdTimer); this.hold = null; }
      if (start && !moved && !this.game) this.select(start.node);
      this.drag = null;
      start = null;
    };
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.view.k = Math.min(3.5, Math.max(0.4, this.view.k * Math.exp(-e.deltaY * 0.0015)));
    }, { passive: false });
  }

  /** Alles wieder in die Mitte holen. */
  recenter() { if (this.game) { this.spielEnde(); return; } this.view = { x: 0, y: 0, k: 1 }; this.alpha = Math.max(this.alpha, 0.3); }
}
