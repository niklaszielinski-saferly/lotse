-- „Ist das noch aktuell?“ (13.12.2026): Aufgaben aus alten Mails, die erst beim ersten Einlesen gefunden wurden, fragt Pearl einmal nach.
-- Sagt die Person „Steht noch an“, wird das hier vermerkt und nicht wieder gefragt.
ALTER TABLE obligations ADD COLUMN IF NOT EXISTS aktuell_bestaetigt_am timestamptz;
