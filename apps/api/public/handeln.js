// Aus der App heraus handeln: Zu jeder Aufgabe die passende Handlung neben „Erledigt“.
// Pearl schreibt vor, die Person sendet über ihre eigene Mail-App oder kopiert den Text. Geld bewegt nur die Person selbst.
// Ruhig gehalten: keine Wertung, gleiche Sprache für jedes Thema, keine Effekte.
// Bekommt die Helfer der App über ctx: { $app, api, esc, haptic, chime, reward, zurueck, erledigt, kuendigeVertrag, eur }.
// Mit Schalter am Konto sendet Pearl nach Freigabe auch selbst aus dem Postfach (senden.js).

import { sendenStand, freigabeBlatt, neuerSchluessel, I_SENDEN } from "/senden.js";

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I_KOPIE = svg('<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h9"/>');
const I_MAIL = svg('<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/>');
const I_WEITER = svg('<path d="M9 6l6 6-6 6"/>');
const I_DOK = svg('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>');
const I_KAL = svg('<rect x="4" y="5.5" width="16" height="14" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>');

const BERATUNG_LINK = "https://www.meine-schulden.de/hilfe-finden/schuldnerberatungsstellen/bundesland";

const NICHT_ZAHLEN = [
  ["raten", "In Raten zahlen", "Jeden Monat einen festen Betrag, bis alles bezahlt ist"],
  ["stundung", "Später zahlen", "Den ganzen Betrag zu einem späteren Datum"],
  ["zahlfrist", "Etwas mehr Zeit", "Ein paar Tage oder Wochen Aufschub"],
];

const isoTag = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const inTagen = (n, von = new Date()) => { const d = new Date(von); d.setDate(d.getDate() + n); return isoTag(d); };
const ersterNaechsterMonat = () => { const d = new Date(); return isoTag(new Date(d.getFullYear(), d.getMonth() + 1, 1)); };
// Ein Termin, wie man ihn sagt: „Dienstag, 15. Dezember, 10 Uhr“ (ohne Uhrzeit, wenn keine bekannt ist)
const terminWann = (iso) => { const d = new Date(iso); const tag = d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" }); const h = d.getHours(), m = d.getMinutes(); return h || m ? `${tag}, ${h}${m ? `:${String(m).padStart(2, "0")}` : ""} Uhr` : tag; };
const datumLang = (s) => new Date(`${s}T12:00:00`).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });

async function kopieren(text, btn, haptic) {
  try { await navigator.clipboard.writeText(text); haptic?.(); if (btn) { const t = btn.innerHTML; btn.classList.add("kopiert"); btn.textContent = "Kopiert"; setTimeout(() => { btn.innerHTML = t; btn.classList.remove("kopiert"); }, 1600); } return true; }
  catch { return false; }
}

