-- Gemeinsamer Haushalt (WG, Paar): geteilte Fixkosten und Aufgaben. Alles andere bleibt privat.
-- Zugriff nur über Mitgliedschaft, geprüft in der API (Owner-Pool), wie bei Begleiten.
CREATE TABLE haushalte (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE haushalt_mitglieder (
  haushalt_id uuid NOT NULL REFERENCES haushalte(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,   -- ein Haushalt pro Person
  joined_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (haushalt_id, user_id)
);

CREATE TABLE haushalt_einladungen (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  haushalt_id uuid NOT NULL REFERENCES haushalte(id) ON DELETE CASCADE,
  created_by  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash   text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz
);

-- Geteilte Fixkosten: wer zahlt sie, alle teilen gleich
CREATE TABLE haushalt_posten (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  haushalt_id  uuid NOT NULL REFERENCES haushalte(id) ON DELETE CASCADE,
  titel        text NOT NULL,
  anbieter     text,
  betrag_cents bigint NOT NULL CHECK (betrag_cents > 0),
  takt         text NOT NULL DEFAULT 'monat' CHECK (takt IN ('monat','quartal','halbjahr','jahr')),
  bezahlt_von  uuid REFERENCES users(id) ON DELETE SET NULL,
  contract_id  uuid REFERENCES contracts(id) ON DELETE SET NULL,           -- aus wessen Vertrag übernommen
  created_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON haushalt_posten (haushalt_id);

-- Geteilte Aufgaben, auf Wunsch reihum (Putzplan)
CREATE TABLE haushalt_aufgaben (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  haushalt_id  uuid NOT NULL REFERENCES haushalte(id) ON DELETE CASCADE,
  titel        text NOT NULL,
  faellig      date,
  wiederholung text CHECK (wiederholung IN ('woche','zwei_wochen','monat')),
  zustaendig   uuid REFERENCES users(id) ON DELETE SET NULL,
  erledigt_at  timestamptz,
  erledigt_von uuid REFERENCES users(id) ON DELETE SET NULL,
  created_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON haushalt_aufgaben (haushalt_id, erledigt_at);

