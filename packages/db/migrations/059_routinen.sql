-- Routinen aus dem Gespräch (14.12.2026): Die Person sagt Pearl etwas wie „Erinnere mich jeden Monatsanfang an die Miete“,
-- Pearl legt daraus einen wiederkehrenden Auftrag an. Zur Zeit schreibt Pearl einen kurzen Satz ins Gespräch und schickt
-- eine Mitteilung. Ohne KI beim Auslösen, nichts geht nach außen. Sichtbar, pausierbar und löschbar auf „Deine Routinen“.
CREATE TABLE routinen (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Kurz für die Liste („Miete prüfen“)
  titel           text NOT NULL CHECK (length(titel) BETWEEN 1 AND 80),
  -- Was Pearl zur Zeit ins Gespräch schreibt („Es ist Monatsanfang. Ist die Miete raus?“)
  nachricht       text NOT NULL CHECK (length(nachricht) BETWEEN 1 AND 300),
  rhythmus        text NOT NULL CHECK (rhythmus IN ('taeglich','woechentlich','monatlich')),
  -- woechentlich: 1 = Montag … 7 = Sonntag; monatlich: 1 … 31 (gibt es den Tag nicht, der letzte des Monats)
  tag             smallint CHECK (tag IS NULL OR tag BETWEEN 1 AND 31),
  uhrzeit         time NOT NULL DEFAULT '09:00',
  naechste_am     timestamptz NOT NULL,
  letzte_am       timestamptz,
  aktiv           boolean NOT NULL DEFAULT true,
  quelle_chat_id  bigint REFERENCES chat_messages(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (rhythmus = 'taeglich' OR tag IS NOT NULL),
  CHECK (rhythmus <> 'woechentlich' OR tag BETWEEN 1 AND 7)
);
CREATE INDEX ON routinen (user_id, created_at);
CREATE INDEX ON routinen (naechste_am) WHERE aktiv;

ALTER TABLE routinen ENABLE ROW LEVEL SECURITY;
ALTER TABLE routinen FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON routinen
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON routinen TO lotse_app;
