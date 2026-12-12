// Hinweise: kleine, belegte Sätze aus Psychologie und Neurowissenschaft, warum Ordnung dem Kopf hilft.
//
// Regeln (Niklas, 12.12.2026):
// - Nur Aussagen über Ordnung, Fokus und mentale Entlastung, die die Studienlage trägt. Nie Aussagen über Unnoise selbst
//   („Unnoise ist gesund“, „senkt Stress“): das wären Gesundheitsversprechen, die keine Studie über die App deckt.
// - Selten: höchstens einer am Tag, nur an ruhigen Stellen (Fokus fertig, nichts offen, Eingang leer). Abschaltbar.
// - Sachlich: erklären, nicht loben, nicht warnen. Einzelstudien sagen das dazu („In einer Studie …“).
//
// beleg: "gut" = Meta-Analyse, Übersichtsarbeit oder breit repliziert · "mehrere" = mehrere Studien, Effekt kleiner
// oder bedingt · "erste" = einzelne Studie, als solche benannt.
// Quellen geprüft am 12.12.2026. Neue Hinweise nur mit Primärquelle (DOI, PubMed oder Verlag) aufnehmen.

export const BELEG = {
  gut: "Gut belegt",
  mehrere: "Mehrere Studien",
  erste: "Erste Studien",
};