/** Die Seite zu einer Aufgabe: was sich jetzt tun lässt. */
export async function handeln(ctx, id, start = null) {
  const { $app, api, esc, haptic } = ctx;
  const h = await api(`/api/obligations/${id}/handeln`);
  const a = h.aufgabe;
  const kopf = (zusatz = "") => `<div class="top"><button class="back" id="back" aria-label="Zurück">‹ Zurück</button><span class="needs">Handeln</span></div>
    <h1 class="hd-titel">${esc(a.title)}</h1>
    <p class="lead small-lead">${esc([h.von, a.kind === "termin" && a.dueAt ? terminWann(a.dueAt) : a.dueLabel, a.amountCents ? ctx.eur(a.amountCents) : null].filter(Boolean).join(" · "))}</p>
    ${a.handlung ? `<p class="hd-spur">${esc(a.handlung)}</p>` : ""}${zusatz}`;
  const quelle = h.dokument ? `<button class="srcchip" data-doc="${esc(h.dokument.id)}">${I_DOK}Original ansehen</button>` : "";
  const wireKopf = () => {
    document.getElementById("back").onclick = () => { haptic(); ctx.zurueck(); };
    $app.querySelectorAll("[data-doc]").forEach((el) => el.onclick = () => window.open(`/api/documents/${el.dataset.doc}/file`, "_blank"));
    $app.querySelectorAll("[data-erledigt]").forEach((el) => el.onclick = () => { haptic(); ctx.erledigt(a, el.dataset.erledigt || ""); });
  };

  // „Will ich nicht“: die Aufgabe ist vom Tisch, Pearl legt sie aus demselben Anlass nicht wieder an.
  const abo = h.vorlagen.some((v) => v.id === "kuendigung") && a.kind === "zahlung";
  const brauchNicht = `<button class="card hd-weg" id="brauchNicht"><span class="grow"><b>Brauche ich nicht</b><span class="muted">Pearl legt die Aufgabe weg und merkt sich das</span></span>${I_WEITER}</button>`;
  const wireBrauchNicht = () => {
    const b = document.getElementById("brauchNicht");
    if (b) b.onclick = async () => {
      haptic();
      try { await api(`/api/obligations/${id}`, { method: "PATCH", body: { status: "verworfen" } }); }
      catch (err) { return alert(err.message); }
      ctx.reward("Weggelegt.", "Ich frage dazu nicht wieder.", { after: () => ctx.zurueck() });
    };
  };

  // ---------- Zahlung: Überweisungsdaten zum Kopieren, daneben „Kann ich gerade nicht zahlen“ ----------
  const zahlungSeite = () => {
    const z = h.zahlung;
    const zeile = (label, wert, roh = wert) => wert ? `<div class="item hd-feld"><div class="grow"><span class="muted small">${esc(label)}</span><b>${esc(wert)}</b></div><button class="hd-kopie" data-kopie="${esc(roh)}" aria-label="${esc(label)} kopieren">${I_KOPIE}</button></div>` : "";
    const betrag = z?.betragCents ?? a.amountCents;
    const daten = z ? `<section class="card list hd-ueberweisung" aria-label="Überweisung">
        ${zeile("Empfänger", z.empfaenger)}${zeile("IBAN", z.ibanSchoen, z.iban)}${zeile("BIC", z.bic)}
        ${zeile("Betrag", betrag ? ctx.eur(betrag) : null, betrag ? (betrag / 100).toFixed(2).replace(".", ",") : "")}${zeile("Verwendungszweck", z.verwendungszweck)}
      </section>
      <div class="hd-reihe"><button class="srcchip" id="allesKopieren">${I_KOPIE}Alles kopieren</button>${quelle}</div>
      <p class="muted small hd-notiz">Vergleich die IBAN einmal mit dem Original, bevor du überweist. Überweisen kannst nur du, in deiner Banking-App.</p>`
      : `<section class="card"><p>Die Bankverbindung habe ich im Gelesenen nicht gefunden. Sie steht meist unten auf der Rechnung.</p>${quelle ? `<div class="hd-reihe">${quelle}</div>` : ""}</section>`;
    $app.innerHTML = `${kopf()}
      <h2 class="plain">Überweisen</h2>${daten}
      <div class="decide"><button class="primary" data-erledigt="Überwiesen.">Überwiesen</button></div>
      <h2 class="plain">${abo ? "Willst du das gar nicht mehr?" : "Passt gerade nicht?"}</h2>
      ${abo ? `<button class="card hd-weg" id="aboBeenden"><span class="grow"><b>Abo beenden</b><span class="muted">Ich schreibe die Kündigung vor, du schickst sie selbst ab</span></span>${I_WEITER}</button>` : ""}
      <button class="card hd-weg" id="nichtZahlen"><span class="grow"><b>Kann ich gerade nicht zahlen</b><span class="muted">Um Raten, Aufschub oder mehr Zeit bitten</span></span>${I_WEITER}</button>
      ${brauchNicht}`;
    wireKopf();
    $app.querySelectorAll("[data-kopie]").forEach((el) => el.onclick = () => kopieren(el.dataset.kopie, el, haptic));
    const alles = document.getElementById("allesKopieren");
    if (alles) alles.onclick = () => kopieren([z.empfaenger && `Empfänger: ${z.empfaenger}`, `IBAN: ${z.ibanSchoen}`, z.bic && `BIC: ${z.bic}`, betrag && `Betrag: ${ctx.eur(betrag)}`, z.verwendungszweck && `Verwendungszweck: ${z.verwendungszweck}`].filter(Boolean).join("\n"), alles, haptic);
    document.getElementById("nichtZahlen").onclick = () => { haptic(); nichtZahlen(); };
    const ab = document.getElementById("aboBeenden"); if (ab) ab.onclick = () => { haptic(); brief("kuendigung", zahlungSeite); };
    wireBrauchNicht();
  };

  // ---------- Kann ich gerade nicht zahlen ----------
  const nichtZahlen = () => {
    $app.innerHTML = `${kopf()}
      <h2 class="plain">Was würde helfen?</h2>
      <p class="muted hd-intro">Meldest du dich vor Ablauf der Frist beim Absender, lässt sich das oft klären. Ich schreibe die Bitte vor, du schickst sie selbst ab.</p>
      <div class="card list hd-wege">${NICHT_ZAHLEN.map(([v, t, s]) => `<button class="item hd-wegzeile" data-v="${v}"><span class="grow"><b>${esc(t)}</b><span class="muted small">${esc(s)}</span></span>${I_WEITER}</button>`).join("")}</div>
      ${h.beratung
        ? `<section class="card hd-beratung"><b>Geht es um mehr als diese Rechnung?</b><p class="muted">Schuldnerberatungen von Verbraucherzentralen, Wohlfahrtsverbänden und Kommunen helfen kostenlos und vertraulich, den Überblick zu behalten und mit allen Absendern eine Lösung zu finden.</p><a class="srcchip" href="${BERATUNG_LINK}" target="_blank" rel="noopener noreferrer">Beratungsstelle in der Nähe finden</a></section>`
        : `<p class="muted small hd-notiz">Geht es um mehr als diese eine Rechnung, helfen Schuldnerberatungen kostenlos und vertraulich. <a href="${BERATUNG_LINK}" target="_blank" rel="noopener noreferrer">Beratungsstelle finden</a></p>`}`;
    wireKopf();
    document.getElementById("back").onclick = () => { haptic(); zahlungSeite(); };
    $app.querySelectorAll("[data-v]").forEach((el) => el.onclick = () => { haptic(); brief(el.dataset.v, nichtZahlen); });
  };

  // ---------- Brief aus einer Vorlage: Angaben, Text, senden über die eigene Mail-App ----------
  const brief = async (vorlage, zurueck) => {
    const rateVorschlag = a.amountCents ? Math.max(1000, Math.ceil(a.amountCents / 3 / 500) * 500) : null;
    const werte = { bis: vorlage === "stundung" ? inTagen(30) : inTagen(14, a.dueAt && new Date(a.dueAt) > new Date() ? new Date(a.dueAt) : new Date()), ab: ersterNaechsterMonat(), rateCents: rateVorschlag };
    const felder = vorlage === "raten"
      ? `<label class="small">Rate im Monat<span class="hd-euro"><input id="fRate" type="number" inputmode="decimal" min="1" step="1" value="${rateVorschlag ? rateVorschlag / 100 : ""}" placeholder="50"><span>€</span></span></label>
         <label class="small">Erste Rate am<input id="fAb" type="date" value="${werte.ab}"></label>`
      : ["stundung", "zahlfrist", "mehr_zeit"].includes(vorlage) ? `<label class="small">${vorlage === "stundung" ? "Zahlen bis" : "Neue Frist"}<input id="fBis" type="date" value="${werte.bis}"></label>` : "";
    const zahlBitte = vorlage === "raten" || vorlage === "stundung";
    let r;
    const holen = async () => api(`/api/obligations/${id}/handeln/vorlage`, { method: "POST", body: { vorlage, bis: werte.bis, ab: werte.ab, rateCents: werte.rateCents } });
    try { r = await holen(); } catch (e) { return alert(e.message); }
    const selbst = await sendenStand(api);
    $app.innerHTML = `${kopf()}
      ${felder ? `<section class="card hd-felder">${felder}</section>` : ""}
      <section class="card hd-brief">
        <label class="small">An<input id="fAn" type="email" value="${esc(r.an ?? "")}" placeholder="Mail-Adresse des Absenders"></label>
        <label class="small">Betreff<input id="fBetreff" value="${esc(r.betreff)}"></label>
        <textarea id="fText" class="letter" rows="12" aria-label="Text">${esc(r.text)}</textarea>
        <div class="hd-reihe">${h.dokument ? `<button class="srcchip" id="pearlFormuliert">Von Pearl formulieren lassen</button>` : ""}${quelle}</div>
      </section>
      <p class="muted small hd-notiz">${esc([
        "Prüf die Angaben in [eckigen Klammern], bevor du sendest.",
        zahlBitte ? "Eine Bitte um Raten oder Aufschub kann als Anerkennung der Forderung gelten. Hältst du die Rechnung für falsch, schreib lieber einen Widerspruch." : "",
        r.an ? "" : "Die Adresse des Absenders kenne ich nicht. Sie steht meist im Briefkopf oder auf der Website.",
      ].filter(Boolean).join(" "))}</p>
      ${selbst.an
        ? `<div class="decide sticky"><button class="primary hd-senden" id="fPearl">${I_SENDEN}Pearl sendet es</button><a class="btnlike hd-mail ss-zweit" id="fMail" href="#">${I_MAIL}Selbst senden</a></div>`
        : `<div class="decide sticky"><a class="btnlike primary hd-mail" id="fMail" href="#">${I_MAIL}Per Mail senden</a><button id="fKopie">Text kopieren</button></div>`}
      <button class="card hd-weg" id="fGesendet"><span class="grow"><b>${selbst.an ? "Schon selbst abgeschickt" : "Abgeschickt"}</b><span class="muted">${r.neueFrist ? "Pearl merkt sich, bis wann du gebeten hast, und achtet auf die Antwort" : "Pearl merkt sich, dass du geantwortet hast"}</span></span>${I_WEITER}</button>`;
    wireKopf();
    document.getElementById("back").onclick = () => { haptic(); zurueck(); };
    const $t = document.getElementById("fText"), $b = document.getElementById("fBetreff"), $an = document.getElementById("fAn");
    let selbstGeaendert = false;
    $t.oninput = () => { selbstGeaendert = true; };
    const neu = async () => {
      if (selbstGeaendert) return;
      try { r = await holen(); $t.value = r.text; $b.value = r.betreff; } catch {}
      const g = document.querySelector("#fGesendet .muted"); if (g) g.textContent = r.neueFrist ? `Pearl merkt sich: erbeten bis ${datumLang(r.neueFrist)}` : "Pearl merkt sich, dass du geantwortet hast";
    };
    const fRate = document.getElementById("fRate"), fAb = document.getElementById("fAb"), fBis = document.getElementById("fBis");
    if (fRate) fRate.onchange = () => { const v = Math.round(Number(String(fRate.value).replace(",", ".")) * 100); werte.rateCents = v >= 100 ? v : null; neu(); };
    if (fAb) fAb.onchange = () => { werte.ab = fAb.value || null; neu(); };
    if (fBis) fBis.onchange = () => { werte.bis = fBis.value || null; neu(); };
    document.getElementById("fMail").onclick = (e) => {
      haptic();
      e.currentTarget.href = `mailto:${encodeURIComponent($an.value.trim())}?subject=${encodeURIComponent($b.value)}&body=${encodeURIComponent($t.value)}`;
    };
    const fKopie = document.getElementById("fKopie");
    if (fKopie) fKopie.onclick = (e) => kopieren(`${$b.value}\n\n${$t.value}`, e.currentTarget, haptic);
    // Pearl sendet: erst das Freigabe-Blatt mit allem, was rausgeht, dann genau dieser Text aus dem eigenen Postfach
    const fPearl = document.getElementById("fPearl");
    if (fPearl) fPearl.onclick = async () => {
      haptic();
      const brief = { an: $an.value.trim(), betreff: $b.value.trim(), text: $t.value };
      const offen = [...new Set(`${brief.betreff}\n${brief.text}`.match(/\[[^\]\n]{1,60}\]/g) ?? [])];
      if (offen.length) return alert(`Im Text steht noch ${offen.length === 1 ? `eine offene Stelle: ${offen[0]}` : `${offen.length} offene Stellen, z. B. ${offen[0]}`}. Füll sie aus, dann sende ich.`);
      if (!brief.an) { $an.focus(); return alert("An wen soll ich senden? Die Adresse steht meist im Briefkopf."); }
      if (!(await freigabeBlatt(ctx, { ...brief, postfach: selbst.postfach }))) return;
      fPearl.disabled = true; fPearl.textContent = "Pearl sendet …";
      try {
        await api(`/api/obligations/${id}/senden`, { method: "POST", body: { ...brief, vorlage, bis: werte.bis, ab: werte.ab, schluessel: neuerSchluessel() } });
      } catch (err) { fPearl.disabled = false; fPearl.innerHTML = `${I_SENDEN}Pearl sendet es`; return alert(err.message); }
      ctx.chime?.("erledigt");
      ctx.reward("Gesendet.", r.neueFrist ? `Erbeten bis ${datumLang(r.neueFrist)}. Bis der Absender zustimmt, gilt die alte Frist. Ich sage dir, wenn die Antwort da ist.` : "Ich behalte es im Blick und sage dir, wenn die Antwort da ist.", { after: () => ctx.zurueck() });
    };
    const pf = document.getElementById("pearlFormuliert");
    if (pf) pf.onclick = async () => {
      pf.disabled = true; pf.textContent = "Pearl schreibt …";
      try {
        const d = await api(`/api/documents/${h.dokument.id}/entwurf`, { method: "POST", body: { wunsch: r.wunsch } });
        $t.value = d.text; if (d.betreff) $b.value = d.betreff; if (!$an.value && d.an) $an.value = d.an; selbstGeaendert = true;
        pf.textContent = "Von Pearl formuliert";
        if (d.hinweis) document.querySelector(".hd-notiz").textContent = d.hinweis;
      } catch (err) { pf.disabled = false; pf.textContent = "Von Pearl formulieren lassen"; alert(err.message); }
    };
    document.getElementById("fGesendet").onclick = async () => {
      haptic();
      try { await api(`/api/obligations/${id}/handeln`, { method: "POST", body: { vorlage, bis: werte.bis, ab: werte.ab } }); }
      catch (err) { return alert(err.message); }
      ctx.reward("Gemerkt.", r.neueFrist ? `Erbeten bis ${datumLang(r.neueFrist)}. Bis der Absender zustimmt, gilt die alte Frist. Ich achte auf die Antwort.` : "Ich achte auf die Antwort.", { after: () => ctx.zurueck() });
    };
  };

  // ---------- Alles andere: Vorlagen zur Auswahl ----------
  const auswahl = () => {
    const kuendigen = a.kind === "kuendigung";
    const termin = a.kind === "termin";
    const vertrag = kuendigen && h.vertragId;
    $app.innerHTML = `${kopf()}
      ${h.dokument?.summary ? `<section class="card hd-worum"><p>${esc(h.dokument.summary)}</p><div class="hd-reihe">${quelle}</div></section>` : quelle ? `<div class="hd-reihe">${quelle}</div>` : ""}
      <h2 class="plain">${kuendigen ? "Kündigen oder behalten" : termin ? "Termin" : "Was du tun kannst"}</h2>
      <div class="card list hd-wege">
        ${termin && a.dueAt ? `<a class="item hd-wegzeile" href="/api/obligations/${esc(id)}/termin.ics" download="termin.ics"><span class="grow"><b>In meinen Kalender</b><span class="muted small">Als Termin in Apple oder Google Kalender</span></span>${I_KAL}</a>` : ""}
        ${vertrag ? `<button class="item hd-wegzeile" id="zumVertrag"><span class="grow"><b>Kündigung schreiben</b><span class="muted small">Mit Vertragsdaten, als Mail oder PDF-Brief</span></span>${I_WEITER}</button>` : ""}
        ${h.vorlagen.filter((v) => !(vertrag && v.id === "kuendigung")).map((v) => `<button class="item hd-wegzeile" data-v="${esc(v.id)}"><span class="grow"><b>${esc(v.label)}</b><span class="muted small">${esc(UNTER[v.id] ?? "")}</span></span>${I_WEITER}</button>`).join("")}
      </div>
      <div class="decide"><button class="${kuendigen ? "" : "primary"}" data-erledigt="${kuendigen ? "Behalten." : ""}">${kuendigen ? "Behalten" : "Erledigt"}</button></div>
      ${kuendigen ? "" : brauchNicht}`;
    wireKopf();
    wireBrauchNicht();
    $app.querySelectorAll("[data-v]").forEach((el) => el.onclick = () => { haptic(); brief(el.dataset.v, auswahl); });
    const zv = document.getElementById("zumVertrag"); if (zv) zv.onclick = () => { haptic(); ctx.kuendigeVertrag(h.vertragId); };
  };

  // Aus dem Gespräch kommt man mit einer Wahl (z. B. „Termin bestätigen“): dann direkt der fertige Entwurf
  if (start && h.vorlagen.some((v) => v.id === start)) brief(start, () => ctx.zurueck());
  else if (a.kind === "zahlung") zahlungSeite(); else auswahl();
}

const UNTER = {
  antwort: "Ich schreibe eine Antwort vor, du ergänzt das Wichtige",
  mehr_zeit: "Freundlich um eine Verlängerung bitten",
  kuendigung: "Fristgerecht zum nächstmöglichen Zeitpunkt",
  termin_verschieben: "Absagen und um einen neuen Termin bitten",
  termin_zusagen: "Ich schreibe die Zusage, du schickst sie ab",
  termin_absagen: "Eine kurze, freundliche Absage",
};

/** Kleiner Knopf an einer Aufgabe in Listen: die passende Handlung, ohne die Zeile zu überladen. */
export function handelnKnopf(o, esc) {
  return o.handeln ? `<button class="hd-chip" data-handeln="${esc(o.id)}">${esc(o.handeln)}</button>` : "";
}
