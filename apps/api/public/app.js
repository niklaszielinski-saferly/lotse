// Lotse Web-App. Bewusst ohne Framework: klein, schnell, gut zu warten.
const $app = document.getElementById("app");
const $tabs = document.getElementById("tabs");
const $file = document.getElementById("filepick");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function api(path, { method = "GET", body, form } = {}) {
  const opts = { method, headers: { "x-lotse": "1" }, credentials: "same-origin" };
  if (form) opts.body = form;
  else if (body !== undefined) { opts.headers["content-type"] = "application/json"; opts.body = JSON.stringify(body); }
  const r = await fetch(path, opts);
  const data = r.headers.get("content-type")?.includes("json") ? await r.json() : null;
  if (r.status === 401 && !path.startsWith("/api/auth/")) { showAuth(); throw new Error("abgemeldet"); }
  if (!r.ok) { const e = new Error(data?.error ?? "Da ist etwas schiefgelaufen."); e.data = data; throw e; }
  return data;
}

const today = () => new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString("de-DE", { day: "numeric", month: "long" }) : "";
const top = (title) => `<div class="top"><b>${esc(title)}</b></div>`;
const kiNote = (ki) => ki === "platzhalter"
  ? `<div class="card note">Mir fehlt noch der KI-Schlüssel. Ab Donnerstag lese ich deine Post und antworte richtig. Bis dahin kann ich ablegen und erinnern.</div>` : "";

// ---------- Anmeldung ----------
function showAuth(mode = "login", msg = "") {
  $tabs.hidden = true;
  const reg = mode === "register";
  $app.innerHTML = `<div class="auth">
    <div class="hero"><div class="orb"></div><div><div class="date">Lotse</div><h1>${reg ? "Willkommen." : "Schön, dass du da bist."}</h1></div></div>
    <form id="f">
      ${reg ? `<input name="displayName" placeholder="Wie soll ich dich nennen?" autocomplete="given-name">` : ""}
      <input name="email" type="email" placeholder="E-Mail" autocomplete="email" required>
      <input name="password" type="password" placeholder="Passwort${reg ? " (mind. 10 Zeichen)" : ""}" autocomplete="${reg ? "new-password" : "current-password"}" required>
      <input name="totp" inputmode="numeric" placeholder="Code aus der Authenticator-App" hidden autocomplete="one-time-code">
      ${reg ? `<input name="inviteCode" placeholder="Einladungscode" required>` : ""}
      <div class="err" id="err">${esc(msg)}</div>
      <button class="primary">${reg ? "Konto anlegen" : "Anmelden"}</button>
      <button type="button" id="switch">${reg ? "Ich habe schon ein Konto" : "Ich habe eine Einladung"}</button>
    </form></div>`;
  const f = document.getElementById("f");
  document.getElementById("switch").onclick = () => showAuth(reg ? "login" : "register");
  f.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(f));
    if (!body.totp) delete body.totp;
    try {
      await api(reg ? "/api/auth/register" : "/api/auth/login", { method: "POST", body });
      start();
    } catch (err) {
      if (err.data?.needTotp) { f.totp.hidden = false; f.totp.focus(); }
      document.getElementById("err").textContent = err.message;
    }
  };
}