export const HINWEISE = [
  { id: "arbeitsgedaechtnis", beleg: "gut",
    text: "Das Arbeitsgedächtnis hält nur wenige Dinge gleichzeitig fest, meist etwa vier.",
    mehr: "Was darüber hinausgeht, muss der Kopf ständig auffrischen oder es rutscht weg. Darum fühlt sich eine lange Liste im Kopf schwerer an als dieselbe Liste auf Papier.",
    quelle: "Cowan (2001), Behavioral and Brain Sciences", url: "https://pubmed.ncbi.nlm.nih.gov/11515286/" },
  { id: "auslagern", beleg: "gut",
    text: "Was aufgeschrieben ist, muss der Kopf nicht mehr festhalten. Die Forschung nennt das kognitives Auslagern.",
    mehr: "Notizen, Listen und Erinnerungen übernehmen einen Teil der Gedächtnisarbeit. Menschen nutzen das ganz von selbst, vor allem wenn viel gleichzeitig ansteht.",
    quelle: "Risko & Gilbert (2016), Trends in Cognitive Sciences", url: "https://pubmed.ncbi.nlm.nih.gov/27542527/" },
  { id: "speichern", beleg: "erste",
    text: "In Experimenten merkten sich Menschen Neues besser, wenn sie das Vorherige vorher sicher abgespeichert hatten.",
    mehr: "Wer wusste, dass eine Datei gespeichert war, behielt die nächste Liste besser. Die Idee dahinter: Das Gedächtnis gibt frei, was anderswo sicher liegt. Nachfolgestudien fanden den Effekt nicht immer gleich stark.",
    quelle: "Storm & Stone (2015), Psychological Science", url: "https://www.psychologicalscience.org/news/releases/saving-old-information-can-boost-memory-for-new-information.html" },
  { id: "unterbrochen", beleg: "gut",
    text: "Unterbrochene Aufgaben ziehen uns zurück: Menschen nehmen sie auffällig oft von selbst wieder auf.",
    mehr: "Eine Meta-Analyse aus fast hundert Jahren Forschung bestätigt diesen Sog. Dass man sich an Unerledigtes auch besser erinnert, hat sich dagegen nicht verlässlich gezeigt.",
    quelle: "Ghibellini & Meier (2025), Humanities and Social Sciences Communications", url: "https://ideas.repec.org/a/pal/palcom/v12y2025i1d10.1057_s41599-025-05000-w.html" },
  { id: "plan", beleg: "erste",
    text: "Ein konkreter Plan für eine offene Aufgabe kann helfen, dass sie einem nicht ständig dazwischenfunkt.",
    mehr: "In Experimenten störten offene Ziele weniger beim Lesen und Denken, sobald die Teilnehmenden einen konkreten Plan dafür gemacht hatten, auch wenn die Aufgabe selbst noch nicht erledigt war.",
    quelle: "Masicampo & Baumeister (2011), Journal of Personality and Social Psychology", url: "https://pubmed.ncbi.nlm.nih.gov/21688924/" },
  { id: "wenn-dann", beleg: "gut",
    text: "Wenn-dann-Pläne („Wenn ich nach Hause komme, dann rufe ich an“) machen es deutlich wahrscheinlicher, dass man etwas wirklich tut.",
    mehr: "Eine Meta-Analyse über 94 Studien fand einen mittleren bis großen Effekt. Der Plan legt Situation und Handlung fest, sodass man im Moment nicht mehr neu entscheiden muss.",
    quelle: "Gollwitzer & Sheeran (2006), Advances in Experimental Social Psychology", url: "https://www.socmot.uni-konstanz.de/publications/implementation-intentions-and-goal-achievement-meta-analysis-effects-and-processes" },
  { id: "wechsel", beleg: "gut",
    text: "Jeder Wechsel zwischen Aufgaben kostet etwas Zeit und macht fehleranfälliger, auch wenn er sich schnell anfühlt.",
    mehr: "Der Kopf muss bei jedem Wechsel umstellen, was gerade gilt. Diese Wechselkosten sind in der Kognitionspsychologie seit Jahrzehnten gut vermessen.",
    quelle: "Monsell (2003), Trends in Cognitive Sciences", url: "https://pubmed.ncbi.nlm.nih.gov/12639695/" },
  { id: "nachhall", beleg: "erste",
    text: "Nach einem Wechsel bleibt ein Teil der Aufmerksamkeit oft noch bei der vorigen Aufgabe hängen.",
    mehr: "Die Forschung nennt das Aufmerksamkeitsrest. In Experimenten war er größer, wenn die erste Aufgabe unfertig liegen blieb.",
    quelle: "Leroy (2009), Organizational Behavior and Human Decision Processes", url: "https://ideas.repec.org/a/eee/jobhdp/v109y2009i2p168-181.html" },
  { id: "gleichzeitig", beleg: "gut",
    text: "Zwei Dinge, die beide Nachdenken brauchen, erledigt das Gehirn nicht wirklich gleichzeitig, sondern nacheinander.",
    mehr: "Bei Doppelaufgaben entsteht ein Engpass: Die zweite Entscheidung wartet, bis die erste durch ist. Multitasking ist meist schnelles Hin- und Herschalten.",
    quelle: "Pashler (1994), Psychological Bulletin", url: "https://pubmed.ncbi.nlm.nih.gov/7972591/" },
  { id: "unterbrechung", beleg: "mehrere",
    text: "Nach Unterbrechungen arbeiten Menschen oft schneller weiter, fühlen sich dabei aber gestresster.",
    mehr: "In einer Laborstudie glichen Unterbrochene die verlorene Zeit aus, berichteten danach aber mehr Stress, Frust und Zeitdruck.",
    quelle: "Mark, Gudith & Klocke (2008), CHI", url: "https://interruptions.net/literature/Mark-CHI08.pdf" },
  { id: "benachrichtigung", beleg: "erste",
    text: "Schon eine Benachrichtigung, die man gar nicht anschaut, kann die Konzentration kurz stören.",
    mehr: "In einem Experiment machten Teilnehmende bei einer Aufmerksamkeitsaufgabe mehr Fehler, wenn ihr Handy eine Nachricht oder einen Anruf meldete, auch ohne dass sie reagierten.",
    quelle: "Stothart, Mitchum & Yehnert (2015), Journal of Experimental Psychology: Human Perception and Performance", url: "https://www.sciencedaily.com/releases/2015/07/150709133044.htm" },
  { id: "buendeln", beleg: "erste",
    text: "In einem Feldversuch fühlten sich Menschen aufmerksamer und weniger gestresst, wenn Mitteilungen gebündelt dreimal am Tag kamen.",
    mehr: "Verglichen wurde mit Mitteilungen wie üblich und mit gar keinen. Gar keine Mitteilungen halfen weniger: Da wuchs die Sorge, etwas zu verpassen.",
    quelle: "Fitz et al. (2019), Computers in Human Behavior", url: "https://scholars.duke.edu/publication/1402953" },
  { id: "blickfeld", beleg: "mehrere",
    text: "Mehrere Dinge im Blickfeld konkurrieren im Sehsystem um Verarbeitung. Weniger Durcheinander heißt weniger Konkurrenz.",
    mehr: "Messungen im Hirnscanner zeigen, dass sich gleichzeitig sichtbare Reize gegenseitig dämpfen. Aufmerksamkeit kann das ausgleichen, braucht dafür aber Kraft.",
    quelle: "McMains & Kastner (2011), Journal of Neuroscience", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3072218/" },
  { id: "gedanken", beleg: "mehrere",
    text: "Menschen sind fast die Hälfte der wachen Zeit gedanklich woanders als bei dem, was sie gerade tun.",
    mehr: "Über eine App wurden tausende Menschen zu zufälligen Zeitpunkten gefragt, woran sie gerade denken. In knapp 47 Prozent der Fälle wanderten die Gedanken.",
    quelle: "Killingsworth & Gilbert (2010), Science", url: "https://pubmed.ncbi.nlm.nih.gov/21071660/" },
  { id: "planungsfehler", beleg: "gut",
    text: "Wir unterschätzen meist, wie lange etwas dauert, selbst wenn wir es aus Erfahrung besser wissen. Ein Puffer fängt das auf.",
    mehr: "Die Forschung nennt das Planungsfehlschluss. In Studien schafften Studierende ihre Arbeiten deutlich seltener bis zum selbst geschätzten Termin, als sie erwartet hatten.",
    quelle: "Buehler, Griffin & Ross (1994), Journal of Personality and Social Psychology", url: "https://bear.warrington.ufl.edu/brenner/mar7588/Papers/buehler-et-al-1994.pdf" },
  { id: "liste-schlaf", beleg: "erste", abends: true,
    text: "In einer Schlaflabor-Studie schliefen Menschen schneller ein, wenn sie vorher fünf Minuten die Aufgaben für morgen aufschrieben.",
    mehr: "Verglichen wurde mit einer Liste dessen, was schon erledigt war. Der Unterschied lag bei etwa neun Minuten. Es war eine kleine Studie mit 57 jungen Erwachsenen.",
    quelle: "Scullin et al. (2018), Journal of Experimental Psychology: General", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5758411/" },
  { id: "schlaf", beleg: "gut", abends: true,
    text: "Für Erwachsene empfehlen Fachgesellschaften mindestens sieben Stunden Schlaf. Zu wenig Schlaf trifft vor allem die Aufmerksamkeit.",
    mehr: "Eine Meta-Analyse zu kurzem Schlafentzug fand die deutlichsten Einbußen bei einfacher, anhaltender Aufmerksamkeit.",
    quelle: "Watson et al. (2015), Sleep; Lim & Dinges (2010), Psychological Bulletin", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4434546/" },
  { id: "pausen", beleg: "mehrere",
    text: "Kurze Pausen von bis zu zehn Minuten machen messbar wacher und weniger müde.",
    mehr: "Eine Meta-Analyse fand kleine, verlässliche Effekte auf Frische und Müdigkeit. Auf die Leistung wirkten sie vor allem bei Routineaufgaben, und längere Pausen halfen mehr.",
    quelle: "Albulescu et al. (2022), PLOS ONE", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9432722/" },
  { id: "bewegung", beleg: "mehrere",
    text: "Schon eine einzelne Einheit Bewegung kann die Denkleistung danach leicht verbessern.",
    mehr: "Eine Meta-Analyse über 79 Studien fand einen kleinen positiven Effekt, je nach Aufgabe, Zeitpunkt und Intensität unterschiedlich.",
    quelle: "Chang et al. (2012), Brain Research", url: "https://pubmed.ncbi.nlm.nih.gov/22480735/" },
  { id: "natur", beleg: "mehrere",
    text: "Zeit in der Natur hängt in Studien mit besserem Arbeitsgedächtnis und mehr geistiger Beweglichkeit zusammen.",
    mehr: "Eine Übersichtsarbeit über 42 Studien fand die klarsten Effekte bei Arbeitsgedächtnis und geistiger Flexibilität, schwächere bei der Aufmerksamkeitskontrolle und bei anderen Maßen kaum welche.",
    quelle: "Stevenson, Schilhab & Bentsen (2018), Journal of Toxicology and Environmental Health B", url: "https://pubmed.ncbi.nlm.nih.gov/30130463/" },
  { id: "gewohnheit", beleg: "gut",
    text: "Eine neue Gewohnheit braucht meist eher zwei bis fünf Monate als 21 Tage, bis sie wie von selbst läuft.",
    mehr: "Eine Übersicht über 20 Studien mit gut 2.600 Menschen fand im Mittel etwa 59 bis 66 Tage, mit großen Unterschieden von Mensch zu Mensch.",
    quelle: "Singh et al. (2024), Healthcare", url: "https://pubmed.ncbi.nlm.nih.gov/39685110/" },
];

const KEY = "unnoise-hinweis";

const heute = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const lies = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}; } catch { return {}; } };
const schreib = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* privates Fenster */ } };

