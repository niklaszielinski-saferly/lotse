-- Pearl sortiert Gespräche ein: Jede Antwort kann einem Vorhaben oder einem Lebensbereich zugeordnet sein.
-- Die Ablage ist privat. In geteilte Vorhaben schreibt Pearl nichts, sie verknüpft nur die eigenen Aufgaben.
ALTER TABLE chat_messages
  ADD COLUMN ablage_vorhaben uuid REFERENCES vorhaben(id) ON DELETE SET NULL,
  ADD COLUMN ablage_bereich  uuid REFERENCES life_areas(id) ON DELETE SET NULL;
CREATE INDEX ON chat_messages (user_id, ablage_vorhaben) WHERE ablage_vorhaben IS NOT NULL;
CREATE INDEX ON chat_messages (user_id, ablage_bereich) WHERE ablage_bereich IS NOT NULL;

-- Aufgaben, die Pearl aus einem Gespräch notiert hat, wissen, woher sie kommen (für das Umsortieren)
ALTER TABLE obligations ADD COLUMN source_chat_id bigint REFERENCES chat_messages(id) ON DELETE SET NULL;

-- Umsortieren: nur die beiden Ablage-Spalten dürfen sich ändern, der Inhalt einer Nachricht nie
GRANT UPDATE (ablage_vorhaben, ablage_bereich) ON chat_messages TO lotse_app;
