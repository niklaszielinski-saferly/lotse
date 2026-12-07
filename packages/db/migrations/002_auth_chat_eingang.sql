-- Anmeldung, Sitzungen, Chat und Dokument-Metadaten.
-- Bestehende Migrationen werden nie geändert, nur neue ergänzt.

CREATE TABLE credentials (
  user_id       uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  totp_secret   text,
  totp_enabled  boolean NOT NULL DEFAULT false,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id          text PRIMARY KEY,          -- SHA-256 des Sitzungstokens, nie das Token selbst
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  last_seen   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON sessions (user_id);

CREATE TABLE chat_messages (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('user','assistant')),
  content    text NOT NULL,
  sources    jsonb NOT NULL DEFAULT '[]'::jsonb,  -- Belege: Dokumente und Fristen, auf die sich die Antwort stützt
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON chat_messages (user_id, id);

ALTER TABLE documents
  ADD COLUMN status        text NOT NULL DEFAULT 'neu' CHECK (status IN ('neu','wartet_auf_ki','verarbeitet','fehler')),
  ADD COLUMN mime_type     text,
  ADD COLUMN size_bytes    bigint,
  ADD COLUMN original_name text;

ALTER TABLE obligations ADD COLUMN done_at timestamptz;

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON chat_messages
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT ON chat_messages TO lotse_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO lotse_app;
-- credentials und sessions sind nur für die Anmeldelogik (Eigentümerrolle), nie für lotse_app
