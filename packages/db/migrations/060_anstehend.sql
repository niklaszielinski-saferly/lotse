-- Anstehendes aus dem Gespräch (14.12.2026, Entscheidung Niklas): Erzählt die Person etwas, das bald passiert
-- („morgen hab ich das Vorstellungsgespräch“), merkt Pearl es sich mit Datum und fragt am Abend danach von selbst nach,
-- wie es war. Ohne KI beim Auslösen, nichts geht nach außen. Höchstens einmal je Sache.
CREATE TABLE anstehend (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Kurz, was ansteht („Vorstellungsgespräch bei der Stadtbibliothek“)
  was             text NOT NULL CHECK (length(was) BETWEEN 1 AND 80),
  am              date NOT NULL,
  -- Pearls Nachfrage, wie sie im Gespräch erscheint („Wie lief das Vorstellungsgespräch? Kam die Frage nach den Schwächen?“)
  frage           text NOT NULL CHECK (length(frage) BETWEEN 1 AND 240),
  -- Gesundheit, Gefühle, Beziehungen: die Mitteilung auf dem Sperrbildschirm verrät dann nichts
  privat          boolean NOT NULL DEFAULT false,
  fragen_am       timestamptz NOT NULL,
  gefragt_am      timestamptz,
  -- übersprungen: die Person hat selbst schon davon erzählt, oder es ist zu lange her
  uebersprungen   boolean NOT NULL DEFAULT false,
  quelle_chat_id  bigint REFERENCES chat_messages(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON anstehend (user_id, am);
CREATE INDEX ON anstehend (fragen_am) WHERE gefragt_am IS NULL;

ALTER TABLE anstehend ENABLE ROW LEVEL SECURITY;
ALTER TABLE anstehend FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON anstehend
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON anstehend TO lotse_app;
