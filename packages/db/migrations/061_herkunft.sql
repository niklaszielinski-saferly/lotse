-- Woher jemand kommt (14.12.2026, Entscheidung Niklas „Messen und Links jetzt“): ein Wort aus dem Link,
-- mit dem jemand zur Registrierung kam (?von=instagram, ?von=website, ?von=leon). Nichts Persönliches,
-- kein Tracking über die Registrierung hinaus. Leer, wenn der Link nichts mitbrachte.
ALTER TABLE users ADD COLUMN IF NOT EXISTS herkunft text CHECK (herkunft IS NULL OR herkunft ~ '^[a-z0-9._-]{1,40}$');
