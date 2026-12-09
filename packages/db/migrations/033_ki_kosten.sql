-- KI-Kosten: neben der Zahl der Aufrufe auch Tokens und Euro je Person, Tag und Bereich.
-- Daraus ergeben sich das Gesamtbudget pro Tag und Monat und die Übersicht für den Betreiber.
-- ai_usage hat schon Row Level Security (nur eigene Zeilen); die Summen über alle bildet der Server.
ALTER TABLE ai_usage
  ADD COLUMN input_tokens       bigint NOT NULL DEFAULT 0,
  ADD COLUMN output_tokens      bigint NOT NULL DEFAULT 0,
  ADD COLUMN cache_read_tokens  bigint NOT NULL DEFAULT 0,
  ADD COLUMN cache_write_tokens bigint NOT NULL DEFAULT 0,
  -- Kosten in Mikro-Euro (1 € = 1.000.000), zum Preis und Kurs des Aufrufs
  ADD COLUMN kosten_mikroeur    bigint NOT NULL DEFAULT 0;

CREATE INDEX ai_usage_tag ON ai_usage (day);

-- „Pearl zurücksetzen“ löscht die eigenen Gespräche im Namen der Person (Row Level Security: nur eigene Zeilen)
GRANT DELETE ON chat_messages TO lotse_app;
