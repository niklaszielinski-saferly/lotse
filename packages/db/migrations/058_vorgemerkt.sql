-- Kennenlernen ohne Chaos (13.12.2026): Aufgaben aus älterer Post, die beim ersten Einlesen gefunden werden, sind erst einmal
-- nur vorgemerkt. Sie erscheinen nirgends, bis die Person sie in der Enthüllung als „noch offen“ bestätigt.
ALTER TABLE obligations DROP CONSTRAINT IF EXISTS obligations_status_check;
ALTER TABLE obligations ADD CONSTRAINT obligations_status_check CHECK (status IN ('offen','erledigt','verpasst','verworfen','vorgemerkt'));
