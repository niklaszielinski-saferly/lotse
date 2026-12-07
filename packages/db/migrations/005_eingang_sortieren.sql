-- Eingang sortieren: Newsletter und Werbung anhand der Mail-Kopfzeilen erkennen.
-- Newsletter brauchen keine KI und tauchen nicht im normalen Eingang auf.
-- Was der Nutzer umsortiert, merkt sich Lotse pro Absender.

ALTER TABLE documents
  ADD COLUMN category        text CHECK (category IN ('post','newsletter')),
  ADD COLUMN sender_address  text,
  ADD COLUMN unsubscribe_url text;

CREATE INDEX documents_user_category ON documents (user_id, category, received_at DESC);

CREATE TABLE sender_rules (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_address text NOT NULL,
  verdict        text NOT NULL CHECK (verdict IN ('post','newsletter')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, sender_address)
);

ALTER TABLE sender_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE sender_rules FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON sender_rules
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON sender_rules TO lotse_app;