// ---------- Onboarding ----------
async function onboarding() {
  $tabs.hidden = true;
  const { catalog, questions } = await api("/api/onboarding");
  const prev = new Set(me.preferences?.lebenslagen ?? []);
  const st = { displayName: me.displayName ?? "", anrede: me.preferences?.anrede ?? "du", situations: new Set(prev), eigene: [], anliegen: "", antworten: { ...(me.preferences?.antworten ?? {}) }, tier: me.tier ?? "versteht", ruhe: me.preferences?.meldungen ?? "normal" };
  const steps = [
    () => `<h1>Hallo${st.displayName ? `, ${esc(st.displayName)}` : ""}.</h1>
      <p class="lead">Ich bin Lotse. Ich behalte Post, Fristen und Verträge im Blick, damit du es nicht musst. Ein paar Fragen, dann passe ich mich an dich an. Alles lässt sich später ändern.</p>
      <div class="card" style="display:grid;gap:12px"><input id="ob-name" placeholder="Wie soll ich dich nennen?" value="${esc(st.displayName)}">
      <div class="row"><label class="chip"><input type="radio" name="anrede" value="du" ${st.anrede === "du" ? "checked" : ""}> Duzen</label><label class="chip"><input type="radio" name="anrede" value="sie" ${st.anrede === "sie" ? "checked" : ""}> Siezen</label></div></div>`,
    () => `<h1>Was gehört zu deinem Leben?</h1><p class="lead">Tipp alles an, was passt. Daraus entstehen deine Lebensbereiche.</p>
      ${catalog.map((g) => `<h3>${esc(g.title)}</h3><div class="chips">${g.situations.map((x) => `<button type="button" class="chip ${st.situations.has(x.id) ? "on" : ""}" data-sit="${esc(x.id)}">${esc(x.label)}</button>`).join("")}</div>`).join("")}
      <h3>Was fehlt noch?</h3>
      <div class="chips" id="ob-own">${st.eigene.map((x) => `<button type="button" class="chip on" data-own="${esc(x)}">${esc(x)} ✕</button>`).join("")}</div>
      <form id="ob-ownform" class="row" style="margin-top:10px"><input id="ob-owninput" maxlength="40" placeholder="Eigener Bereich, z. B. Verein oder Pflege"><button>Hinzufügen</button></form>`,
    () => {
      const qs = questions.filter((q) => st.situations.has(q.situation));
      if (!qs.length) return `<h1>Danke.</h1><p class="lead">Dazu habe ich gerade keine Rückfragen.</p>`;
      const field = (q) => {
        const v = st.antworten[q.id] ?? "";
        if (q.type === "yesno") return `<div class="row">${[["ja", "Ja"], ["nein", "Nein"], ["", "Weiß nicht"]].map(([val, t]) => `<label class="chip"><input type="radio" name="q-${esc(q.id)}" data-q="${esc(q.id)}" value="${val}" ${v === val ? "checked" : ""}> ${t}</label>`).join("")}</div>`;
        if (q.type === "month") return `<input type="month" data-q="${esc(q.id)}" value="${esc(v)}">`;
        return `<input data-q="${esc(q.id)}" value="${esc(v)}" maxlength="300" placeholder="${esc(q.placeholder ?? "")}">`;
      };
      return `<h1>Ein paar Rückfragen</h1><p class="lead">Beantworte, was du gerade weißt. Alles darf leer bleiben, ich frage später nach, wenn es wichtig wird.</p>
        ${qs.map((q) => `<div class="card" style="display:grid;gap:10px"><div>${esc(q.text)}</div>${field(q)}</div>`).join("")}`;
    },
    () => `<h1>Was beschäftigt dich gerade?</h1><p class="lead">Erzähl es mir in deinen Worten, ganz egal wie groß oder klein. Daraus mache ich ab Donnerstag mit dir einen Plan.</p>
      <textarea id="ob-anliegen" rows="5" placeholder="Zum Beispiel: Ich schiebe seit Wochen Post vor mir her …">${esc(st.anliegen)}</textarea>`,
    () => `<h1>Wie viel darf ich tun?</h1><p class="lead">Ohne dein Ja passiert nie etwas nach außen. Das hier legt nur fest, wie viel ich vorbereite.</p>
      ${[["versteht", "Verstehen", "Ich lese mit, erkläre Post in einfachen Worten und erinnere an Fristen."],
         ["organisiert", "Organisieren", "Zusätzlich lege ich ab, trage Termine ein und schlage Antworten vor."],
         ["managt", "Erledigen", "Zusätzlich bereite ich Kündigungen, Widersprüche und Zahlungen fertig vor. Du gibst nur noch frei."]]
        .map(([id, t, d]) => `<label class="card option ${st.tier === id ? "on" : ""}"><input type="radio" name="tier" value="${id}" ${st.tier === id ? "checked" : ""}><div><b>${t}</b><div class="muted">${d}</div></div></label>`).join("")}
      <h3>Wie oft soll ich mich melden?</h3>
      <div class="row">${[["wenig", "Nur Dringendes"], ["normal", "Normal"], ["viel", "Gern öfter"]].map(([id, t]) => `<label class="chip"><input type="radio" name="ruhe" value="${id}" ${st.ruhe === id ? "checked" : ""}> ${t}</label>`).join("")}</div>`,
  ];
  let i = 0;
  const save = () => {
    const n = document.getElementById("ob-name"); if (n) st.displayName = n.value.trim();
    const a = $app.querySelector('input[name="anrede"]:checked'); if (a) st.anrede = a.value;
    const t = $app.querySelector('input[name="tier"]:checked'); if (t) st.tier = t.value;
    const r = $app.querySelector('input[name="ruhe"]:checked'); if (r) st.ruhe = r.value;
    const an = document.getElementById("ob-anliegen"); if (an) st.anliegen = an.value;
    $app.querySelectorAll("[data-q]").forEach((el) => { if (el.type !== "radio" || el.checked) st.antworten[el.dataset.q] = el.value; });
  };
  const render = () => {
    $app.innerHTML = `<div class="onboarding"><div class="steps">${steps.map((_, k) => `<span class="${k <= i ? "on" : ""}"></span>`).join("")}</div>${steps[i]()}
      <div class="err" id="oberr"></div>
      <div class="actions">${i > 0 ? `<button id="obback">Zurück</button>` : ""}<button class="primary" id="obnext">${i === steps.length - 1 ? "Fertig" : "Weiter"}</button></div></div>`;
    $app.querySelectorAll("[data-sit]").forEach((el) => el.onclick = () => { const id = el.dataset.sit; st.situations.has(id) ? st.situations.delete(id) : st.situations.add(id); el.classList.toggle("on"); });
    const of = document.getElementById("ob-ownform");
    if (of) of.onsubmit = (e) => { e.preventDefault(); const v = document.getElementById("ob-owninput").value.trim(); if (v.length >= 2 && !st.eigene.includes(v)) st.eigene.push(v); save(); render(); };
    $app.querySelectorAll("[data-own]").forEach((el) => el.onclick = () => { st.eigene = st.eigene.filter((x) => x !== el.dataset.own); save(); render(); });
    $app.querySelectorAll('input[name="tier"]').forEach((el) => el.onchange = () => { $app.querySelectorAll(".option").forEach((o) => o.classList.toggle("on", o.contains(el) && el.checked)); });
    const back = document.getElementById("obback"); if (back) back.onclick = () => { save(); i--; render(); };
    document.getElementById("obnext").onclick = async (e) => {
      save();
      if (i < steps.length - 1) { i++; render(); window.scrollTo(0, 0); return; }
      e.target.disabled = true;
      try {
        await api("/api/onboarding", { method: "POST", body: { displayName: st.displayName, anrede: st.anrede, tier: st.tier, ruhe: st.ruhe, situations: [...st.situations], eigene: st.eigene, anliegen: st.anliegen, antworten: st.antworten } });
        me = await api("/api/me");
        start();
      } catch (err) { document.getElementById("oberr").textContent = err.message; e.target.disabled = false; }
    };
  };
  render();
}

