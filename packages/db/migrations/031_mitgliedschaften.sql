-- Datenbankschutz auch für geteilte Daten.
--
-- 1) Die laufende App arbeitet nicht mehr als Superuser, sondern als Rolle lotse_system:
--    darf Zeilen lesen und schreiben (auch über Personen hinweg, z. B. Anmeldung, Stripe, Hintergrundläufe),
--    aber keine Tabellen anlegen, ändern oder löschen, keine Dateien auf dem Server lesen, keine Programme starten.
--    Migrationen und Wiederherstellung laufen weiter mit dem Datenbank-Eigentümer.
-- 2) Haushalt und Vorhaben bekommen Row Level Security nach Mitgliedschaft. Was die App im Namen einer Person
--    abfragt (Rolle lotse_app), sieht nur Haushalte und Vorhaben, in denen diese Person Mitglied ist.
--    Beitreten (per Code), Gründen und das Aufräumen leerer Haushalte/Vorhaben bleiben Aufgabe des Servers.

-- ---------- 1) Rolle für die laufende App ----------
DO $r$ BEGIN
  CREATE ROLE lotse_system NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL;
END $r$;
-- Wer als lotse_system läuft, darf für Anfragen im Namen einer Person auf lotse_app wechseln
GRANT lotse_app TO lotse_system;
GRANT USAGE ON SCHEMA public TO lotse_system;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lotse_system;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO lotse_system;
-- Das Protokoll bleibt auch für den Server nur ergänzbar
REVOKE UPDATE, DELETE ON action_log FROM lotse_system;
-- Tabellen aus künftigen Migrationen bekommen dieselben Rechte automatisch
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lotse_system;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO lotse_system;

-- ---------- 2) Mitgliedschaft als Datenbankregel ----------
-- Hilfsfunktionen laufen mit den Rechten des Eigentümers, damit die Regeln sich nicht gegenseitig aufrufen.
CREATE FUNCTION lotse_ich() RETURNS uuid LANGUAGE sql STABLE
  AS $f$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $f$;

