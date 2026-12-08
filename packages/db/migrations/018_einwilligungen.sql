-- Einwilligungen (Art. 9 DSGVO): z. B. für Gesundheitsangaben. Jede Erteilung ist eine Zeile,
-- ein Widerruf setzt widerrufen_at. Gültig ist die jüngste Zeile ohne Widerruf.
CREATE TABLE einwilligungen (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  art           text NOT NULL CHECK (art IN ('gesundheit')),
  fassung       text NOT NULL,              -- Version des Einwilligungstextes
  text          text NOT NULL,              -- Wortlaut, dem zugestimmt wurde
  erteilt_at    timestamptz NOT NULL DEFAULT now(),
  widerrufen_at timestamptz
);
CREATE INDEX ON einwilligungen (user_id, art, erteilt_at DESC);

ALTER TABLE einwilligungen ENABLE ROW LEVEL SECURITY;
ALTER TABLE einwilligungen FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON einwilligungen
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE ON einwilligungen TO lotse_app;
