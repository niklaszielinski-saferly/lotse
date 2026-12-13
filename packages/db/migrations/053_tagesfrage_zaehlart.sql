-- „Gibt's was Neues?“ bekommt eine eigene Zählart: eine Antwort am Tag frisst weder Tages- noch Kennenlern-Gespräche.
ALTER TABLE ai_usage DROP CONSTRAINT IF EXISTS ai_usage_kind_check;
ALTER TABLE ai_usage ADD CONSTRAINT ai_usage_kind_check
  CHECK (kind IN ('gespraech','kennenlernen','lesen','entwurf','aufraeumen','festigen','tagesfrage'));