// ---------- Tabs ----------
let me = null;
const views = { jetzt, gespraech, aufgaben, eingang, mehr };
function go(tab) {
  location.hash = tab;
  for (const b of $tabs.querySelectorAll("button")) b.classList.toggle("on", b.dataset.tab === tab);
  (views[tab] ?? jetzt)().catch((e) => { if (e.message !== "abgemeldet") $app.innerHTML = `<div class="card">${esc(e.message)}</div>`; });
}
$tabs.onclick = (e) => { const b = e.target.closest("button"); if (b) go(b.dataset.tab); };

async function start() {
  try { me = await api("/api/me"); } catch { return; }
  if (!me.preferences?.onboarded) return onboarding();
  $tabs.hidden = false;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  go(location.hash.slice(1) || "jetzt");
}

function askBar() {
  return `<form class="ask" id="ask"><input name="q" placeholder="Frag Lotse etwas" autocomplete="off">
    <button type="button" class="icon" id="cam" aria-label="Brief fotografieren"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button></form>`;
}
function wireAsk() {
  document.getElementById("ask").onsubmit = (e) => { e.preventDefault(); const q = e.target.q.value.trim(); if (q) { pendingQuestion = q; go("gespraech"); } };
  document.getElementById("cam").onclick = () => $file.click();
}
let pendingQuestion = null;

