# Unnoise Landingpage

Statische Seite für unnoise.app (Vercel-Projekt `unnoise-web`, Team Saferly).

- `index.html` Landingpage, `impressum.html`, `datenschutz.html` (vorläufig), `bestaetigen.html`, `austragen.html`
- Warteliste: `/api/waitlist` wird per `vercel.json` an die Supabase-Funktion `unnoise-waitlist` (Frankfurt) weitergeleitet. Daten liegen in `unnoise_private.waitlist`, Double-Opt-in per Resend (Absender hello@unnoise.app).
- Schriften lokal unter `fonts/`, keine externen Aufrufe.
