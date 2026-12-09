// Pearl handelt: fertig vorbereitet, du siehst genau, was rausgeht, ein Tipp gibt frei.
// Bekommt die Helfer aus app.js als ctx: { $app, api, esc, scrib, reward, haptic, chime, datum, me }.

const WEG = {
  mail: ["Per Mail", "von deiner Adresse"],
  brief: ["Per Post", "Pearl druckt und verschickt"],
  selbst: ["Selbst", "PDF oder Text, du schickst"],
};
const ART = { kuendigung: ["Kündigung", "kündigen", "var(--p-rose)"], widerspruch: ["Widerspruch", "widersprechen", "var(--p-lav)"], antrag: ["Antrag", "beantragen", "var(--p-mint)"], antwort: ["Antwort", "antworten", "var(--p-blue)"] };

/** Pearl bereitet vor und zeigt gleich die Freigabe. body: { vertragId | dokumentId | fundId, art?, wunsch?, betreff?, text? } */
export async function pearlErledigt(ctx, body, back, btn) {
  if (btn) { btn.disabled = true; btn.dataset.t = btn.textContent; btn.textContent = "Pearl bereitet vor …"; }
  let h;
  try { h = await ctx.api("/api/handeln", { method: "POST", body }); }
  catch (err) { if (btn) { btn.disabled = false; btn.textContent = btn.dataset.t; } return alert(err.message); }
  ctx.chime?.("fertig");
  return handelnAnsicht(ctx, h.id, back, h);
}