// ---------- Jetzt ----------
async function jetzt() {
  const b = await api("/api/briefing");
  const dots = Array.from({ length: 7 }, (_, i) => `<i class="${i < b.counts.erledigtHeute ? "on" : ""}"></i>`).join("");
  const next = b.next
    ? `<div class="card"><h3>${esc(b.next.title)}</h3><div class="row"><span class="pill ${b.next.urgency}">${esc(b.next.dueLabel ?? "Offen")}</span>${b.next.lifeArea ? `<span class="muted">${esc(b.next.lifeArea)}</span>` : ""}</div>
       <div class="actions"><button class="primary" data-done="${esc(b.next.id)}">✓ Erledigt</button>${b.next.sourceDocumentId ? `<button data-doc="${esc(b.next.sourceDocumentId)}">Dokument ansehen</button>` : ""}</div></div>`
    : `<div class="card ok"><div class="check">✓</div><div><h3>${b.counts.erledigtHeute ? "Alles für heute erledigt." : "Nichts Dringendes."}</h3><div class="muted">${b.later ? `Der Rest des Tages gehört dir. Das Nächste ist ${esc(b.later.dueLabel?.toLowerCase())}.` : "Der Rest des Tages gehört dir."}</div></div></div>`;
  $app.innerHTML = `${top("Jetzt")}
    <div class="hero"><div class="orb"></div><div><div class="date">${esc(today())}</div><h1>Hallo${b.name ? `, ${esc(b.name)}` : ""}.</h1><p class="lead">${esc(b.headline)}</p>
    <div class="done-dots">${dots}<span>&nbsp;Heute ${b.counts.erledigtHeute} erledigt</span></div></div></div>
    ${askBar()}${kiNote(b.ki)}
    ${b.counts.freigaben ? `<div class="card"><b>${b.counts.freigaben} ${b.counts.freigaben === 1 ? "Sache wartet" : "Sachen warten"} auf dein Ja.</b> <button data-go="aufgaben">Ansehen</button></div>` : ""}
    <h2>Als Nächstes</h2>${next}`;
  wireAsk();
  wireCommon();
}

function wireCommon() {
  $app.querySelectorAll("[data-done]").forEach((el) => el.onclick = async () => { await api(`/api/obligations/${el.dataset.done}`, { method: "PATCH", body: { status: "erledigt" } }); go(location.hash.slice(1) || "jetzt"); });
  $app.querySelectorAll("[data-doc]").forEach((el) => el.onclick = () => window.open(`/api/documents/${el.dataset.doc}/file`, "_blank"));
  $app.querySelectorAll("[data-go]").forEach((el) => el.onclick = () => go(el.dataset.go));
}

// ---------- Gespräch ----------
async function gespraech() {
  const msgs = await api("/api/chat");
  const render = (m) => `<div class="msg ${m.role}">${esc(m.content)}${m.sources?.length ? `<span class="src">Belege: ${m.sources.map((s) => esc(s.title)).join(", ")}</span>` : ""}</div>`;
  $app.innerHTML = `${top("Gespräch")}${kiNote(me?.ki)}
    <div class="chat" id="chat">${msgs.length ? msgs.map(render).join("") : `<p class="muted">Frag mich etwas, zum Beispiel: Was steht diese Woche an?</p>`}</div>
    <form class="composer" id="send"><input name="m" placeholder="Schreib Lotse" autocomplete="off"><button class="primary">Senden</button></form>`;
  const chat = document.getElementById("chat");
  const form = document.getElementById("send");
  window.scrollTo(0, document.body.scrollHeight);
  const send = async (text) => {
    if (!msgs.length) chat.innerHTML = "";
    chat.insertAdjacentHTML("beforeend", render({ role: "user", content: text }));
    chat.insertAdjacentHTML("beforeend", `<div class="msg assistant muted" id="wait">…</div>`);
    window.scrollTo(0, document.body.scrollHeight);
    try { const r = await api("/api/chat", { method: "POST", body: { message: text } }); document.getElementById("wait").outerHTML = render(r); }
    catch (e) { document.getElementById("wait").textContent = e.message; }
    window.scrollTo(0, document.body.scrollHeight);
  };
  form.onsubmit = (e) => { e.preventDefault(); const t = form.m.value.trim(); if (t) { form.m.value = ""; send(t); } };
  if (pendingQuestion) { const q = pendingQuestion; pendingQuestion = null; send(q); }
}

