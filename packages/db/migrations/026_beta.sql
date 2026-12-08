-- Beta 1: persönliche Einladungscodes, eine Frage in der App, Gründerplatz reservieren (ohne Zahlung).

-- Ein Code pro Person. Nur der Hash wird gespeichert; den Code sieht der Betreiber genau einmal beim Anlegen.
-- Kein Zugriff für lotse_app: Codes verwaltet nur der Betreiber über den Server.
CREATE TABLE beta_codes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash   text NOT NULL UNIQUE,
  welle       int NOT NULL CHECK (welle BETWEEN 0 AND 20),
  notiz       text,                         -- z. B. Vorname, damit der Betreiber weiß, wem der Code gehört
  pearl_tage  int NOT NULL DEFAULT 30 CHECK (pearl_tage BETWEEN 1 AND 120),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  used_at     timestamptz,
  used_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE beta_codes ENABLE ROW LEVEL SECURITY;

-- Wer über einen Beta-Code kam, gehört zu einer Welle; sonst NULL.
ALTER TABLE users ADD COLUMN beta_welle int, ADD COLUMN beta_seit timestamptz;

-- Antworten auf die Fragekarte. bezug = z. B. der Brief, um den es ging.
CREATE TABLE beta_antworten (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  frage       text NOT NULL,
  bezug       uuid,
  antwort     text NOT NULL,
  kommentar   text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ON beta_antworten (user_id, frage, coalesce(bezug, '00000000-0000-0000-0000-000000000000'::uuid));

-- Gründerplatz: Stufe reserviert, es fließt kein Geld.
CREATE TABLE beta_reservierungen (
  user_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan        text NOT NULL CHECK (plan IN ('lite','standard','suite')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['beta_antworten','beta_reservierungen'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY own_rows ON %I USING (user_id = current_setting('app.user_id')::uuid) WITH CHECK (user_id = current_setting('app.user_id')::uuid)$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO lotse_app', t);
  END LOOP;
END $$;
