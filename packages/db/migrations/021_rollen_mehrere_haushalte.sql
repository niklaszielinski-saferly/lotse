-- Verbindungen haben eine Rolle (Familie, Partner, Freund), und eine Person kann in mehreren Haushalten sein
-- (z. B. WG und mit dem Partner).
ALTER TABLE care_invites ADD COLUMN rolle text NOT NULL DEFAULT 'familie' CHECK (rolle IN ('familie','partner','freund','sonstige'));
ALTER TABLE care_links   ADD COLUMN rolle text NOT NULL DEFAULT 'familie' CHECK (rolle IN ('familie','partner','freund','sonstige'));

ALTER TABLE haushalte ADD COLUMN art text NOT NULL DEFAULT 'wg' CHECK (art IN ('wg','paar','familie'));
ALTER TABLE haushalt_mitglieder DROP CONSTRAINT IF EXISTS haushalt_mitglieder_user_id_key;
CREATE INDEX IF NOT EXISTS haushalt_mitglieder_user ON haushalt_mitglieder (user_id);
