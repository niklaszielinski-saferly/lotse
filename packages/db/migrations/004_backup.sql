-- Verschlüsseltes Backup.
-- Der Server kennt nur den öffentlichen Schlüssel. Den privaten Schlüssel (Wiederherstellungscode)
-- sieht der Admin genau einmal. Backups, die z. B. in iCloud Drive liegen, sind ohne ihn wertlos.

ALTER TABLE users ADD COLUMN is_admin boolean NOT NULL DEFAULT false;

-- Der erste registrierte Nutzer betreibt diese Instanz
UPDATE users SET is_admin = true
 WHERE id = (SELECT id FROM users ORDER BY created_at, id LIMIT 1);

CREATE TABLE backup_config (
  id                smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  public_key        bytea NOT NULL,
  token_hash        text NOT NULL,
  created_by        uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  last_download_at  timestamptz
);

-- Nur der Server-Prozess selbst (nicht lotse_app) liest diese Tabelle
ALTER TABLE backup_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_config FORCE ROW LEVEL SECURITY;
