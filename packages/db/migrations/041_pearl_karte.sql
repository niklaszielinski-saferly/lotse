-- Pearl-Karte: das eigene Profil ist ein Fingerabdruck aus dem Netz (gezeichnet im Browser aus Bereichen und Mengen, nie aus Inhalten).
-- Zwei Pearls verbinden sich über einen kurzlebigen Code. Verbunden heißt: man sieht die Karte des anderen, kann gemeinsame
-- Vorhaben anlegen und Termine finden (nur frei oder belegt). Kein Feed, keine Nachrichten.
-- Wie die Karte aussieht und welche Bereiche sie zeigt, steht in users.preferences.karte.

-- Code zum Verbinden: einer je Person, läuft nach kurzer Zeit ab. Gespeichert wird nur der Hash.
CREATE TABLE pearl_codes (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash  text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);

-- a hat den Code gezeigt, b hat ihn eingegeben. Jede Seite gibt ihren Kalender (nur frei/belegt) selbst frei.
CREATE TABLE pearl_verbindungen (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  a           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  b           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  a_kalender  boolean NOT NULL DEFAULT true,
  b_kalender  boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (a <> b)
);
CREATE UNIQUE INDEX pearl_verbindungen_paar ON pearl_verbindungen (least(a, b), greatest(a, b));
CREATE INDEX ON pearl_verbindungen (b);

-- Terminvorschläge zwischen zwei verbundenen Pearls. Beim Zusagen legt der Server bei beiden einen Termin an.
CREATE TABLE pearl_vorschlaege (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  verbindung_id uuid NOT NULL REFERENCES pearl_verbindungen(id) ON DELETE CASCADE,
  von           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  titel         text NOT NULL,
  beginn        timestamptz NOT NULL,
  ende          timestamptz NOT NULL,
  status        text NOT NULL DEFAULT 'offen' CHECK (status IN ('offen','zugesagt','abgelehnt')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (ende > beginn)
);
CREATE INDEX ON pearl_vorschlaege (verbindung_id);

CREATE FUNCTION lotse_in_verbindung(vid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $f$ SELECT EXISTS (SELECT 1 FROM pearl_verbindungen WHERE id = vid AND lotse_ich() IN (a, b)) $f$;
REVOKE ALL ON FUNCTION lotse_in_verbindung(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lotse_in_verbindung(uuid) TO lotse_app, lotse_system;

ALTER TABLE pearl_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE pearl_codes FORCE ROW LEVEL SECURITY;
CREATE POLICY eigen ON pearl_codes USING (user_id = lotse_ich()) WITH CHECK (user_id = lotse_ich());
GRANT SELECT, INSERT, UPDATE, DELETE ON pearl_codes TO lotse_app;

-- Verbindungen: beide Seiten sehen und lösen sie, ändern darf jede nur die eigene Freigabe (prüft die App). Anlegen macht der Server.
ALTER TABLE pearl_verbindungen ENABLE ROW LEVEL SECURITY;
ALTER TABLE pearl_verbindungen FORCE ROW LEVEL SECURITY;
CREATE POLICY beteiligt ON pearl_verbindungen FOR SELECT USING (lotse_ich() IN (a, b));
CREATE POLICY beteiligt_aendern ON pearl_verbindungen FOR UPDATE USING (lotse_ich() IN (a, b)) WITH CHECK (lotse_ich() IN (a, b));
CREATE POLICY beteiligt_loesen ON pearl_verbindungen FOR DELETE USING (lotse_ich() IN (a, b));
GRANT SELECT, UPDATE, DELETE ON pearl_verbindungen TO lotse_app;

ALTER TABLE pearl_vorschlaege ENABLE ROW LEVEL SECURITY;
ALTER TABLE pearl_vorschlaege FORCE ROW LEVEL SECURITY;
CREATE POLICY beteiligt ON pearl_vorschlaege FOR SELECT USING (lotse_in_verbindung(verbindung_id));
CREATE POLICY vorschlagen ON pearl_vorschlaege FOR INSERT WITH CHECK (lotse_in_verbindung(verbindung_id) AND von = lotse_ich());
CREATE POLICY beteiligt_aendern ON pearl_vorschlaege FOR UPDATE USING (lotse_in_verbindung(verbindung_id)) WITH CHECK (lotse_in_verbindung(verbindung_id));
GRANT SELECT, INSERT, UPDATE ON pearl_vorschlaege TO lotse_app;
