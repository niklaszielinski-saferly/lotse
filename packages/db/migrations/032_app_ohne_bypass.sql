-- Abschluss Datenbankschutz: Die App-Rolle lotse_system umgeht RLS nicht mehr.
-- Was wirklich über Personen hinweg laufen muss (Hintergrundläufe, Anmeldung, Stripe, Betreiber-Ansichten,
-- Beitreten per Code), läuft ausdrücklich über die eigene Rolle lotse_server und deren Pool (createServerPool).
-- Eine Abfrage über den normalen App-Pool ohne Person dahinter sieht in Tabellen mit RLS damit nichts
-- und bricht mit einem Fehler ab, statt still alle Zeilen zu liefern.

DO $r$ BEGIN
  CREATE ROLE lotse_server NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL;
END $r$;
GRANT lotse_app TO lotse_server;
GRANT USAGE ON SCHEMA public TO lotse_server;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lotse_server;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO lotse_server;
REVOKE UPDATE, DELETE ON action_log FROM lotse_server;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lotse_server;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO lotse_server;
GRANT EXECUTE ON FUNCTION lotse_im_haushalt(uuid), lotse_im_vorhaben(uuid), lotse_haushalt_leute(uuid), lotse_vorhaben_leute(uuid) TO lotse_server;

ALTER ROLE lotse_system NOBYPASSRLS;
