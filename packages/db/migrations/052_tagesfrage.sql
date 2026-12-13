-- „Gibt's was Neues?“: einmal am Tag eine ruhige, freiwillige Frage. Was die Person erzählt, steht hier als Tagebuch.
-- Mit KI geht der Eintrag zusätzlich als Gespräch an Pearl (chat_id), ohne KI wird er nur aufgeschrieben.
-- Einstellungen (an/aus, Rhythmus, Mitteilung) liegen in users.preferences.tagesfrage.
CREATE TABLE tagebuch (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tag         date NOT NULL,
  text        text NOT NULL CHECK (length(text) BETWEEN 1 AND 4000),
  chat_id     bigint REFERENCES chat_messages(id) ON DELETE SET NULL,
  mit_ki      boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON tagebuch (user_id, tag DESC);

ALTER TABLE tagebuch ENABLE ROW LEVEL SECURITY;
ALTER TABLE tagebuch FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON tagebuch
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON tagebuch TO lotse_app;
