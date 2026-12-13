-- Pearl sendet selbst und hält nach: Die Person gibt eine einzelne Nachricht frei, Pearl schickt sie aus dem
-- verbundenen Postfach ab und behält den Vorgang im Blick (Antwort da? Frist vorbei? einmal nachfassen?).
-- Ohne Freigabe der einzelnen Nachricht geht nichts raus. Geld bewegt Pearl nie.

-- Schalter je Konto. Standard aus; nur der Betreiber schaltet ihn ein (nicht über preferences, die die Person selbst schreibt).
ALTER TABLE users ADD COLUMN IF NOT EXISTS selbst_senden boolean NOT NULL DEFAULT false;

CREATE TABLE sendungen (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  obligation_id        uuid REFERENCES obligations(id) ON DELETE SET NULL,
  -- Das Schreiben, auf das geantwortet wird (für In-Reply-To und die Akte)
  document_id          uuid REFERENCES documents(id) ON DELETE SET NULL,
  mail_account_id      uuid REFERENCES mail_accounts(id) ON DELETE SET NULL,
  art                  text NOT NULL CHECK (length(art) <= 40),
  absender             text NOT NULL CHECK (length(absender) <= 200),
  an                   text NOT NULL CHECK (length(an) <= 200),
  betreff              text NOT NULL CHECK (length(betreff) BETWEEN 1 AND 300),
  text                 text NOT NULL CHECK (length(text) BETWEEN 1 AND 20000),
  -- Prüfsumme genau des Textes, den die Person freigegeben hat
  text_sha256          text NOT NULL,
  -- Schutz vor doppeltem Tippen: derselbe Schlüssel legt keine zweite Sendung an
  schluessel           text NOT NULL CHECK (length(schluessel) BETWEEN 8 AND 80),
  message_id           text,
  status               text NOT NULL DEFAULT 'sendet' CHECK (status IN ('sendet','gesendet','fehler','beantwortet','erledigt')),
  freigegeben_at       timestamptz NOT NULL,
  gesendet_at          timestamptz,
  fehler               text,
  -- Nachhalten: an diesem Tag fragt Pearl, ob sie einmal nachfassen soll. Höchstens einmal.
  nachfassen_am        date,
  nachgefasst_at       timestamptz,
  nachfass_message_id  text,
  antwort_document_id  uuid REFERENCES documents(id) ON DELETE SET NULL,
  antwort_at           timestamptz,
  gemeldet_at          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, schluessel)
);
CREATE INDEX ON sendungen (user_id, status, gesendet_at DESC);
CREATE INDEX ON sendungen (user_id, obligation_id);
CREATE INDEX ON sendungen (message_id) WHERE message_id IS NOT NULL;

ALTER TABLE sendungen ENABLE ROW LEVEL SECURITY;
ALTER TABLE sendungen FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON sendungen
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON sendungen TO lotse_app;
