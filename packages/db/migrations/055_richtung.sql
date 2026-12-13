-- Richtung: in eigenen Worten, wohin sich jemand entwickeln will. Ein oder wenige Sätze, jederzeit änderbar.
-- Pearl nutzt sie als leisen Hintergrund (Gespräch, Großes Aufräumen, Tagesfrage). Kein Zieltracker: keine Zahlen,
-- keine Serien. Ältere Fassungen bleiben als Verlauf (abgeloest_at gesetzt), damit man sieht, wie sie sich verändert hat.
CREATE TABLE richtung (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text         text NOT NULL CHECK (length(text) BETWEEN 1 AND 600),
  -- Optional: woran die Person merken würde, dass es in diese Richtung geht
  merkmal      text CHECK (merkmal IS NULL OR length(merkmal) BETWEEN 1 AND 300),
  abgeloest_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON richtung (user_id, created_at DESC);
CREATE UNIQUE INDEX richtung_eine_aktuelle ON richtung (user_id) WHERE abgeloest_at IS NULL;

ALTER TABLE richtung ENABLE ROW LEVEL SECURITY;
ALTER TABLE richtung FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON richtung
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON richtung TO lotse_app;