// ---------- Aufgaben ----------
async function aufgaben() {
  const [items, props] = await Promise.all([api("/api/obligations?status=offen"), api("/api/proposals")]);
  const card = (p) => `<div class="card"><div class="muted">Wartet auf dein Ja</div><h3>${esc(p.title)}</h3><p class="muted">${esc(p.reason)}</p>
    <div class="actions"><button class="primary" data-ja="${esc(p.id)}">Ja</button><button data-nein="${esc(p.id)}">Nein</button></div></div>`;
  $app.innerHTML = `${top("Aufgaben")}
    ${props.length ? `<h2>Freigaben</h2>${props.map(card).join("")}` : ""}
    <h2>Offen</h2><div class="card list">${items.length ? items.map((o) => `<div class="item"><div><div>${esc(o.title)}</div>${o.dueLabel ? `<span class="pill ${o.urgency}">${esc(o.dueLabel)}</span>` : ""}</div><button data-done="${esc(o.id)}" aria-label="Erledigt">✓</button></div>`).join("") : `<p class="muted">Nichts offen. Schön.</p>`}</div>
    <h2>Selbst eintragen</h2><form class="card" id="add"><div style="display:grid;gap:10px"><input name="title" placeholder="Was ist zu tun?" required><input name="dueAt" type="date"><button class="primary">Eintragen</button></div></form>`;
  wireCommon();
  $app.querySelectorAll("[data-ja],[data-nein]").forEach((el) => el.onclick = async () => {
    const id = el.dataset.ja ?? el.dataset.nein;
    await api(`/api/proposals/${id}/decision`, { method: "POST", body: { decision: el.dataset.ja ? "ja" : "nein" } });
    aufgaben();
  });
  document.getElementById("add").onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    await api("/api/obligations", { method: "POST", body: { title: fd.title, dueAt: fd.dueAt ? new Date(fd.dueAt + "T12:00:00").toISOString() : undefined } });
    aufgaben();
  };
}

// ---------- Eingang ----------
async function eingang(showNews = false) {
  const [docs, nc] = await Promise.all([api(showNews ? "/api/documents?kategorie=newsletter" : "/api/documents"), api("/api/documents/newsletter-count")]);
  const label = { neu: "Neu", wartet_auf_ki: "Wird ab Donnerstag gelesen", verarbeitet: "Gelesen", fehler: "Fehler" };
  const sender = (f) => (f ?? "").replace(/\s*<[^>]*>\s*$/, "").replace(/^"|"$/g, "") || f;
  const row = (d) => `<div class="item stack"><div><div>${esc(d.title ?? "Dokument")}</div>
      <div class="muted">${esc(fmtDate(d.receivedAt))}${d.from ? ` · ${esc(sender(d.from))}` : ""}${showNews ? "" : ` · ${esc(label[d.status] ?? d.status)}`}</div>
      ${d.summary && !showNews ? `<div>${esc(d.summary)}</div>` : ""}</div>
    <div class="row small"><button data-doc="${esc(d.id)}">Ansehen</button>
      ${showNews
        ? `${d.unsubscribeUrl ? `<a class="button" href="${esc(d.unsubscribeUrl)}" target="_blank" rel="noopener noreferrer">Abbestellen</a>` : ""}<button data-cat="post" data-id="${esc(d.id)}">Doch wichtig</button>`
        : d.category ? `<button data-cat="newsletter" data-id="${esc(d.id)}">Ist Werbung</button>` : ""}</div></div>`;
  $app.innerHTML = `${top(showNews ? "Newsletter & Werbung" : "Eingang")}
    ${showNews
      ? `<p class="muted">Hab ich aussortiert, damit dein Eingang ruhig bleibt. Was doch wichtig ist, holst du mit einem Tipp zurück, und ich merke mir den Absender.</p>`
      : `<div class="actions" style="margin:0 0 20px"><button class="primary" id="up">Brief fotografieren oder PDF hochladen</button></div>`}
    <div class="card list">${docs.length ? docs.map(row).join("") : `<p class="muted">${showNews ? "Gerade nichts aussortiert." : "Noch keine Post. Fotografier einfach den nächsten Brief."}</p>`}</div>
    <div class="actions">${showNews ? `<button id="back">Zurück zum Eingang</button>` : nc.count ? `<button id="news">${nc.count} Newsletter & Werbung aussortiert</button>` : ""}</div>`;
  const up = document.getElementById("up"); if (up) up.onclick = () => $file.click();
  const n = document.getElementById("news"); if (n) n.onclick = () => eingang(true);
  const b = document.getElementById("back"); if (b) b.onclick = () => eingang(false);
  $app.querySelectorAll("[data-cat]").forEach((el) => el.onclick = async () => {
    el.disabled = true;
    try { await api(`/api/documents/${el.dataset.id}`, { method: "PATCH", body: { category: el.dataset.cat, merken: true } }); eingang(showNews); }
    catch (err) { alert(err.message); el.disabled = false; }
  });
  wireCommon();
}
$file.onchange = async () => {
  const f = $file.files?.[0];
  if (!f) return;
  const form = new FormData();
  form.append("file", f, f.name);
  try { await api("/api/documents", { method: "POST", form }); go("eingang"); }
  catch (e) { alert(e.message); }
  $file.value = "";
};

