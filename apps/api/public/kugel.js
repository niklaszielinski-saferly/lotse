// Die Pearl als Kugel: darin eine bunte Wolke aus dir und allen, mit denen du verbunden bist.
// Kein Du in der Mitte: alles mischt sich. Von anderen fließen nur die Farben ihrer Bereiche ein, nie Inhalte.
// Bewegt sich kaum spürbar, bei Ruhe (reduzierte Bewegung, reizarmer Look) gar nicht.
import { calm } from "/flow.js";

const farbe = (h, a, dunkel, kraft) => `oklch(${dunkel ? 0.78 : 0.56} ${(0.12 * kraft).toFixed(3)} ${h} / ${a})`;

/**
 * quellen: [{ hue, n, wer }] (wer: 0 = du, sonst Index der Verbindung). Gibt eine Funktion zum Aufräumen zurück.
 */
export function kugel(canvas, quellen, { dunkel = true, kraft = 0.85 } = {}) {
  const ctx = canvas.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1);
  const groesse = canvas.clientWidth || 300;
  canvas.width = groesse * dpr; canvas.height = groesse * dpr;
  const R = groesse / 2, C = R;
  let s = 11; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const gauss = () => { const u = Math.max(1e-6, rnd()), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
  const max = Math.max(1, ...quellen.map((q) => q.n));
  // Jede Quelle ist ein Schwarm an ihrem Platz in der Kugel: Winkel nach Farbton, deine näher an der Mitte, die der anderen weiter außen
  const schwaerme = quellen.map((q) => {
    const g = Math.sqrt(q.n / max), w = (q.hue - 90) * Math.PI / 180 + (q.wer ? q.wer * 0.7 : 0);
    const d = R * (q.wer ? 0.55 : 0.38) * (0.75 + rnd() * 0.4);
    const sig = R * (0.12 + g * 0.12), anzahl = Math.round(60 + g * 160);
    return { ...q, g, x: Math.cos(w) * d, y: Math.sin(w) * d, sig, pkt: Array.from({ length: anzahl }, () => ({ a: rnd() * 6.283, d: Math.abs(gauss()) * sig, w: (0.2 + rnd() * 0.4) * (rnd() < 0.5 ? -1 : 1), r: 0.4 + rnd() * 0.9, o: 0.25 + rnd() * 0.6 })) };
  });
  const staub = Array.from({ length: 320 }, () => ({ a: rnd() * 6.283, d: Math.sqrt(rnd()) * R * 0.94, q: Math.floor(rnd() * Math.max(1, quellen.length)), o: rnd() * 0.25, w: (rnd() - 0.5) * 0.08 }));
  let raf = 0; const t0 = performance.now(), still = calm();
  const bild = (now) => {
    const t = still ? 0 : (now - t0) / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, groesse, groesse);
    // Glas
    const gl = ctx.createRadialGradient(C - R * 0.35, C - R * 0.4, R * 0.05, C, C, R);
    gl.addColorStop(0, dunkel ? "rgba(255,255,255,.07)" : "rgba(255,255,255,.75)"); gl.addColorStop(1, dunkel ? "rgba(255,255,255,.015)" : "rgba(255,255,255,.25)");
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(C, C, R, 0, 6.283); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(C, C, R - 1.5, 0, 6.283); ctx.clip();
    if (dunkel) ctx.globalCompositeOperation = "lighter";
    for (const q of schwaerme) {
      const dx = still ? 0 : Math.sin(t * 0.13 + q.hue) * R * 0.03, dy = still ? 0 : Math.cos(t * 0.11 + q.hue) * R * 0.03;
      const ax = C + q.x + dx, ay = C + q.y + dy, rr = q.sig * 3.2;
      const au = ctx.createRadialGradient(ax, ay, 0, ax, ay, rr);
      au.addColorStop(0, farbe(q.hue, (dunkel ? 0.13 : 0.16) * (0.45 + 0.55 * q.g), dunkel, kraft)); au.addColorStop(1, farbe(q.hue, 0, dunkel, kraft));
      ctx.globalAlpha = 1; ctx.fillStyle = au; ctx.beginPath(); ctx.arc(ax, ay, rr, 0, 6.283); ctx.fill();
      ctx.fillStyle = farbe(q.hue, 1, dunkel, kraft);
      for (const p of q.pkt) {
        const a = p.a + t * p.w * 0.3;
        ctx.globalAlpha = p.o * (1 - Math.min(0.7, p.d / (q.sig * 3.2))) * 0.5;
        ctx.beginPath(); ctx.arc(ax + Math.cos(a) * p.d, ay + Math.sin(a) * p.d, p.r, 0, 6.283); ctx.fill();
      }
    }
    // Feiner Staub, der langsam um die Mitte kreist: hier treffen sich alle
    for (const p of staub) {
      const q = schwaerme[p.q]; if (!q) break;
      const a = p.a + t * p.w;
      ctx.globalAlpha = p.o; ctx.fillStyle = farbe(q.hue, 1, dunkel, kraft);
      ctx.beginPath(); ctx.arc(C + Math.cos(a) * p.d, C + Math.sin(a) * p.d, 0.6, 0, 6.283); ctx.fill();
    }
    ctx.restore(); ctx.globalCompositeOperation = "source-over";
    // Lichtkante
    ctx.globalAlpha = dunkel ? 0.45 : 0.7; ctx.strokeStyle = dunkel ? "rgba(255,255,255,.4)" : "rgba(255,255,255,1)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(C, C, R - 0.5, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
    ctx.globalAlpha = dunkel ? 0.15 : 0.12; ctx.strokeStyle = dunkel ? "#fff" : "#000"; ctx.beginPath(); ctx.arc(C, C, R - 0.5, 0, 6.283); ctx.stroke();
    ctx.globalAlpha = 1;
    if (!still && document.body.contains(canvas)) raf = setTimeout(() => requestAnimationFrame(bild), 40);
  };
  requestAnimationFrame(bild);
  return () => clearTimeout(raf);
}
