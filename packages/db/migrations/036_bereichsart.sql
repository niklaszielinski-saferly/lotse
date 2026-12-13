-- Ein Bereichssystem: Jede Person hat ihre eigenen Lebensbereiche mit freien Namen (Promotion, Kunden, Garten …).
-- Damit Farben, Ziele und Einwilligungen trotzdem einheitlich funktionieren, gehört jeder Bereich zu einer von
-- acht Grundarten. Die Art legt nur Farbe und Regeln fest; was die Person sieht, ist immer ihr eigener Name.
ALTER TABLE life_areas
  ADD COLUMN grundart text CHECK (grundart IN ('arbeit','lernen','geld','wohnen','gesundheit','menschen','freizeit','unterwegs'));

-- Rät die Art aus dem Namen: erst der ganze Name, dann das erste Wort, das passt. Unbekanntes bleibt leer (neutral).
CREATE OR REPLACE FUNCTION bereich_art(name text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  w text;
  m CONSTANT jsonb := '{
    "arbeit":"arbeit","job":"arbeit","beruf":"arbeit","karriere":"arbeit","kunden":"arbeit","firma":"arbeit","selbstständigkeit":"arbeit","nebenjob":"arbeit","bewerbung":"arbeit","bewerbungen":"arbeit","praktikum":"arbeit","lehre":"arbeit",
    "lernen":"lernen","ausbildung":"lernen","studium":"lernen","uni":"lernen","universität":"lernen","hochschule":"lernen","schule":"lernen","promotion":"lernen","phd":"lernen","doktorarbeit":"lernen","master":"lernen","bachelor":"lernen","weiterbildung":"lernen","kurse":"lernen","sprachen":"lernen","ziele":"lernen",
    "geld":"geld","finanzen":"geld","steuern":"geld","sparen":"geld","versicherung":"geld","versicherungen":"geld","kredit":"geld","bank":"geld","rente":"geld","verträge":"geld","rechnungen":"geld",
    "wohnen":"wohnen","zuhause":"wohnen","wohnung":"wohnen","haus":"wohnen","haushalt":"wohnen","miete":"wohnen","energie":"wohnen","umzug":"wohnen","garten":"wohnen",
    "gesundheit":"gesundheit","sport":"gesundheit","fitness":"gesundheit","ernährung":"gesundheit","vorsorge":"gesundheit","körper":"gesundheit","laufen":"gesundheit","therapie":"gesundheit",
    "menschen":"menschen","familie":"menschen","kinder":"menschen","kind":"menschen","enkel":"menschen","eltern":"menschen","freunde":"menschen","partnerschaft":"menschen","beziehung":"menschen","hochzeit":"menschen","pflege":"menschen",
    "freizeit":"freizeit","hobby":"freizeit","hobbys":"freizeit","urlaub":"freizeit","haustier":"freizeit","musik":"freizeit","verein":"freizeit","erleben":"freizeit",
    "unterwegs":"unterwegs","mobilität":"unterwegs","auto":"unterwegs","reisen":"unterwegs","dokumente":"unterwegs","pendeln":"unterwegs"
  }';
BEGIN
  IF name IS NULL THEN RETURN NULL; END IF;
  IF m ? lower(trim(name)) THEN RETURN m ->> lower(trim(name)); END IF;
  FOREACH w IN ARRAY regexp_split_to_array(lower(name), '[^[:alpha:]]+') LOOP
    IF w <> '' AND m ? w THEN RETURN m ->> w; END IF;
  END LOOP;
  RETURN NULL;
END $$;

-- Wer einen Bereich ohne Art anlegt (Briefe, Kennenlernen, eigene Eingabe), bekommt die geratene Art.
CREATE OR REPLACE FUNCTION life_areas_art() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.grundart IS NULL THEN NEW.grundart := bereich_art(NEW.name); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER life_areas_art BEFORE INSERT OR UPDATE OF name ON life_areas FOR EACH ROW EXECUTE FUNCTION life_areas_art();

UPDATE life_areas SET grundart = bereich_art(name) WHERE grundart IS NULL;

-- Ziele hängen ab jetzt an den eigenen Bereichen statt an einer festen Liste.
ALTER TABLE ziele ADD COLUMN life_area_id uuid REFERENCES life_areas(id) ON DELETE SET NULL;

-- Bestehende Ziele umziehen: in einen vorhandenen Bereich gleicher Art, sonst einen anlegen (Name wie bisher angezeigt).
DO $$
DECLARE z record; aid uuid; zart text; zname text;
BEGIN
  FOR z IN SELECT id, user_id, bereich FROM ziele WHERE bereich IS NOT NULL AND life_area_id IS NULL LOOP
    zart := CASE z.bereich WHEN 'geld' THEN 'geld' WHEN 'koerper' THEN 'gesundheit' WHEN 'karriere' THEN 'arbeit' WHEN 'lernen' THEN 'lernen'
                           WHEN 'zuhause' THEN 'wohnen' WHEN 'menschen' THEN 'menschen' WHEN 'erleben' THEN 'freizeit' END;
    zname := CASE z.bereich WHEN 'geld' THEN 'Geld' WHEN 'koerper' THEN 'Gesundheit' WHEN 'karriere' THEN 'Arbeit' WHEN 'lernen' THEN 'Lernen'
                            WHEN 'zuhause' THEN 'Wohnen' WHEN 'menschen' THEN 'Menschen' WHEN 'erleben' THEN 'Freizeit' END;
    SELECT id INTO aid FROM life_areas WHERE user_id = z.user_id AND grundart = zart AND state <> 'ausgeblendet' ORDER BY created_at LIMIT 1;
    IF aid IS NULL THEN
      INSERT INTO life_areas (user_id, name, grundart, created_by) VALUES (z.user_id, zname, zart, 'nutzer') RETURNING id INTO aid;
    END IF;
    UPDATE ziele SET life_area_id = aid WHERE id = z.id;
  END LOOP;
END $$;
-- Die alte Spalte bleibt nur für ein Zurückrollen stehen und wird nicht mehr geschrieben.
COMMENT ON COLUMN ziele.bereich IS 'veraltet seit 036, ersetzt durch life_area_id';
