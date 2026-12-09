-- Faire Plätze: Studienrabatt (bald, Nachweis über einen Prüfdienst) und freie Plätze über Partnerorganisationen.

-- Freier Platz: Lite ohne Kosten. Den Bedarf bestätigt eine Partnerorganisation, wir prüfen nichts nach
-- und speichern nur, über welche Organisation der Platz kam. Kontingent: ein Platz auf je 20 zahlende Konten.
ALTER TABLE users
  ADD COLUMN freier_platz_partner text CHECK (freier_platz_partner IS NULL OR length(freier_platz_partner) BETWEEN 2 AND 120),
  ADD COLUMN freier_platz_seit timestamptz,
  -- Studienrabatt vormerken: Wir melden uns, sobald der Nachweis über einen Prüfdienst geht. Keine Ausweise bei uns.
  ADD COLUMN studi_vorgemerkt timestamptz;
