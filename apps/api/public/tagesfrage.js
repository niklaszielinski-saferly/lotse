// „Gibt's was Neues?“: einmal am Tag eine ruhige Frage, auf etwa fünf Minuten angelegt. Freiwillig und ohne Druck:
// keine Serien, keine Zähler, „Heute nicht“ hat keine Folgen. Mit KI wird die Antwort ein Gespräch mit Pearl,
// ohne KI steht sie nur im Tagebuch. Alles bleibt nachlesbar und löschbar.
// Bekommt die Helfer der App über ctx: { $app, api, esc, haptic, chime, go, top, pearlKarte, erzaehlen }.

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I_FEDER = svg('<path d="M5 19c3-1 5.5-2.5 8-5l5.5-5.5a2.1 2.1 0 0 0-3-3L10 11c-2.5 2.5-4 5-5 8z"/><path d="M5 19l4-4"/>');
const I_WEITER = svg('<path d="M9 6l6 6-6 6"/>');

/** Kleine Anstöße zum Schreiben. Antippen setzt den Satzanfang ein, mehr nicht. */
const IMPULSE = [
  ["Was war heute", "Heute "],
  ["Was kommt", "Demnächst "],
  ["Was dich beschäftigt", "Mich beschäftigt gerade "],
  ["Was gut lief", "Gut lief "],
];
/** Nur wenn eine Richtung aufgeschrieben ist (richtung.js). */
const RICHTUNG_IMPULS = ["Was dich weiterbringt", "Ein Schritt in meine Richtung: "];

/** Karte auf der Übersicht, nur im gewählten Zeitfenster und nur, solange heute noch nichts erzählt ist. */
export async function tagesfrageKarte(ctx, host) {
  if (!host) return;
  let s;
  try { s = await ctx.api("/api/tagesfrage"); } catch { return; }
  if (!document.body.contains(host)) return;
  if (!s.dran) { host.innerHTML = ""; return; }
  const { esc } = ctx;
  host.innerHTML = `<section class="card tf-karte" aria-label="${esc(s.titel)}">
      <button class="tf-oeffnen" data-tf-schreiben><span class="tf-zeichen" aria-hidden="true">${I_FEDER}</span>
        <span class="grow"><b>${esc(s.titel)}</b><span class="muted small">${esc(s.text)}</span></span>${I_WEITER}</button>
      <div class="tf-leise"><button class="quiet" data-tf-nicht>Heute nicht</button></div></section>`;
  host.querySelector("[data-tf-schreiben]").onclick = () => { ctx.haptic(); ctx.go("tagebuch/schreiben"); };
  host.querySelector("[data-tf-nicht]").onclick = async () => {
    ctx.haptic();
    host.querySelector(".tf-karte").classList.add("weg");
    try { await ctx.api("/api/tagesfrage/ueberspringen", { method: "POST" }); } catch { /* egal, morgen ist ein neuer Tag */ }
    setTimeout(() => { host.innerHTML = ""; }, 260);
  };
}

