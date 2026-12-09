-- Pearl in deiner Sprache: Erklärungen eines Briefs in einfacher Sprache oder einer anderen Sprache.
-- Einmal erklärt, sofort wieder da (kein zweiter KI-Aufruf). Rückfragen hängen am selben Brief.
CREATE TABLE erklaerungen (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  sprache     text NOT NULL,
  frage       text,                          -- leer = die Erklärung selbst, sonst eine Rückfrage
  antwort     text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX erklaerungen_einmal ON erklaerungen (document_id, sprache) WHERE frage IS NULL;
CREATE INDEX ON erklaerungen (user_id, document_id, created_at);

ALTER TABLE erklaerungen ENABLE ROW LEVEL SECURITY;
ALTER TABLE erklaerungen FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON erklaerungen
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON erklaerungen TO lotse_app;
GRANT USAGE ON SEQUENCE erklaerungen_id_seq TO lotse_app;