/** Die Freigabe-Ansicht: Warum, Weg, Empfänger, Text, ein Knopf. */
export async function handelnAnsicht(ctx, id, back, vorgeladen = null) {
  const { $app, api, esc, scrib, datum } = ctx;
  const h = vorgeladen ?? await api(`/api/handeln/${id}`);
  const a = h.aktion;
  const [artName, verb, stift] = ART[a.art] ?? ART.antwort;
  const raus = h.status === "ausgefuehrt";
  let kanal = a.kanal;
  const fehler = h.status === "fehlgeschlagen" && h.versand?.fehler;

  const wegKnopf = (k) => {
    const gesperrt = k === "mail" && !h.bereit.mail.bereit && !h.bereit.mail.konto ? " · Postfach fehlt" : k === "brief" && !h.bereit.brief.bereit ? " · bald" : "";
    return `<label class="chip weg ${k === kanal ? "on" : ""}${gesperrt ? " aus" : ""}"><input type="radio" name="weg" value="${k}" ${k === kanal ? "checked" : ""} ${k === "brief" && !h.bereit.brief.bereit ? "disabled" : ""} hidden>
      <span><b>${esc(WEG[k][0])}</b><span class="muted small"> ${esc(WEG[k][1])}${esc(gesperrt)}</span></span></label>`;
  };

  $app.innerHTML = `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button><span class="needs">${raus ? "Erledigt" : "Braucht dein Ja"}</span></div>
    <h1>${esc(a.empfaenger)} ${scrib(verb, stift)}</h1>
    <p class="lead small-lead">${raus ? `Ist raus${h.sentAt ? ` am ${esc(new Date(h.sentAt).toLocaleDateString("de-DE", { day: "numeric", month: "long" }))}` : ""}. Ich achte auf die Antwort.` : "Ich habe alles vorbereitet. Lies drüber, ändere, was du willst. Raus geht es erst mit deinem Ja."}</p>
    ${fehler ? `<section class="card hint warn"><div class="label">Hat nicht geklappt</div><p>${esc(fehler)}</p></section>` : ""}
    ${a.warum?.length ? `<section class="card"><div class="label">Warum</div>${a.warum.map((w) => `<p class="bullet">${esc(w)}</p>`).join("")}${a.quelle ? `<p class="muted small">Quelle: ${esc(a.quelle)}</p>` : ""}</section>` : ""}
    ${raus ? "" : `<section class="card"><div class="label">Wie es rausgeht</div><div class="chips wege">${a.kanaele.map(wegKnopf).join("")}</div>
      <p class="muted small hform">${esc(a.form)}</p><div id="wegfelder"></div></section>`}
    <section class="card"><div class="label">${esc(artName)}</div>
      <input id="hbetreff" value="${esc(a.betreff)}" aria-label="Betreff" ${raus ? "readonly" : ""}>
      <textarea id="htext" class="letter" rows="14" ${raus ? "readonly" : ""}>${esc(a.text)}</textarea>
      ${a.ki ? `<p class="muted small">Von Pearl geschrieben. Prüf bitte Namen, Daten und Beträge.</p>` : ""}</section>
    ${a.hinweis ? `<section class="card hint"><div class="label">Bevor es rausgeht</div><p>${esc(a.hinweis)}</p></section>` : ""}
    ${raus ? "" : `<div class="decide sticky"><button class="primary" id="hja"></button><button class="quiet" id="hnein">Nicht jetzt</button></div>
      <p class="muted small vnote">Nichts geht ohne dein Ja raus. Was rausgeht, steht mit Uhrzeit in deinem Protokoll.</p>`}
    <div class="err" id="herr"></div>`;
  document.getElementById("back").onclick = back;
  if (raus) return;

  const felder = () => {
    const box = document.getElementById("wegfelder");
    const m = h.bereit.mail;
    if (kanal === "mail") {
      box.innerHTML = `<label class="small">An<input id="han" type="email" maxlength="200" value="${esc(a.an ?? "")}" placeholder="kuendigung@anbieter.de"></label>
        ${!m.konto ? `<p class="muted small">Verbinde unter „Mehr“ dein Postfach, dann schickt Pearl von deiner eigenen Adresse. Eine Kopie landet bei dir.</p>`
        : !m.erlaubt ? `<label class="row small erlaubnis"><input type="checkbox" id="herlaubt"> Pearl darf nach meinem Ja von ${esc(m.konto.email)} senden. Eine Kopie geht an mich.</label>`
        : `<p class="muted small">Geht von ${esc(m.konto.email)} raus, eine Kopie landet bei dir.</p>`}`;
    } else if (kanal === "brief") {
      box.innerHTML = `<label class="small">An<textarea id="hanschrift" rows="3" placeholder="Name, Straße Nr., PLZ Ort">${esc(a.anschrift ?? a.empfaenger)}</textarea></label>
        <label class="small">Deine Adresse<textarea id="hadresse" rows="2" placeholder="Straße Nr., PLZ Ort">${esc(ctx.me?.preferences?.adresse ?? "")}</textarea></label>
        <label class="row small erlaubnis"><input type="checkbox" id="heinschreiben" ${a.einschreiben ? "checked" : ""}> Als Einschreiben, mit Nachweis${a.frist ? ` (Frist ${esc(datum(a.frist))})` : ""}</label>`;
    } else {
      box.innerHTML = `<label class="small">An<textarea id="hanschrift" rows="3" placeholder="Name, Straße Nr., PLZ Ort">${esc(a.anschrift ?? a.empfaenger)}</textarea></label>
        <label class="small">Deine Adresse<textarea id="hadresse" rows="2" placeholder="Straße Nr., PLZ Ort">${esc(ctx.me?.preferences?.adresse ?? "")}</textarea></label>
        <div class="row small"><button class="srcchip primarychip" id="hpdf">PDF holen</button><button class="srcchip" id="hcopy">Text kopieren</button>${a.an ? `<a class="srcchip" id="hmail" href="#">Als Mail öffnen</a>` : ""}</div>`;
      document.getElementById("hpdf").onclick = pdf;
      document.getElementById("hcopy").onclick = async (e) => { try { await navigator.clipboard.writeText(text()); ctx.haptic?.(); e.target.textContent = "Kopiert"; } catch { document.getElementById("htext").select(); } };
      const ml = document.getElementById("hmail");
      if (ml) ml.onclick = () => { ml.href = `mailto:${encodeURIComponent(a.an)}?subject=${encodeURIComponent(betreff())}&body=${encodeURIComponent(text())}`; };
    }
    const ja = document.getElementById("hja");
    ja.textContent = kanal === "mail" ? "Ja, per Mail senden" : kanal === "brief" ? "Ja, per Post senden" : "Ich habe es abgeschickt";
  };
  const text = () => document.getElementById("htext").value;
  const betreff = () => document.getElementById("hbetreff").value;
  const val = (id) => document.getElementById(id)?.value.trim();

  async function pdf(e) {
    const b = e.target; b.disabled = true; b.textContent = "Erstelle …";
    try {
      const res = await fetch(`/api/handeln/${id}/pdf`, { method: "POST", headers: { "content-type": "application/json", "x-lotse": "1" },
        body: JSON.stringify({ betreff: betreff(), text: text(), anschrift: val("hanschrift"), adresse: val("hadresse") }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Das PDF ging gerade nicht.");
      const url = URL.createObjectURL(await res.blob());
      const l = document.createElement("a"); l.href = url; l.download = `${ART[a.art]?.[0] ?? "Brief"}-${a.empfaenger}`.replace(/[^\wäöüÄÖÜß-]+/g, "-") + ".pdf"; document.body.append(l); l.click(); l.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      if (ctx.me?.preferences && val("hadresse") !== undefined) ctx.me.preferences.adresse = val("hadresse");
      ctx.haptic?.(); b.textContent = "PDF erstellt";
    } catch (err) { alert(err.message); b.textContent = "PDF holen"; }
    b.disabled = false;
  }

  $app.querySelectorAll('input[name="weg"]').forEach((r) => r.onchange = () => {
    kanal = r.value; ctx.haptic?.();
    $app.querySelectorAll("label.weg").forEach((l) => l.classList.toggle("on", l.querySelector("input").value === kanal));
    felder();
  });
  felder();

  document.getElementById("hnein").onclick = back;
  document.getElementById("hja").onclick = async (e) => {
    const btn = e.target; const err = document.getElementById("herr"); err.textContent = "";
    btn.disabled = true; const t = btn.textContent; btn.textContent = kanal === "selbst" ? "Trage ein …" : "Sende …";
    try {
      const erlaubt = document.getElementById("herlaubt");
      if (erlaubt) {
        if (!erlaubt.checked) throw new Error("Hak bitte an, dass Pearl von deiner Adresse senden darf.");
        await api(`/api/mail-accounts/${h.bereit.mail.konto.id}/senden`, { method: "POST", body: { erlaubt: true } });
      }
      const body = { kanal, betreff: betreff(), text: text() };
      if (kanal === "mail") body.an = val("han");
      if (kanal !== "mail") { body.anschrift = val("hanschrift"); body.adresse = val("hadresse"); }
      if (kanal === "brief") body.einschreiben = document.getElementById("heinschreiben")?.checked === true;
      const r = await api(`/api/handeln/${id}/freigeben`, { method: "POST", body });
      if (ctx.me?.preferences && body.adresse) ctx.me.preferences.adresse = body.adresse;
      const wohin = r.kanal === "mail" ? `Per Mail an ${r.an}.` : r.kanal === "brief" ? "Der Brief ist unterwegs." : "Eingetragen.";
      ctx.reward(a.art === "kuendigung" ? "Gekündigt." : "Ist raus.", `${wohin} Ich achte auf die Antwort und sag dir Bescheid.`, { after: back });
    } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = t; }
  };
}
