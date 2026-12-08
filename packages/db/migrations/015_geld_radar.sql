-- Geld-Radar: Funde aus Konto und Verträgen. Buchungen selbst werden nie gespeichert, nur der Fund.
CREATE TABLE geld_funde (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  art          text NOT NULL CHECK (art IN ('doppelt','preiserhoehung','gebuehren','mahngebuehr','bestandskunde')),
  schluessel   text NOT NULL,
  titel        text NOT NULL,
  text         text NOT NULL,
  betrag_cents bigint,
  pro_jahr     boolean NOT NULL DEFAULT false,
  frist        date,
  anbieter     text,
  contract_id  uuid REFERENCES contracts(id) ON DELETE CASCADE,
  detail       jsonb NOT NULL DEFAULT '{}'::jsonb,
  status       text NOT NULL DEFAULT 'offen' CHECK (status IN ('offen','erledigt','verworfen')),
  gespart_cents bigint,
  erledigt_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, schluessel)
);
CREATE INDEX ON geld_funde (user_id, status);

ALTER TABLE geld_funde ENABLE ROW LEVEL SECURITY;
ALTER TABLE geld_funde FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON geld_funde
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON geld_funde TO lotse_app;
