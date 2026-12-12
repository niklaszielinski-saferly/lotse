-- Persönliches Gedächtnis: was Pearl über eine Person weiß, frei formuliert, egal zu welchem Thema.
-- Jede Erinnerung hat eine Quelle (Gespräch, Kennenlernen oder von der Person selbst) und einen Zeitpunkt.
-- Ändert sich etwas, wird nichts überschrieben: die alte Zeile bekommt ersetzt_am und ersetzt_durch.
CREATE TABLE gedaechtnis (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text           text NOT NULL CHECK (length(text) BETWEEN 1 AND 300),
  life_area_id   uuid REFERENCES life_areas(id) ON DELETE SET NULL,
  quelle         text NOT NULL CHECK (quelle IN ('gespraech', 'kennenlernen', 'du')),
  quelle_chat_id bigint REFERENCES chat_messages(id) ON DELETE SET NULL,
  privat         boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  ersetzt_am     timestamptz,
  ersetzt_durch  uuid REFERENCES gedaechtnis(id) ON DELETE SET NULL
);
CREATE INDEX ON gedaechtnis (user_id, created_at DESC) WHERE ersetzt_am IS NULL;

ALTER TABLE gedaechtnis ENABLE ROW LEVEL SECURITY;
ALTER TABLE gedaechtnis FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON gedaechtnis
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON gedaechtnis TO lotse_app;
