-- Kennenlernen statt 14 Tage Testphase (13.12.2026): Neue Konten bekommen einmal KI, um die Person kennenzulernen
-- (wichtigste Dokumente lesen, erstes Bild, einmal Großes Aufräumen, ein paar Gespräche), mit festen Gesamtgrenzen und
-- einem Kostendeckel. Danach ist Free ohne KI. Wer schon da ist, behält seine bisherige Testphase unverändert.
ALTER TABLE users ADD COLUMN kennenlernen boolean NOT NULL DEFAULT false;
ALTER TABLE users ALTER COLUMN kennenlernen SET DEFAULT true;
