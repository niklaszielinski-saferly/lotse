-- Gedächtnis nach dem Vorbild des Gehirns (nur von der Funktionsweise her). Rein additiv: nichts wird geändert oder gelöscht.
-- 1) Gespräche als Erlebnisse: zusammenhängende Nachrichten bilden eine Episode (neue Episode nach 45 Minuten Pause).
--    Nach dem Festigen trägt die Episode ein Thema und ihre Essenz. Der Wortlaut bleibt in chat_messages.
-- 2) Erinnern nach Bedeutung: Erinnerungen und Episoden bekommen einen Bedeutungs-Vektor wie die Dokumente.
CREATE TABLE episoden (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  beginn          timestamptz NOT NULL,
  ende            timestamptz NOT NULL,
  thema           text CHECK (thema IS NULL OR length(thema) <= 80),
  essenz          text CHECK (essenz IS NULL OR length(essenz) <= 600),
  gefestigt_am    timestamptz,
  embedding       vector(1024),
  embedding_modell text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON episoden (user_id, ende DESC);
CREATE INDEX ON episoden (ende) WHERE gefestigt_am IS NULL;
ALTER TABLE episoden ENABLE ROW LEVEL SECURITY;
ALTER TABLE episoden FORCE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON episoden
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON episoden TO lotse_app;

ALTER TABLE chat_messages ADD COLUMN episode_id uuid REFERENCES episoden(id) ON DELETE SET NULL;
CREATE INDEX ON chat_messages (episode_id) WHERE episode_id IS NOT NULL;

ALTER TABLE gedaechtnis
  ADD COLUMN embedding vector(1024),
  ADD COLUMN embedding_modell text,
  ADD COLUMN quelle_episode uuid REFERENCES episoden(id) ON DELETE SET NULL;
-- Eine Erinnerung aus dem Festigen hat eine Episode als Quelle
ALTER TABLE gedaechtnis DROP CONSTRAINT IF EXISTS gedaechtnis_quelle_check;
ALTER TABLE gedaechtnis ADD CONSTRAINT gedaechtnis_quelle_check CHECK (quelle IN ('gespraech', 'kennenlernen', 'du', 'festigen'));

-- Bestehende Gespräche nachträglich in Episoden teilen (nur Zuordnung, Nachrichten bleiben unverändert).
-- Alte Episoden gelten als gefestigt, damit der Festigungs-Lauf nicht die ganze Vergangenheit auf einmal liest.
DO $$
DECLARE m record; ep uuid; letzte timestamptz; wer uuid;
BEGIN
  FOR m IN SELECT id, user_id, created_at FROM chat_messages ORDER BY user_id, id LOOP
    IF wer IS DISTINCT FROM m.user_id OR m.created_at - letzte > interval '45 minutes' THEN
      INSERT INTO episoden (user_id, beginn, ende, gefestigt_am) VALUES (m.user_id, m.created_at, m.created_at, now()) RETURNING id INTO ep;
    ELSE
      UPDATE episoden SET ende = m.created_at WHERE id = ep;
    END IF;
    UPDATE chat_messages SET episode_id = ep WHERE id = m.id;
    wer := m.user_id; letzte := m.created_at;
  END LOOP;
END $$;

-- Eigenes Tageslimit fürs Festigen (und fürs Aufräumen aus 047, damit die Reihenfolge der Migrationen egal ist)
ALTER TABLE ai_usage DROP CONSTRAINT IF EXISTS ai_usage_kind_check;
ALTER TABLE ai_usage ADD CONSTRAINT ai_usage_kind_check CHECK (kind IN ('gespraech', 'kennenlernen', 'lesen', 'entwurf', 'aufraeumen', 'festigen'));