/**
 * Der Hinweis für diese Stelle, oder null.
 * Höchstens einer pro Tag: Ist heute schon einer gezeigt worden, erscheint derselbe wieder, aber nur an derselben Stelle.
 * Reihum, damit sich nichts wiederholt, bevor alle einmal dran waren.
 */
export function hinweisFuer(ort, { aus = false, jetzt = new Date() } = {}) {
  if (aus) return null;
  const s = lies();
  if (s.tag === heute()) return s.ort === ort ? HINWEISE.find((h) => h.id === s.id) ?? null : null;
  const abends = jetzt.getHours() >= 18;
  let gesehen = Array.isArray(s.gesehen) ? s.gesehen : [];
  let frei = HINWEISE.filter((h) => !gesehen.includes(h.id) && (!h.abends || abends));
  if (!frei.length) { gesehen = []; frei = HINWEISE.filter((h) => !h.abends || abends); }
  const h = frei[Math.floor(Math.random() * frei.length)];
  schreib({ tag: heute(), ort, id: h.id, gesehen: [...gesehen, h.id] });
  return h;
}

/** Leise Zeile mit „Woher wissen wir das?“. esc kommt aus app.js. */
export function hinweisHtml(h, esc) {
  if (!h) return "";
  return `<aside class="hinweis" data-hinweis="${esc(h.id)}" aria-label="Hinweis aus der Forschung">
    <span class="hinweis-k">Gut zu wissen</span><p>${esc(h.text)}</p>
    <button class="hinweis-q" type="button" data-hinweisq="${esc(h.id)}">Woher wissen wir das?</button></aside>`;
}

