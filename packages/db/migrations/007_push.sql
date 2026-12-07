-- Push-Mitteilungen (Web Push, auch für die iPhone-Web-App auf dem Home-Bildschirm).

-- Einstellungen der Instanz, nur für den Server-Prozess. Geheimes liegt verschlüsselt mit FILES_KEY.
CREATE TABLE app_settings (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  secret_enc bytea,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings FORCE ROW LEVEL SECURITY;

CREATE TABLE push_subscriptions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint    text NOT NULL UNIQUE,
  p256dh      text NOT NULL,
  auth        text NOT NULL,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_ok_at  timestamptz
);
CREATE INDEX ON push_subscriptions (user_id);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON push_subscriptions
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON push_subscriptions TO lotse_app;

-- Morgen-Mitteilung höchstens einmal pro Tag
ALTER TABLE users
  ADD COLUMN push_morning boolean NOT NULL DEFAULT true,
  ADD COLUMN last_push_on date;
