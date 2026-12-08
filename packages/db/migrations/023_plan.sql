-- Free und Bezahlt: Im Free-Tarif schweigt Pearl (keine KI-Aufrufe), ab Lite lebt sie.
-- Einmalig 14 Tage Pearl zum Testen. Wer schon da ist, behält Pearl noch 14 Tage.
ALTER TABLE users
  ADD COLUMN plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free','lite','standard','suite')),
  ADD COLUMN probe_bis timestamptz;

UPDATE users SET probe_bis = now() + interval '14 days';

-- Preisgruppe für den Preistest (Beta 2): Gruppe a und b sehen verschiedene Listenpreise.
ALTER TABLE users ADD COLUMN preisgruppe text NOT NULL DEFAULT 'a' CHECK (preisgruppe IN ('a','b'));
