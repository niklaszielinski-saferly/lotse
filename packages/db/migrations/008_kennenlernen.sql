-- Kennenlernen: Fragekarten zu Themen. Jede Antwort (oder ein Überspringen) wird festgehalten,
-- Antworten können Folgefragen freischalten und füllen das Netz des Lebens.

CREATE TABLE profile_answers (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id  text NOT NULL,
  topic        text NOT NULL,
  question     text NOT NULL,              -- Wortlaut zum Zeitpunkt der Antwort
  answer       text,                       -- NULL = übersprungen
  life_area_id uuid REFERENCES life_areas(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, question_id)
);
CREATE INDEX ON profile_answers (user_id, created_at DESC);

ALTER TABLE profile_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE profile_answers FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON profile_answers
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON profile_answers TO lotse_app;
