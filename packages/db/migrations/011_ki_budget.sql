-- Kostenbremse: zählt KI-Aufrufe pro Nutzer und Tag. Über dem Limit wartet Lotse bis morgen.
CREATE TABLE ai_usage (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     date NOT NULL,
  kind    text NOT NULL CHECK (kind IN ('gespraech','kennenlernen','lesen','entwurf')),
  calls   int  NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, kind)
);

ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_usage FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON ai_usage
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE ON ai_usage TO lotse_app;
