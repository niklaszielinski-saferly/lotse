// Richtung: in eigenen Worten, wohin du dich entwickeln willst. Pearl weiß dann, wo die Reise hingeht, und richtet
// sich leise danach. Kein Zieltracker: keine Zahlen, keine Serien, kein Bewerten. Jederzeit änderbar.
// Bekommt die Helfer der App über ctx: { $app, api, esc, haptic, chime, go, top, pearlKarte, frag }.

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
// Ein ruhiger Kompass: Kreis, eine Nadel
const I_RICHTUNG = svg('<circle cx="12" cy="12" r="8.5"/><path d="M14.8 9.2l-1.9 3.7-3.7 1.9 1.9-3.7z"/>');
const I_WEITER = svg('<path d="M9 6l6 6-6 6"/>');
const FRAGE_AN_PEARL = "Ich habe aufgeschrieben, wohin ich will. Was wäre ein kleiner nächster Schritt dahin, der gut in meinen Alltag passt?";
const fmtSeit = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
const mischen = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
const heuteIso = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

/** Für die Einstellungen: eine Zeile unter „Pearl“. */
export function richtungZeile(esc, r) {
  return `<button class="card neu-zeile ri-zeile" data-go="richtung"><span class="grow"><b>Deine Richtung</b><span class="muted">${r ? esc(r.text) : "Wohin soll es gehen? Ein Satz reicht."}</span></span><svg class="weiter" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
}

/**
 * Übersicht: eine leise Karte, solange es noch keine Richtung gibt. „Später“ stellt sie 30 Tage weg.
 * Gibt es eine Richtung, bleibt die Übersicht ruhig: keine Karte, kein Erinnern.
 */
export async function richtungKarte(ctx, host) {
  if (!host) return;
  let s;
  try { s = await ctx.api("/api/richtung"); } catch { return; }
  if (!document.body.contains(host)) return;
  const spaeterTage = s.spaeter ? Math.round((Date.parse(heuteIso()) - Date.parse(s.spaeter)) / 86_400_000) : Infinity;
  if (s.richtung || spaeterTage < 30) { host.innerHTML = ""; return; }
  host.innerHTML = `<section class="card tf-karte ri-karte" aria-label="Deine Richtung">
      <button class="tf-oeffnen" data-ri-auf><span class="tf-zeichen" aria-hidden="true">${I_RICHTUNG}</span>
        <span class="grow"><b>Wohin soll es gehen?</b><span class="muted small">Ein Satz in deinen Worten. Dann weiß ich, wo die Reise hingeht.</span></span>${I_WEITER}</button>
      <div class="tf-leise"><button class="quiet" data-ri-spaeter>Später</button></div></section>`;
  host.querySelector("[data-ri-auf]").onclick = () => { ctx.haptic(); ctx.go("richtung"); };
  host.querySelector("[data-ri-spaeter]").onclick = async () => {
    ctx.haptic();
    host.querySelector(".ri-karte").classList.add("weg");
    try { await ctx.api("/api/richtung/spaeter", { method: "POST" }); } catch { /* dann eben beim nächsten Mal */ }
    setTimeout(() => { host.innerHTML = ""; }, 260);
  };
}

/** Die Seite: ansehen, aufschreiben, ändern. */
export async function richtungSeite(ctx, { bearbeiten = false } = {}) {
  const { $app, api, esc, haptic, top } = ctx;
  const s = await api("/api/richtung");
  const r = s.richtung;
  if (!r || bearbeiten) return schreiben(ctx, s);

  $app.innerHTML = `${top("Richtung")}
    <section class="ri-blatt">
      <span class="label">Deine Richtung</span>
      <blockquote class="ri-satz" dir="auto">${esc(r.text)}</blockquote>
      ${r.merkmal ? `<p class="ri-merkmal"><span class="muted small">Woran du es merken würdest</span>${esc(r.merkmal)}</p>` : ""}
      <p class="muted small ri-seit">Seit ${esc(fmtSeit(r.seit))}</p>
      ${s.seit.length ? `<div class="card ri-bewegt"><span class="muted small">Seitdem</span><p>${esc(s.seit[0])}</p></div>` : ""}
      <div class="card ri-wie"><h3>So nutze ich sie</h3>
        ${s.mitKi
          ? `<p class="muted">Wenn ich etwas vorschlage oder sortiere, richte ich mich leise danach: im Gespräch, beim Großen Aufräumen und bei deiner Tagesfrage. Ich erwähne sie nur, wenn es wirklich passt, und mache dir keinen Druck.</p>`
          : `<p class="muted">Sie ist gespeichert und bleibt hier für dich sichtbar.</p>${ctx.pearlKarte ? ctx.pearlKarte("Mit Pearl würde ich mich danach richten", "Im Gespräch, beim Großen Aufräumen und bei deiner Tagesfrage, leise und ohne Druck.") : ""}`}
      </div>
      <div class="decide">${s.mitKi ? `<button class="primary" data-ri-schritt>Nächsten Schritt besprechen</button>` : ""}<button class="${s.mitKi ? "" : "primary"}" data-ri-aendern>Ändern</button></div>
      ${s.frueher.length ? `<details class="ri-frueher"><summary class="muted">Wie sie sich verändert hat</summary>${s.frueher.map((f) => `<div class="ri-alt"><div class="muted small">${esc(fmtSeit(f.seit))} bis ${esc(fmtSeit(f.bis))}</div><p dir="auto">${esc(f.text)}</p></div>`).join("")}</details>` : ""}
      <p class="muted small ri-privat">Nur du und Pearl sehen das. Es steht nicht auf deiner Pearl-Karte und wird mit niemandem geteilt.</p>
      <div class="tf-unten"><span></span><button class="quiet" data-ri-loeschen>Richtung löschen</button></div>
    </section>`;
  $app.querySelector("[data-ri-aendern]").onclick = () => { haptic(); schreiben(ctx, s); };
  $app.querySelector("[data-ri-schritt]")?.addEventListener("click", () => { haptic(); ctx.frag(FRAGE_AN_PEARL); });
  const lo = $app.querySelector("[data-ri-loeschen]");
  lo.onclick = async () => {
    haptic();
    // Zweimal tippen statt Dialog: ruhig und ohne Fenster, das die App blockiert
    if (!lo.classList.contains("sicher")) { lo.classList.add("sicher"); lo.textContent = "Wirklich löschen, auch den Verlauf?"; return; }
    try { await api("/api/richtung", { method: "DELETE" }); } catch (err) { return alert(err.message); }
    richtungSeite(ctx);
  };
}

function schreiben(ctx, s) {
  const { $app, api, esc, haptic, top } = ctx;
  const r = s.richtung;
  const beispiele = mischen(s.beispiele ?? []).slice(0, 3);
  $app.innerHTML = `${top("Richtung")}
    <section class="tf-blatt ri-schreiben">
      <h1>Wohin soll es gehen?</h1>
      <p class="lead">In deinen eigenen Worten, ein oder zwei Sätze. Groß oder klein, beruflich oder privat. Ich richte mich leise danach, ohne Zahlen und ohne Druck.</p>
      ${!r && beispiele.length ? `<div class="tf-impulse" role="group" aria-label="Beispiele">${beispiele.map((b) => `<button class="chip" data-bsp="${esc(b)}">${esc(b)}</button>`).join("")}</div>` : ""}
      <label class="sr" for="ritext">Deine Richtung</label>
      <textarea id="ritext" class="tf-text ri-text" rows="4" maxlength="600" dir="auto" placeholder="Wohin du willst">${esc(r?.text ?? "")}</textarea>
      <label class="ri-label" for="rimerk">Woran würdest du merken, dass es in diese Richtung geht? <span class="muted">Freiwillig</span></label>
      <textarea id="rimerk" class="tf-text ri-merk" rows="2" maxlength="300" dir="auto" placeholder="z. B. abends nicht mehr an Offenes denken">${esc(r?.merkmal ?? "")}</textarea>
      <p class="muted small tf-hinweis">Nur du und Pearl sehen das. Du kannst es jederzeit ändern, die frühere Fassung bleibt als Verlauf.</p>
      <div class="decide"><button class="primary" id="risenden" disabled>Festhalten</button>${r ? `<button data-ri-zurueck>Abbrechen</button>` : ""}</div>
      <div class="err" id="rierr"></div>
    </section>`;
  const ta = document.getElementById("ritext"), mk = document.getElementById("rimerk"), knopf = document.getElementById("risenden");
  const pruefen = () => { knopf.disabled = !ta.value.trim() || (r && ta.value.trim() === r.text && mk.value.trim() === (r.merkmal ?? "")); };
  ta.oninput = pruefen; mk.oninput = pruefen; pruefen();
  setTimeout(() => ta.focus({ preventScroll: true }), 50);
  $app.querySelectorAll("[data-bsp]").forEach((b) => b.onclick = () => { haptic(); ta.value = b.dataset.bsp; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); pruefen(); });
  $app.querySelector("[data-ri-zurueck]")?.addEventListener("click", () => { haptic(); richtungSeite(ctx); });
  knopf.onclick = async () => {
    haptic(); knopf.disabled = true;
    try { await api("/api/richtung", { method: "PUT", body: { text: ta.value, merkmal: mk.value } }); }
    catch (err) { knopf.disabled = false; document.getElementById("rierr").textContent = err.message; return; }
    ctx.chime?.("erledigt");
    richtungSeite(ctx);
  };
}
