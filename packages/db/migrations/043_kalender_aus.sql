-- Frei oder belegt teilt eine Verbindung erst, wenn jede Seite es selbst einschaltet (wie beim freigegebenen Bereich: nichts von selbst).
ALTER TABLE pearl_verbindungen ALTER COLUMN a_kalender SET DEFAULT false;
ALTER TABLE pearl_verbindungen ALTER COLUMN b_kalender SET DEFAULT false;
