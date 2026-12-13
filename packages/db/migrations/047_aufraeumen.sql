-- Großes Aufräumen: Pearl schaut einmal über alles, was sie schon gelesen und eingeordnet hat, macht sich ein Bild,
-- stellt Rückfragen und legt einen Plan in Schritten vor: was sich im Leben aufräumen lässt und was in Pearl.
-- Liest dafür keine Dokumente neu. Was Pearl selbst tun darf (ablegen, abhaken, zusammenlegen), passiert erst nach einem Ja.
CREATE TABLE aufraeumen (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at       timestamptz NOT NULL DEFAULT now(),
  angepasst_am     timestamptz,
  mit_ki           boolean NOT NULL DEFAULT false,
  bild             text NOT NULL DEFAULT '',
  zusammenhaenge   jsonb NOT NULL DEFAULT '[]',
  fragen           jsonb NOT NULL DEFAULT '[]',
  schritte         jsonb NOT NULL DEFAULT '[]',
  zahlen           jsonb NOT NULL DEFAULT '{}',
  -- Was seit dem letzten Aufräumen besser geworden ist, als ruhige Sätze (nur Positives, nie ein Vorwurf)
  fortschritt      jsonb NOT NULL DEFAULT '[]',
  kosten_mikroeur  bigint NOT NULL DEFAULT 0
);
CREATE INDEX ON aufraeumen (user_id, created_at DESC);

ALTER TABLE aufraeumen ENABLE ROW LEVEL SECURITY;
ALTER TABLE aufraeumen FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON aufraeumen
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON aufraeumen TO lotse_app;

-- Eigene Zählart für das Aufräumen (eigenes Tageslimit). 'festigen' gleich mit, für das Gedächtnis (Netz wie ein Gehirn).
ALTER TABLE ai_usage DROP CONSTRAINT IF EXISTS ai_usage_kind_check;
ALTER TABLE ai_usage ADD CONSTRAINT ai_usage_kind_check
  CHECK (kind IN ('gespraech','kennenlernen','lesen','entwurf','aufraeumen','festigen'));
