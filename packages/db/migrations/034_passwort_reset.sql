-- Passwort vergessen: einmalige Links per Mail, eine Stunde gültig. Nur der Server liest und schreibt (keine Rechte für lotse_app).
CREATE TABLE passwort_resets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX passwort_resets_user ON passwort_resets (user_id, created_at);
ALTER TABLE passwort_resets ENABLE ROW LEVEL SECURITY;
-- Ohne Policy sieht die App-Rolle hier nichts; lotse_server (Standardrechte aus 032) umgeht RLS für genau diesen Ablauf.

-- Jede Registrierung: Zustimmung zu AGB und Datenschutz mit Zeitpunkt und Fassung festhalten
ALTER TABLE users ADD COLUMN IF NOT EXISTS agb_at timestamptz, ADD COLUMN IF NOT EXISTS agb_version text;
