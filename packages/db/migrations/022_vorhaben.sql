-- Gemeinsame Vorhaben (Umzug, Urlaub, …): mehrere Menschen planen etwas zusammen.
-- Geteilt wird nur, was im Vorhaben steht. Pearls persönliche Hinweise landen privat bei jeder Person.
CREATE TABLE vorhaben (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  typ         text NOT NULL CHECK (typ IN ('umzug','urlaub','sonstiges')),
  titel       text NOT NULL,
  ort         text,
  start_am    date,
  ende_am     date,
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  archiviert_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE vorhaben_teilnehmer (
  vorhaben_id uuid NOT NULL REFERENCES vorhaben(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rolle       text NOT NULL DEFAULT 'mitglied' CHECK (rolle IN ('anleger','mitglied')),
  joined_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (vorhaben_id, user_id)
);
CREATE INDEX ON vorhaben_teilnehmer (user_id);

-- Einladungslink: mehrfach nutzbar, bis er abläuft oder zurückgezogen wird
CREATE TABLE vorhaben_einladungen (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vorhaben_id uuid NOT NULL REFERENCES vorhaben(id) ON DELETE CASCADE,
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  code_hash   text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz
);

CREATE TABLE vorhaben_schritte (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vorhaben_id  uuid NOT NULL REFERENCES vorhaben(id) ON DELETE CASCADE,
  titel        text NOT NULL,
  faellig      date,
  zustaendig   uuid REFERENCES users(id) ON DELETE SET NULL,
  erledigt_at  timestamptz,
  erledigt_von uuid REFERENCES users(id) ON DELETE SET NULL,
  sort         int NOT NULL DEFAULT 0,
  created_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON vorhaben_schritte (vorhaben_id);

-- Kosten nur festhalten, nie abwickeln
CREATE TABLE vorhaben_kosten (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vorhaben_id  uuid NOT NULL REFERENCES vorhaben(id) ON DELETE CASCADE,
  titel        text NOT NULL,
  betrag_cents bigint NOT NULL CHECK (betrag_cents > 0),
  bezahlt_von  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON vorhaben_kosten (vorhaben_id);

-- Welche privaten Hinweise Pearl einer Person zu einem Vorhaben angelegt hat (zum Aufräumen beim Verlassen)
CREATE TABLE vorhaben_hinweise (
  vorhaben_id   uuid NOT NULL REFERENCES vorhaben(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  obligation_id uuid NOT NULL REFERENCES obligations(id) ON DELETE CASCADE,
  PRIMARY KEY (vorhaben_id, obligation_id)
);