/** Schreiben: ein ruhiges Blatt mit ein paar Anstößen. */
export async function tagebuchSchreiben(ctx) {
  const { $app, api, esc, haptic, top } = ctx;
  const s = await api("/api/tagesfrage");
  let entwurf = "";
  try { entwurf = sessionStorage.getItem("pearl-tagebuch-entwurf") ?? ""; } catch {}
  $app.innerHTML = `${top("Tagebuch")}
    <section class="tf-blatt">
      <h1>${esc(s.titel)}</h1>
      <p class="lead">${esc(s.text)} Schreib einfach los, ich ordne es.</p>
      <div class="tf-impulse" role="group" aria-label="Anstöße">${(s.richtung ? [...IMPULSE, RICHTUNG_IMPULS] : IMPULSE).map(([l, a]) => `<button class="chip" data-impuls="${esc(a)}">${esc(l)}</button>`).join("")}</div>
      <label class="sr" for="tftext">Dein Eintrag</label>
      <textarea id="tftext" class="tf-text" rows="9" maxlength="4000" dir="auto" placeholder="Was war, was kommt, was dich beschäftigt …">${esc(entwurf)}</textarea>
      <p class="muted small tf-hinweis">${s.mitKi
        ? "Pearl liest mit, merkt sich, was für später zählt, und schlägt Termine oder Aufgaben vor, wenn etwas ansteht. Höchstens eine kurze Rückfrage. Privates bleibt privat."
        : s.ohneKi === "limit" ? "Für heute habe ich genug gesprochen. Ich schreibe es in dein Tagebuch, morgen bin ich wieder ganz da."
        : "Ich schreibe es in dein Tagebuch. Mit Pearl würde ich mir daraus auch merken, was zählt, und Termine oder Aufgaben vorschlagen."}</p>
      <div class="decide"><button class="primary" id="tfsenden" disabled>${s.mitKi ? "Pearl erzählen" : "Aufschreiben"}</button></div>
      <div class="tf-unten"><button class="quiet" data-tf-buch>Frühere Einträge</button>${s.dran ? `<button class="quiet" data-tf-nicht>Heute nicht</button>` : ""}</div>
    </section>`;
  const ta = document.getElementById("tftext"), knopf = document.getElementById("tfsenden");
  const merken = () => { knopf.disabled = !ta.value.trim(); try { sessionStorage.setItem("pearl-tagebuch-entwurf", ta.value); } catch {} };
  ta.oninput = merken; merken();
  setTimeout(() => ta.focus({ preventScroll: true }), 50);
  $app.querySelectorAll("[data-impuls]").forEach((b) => b.onclick = () => {
    haptic();
    const vorher = ta.value.replace(/\s+$/, "");
    ta.value = `${vorher}${vorher ? "\n" : ""}${b.dataset.impuls}`;
    ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); merken();
  });
  $app.querySelector("[data-tf-buch]").onclick = () => { haptic(); ctx.go("tagebuch"); };
  $app.querySelector("[data-tf-nicht]")?.addEventListener("click", async () => {
    haptic(); try { await api("/api/tagesfrage/ueberspringen", { method: "POST" }); } catch {}
    ctx.go("jetzt");
  });
  knopf.onclick = async () => {
    const text = ta.value.trim();
    if (!text) return;
    haptic(); knopf.disabled = true;
    try { sessionStorage.removeItem("pearl-tagebuch-entwurf"); } catch {}
    if (s.mitKi) return ctx.erzaehlen(text);
    try { await api("/api/tagesfrage", { method: "POST", body: { text } }); }
    catch (err) { knopf.disabled = false; return alert(err.message); }
    ctx.chime?.("erledigt");
    $app.querySelector(".tf-blatt").innerHTML = `<h1>Steht in deinem Tagebuch.</h1>
      <p class="lead">Danke. Du kannst es jederzeit nachlesen.</p>
      ${s.ohneKi === "limit" ? "" : ctx.pearlKarte ? ctx.pearlKarte("Mit Pearl würde ich mitdenken", "Ich würde mir daraus merken, was für später zählt, und vorschlagen, was ansteht.") : `<p class="muted small tf-hinweis">Mit Pearl würde ich mir daraus merken, was für später zählt, und vorschlagen, was ansteht.</p>`}
      <div class="decide"><button class="primary" data-go="jetzt">Zum Gespräch</button><button data-go="tagebuch">Tagebuch</button></div>`;
    $app.querySelectorAll(".tf-blatt [data-go]").forEach((b) => b.onclick = () => { haptic(); ctx.go(b.dataset.go); });
  };
}

const fmtTag = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
const monat = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("de-DE", { month: "long", year: "numeric" });

