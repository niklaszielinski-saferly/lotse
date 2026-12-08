-- Dokumenten-Tresor: wichtige Dokumente mit Ablaufdatum. Dateien liegen verschlüsselt neben den Briefen,
-- gehen aber nie an die KI und tauchen nicht im Eingang auf.
CREATE TABLE tresor (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  art           text NOT NULL CHECK (art IN ('personalausweis','reisepass','fuehrerschein','aufenthaltstitel','gesundheitskarte','geburtsurkunde','zeugnis','versicherung','fahrzeugschein','sonstiges')),
  titel         text NOT NULL,
  fuer          text,                          -- wem es gehört, z. B. „Mia“ für das Kind
  ablauf        date,
  notiz         text,
  storage_key   text,
  mime_type     text,
  size_bytes    bigint,
  obligation_id uuid REFERENCES obligations(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON tresor (user_id, ablauf);

ALTER TABLE tresor ENABLE ROW LEVEL SECURITY;
ALTER TABLE tresor FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON tresor
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON tresor TO lotse_app;
