// Kündigungsformular (eigene Datei statt Inline-Skript, damit die Content-Security-Policy keine Inline-Skripte erlauben muss)
const f = document.getElementById("kform"), datum = f.elements.datum;
f.addEventListener("change", () => { datum.hidden = f.elements.zeitpunkt.value !== "datum"; });
f.addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = document.getElementById("kerr"), btn = document.getElementById("kgo");
  err.textContent = "";
  const body = { name: f.elements.name.value.trim(), email: f.elements.email.value.trim(), zeitpunkt: f.elements.zeitpunkt.value, datum: datum.value || undefined };
  if (!body.name || !body.email) { err.textContent = "Bitte gib deinen Namen und deine E-Mail-Adresse an."; return; }
  if (body.zeitpunkt === "datum" && !body.datum) { err.textContent = "Bitte wähle ein Datum."; return; }
  btn.disabled = true;
  try {
    const r = await fetch("/api/kuendigen", { method: "POST", headers: { "x-lotse": "1", "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Da ist etwas schiefgelaufen. Bitte versuch es noch einmal.");
    const ok = document.getElementById("kok");
    ok.textContent = `Deine Kündigung ist am ${new Date(j.eingang).toLocaleString("de-DE", { dateStyle: "long", timeStyle: "short" })} Uhr eingegangen. Die Bestätigung mit dem Vertragsende geht an ${body.email}. Bitte speichere diese Seite oder die Mail.`;
    ok.hidden = false; f.hidden = true;
  } catch (x) { err.textContent = x.message; btn.disabled = false; }
});