// ---------- Mehr ----------
async function mehr() {
  me = await api("/api/me");
  const accounts = await api("/api/mail-accounts");
  const backup = me.isAdmin ? await api("/api/backup") : null;
  const cal = await api("/api/calendar");
  const push = await api("/api/push");
  const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const sub = canPush ? await Promise.race([
    navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()),
    new Promise((ok) => setTimeout(() => ok(null), 3000)),
  ]).catch(() => null) : null;
  const accRow = (a) => `<div class="item"><div><div>${esc(a.email)}</div><div class="muted">${a.lastError ? `Problem beim Abrufen: ${esc(a.lastError)}` : a.lastSyncAt ? `Zuletzt abgeholt ${esc(new Date(a.lastSyncAt).toLocaleString("de-DE"))}` : "Wird gleich zum ersten Mal abgeholt"}</div></div><div class="row"><button data-sync="${esc(a.id)}">Jetzt abholen</button><button data-unlink="${esc(a.id)}">Trennen</button></div></div>`;
  $app.innerHTML = `${top("Mehr")}
    <div class="card"><b>${esc(me.displayName ?? me.email)}</b><div class="muted">${esc(me.email)}</div></div>
    <div class="card"><h3>Postfach</h3>
      ${accounts.length ? `<div class="list">${accounts.map(accRow).join("")}</div>` : `<p class="muted">Verbinde dein iCloud-Postfach. Lotse liest nur mit, markiert nichts als gelesen und verschickt nichts ohne dein Ja. Beim ersten Mal hole ich die Mails der letzten 30 Tage.</p>`}
      <details ${accounts.length ? "" : "open"}><summary class="muted">${accounts.length ? "Weiteres Postfach verbinden" : "So geht's"}</summary>
        <ol class="muted"><li>Öffne <a href="https://account.apple.com" target="_blank" rel="noopener">account.apple.com</a> und melde dich an.</li><li>Unter „Anmeldung und Sicherheit“ auf „App-spezifische Passwörter“ tippen und eins für „Lotse“ erstellen.</li><li>Das Passwort hier eintragen.</li></ol>
        <form id="mailform" style="display:grid;gap:10px"><input name="email" type="email" placeholder="deine@icloud.com" required><input name="appPassword" placeholder="App-Passwort (xxxx-xxxx-xxxx-xxxx)" autocomplete="off" required><button class="primary">Verbinden</button><div class="err" id="mailerr"></div></form>
      </details>
    </div>
    <div class="card"><h3>Zwei-Faktor-Anmeldung</h3>${me.totpEnabled ? `<p class="muted">Ist eingeschaltet.</p>` : `<p class="muted">Schützt dein Konto mit einem Code aus einer Authenticator-App.</p><button class="primary" id="totp">Einrichten</button><div id="totpbox"></div>`}</div>
    <div class="card"><h3>Mitteilungen</h3>
      ${!canPush
        ? `<p class="muted">Auf dem iPhone geht das, wenn Lotse auf dem Home-Bildschirm liegt: In Safari auf „Teilen“ tippen, dann „Zum Home-Bildschirm“. Lotse von dort öffnen und hier einschalten.</p>`
        : sub
          ? `<p class="muted">Eingeschaltet auf diesem Gerät. Ich melde mich morgens ab 8 Uhr, aber nur, wenn etwas ansteht.</p>
             <label class="row"><input type="checkbox" id="pmorning" ${push.morning ? "checked" : ""}> Morgen-Mitteilung</label>
             <div class="row" style="margin-top:10px"><button id="ptest">Test senden</button><button id="poff">Ausschalten</button></div>`
          : `<p class="muted">Ich sage dir Bescheid, wenn eine Frist näher rückt oder wichtige Post kommt. An ruhigen Tagen bleibt es still.</p><button class="primary" id="pon">Einschalten</button>`}
      <div class="err" id="perr"></div></div>
    <div class="card"><h3>Kalender</h3>
      <p class="muted">${cal.active ? "Deine Fristen und Termine erscheinen in deinem Kalender und aktualisieren sich von selbst." : "Zeig deine Fristen und Termine in Apple oder Google Kalender, mit Erinnerung am Vortag. Erledigtes verschwindet von selbst."}</p>
      <div class="row">${cal.active ? `<button id="calnew">Neuer Link</button><button id="caloff">Beenden</button>` : `<button class="primary" id="calnew">Kalender verbinden</button>`}</div>
      <div id="calbox"></div></div>
    ${backup ? backupCard(backup) : ""}
    <div class="card"><button id="relife">Lebenslage anpassen</button></div>
    <div class="card"><button data-go="protokoll">Aktionsprotokoll ansehen</button></div>
    <div class="card"><button id="logout">Abmelden</button></div>`;
  wireCommon();
  $app.querySelector('[data-go="protokoll"]').onclick = protokoll;
  document.getElementById("mailform").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button"); btn.disabled = true; btn.textContent = "Verbinde …";
    try { await api("/api/mail-accounts", { method: "POST", body: Object.fromEntries(new FormData(e.target)) }); mehr(); }
    catch (err) { document.getElementById("mailerr").textContent = err.message; btn.disabled = false; btn.textContent = "Verbinden"; }
  };
  $app.querySelectorAll("[data-sync]").forEach((el) => el.onclick = async () => {
    el.disabled = true; el.textContent = "Hole ab …";
    try { const r = await api(`/api/mail-accounts/${el.dataset.sync}/sync`, { method: "POST" }); el.textContent = r.neu ? `${r.neu} neu` : "Nichts Neues"; }
    catch (err) { el.textContent = "Fehler"; alert(err.message); }
  });
  $app.querySelectorAll("[data-unlink]").forEach((el) => el.onclick = async () => {
    if (!confirm("Postfach wirklich trennen? Bereits abgeholte Mails bleiben im Eingang.")) return;
    await api(`/api/mail-accounts/${el.dataset.unlink}`, { method: "DELETE" }); mehr();
  });
  wireBackup();
  wirePush(push, sub);
  document.getElementById("relife").onclick = onboarding;
  const cn = document.getElementById("calnew");
  cn.onclick = async () => {
    if (cal.active && !confirm("Neuer Link? Der alte Kalender-Abo-Link funktioniert dann nicht mehr.")) return;
    const r = await api("/api/calendar/token", { method: "POST" });
    document.getElementById("calbox").innerHTML = `
      <p><a class="button primary" href="${esc(r.webcal)}">In Apple Kalender abonnieren</a></p>
      <p class="muted">Für Google Kalender: „Andere Kalender“, „Per URL“ und diesen Link einfügen. Halte ihn geheim, wer ihn hat, sieht deine Fristen.</p>
      <p><code class="secret">${esc(r.url)}</code></p>`;
  };
  const co = document.getElementById("caloff");
  if (co) co.onclick = async () => { if (confirm("Kalender-Abo beenden?")) { await api("/api/calendar/token", { method: "DELETE" }); mehr(); } };
  document.getElementById("logout").onclick = async () => { await api("/api/auth/logout", { method: "POST" }); showAuth(); };
  const t = document.getElementById("totp");
  if (t) t.onclick = async () => {
    const s = await api("/api/auth/totp/setup", { method: "POST" });
    document.getElementById("totpbox").innerHTML = `<p class="muted">Füge in deiner Authenticator-App diesen Schlüssel hinzu:</p><p><code>${esc(s.secret)}</code></p>
      <p><a href="${esc(s.otpauth)}">In Authenticator-App öffnen</a></p><form id="tf" class="row"><input name="code" inputmode="numeric" placeholder="6-stelliger Code"><button class="primary">Bestätigen</button></form><div class="err" id="terr"></div>`;
    document.getElementById("tf").onsubmit = async (e) => {
      e.preventDefault();
      try { await api("/api/auth/totp/enable", { method: "POST", body: { code: e.target.code.value } }); mehr(); }
      catch (err) { document.getElementById("terr").textContent = err.message; }
    };
  };
}

