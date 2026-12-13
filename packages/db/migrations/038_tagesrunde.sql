-- Tägliche Runde: einmal am Tag stellt Pearl zusammen, was heute dran ist (Freigaben, Fristen, neue Post).
-- Die Person geht die Punkte nacheinander durch. Jeder Punkt merkt sich, ob er erledigt oder verschoben wurde.
CREATE TABLE tagesrunde (
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tag              date NOT NULL,
  punkte           jsonb NOT NULL DEFAULT '[]',
  created_at       timestamptz NOT NULL DEFAULT now(),
  abgeschlossen_am timestamptz,
  PRIMARY KEY (user_id, tag)
);

ALTER TABLE tagesrunde ENABLE ROW LEVEL SECURITY;
ALTER TABLE tagesrunde FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON tagesrunde
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON tagesrunde TO lotse_app;
