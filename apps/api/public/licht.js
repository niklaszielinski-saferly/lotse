// Licht: Pearls Begrüßung steht als eine große Zeile über ihrem Text („Guten Morgen, Jonas.“), der Rest bleibt leise.
// Rein darstellend: findet die Begrüßung am Anfang einer Pearl-Nachricht und hebt sie heraus, ohne den Text zu ändern.
const GRUSS = /^((?:Guten Morgen|Guten Abend|Guten Tag|Hallo|Hi|Hey|Moin|Willkommen zurück)(?:,\s[^.!?\n]{1,40})?[.!])\s+(?=\S)/;

function hebe(p) {
  if (!p || p.dataset.licht) return;
  p.dataset.licht = "1";
  const t = p.firstChild;
  if (!t || t.nodeType !== 3) return;
  const m = GRUSS.exec(t.nodeValue);
  if (!m) return;
  const g = document.createElement("span");
  g.className = "pg-gruss";
  g.textContent = m[1];
  t.nodeValue = t.nodeValue.slice(m[0].length);
  p.insertBefore(g, t);
}

function durchsehen(root) {
  root.querySelectorAll?.(".chat .pg-msg.pearl > p:first-child").forEach((p) => {
    // Nur die erste Pearl-Nachricht nach dem Tagesstrich oder ganz oben bekommt die große Zeile
    const msg = p.parentElement;
    const davor = msg.previousElementSibling;
    if (davor && !davor.matches(".pg-tag, .pg-kapitel")) { p.dataset.licht = "1"; return; }
    hebe(p);
  });
}

const app = document.getElementById("app");
if (app && document.documentElement.classList.contains("licht")) {
  new MutationObserver(() => durchsehen(app)).observe(app, { childList: true, subtree: true });
  durchsehen(app);
}