function b64ToBytes(b64) {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

function wirePush(push, sub) {
  const err = (m) => { document.getElementById("perr").textContent = m; };
  const on = document.getElementById("pon");
  if (on) on.onclick = async () => {
    on.disabled = true;
    try {
      if (await Notification.requestPermission() !== "granted") { err("Mitteilungen sind in den Einstellungen des iPhones für Lotse ausgeschaltet."); on.disabled = false; return; }
      const reg = await navigator.serviceWorker.ready;
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(push.publicKey) });
      await api("/api/push/subscribe", { method: "POST", body: s.toJSON() });
      mehr();
    } catch (e) { err(e.message); on.disabled = false; }
  };
  const t = document.getElementById("ptest");
  if (t) t.onclick = async () => { try { await api("/api/push/test", { method: "POST" }); t.textContent = "Gesendet"; } catch (e) { err(e.message); } };
  const off = document.getElementById("poff");
  if (off) off.onclick = async () => {
    await api("/api/push/unsubscribe", { method: "POST", body: { endpoint: sub.endpoint } }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
    mehr();
  };
  const m = document.getElementById("pmorning");
  if (m) m.onchange = () => api("/api/push", { method: "PATCH", body: { morning: m.checked } }).catch((e) => err(e.message));
}

function backupCard(b) {
  const when = (d) => new Date(d).toLocaleString("de-DE");
  return `<div class="card"><h3>Backup</h3>
    ${b.configured
      ? `<p class="muted">Eingerichtet am ${esc(when(b.createdAt))}. ${b.lastDownloadAt ? `Letztes Backup abgeholt ${esc(when(b.lastDownloadAt))}.` : "Noch kein Backup abgeholt."}</p>
         <div class="row"><a class="button" href="/api/backup/download">Backup jetzt herunterladen</a><button id="bkreset">Neu einrichten</button></div>`
      : `<p class="muted">Sichert alles (Daten, Dokumente und den Schlüssel, mit dem sie verschlüsselt sind) als verschlüsselte Datei. Ein Kurzbefehl auf deinem iPhone holt sie jede Nacht in deine iCloud Drive. Ohne deinen Wiederherstellungscode kann niemand die Datei öffnen, auch Apple nicht.</p>
         <button class="primary" id="bksetup">Einrichten</button>`}
    <div id="bkbox"></div></div>`;
}

