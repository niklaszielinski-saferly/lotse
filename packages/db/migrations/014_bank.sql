-- Bank verbinden: nur die (verschlüsselte) Sitzung beim Kontoinformationsdienst und die Kontoliste.
-- Buchungen werden nie gespeichert, nur beim Abgleich geholt und ausgewertet.
CREATE TABLE bank_links (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      text NOT NULL,
  bank_name     text NOT NULL,
  bank_country  text NOT NULL,
  session_enc   bytea NOT NULL,
  accounts      jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{uid, iban, name}]
  valid_until   timestamptz,
  last_sync_at  timestamptz,
  last_error    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON bank_links (user_id);

ALTER TABLE bank_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_links FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON bank_links
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON bank_links TO lotse_app;