/** Tagebuch: Einstellungen oben, darunter die Einträge nach Monaten. */
export async function tagebuchSeite(ctx) {
  const { $app, api, esc, haptic, top } = ctx;
  const [s, tb] = await Promise.all([api("/api/tagesfrage"), api("/api/tagebuch")]);
  const e = s.einstellung;
  const eintraege = tb.eintraege;
  let letzterMonat = "";
  const liste = eintraege.map((x) => {
    const m = monat(x.tag);
    const kopf = m !== letzterMonat ? `<h2 class="plain tf-monat">${esc(m)}</h2>` : "";
    letzterMonat = m;
    return `${kopf}<article class="card tf-eintrag" data-id="${esc(x.id)}">
      <div class="tf-datum">${esc(fmtTag(x.tag))}</div>
      <p class="tf-inhalt">${esc(x.text)}</p>
      ${x.gemerkt.length ? `<div class="tf-gemerkt"><span class="muted small">Pearl hat sich gemerkt</span><ul>${x.gemerkt.map((g) => `<li>${esc(g.text)}${g.privat ? ` <span class="muted small">privat</span>` : ""}</li>`).join("")}</ul></div>` : ""}
      <div class="tf-aktion"><button class="quiet small" data-loeschen>Löschen</button></div></article>`;
  }).join("");
  const zeile = (titel, text, steuer) => `<div class="item tf-einst"><div class="grow"><div>${titel}</div>${text ? `<div class="muted small">${text}</div>` : ""}</div>${steuer}</div>`;
  $app.innerHTML = `${top("Tagebuch")}
    <div class="tf-kopf"><h1>Gibt's was Neues?</h1><p class="lead">Fünf Minuten für dich, wann es passt. Was du erzählst, hilft Pearl, auf dem Stand zu bleiben, und steht hier zum Nachlesen.</p>
      <div class="decide"><button class="primary" data-go="tagebuch/schreiben">${s.beantwortet ? "Noch etwas erzählen" : "Jetzt schreiben"}</button></div></div>
    <div class="card list tf-einstellungen">
      ${zeile("Tägliche Frage", e.an ? "Pearl fragt dich abends im Gespräch" : "Aus. Schreiben kannst du trotzdem jederzeit.", `<input type="checkbox" role="switch" class="pkschalter" data-einst="an" aria-label="Tägliche Frage" ${e.an ? "checked" : ""}>`)}
      ${e.an ? zeile("Wann", "", `<div class="seg" role="tablist">${Object.entries(s.zeiten).map(([k, l]) => `<button role="tab" aria-selected="${k === e.zeit}" class="${k === e.zeit ? "on" : ""}" data-zeit="${esc(k)}">${esc(l)}</button>`).join("")}</div>`) : ""}
      ${e.an ? zeile("Wie oft", "", `<select class="tf-wahl" data-einst="rhythmus" aria-label="Wie oft">${Object.entries(s.rhythmen).map(([k, l]) => `<option value="${esc(k)}" ${k === e.rhythmus ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`) : ""}
      ${e.an ? zeile("Kurz erinnern", e.zeit === "morgens" ? "Eine Mitteilung um 8 Uhr, nur wenn du noch nichts erzählt hast" : "Eine Mitteilung um 20 Uhr, nur wenn du noch nichts erzählt hast", `<input type="checkbox" role="switch" class="pkschalter" data-einst="mitteilung" aria-label="Kurz erinnern" ${e.mitteilung ? "checked" : ""}>`) : ""}
    </div>
    ${eintraege.length ? liste : `<div class="card tf-leer"><p class="muted">Noch keine Einträge. Was du hier erzählst, erscheint hier, nach Tagen geordnet.</p></div>`}`;
  const speichern = async (aenderung) => {
    try { await api("/api/tagesfrage/einstellung", { method: "PUT", body: aenderung }); } catch (err) { alert(err.message); }
    tagebuchSeite(ctx);
  };
  $app.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => { haptic(); ctx.go(b.dataset.go); });
  $app.querySelectorAll("input[data-einst]").forEach((i) => i.onchange = () => { haptic(); speichern({ [i.dataset.einst]: i.checked }); });
  $app.querySelector("select[data-einst]")?.addEventListener("change", (ev) => speichern({ rhythmus: ev.target.value }));
  $app.querySelectorAll("[data-zeit]").forEach((b) => b.onclick = () => { haptic(); speichern({ zeit: b.dataset.zeit }); });
  // Löschen in zwei Schritten, ohne Browser-Dialog
  $app.querySelectorAll("[data-loeschen]").forEach((b) => b.onclick = async () => {
    haptic();
    if (!b.classList.contains("sicher")) { b.classList.add("sicher"); b.textContent = "Wirklich löschen"; return; }
    const karte = b.closest(".tf-eintrag");
    try { await api(`/api/tagebuch/${karte.dataset.id}`, { method: "DELETE" }); } catch (err) { return alert(err.message); }
    karte.classList.add("weg"); setTimeout(() => tagebuchSeite(ctx), 260);
  });
}
