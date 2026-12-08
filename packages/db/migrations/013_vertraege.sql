-- Verträge: Kosten, Laufzeit, Kündigungsfrist. Lotse rechnet aus, bis wann gekündigt werden muss,
-- und legt auf Wunsch eine Erinnerung (obligations.kind = 'kuendigung') davor an.
CREATE TABLE contracts (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name               text NOT NULL,
  provider           text,
  category           text NOT NULL DEFAULT 'sonstiges',
  life_area_id       uuid REFERENCES life_areas(id) ON DELETE SET NULL,
  amount_cents       integer CHECK (amount_cents IS NULL OR amount_cents >= 0),
  billing            text NOT NULL DEFAULT 'monat' CHECK (billing IN ('monat','quartal','halbjahr','jahr')),
  start_date         date,
  min_term_months    integer CHECK (min_term_months IS NULL OR min_term_months BETWEEN 0 AND 120),
  renewal_months     integer CHECK (renewal_months IS NULL OR renewal_months BETWEEN 1 AND 60),
  notice_value       integer CHECK (notice_value IS NULL OR notice_value BETWEEN 0 AND 24),
  notice_unit        text CHECK (notice_unit IS NULL OR notice_unit IN ('tage','wochen','monate')),
  term_end           date,                    -- bekanntes Laufzeitende, falls kein Beginn bekannt ist
  customer_number    text,
  contact_email      text,
  status             text NOT NULL DEFAULT 'aktiv' CHECK (status IN ('aktiv','gekuendigt','beendet')),
  cancelled_at       timestamptz,
  ends_on            date,                    -- Vertragsende nach Kündigung
  reminder           boolean NOT NULL DEFAULT false,
  reminder_obligation_id uuid REFERENCES obligations(id) ON DELETE SET NULL,
  source             text NOT NULL DEFAULT 'nutzer' CHECK (source IN ('nutzer','konto','brief')),
  source_document_id uuid REFERENCES documents(id) ON DELETE SET NULL,
  note               text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON contracts (user_id, status);

ALTER TABLE contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE contracts FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON contracts
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON contracts TO lotse_app;