function wireBackup() {
  const run = async (replace) => {
    if (replace && !confirm("Neu einrichten? Der alte Kurzbefehl funktioniert dann nicht mehr. Alte Backups lassen sich weiter nur mit dem alten Code öffnen.")) return;
    let r;
    try { r = await api("/api/backup/setup", { method: "POST", body: { replace } }); }
    catch (err) { alert(err.message); return; }
    document.querySelectorAll("#bksetup, #bkreset").forEach((el) => el.hidden = true);
    document.getElementById("bkbox").innerHTML = `
      <h3>1. Wiederherstellungscode sichern</h3>
      <p class="muted">Nur jetzt sichtbar. Speichere ihn in der Passwörter-App oder drucke ihn aus, aber nicht in iCloud Drive neben den Backups. Ohne ihn ist jedes Backup wertlos, und ich kann ihn nicht wiederherstellen.</p>
      <p><code class="secret">${esc(r.recoveryCode)}</code></p>
      <h3>2. Kurzbefehl auf dem iPhone anlegen</h3>
      <ol class="muted">
        <li>Kurzbefehle-App öffnen, „Automation“, „+“, „Tageszeit“: 03:00, täglich, „Sofort ausführen“.</li>
        <li>Aktion „Inhalte von URL abrufen“: URL <code>${esc(r.downloadUrl)}</code>, Methode GET, unter „Header“ einen Eintrag <code>Authorization</code> mit dem Wert <code>Bearer ${esc(r.token)}</code>.</li>
        <li>Aktion „Datei sichern“: Ziel iCloud Drive, Ordner „Lotse-Backup“, „Fragen, wo gesichert werden soll“ aus.</li>
        <li>Einmal mit ▶︎ testen. Danach steht hier, wann das letzte Backup abgeholt wurde.</li>
      </ol>
      <p class="muted">Der Wert hinter „Bearer“ ist nur zum Abholen da. Wer ihn kennt, bekommt eine verschlüsselte Datei, aber ohne deinen Code nichts Lesbares.</p>
      <button id="bkdone">Erledigt</button>`;
    document.getElementById("bkdone").onclick = () => { if (confirm("Hast du den Wiederherstellungscode sicher gespeichert?")) mehr(); };
  };
  const s = document.getElementById("bksetup"); if (s) s.onclick = () => run(false);
  const x = document.getElementById("bkreset"); if (x) x.onclick = () => run(true);
}

async function protokoll() {
  const log = await api("/api/actions");
  $app.innerHTML = `${top("Aktionsprotokoll")}<p class="muted">Alles, was Lotse getan hat. Nichts wird gelöscht.</p>
    <div class="card list">${log.length ? log.map((a) => `<div class="item"><div><div>${esc(a.detail?.title ?? a.actionKind)}</div><div class="muted">${esc(a.actionKind.replace(/_/g, " "))} · ${esc(new Date(a.createdAt).toLocaleString("de-DE"))}</div></div></div>`).join("") : `<p class="muted">Noch nichts passiert.</p>`}</div>
    <div class="actions"><button data-go="mehr">Zurück</button></div>`;
  wireCommon();
}

start();
