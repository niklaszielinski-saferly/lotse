-- Verbundene Postfächer (zuerst iCloud per IMAP mit App-Passwort).
-- Das App-Passwort liegt nur verschlüsselt in der Datenbank (AES-256-GCM, Schlüssel FILES_KEY, Nutzer-ID als AAD).

CREATE TABLE mail_accounts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      text NOT NULL CHECK (provider IN ('icloud','imap')),
  email         text NOT NULL,
  host          text NOT NULL,
  port          integer NOT NULL DEFAULT 993,
  username      text NOT NULL,
  secret_enc    bytea NOT NULL,
  uid_validity  bigint,
  last_uid      bigint NOT NULL DEFAULT 0,
  last_sync_at  timestamptz,
  last_error    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, email)
);

ALTER TABLE mail_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE mail_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON mail_accounts
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON mail_accounts TO lotse_app;

-- Jede Mail nur einmal im Eingang
CREATE UNIQUE INDEX documents_mail_once ON documents (user_id, source_ref) WHERE source = 'mail';