/** Klick auf „Woher wissen wir das?“: kurze Erklärung, Quelle, Abschalten. onAus schaltet die Hinweise im Konto ab. */
export function wireHinweis(root, esc, onAus) {
  root.querySelectorAll("[data-hinweisq]").forEach((b) => b.onclick = () => {
    const h = HINWEISE.find((x) => x.id === b.dataset.hinweisq);
    if (!h) return;
    const el = document.createElement("div");
    el.className = "hinweis-blatt";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "Woher wissen wir das?");
    el.innerHTML = `<div class="hinweis-in"><span class="hinweis-k">${esc(BELEG[h.beleg])}</span>
      <p class="hinweis-t">${esc(h.text)}</p><p>${esc(h.mehr)}</p>
      <p class="muted small">Quelle: <a href="${esc(h.url)}" target="_blank" rel="noopener noreferrer">${esc(h.quelle)}</a></p>
      <p class="muted small">Allgemeine Forschung über Ordnung und Aufmerksamkeit, keine Aussage über dich und kein medizinischer Rat.</p>
      <div class="row"><button class="primary" data-zu>Verstanden</button><button class="ghost" data-aus>Keine Hinweise mehr</button></div></div>`;
    document.body.appendChild(el);
    const zu = () => { el.remove(); document.removeEventListener("keydown", taste); b.focus(); };
    const taste = (e) => { if (e.key === "Escape") zu(); };
    document.addEventListener("keydown", taste);
    el.onclick = (e) => { if (e.target === el) zu(); };
    el.querySelector("[data-zu]").onclick = zu;
    el.querySelector("[data-aus]").onclick = () => { zu(); root.querySelectorAll(".hinweis").forEach((x) => x.remove()); onAus?.(); };
    el.querySelector("[data-zu]").focus();
  });
}
