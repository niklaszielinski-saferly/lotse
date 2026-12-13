-- Ein Tarif (Preiskonzept vom 13.12.2026): Free und Pearl. Lite, Standard und Suite gehen in Pearl auf.
-- Bisher hat niemand gebucht; wer vom Betreiber einen alten Tarif gesetzt bekam, hat jetzt Pearl.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_plan_check;
UPDATE users SET plan = 'pearl' WHERE plan IN ('lite','standard','suite');
ALTER TABLE users ADD CONSTRAINT users_plan_check CHECK (plan IN ('free','pearl'));

-- Preistest A/B entfällt. Die Spalte bleibt vorerst stehen, die App liest sie nicht mehr.
COMMENT ON COLUMN users.preisgruppe IS 'Veraltet seit 046: kein Preistest mehr';

-- Vormerken (früher Gründerplatz) gibt es nur noch für Pearl
ALTER TABLE beta_reservierungen DROP CONSTRAINT IF EXISTS beta_reservierungen_plan_check;
UPDATE beta_reservierungen SET plan = 'pearl' WHERE plan IN ('lite','standard','suite');
ALTER TABLE beta_reservierungen ADD CONSTRAINT beta_reservierungen_plan_check CHECK (plan IN ('pearl'));
