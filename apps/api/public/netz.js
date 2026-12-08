// Das Netz des Lebens: kräftebasiertes Layout auf Canvas, ruhig animiert, mit Finger verschieb- und zoombar.
import { haptic, calm } from "/flow.js";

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
  constructor(canvas, { onSelect } = {}) {
    this.c = canvas;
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

  destroy() { cancelAnimationFrame(this.raf); this.ro.disconnect(); }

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
    if (this.alpha < 0.002) return;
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

  // ---------- Zeichnen ----------
  color(n) {
    const P = this.pal;
    if (n.type === "aufgabe") return n.urgency === "rot" ? P.rot : n.urgency === "gelb" ? P.gelb : P.gruen;
    if (n.type === "bereich" || n.type === "ich") return P.accent;
    return P[n.type] ?? P.quiet;
  }

  loop(now) {
    // Sparsam: wenn das Netz zur Ruhe gekommen ist und niemand tippt, reichen 24 Bilder pro Sekunde; unsichtbar gar keins
    const ruhig = this.alpha < 0.01 && this.pointers.size === 0;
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
      const drift = still ? 0 : 1.6;
      return [n.x + Math.sin(t * 0.6 + n.phase) * drift, n.y + Math.cos(t * 0.5 + n.phase) * drift];
    };
    const grow = (n) => {
      if (still) return 1;
      const x = Math.min(1, Math.max(0, (now - n.born) / 650));
      return 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2); // easeOutBack
    };

    // Verbindungen: weiche Bögen
    ctx.lineCap = "round";
    for (const l of this.links) {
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
      const g = grow(n);
      if (g <= 0.01) continue;
      const [x, y] = pos(n);
      const s = STYLE[n.type] ?? { r: 4 };
      const breathe = still ? 1 : 1 + Math.sin(t * 1.4 + n.phase) * (n.type === "ich" ? 0.04 : 0.025);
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
      if (s.ring) {
        ctx.globalAlpha = (dim ? 0.1 : 0.35) * (0.6 + 0.4 * Math.sin(t * 1.2));
        ctx.strokeStyle = col; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, r + 6 + Math.sin(t * 1.2) * 2, 0, 6.283); ctx.stroke();
      }
      // Beschriftung
      const showLabel = n.type === "ich" || n.type === "bereich" || this.sel === n || (near && near.has(n.id)) || v.k > 1.6;
      if (showLabel && g > 0.6) {
        ctx.globalAlpha = dim ? 0.2 : (n.type === "ich" || n.type === "bereich" ? 0.95 : 0.8);
        ctx.fillStyle = P.ink;
        ctx.font = `${n.type === "ich" ? 600 : n.type === "bereich" ? 600 : 500} ${(n.type === "ich" ? 13 : n.type === "bereich" ? 12 : 10.5) / Math.max(1, v.k * 0.8)}px -apple-system, system-ui, sans-serif`;
        ctx.textAlign = "center";
        const label = n.label.length > 26 ? n.label.slice(0, 25) + "…" : n.label;
        ctx.fillText(label, x, y + r + 13 / Math.max(1, v.k * 0.8));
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
    for (const n of this.nodes.values()) {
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
      if (n && n.id !== "me") this.drag = n;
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
      if (Math.hypot(p.x - start.x, p.y - start.y) > 4) moved = true;
      if (this.drag) {
        const [x, y] = this.toWorld(p.x, p.y);
        this.drag.x = x; this.drag.y = y; this.drag.vx = this.drag.vy = 0;
        this.alpha = Math.max(this.alpha, 0.3);
      } else if (moved) {
        this.view.x = start.vx + p.x - start.x;
        this.view.y = start.vy + p.y - start.y;
      }
    });
    const up = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) pinch = null;
      if (start && !moved) this.select(start.node);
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
  recenter() { this.view = { x: 0, y: 0, k: 1 }; this.alpha = Math.max(this.alpha, 0.3); }
}
