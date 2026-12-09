-- Ziele und Wünsche: persönlich und privat. Ein Wunsch ist erst mal nur ein Satz. Pearl macht auf Wunsch einen Plan daraus:
-- sparen, dranbleiben (x-mal pro Woche), eine Zahl erreichen oder etwas schaffen.
-- Kein Punktestand, keine Serien, die reißen können: nur der eigene Weg.
CREATE TABLE ziele (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  art           text NOT NULL CHECK (art IN ('wunsch','sparen','gewohnheit','zahl','meilenstein')),
  titel         text NOT NULL,
  warum         text,
  -- Lebensbereich, optional. 'koerper' (Fitness, Ernährung, Gesundheit) nur mit Einwilligung nach Art. 9 DSGVO
  bereich       text CHECK (bereich IN ('geld','koerper','karriere','lernen','zuhause','menschen','erleben')),
  zielwert      numeric CHECK (zielwert IS NULL OR zielwert > 0),  -- Sparen: Cent; Zahl: Menge; Gewohnheit: Mal pro Woche
  einheit       text,                                             -- nur bei Zahl, z. B. „km“ oder „Bücher“
  bis           date,
  pearl_notiz   text,                                             -- Pearls Satz zum Plan, falls sie einen gemacht hat
  erreicht_at   timestamptz,
  archiviert_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON ziele (user_id, archiviert_at);

-- Kleine Schritte auf dem Weg. Mit Datum landen sie als Aufgabe in Jetzt, Fokus und Kalender.
CREATE TABLE ziel_schritte (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ziel_id       uuid NOT NULL REFERENCES ziele(id) ON DELETE CASCADE,
  titel         text NOT NULL,
  faellig       date,
  erledigt_at   timestamptz,
  sort          int NOT NULL DEFAULT 0,
  obligation_id uuid REFERENCES obligations(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON ziel_schritte (ziel_id, sort);

CREATE TABLE ziel_eintraege (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ziel_id    uuid NOT NULL REFERENCES ziele(id) ON DELETE CASCADE,
  wert       numeric NOT NULL DEFAULT 1,
  am         date NOT NULL DEFAULT CURRENT_DATE,
  notiz      text,
  quelle     text NOT NULL DEFAULT 'hand' CHECK (quelle IN ('hand','radar')),
  quelle_id  uuid,                                                -- z. B. der Geld-Radar-Fund, damit er nur einmal zählt
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON ziel_eintraege (ziel_id, am);
CREATE UNIQUE INDEX ON ziel_eintraege (ziel_id, quelle, quelle_id) WHERE quelle_id IS NOT NULL;

ALTER TABLE ziele ENABLE ROW LEVEL SECURITY;
ALTER TABLE ziele FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON ziele
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON ziele TO lotse_app;

ALTER TABLE ziel_eintraege ENABLE ROW LEVEL SECURITY;
ALTER TABLE ziel_eintraege FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON ziel_eintraege
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON ziel_eintraege TO lotse_app;

ALTER TABLE ziel_schritte ENABLE ROW LEVEL SECURITY;
ALTER TABLE ziel_schritte FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON ziel_schritte
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON ziel_schritte TO lotse_app;
