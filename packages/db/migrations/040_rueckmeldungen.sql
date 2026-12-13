-- Rückmeldungen: ein freier Satz an den Betreiber, jederzeit aus der App. Nur die Person selbst und der Betreiber (über die Server-Rolle) sehen ihn.
CREATE TABLE rueckmeldungen (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text        text NOT NULL CHECK (length(text) BETWEEN 1 AND 2000),
  ort         text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON rueckmeldungen (created_at DESC);

ALTER TABLE rueckmeldungen ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON rueckmeldungen USING (user_id = current_setting('app.user_id')::uuid) WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, DELETE ON rueckmeldungen TO lotse_app;