CREATE FUNCTION lotse_im_haushalt(hid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $f$ SELECT EXISTS (SELECT 1 FROM haushalt_mitglieder WHERE haushalt_id = hid AND user_id = lotse_ich()) $f$;

CREATE FUNCTION lotse_im_vorhaben(vid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $f$ SELECT EXISTS (SELECT 1 FROM vorhaben_teilnehmer WHERE vorhaben_id = vid AND user_id = lotse_ich()) $f$;

-- Namen der anderen im selben Haushalt/Vorhaben, ohne dass lotse_app fremde Zeilen in users lesen darf
CREATE FUNCTION lotse_haushalt_leute(hid uuid) RETURNS TABLE (id uuid, display_name text, email text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $f$ SELECT m.user_id, u.display_name, u.email FROM haushalt_mitglieder m JOIN users u ON u.id = m.user_id
          WHERE m.haushalt_id = hid AND lotse_im_haushalt(hid) ORDER BY m.joined_at, m.user_id $f$;

CREATE FUNCTION lotse_vorhaben_leute(vid uuid) RETURNS TABLE (id uuid, rolle text, display_name text, email text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $f$ SELECT t.user_id, t.rolle, u.display_name, u.email FROM vorhaben_teilnehmer t JOIN users u ON u.id = t.user_id
          WHERE t.vorhaben_id = vid AND lotse_im_vorhaben(vid) ORDER BY t.joined_at, t.user_id $f$;

REVOKE ALL ON FUNCTION lotse_im_haushalt(uuid), lotse_im_vorhaben(uuid), lotse_haushalt_leute(uuid), lotse_vorhaben_leute(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lotse_im_haushalt(uuid), lotse_im_vorhaben(uuid), lotse_haushalt_leute(uuid), lotse_vorhaben_leute(uuid) TO lotse_app, lotse_system;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['haushalte','haushalt_mitglieder','haushalt_einladungen','haushalt_posten','haushalt_aufgaben',
                           'vorhaben','vorhaben_teilnehmer','vorhaben_einladungen','vorhaben_schritte','vorhaben_kosten','vorhaben_hinweise'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- Haushalt: lesen und umbenennen nur als Mitglied. Gründen und Auflösen macht der Server.
CREATE POLICY mitglied ON haushalte FOR SELECT USING (lotse_im_haushalt(id));
CREATE POLICY mitglied_aendern ON haushalte FOR UPDATE USING (lotse_im_haushalt(id)) WITH CHECK (lotse_im_haushalt(id));
GRANT SELECT, UPDATE ON haushalte TO lotse_app;

-- Mitglieder: sehen, wer im eigenen Haushalt ist; austreten nur selbst. Beitreten nur über den Server (Code).
CREATE POLICY mitglied ON haushalt_mitglieder FOR SELECT USING (lotse_im_haushalt(haushalt_id));
CREATE POLICY austreten ON haushalt_mitglieder FOR DELETE USING (user_id = lotse_ich());
GRANT SELECT, DELETE ON haushalt_mitglieder TO lotse_app;

CREATE POLICY mitglied ON haushalt_einladungen FOR SELECT USING (lotse_im_haushalt(haushalt_id));
CREATE POLICY einladen ON haushalt_einladungen FOR INSERT WITH CHECK (lotse_im_haushalt(haushalt_id) AND created_by = lotse_ich());
GRANT SELECT, INSERT ON haushalt_einladungen TO lotse_app;

CREATE POLICY mitglied ON haushalt_posten USING (lotse_im_haushalt(haushalt_id)) WITH CHECK (lotse_im_haushalt(haushalt_id));
CREATE POLICY mitglied ON haushalt_aufgaben USING (lotse_im_haushalt(haushalt_id)) WITH CHECK (lotse_im_haushalt(haushalt_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON haushalt_posten, haushalt_aufgaben TO lotse_app;

-- Vorhaben: wie Haushalt
CREATE POLICY mitglied ON vorhaben FOR SELECT USING (lotse_im_vorhaben(id));
CREATE POLICY mitglied_aendern ON vorhaben FOR UPDATE USING (lotse_im_vorhaben(id)) WITH CHECK (lotse_im_vorhaben(id));
GRANT SELECT, UPDATE ON vorhaben TO lotse_app;

CREATE POLICY mitglied ON vorhaben_teilnehmer FOR SELECT USING (lotse_im_vorhaben(vorhaben_id));
CREATE POLICY austreten ON vorhaben_teilnehmer FOR DELETE USING (user_id = lotse_ich());
GRANT SELECT, DELETE ON vorhaben_teilnehmer TO lotse_app;

CREATE POLICY mitglied ON vorhaben_einladungen USING (lotse_im_vorhaben(vorhaben_id)) WITH CHECK (lotse_im_vorhaben(vorhaben_id));
GRANT SELECT, INSERT, UPDATE ON vorhaben_einladungen TO lotse_app;

CREATE POLICY mitglied ON vorhaben_schritte USING (lotse_im_vorhaben(vorhaben_id)) WITH CHECK (lotse_im_vorhaben(vorhaben_id));
CREATE POLICY mitglied ON vorhaben_kosten USING (lotse_im_vorhaben(vorhaben_id)) WITH CHECK (lotse_im_vorhaben(vorhaben_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON vorhaben_schritte, vorhaben_kosten TO lotse_app;

-- Pearls private Hinweise: nur die eigenen, neue nur zu Vorhaben, bei denen man dabei ist
CREATE POLICY eigene ON vorhaben_hinweise USING (user_id = lotse_ich())
  WITH CHECK (user_id = lotse_ich() AND lotse_im_vorhaben(vorhaben_id));
GRANT SELECT, INSERT, DELETE ON vorhaben_hinweise TO lotse_app;
