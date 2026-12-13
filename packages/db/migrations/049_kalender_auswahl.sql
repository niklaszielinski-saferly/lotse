-- Kalender-Abo: Einträge einzeln herausnehmen, ohne die Aufgabe zu erledigen oder zu löschen
ALTER TABLE obligations ADD COLUMN IF NOT EXISTS im_kalender boolean NOT NULL DEFAULT true;
