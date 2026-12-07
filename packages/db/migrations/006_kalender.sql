-- Kalender-Abo: Fristen und Termine als abonnierbarer Kalender (ICS).
-- Gespeichert wird nur der Hash des geheimen Abo-Links.

ALTER TABLE users ADD COLUMN calendar_token_hash text UNIQUE;
