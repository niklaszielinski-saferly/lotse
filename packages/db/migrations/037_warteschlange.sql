-- Warteschlange in Postgres statt Zeitschleifen im Prozess: Hintergrundarbeit (Post abholen und lesen, Mitteilungen,
-- Speicherplatz, später Pearls tägliche Runde) überlebt Neustarts, läuft bei mehreren Instanzen nur einmal,
-- wird bei Fehlern mit wachsender Pause wiederholt und ist für den Betreiber sichtbar.
CREATE TABLE warteschlange (
  id           bigserial PRIMARY KEY,
  art          text NOT NULL,
  user_id      uuid REFERENCES users(id) ON DELETE CASCADE,
  nutzlast     jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Doppelt eintragen geht nicht: z. B. 'takt:mail:2026-12-13T10:10' oder 'runde:<user>:2026-12-13'
  schluessel   text UNIQUE,
  faellig_am   timestamptz NOT NULL DEFAULT now(),
  versuche     int NOT NULL DEFAULT 0,
  max_versuche int NOT NULL DEFAULT 5,
  gesperrt_bis timestamptz,
  begonnen_am  timestamptz,
  erledigt_am  timestamptz,
  fehler       text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
-- Nur offene Arbeit muss schnell zu finden sein
CREATE INDEX warteschlange_offen ON warteschlange (faellig_am) WHERE erledigt_am IS NULL;
CREATE INDEX ON warteschlange (user_id, art, created_at DESC);

-- Nur die Server-Rolle (umgeht RLS) arbeitet die Schlange ab. Die App-Rolle sieht ohne Policy nichts.
ALTER TABLE warteschlange ENABLE ROW LEVEL SECURITY;
ALTER TABLE warteschlange FORCE ROW LEVEL SECURITY;
