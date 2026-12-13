-- Freigegebener Bereich der Pearl: was Verbundene sehen dürfen. Nichts ist von selbst sichtbar, alles einzeln freigegeben,
-- nur für Verbundene, nie öffentlich. Schalter und kurze Texte (woran ich arbeite, Empfehlungen, gut zu wissen) stehen in
-- users.preferences.freigabe. Gelesen wird die Freigabe eines anderen nur über den Server, nach Prüfung der Verbindung.

-- Wunschliste: Ideen, die du selbst einträgst oder die Pearl vorschlägt
CREATE TABLE pearl_wuensche (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  titel      text NOT NULL,
  quelle     text NOT NULL DEFAULT 'du' CHECK (quelle IN ('du', 'pearl')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON pearl_wuensche (user_id);
ALTER TABLE pearl_wuensche ENABLE ROW LEVEL SECURITY;
ALTER TABLE pearl_wuensche FORCE ROW LEVEL SECURITY;
CREATE POLICY eigen ON pearl_wuensche USING (user_id = lotse_ich()) WITH CHECK (user_id = lotse_ich());
GRANT SELECT, INSERT, UPDATE, DELETE ON pearl_wuensche TO lotse_app;

-- Wer einen Wunsch verschenkt: sieht nur, wer ihn vergeben hat. Die Person mit der Wunschliste sieht nie, wer.
CREATE TABLE pearl_wunsch_vergeben (
  wunsch_id  uuid PRIMARY KEY REFERENCES pearl_wuensche(id) ON DELETE CASCADE,
  von        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE pearl_wunsch_vergeben ENABLE ROW LEVEL SECURITY;
ALTER TABLE pearl_wunsch_vergeben FORCE ROW LEVEL SECURITY;
CREATE POLICY eigen ON pearl_wunsch_vergeben USING (von = lotse_ich()) WITH CHECK (von = lotse_ich());
GRANT SELECT, DELETE ON pearl_wunsch_vergeben TO lotse_app;

-- Album in einem gemeinsamen Vorhaben: nur für die, die dabei sind. Dateien verschlüsselt, an das Vorhaben gebunden.
CREATE TABLE vorhaben_fotos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vorhaben_id uuid NOT NULL REFERENCES vorhaben(id) ON DELETE CASCADE,
  von         uuid REFERENCES users(id) ON DELETE SET NULL,
  storage_key text NOT NULL,
  mime_type   text NOT NULL,
  size_bytes  int NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON vorhaben_fotos (vorhaben_id);
ALTER TABLE vorhaben_fotos ENABLE ROW LEVEL SECURITY;
ALTER TABLE vorhaben_fotos FORCE ROW LEVEL SECURITY;
CREATE POLICY mitglied ON vorhaben_fotos USING (lotse_im_vorhaben(vorhaben_id)) WITH CHECK (lotse_im_vorhaben(vorhaben_id));
GRANT SELECT, INSERT, DELETE ON vorhaben_fotos TO lotse_app;
