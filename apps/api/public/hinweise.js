// Hinweise: kleine Sätze aus Psychologie und Neurowissenschaft, nach denen man sich gut fühlt.
//
// Regeln (Niklas, 12.12.2026):
// - Nur Aussagen, die die Studienlage trägt. Nie Aussagen über Unnoise selbst („Unnoise ist gesund“, „senkt Stress“).
// - Nur Positives: Sätze, die entlasten, ermutigen oder normalisieren. Nichts, das warnt oder Druck macht.
// - In der App ohne Quellenangabe, nur der Satz. Die Quellen stehen hier, damit jeder Satz prüfbar bleibt.
// - Selten: höchstens einer am Tag, nur an ruhigen Stellen (Fokus fertig, nichts offen, Eingang leer). Abschaltbar.
// - Wo nur eine einzelne Studie dahintersteht, bleibt der Satz vorsichtig („kann“, „in einem Versuch“).
//
// beleg: "gut" = Meta-Analyse, Übersichtsarbeit oder breit repliziert · "mehrere" = mehrere Studien, Effekt kleiner
// oder bedingt · "erste" = einzelne Studie. Quellen geprüft am 12.12.2026.

export const HINWEISE = [
  { id: "auslagern", beleg: "gut",
    text: "Aufschreiben entlastet: Was notiert ist, muss der Kopf nicht mehr festhalten.",
    quelle: "Risko & Gilbert (2016), Trends in Cognitive Sciences", url: "https://pubmed.ncbi.nlm.nih.gov/27542527/" },
  { id: "platz", beleg: "gut",
    text: "Das Arbeitsgedächtnis hält nur wenige Dinge auf einmal. Alles, was sicher notiert ist, macht dort Platz.",
    quelle: "Cowan (2001), Behavioral and Brain Sciences", url: "https://pubmed.ncbi.nlm.nih.gov/11515286/" },
  { id: "gespeichert", beleg: "erste",
    text: "In Experimenten fiel Neues leichter, sobald das Alte sicher gespeichert war.",
    quelle: "Storm & Stone (2015), Psychological Science", url: "https://www.psychologicalscience.org/news/releases/saving-old-information-can-boost-memory-for-new-information.html" },
  { id: "plan", beleg: "erste",
    text: "Schon ein konkreter Plan kann den Kopf beruhigen, auch bevor die Aufgabe erledigt ist.",
    quelle: "Masicampo & Baumeister (2011), Journal of Personality and Social Psychology", url: "https://pubmed.ncbi.nlm.nih.gov/21688924/" },
  { id: "wenn-dann", beleg: "gut",
    text: "Ein kleiner Wenn-dann-Plan („Wenn ich nach Hause komme, rufe ich an“) macht es deutlich wahrscheinlicher, dass es klappt.",
    quelle: "Gollwitzer & Sheeran (2006), Advances in Experimental Social Psychology", url: "https://www.socmot.uni-konstanz.de/publications/implementation-intentions-and-goal-achievement-meta-analysis-effects-and-processes" },
  { id: "eins-nach-dem-anderen", beleg: "gut",
    text: "Eins nach dem anderen ist meist schneller und genauer als alles gleichzeitig.",
    quelle: "Monsell (2003), Trends in Cognitive Sciences; Pashler (1994), Psychological Bulletin", url: "https://pubmed.ncbi.nlm.nih.gov/12639695/" },
  { id: "zu-ende", beleg: "erste",
    text: "Eine Sache zu Ende zu bringen hilft: Danach ist der Kopf freier für die nächste.",
    quelle: "Leroy (2009), Organizational Behavior and Human Decision Processes", url: "https://ideas.repec.org/a/eee/jobhdp/v109y2009i2p168-181.html" },
  { id: "liegenlassen", beleg: "gut",
    text: "Liegenlassen heißt nicht vergessen: Unterbrochenes nimmt man oft ganz von selbst wieder auf.",
    quelle: "Ghibellini & Meier (2025), Humanities and Social Sciences Communications", url: "https://ideas.repec.org/a/pal/palcom/v12y2025i1d10.1057_s41599-025-05000-w.html" },
  { id: "fortschritt", beleg: "mehrere",
    text: "Kleine Fortschritte zählen: An Tagen mit spürbarem Vorankommen sind Menschen besonders motiviert.",
    quelle: "Amabile & Kramer (2011), Harvard Business Review", url: "https://hbr.org/2011/05/the-power-of-small-wins" },
  { id: "pausen", beleg: "mehrere",
    text: "Kurze Pausen von ein paar Minuten machen nachweislich wacher und frischer.",
    quelle: "Albulescu et al. (2022), PLOS ONE", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9432722/" },
  { id: "bewegung", beleg: "mehrere",
    text: "Schon ein bisschen Bewegung kann dem Denken danach einen kleinen Schub geben.",
    quelle: "Chang et al. (2012), Brain Research", url: "https://pubmed.ncbi.nlm.nih.gov/22480735/" },
  { id: "natur", beleg: "mehrere",
    text: "Zeit draußen im Grünen kann dem Arbeitsgedächtnis guttun.",
    quelle: "Stevenson, Schilhab & Bentsen (2018), Journal of Toxicology and Environmental Health B", url: "https://pubmed.ncbi.nlm.nih.gov/30130463/" },
  { id: "schlaf", beleg: "gut", abends: true,
    text: "Guter Schlaf ist einer der stärksten Hebel für Konzentration am nächsten Tag.",
    quelle: "Lim & Dinges (2010), Psychological Bulletin; Watson et al. (2015), Sleep", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3290659/" },
  { id: "liste-schlaf", beleg: "erste", abends: true,
    text: "Die Aufgaben für morgen kurz aufschreiben kann helfen, schneller einzuschlafen.",
    quelle: "Scullin et al. (2018), Journal of Experimental Psychology: General", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5758411/" },
  { id: "buendeln", beleg: "erste",
    text: "Mitteilungen gebündelt statt einzeln: In einem Versuch brachte das mehr Ruhe und Aufmerksamkeit.",
    quelle: "Fitz et al. (2019), Computers in Human Behavior", url: "https://scholars.duke.edu/publication/1402953" },
  { id: "blickfeld", beleg: "mehrere",
    text: "Weniger im Blickfeld heißt weniger, worum deine Aufmerksamkeit konkurrieren muss.",
    quelle: "McMains & Kastner (2011), Journal of Neuroscience", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3072218/" },
  { id: "puffer", beleg: "gut",
    text: "Fast alle unterschätzen, wie lange Dinge dauern. Ein bisschen Puffer im Plan ist also ganz normal.",
    quelle: "Buehler, Griffin & Ross (1994), Journal of Personality and Social Psychology", url: "https://bear.warrington.ufl.edu/brenner/mar7588/Papers/buehler-et-al-1994.pdf" },
  { id: "gedanken", beleg: "mehrere",
    text: "Gedanken schweifen bei allen Menschen fast die Hälfte der Zeit ab. Ganz normal, wenn du mal woanders bist.",
    quelle: "Killingsworth & Gilbert (2010), Science", url: "https://pubmed.ncbi.nlm.nih.gov/21071660/" },
  { id: "gewohnheit", beleg: "gut",
    text: "Neue Gewohnheiten brauchen oft ein paar Monate. Läuft es nach drei Wochen noch nicht von allein, ist das völlig normal.",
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
  let gesehen = Array.isArray(s.gesehen) ? s.gesehen.filter((id) => HINWEISE.some((h) => h.id === id)) : [];
  let frei = HINWEISE.filter((h) => !gesehen.includes(h.id) && (!h.abends || abends));
  if (!frei.length) { gesehen = []; frei = HINWEISE.filter((h) => !h.abends || abends); }
  const h = frei[Math.floor(Math.random() * frei.length)];
  schreib({ tag: heute(), ort, id: h.id, gesehen: [...gesehen, h.id] });
  return h;
}

/** Leise Zeile, nur der Satz. esc kommt aus app.js. */
export function hinweisHtml(h, esc) {
  if (!h) return "";
  return `<aside class="hinweis" data-hinweis="${esc(h.id)}" aria-label="Gut zu wissen">
    <span class="hinweis-k">Gut zu wissen</span><p>${esc(h.text)}</p></aside>`;
}
