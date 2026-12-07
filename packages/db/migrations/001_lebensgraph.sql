-- Lotse: Datenmodell des Lebensgraphen
-- Jede Zeile gehört genau einem Nutzer. Row Level Security erzwingt die Trennung:
-- Die App setzt pro Anfrage `SET LOCAL app.user_id = '<uuid>'` und verbindet sich als Rolle lotse_app.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  display_name  text,
  autonomy_tier text NOT NULL DEFAULT 'versteht'
                CHECK (autonomy_tier IN ('versteht','organisiert','managt','concierge')),
  preferences   jsonb NOT NULL DEFAULT '{}'::jsonb,  -- Ton, Dichte, Ruhemodus, Sprache
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Lebensbereiche entstehen aus dem Graphen und sind frei benennbar
CREATE TABLE life_areas (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        text NOT NULL,
  description text,
  state       text NOT NULL DEFAULT 'aktiv' CHECK (state IN ('vorgeschlagen','aktiv','ruhend','abgeschlossen','ausgeblendet')),
  created_by  text NOT NULL DEFAULT 'jarvis' CHECK (created_by IN ('jarvis','nutzer')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Menschen und Organisationen im Leben des Nutzers
CREATE TABLE actors (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('person','organisation','behoerde')),
  name         text NOT NULL,
  contact      jsonb NOT NULL DEFAULT '{}'::jsonb,
  life_area_id uuid REFERENCES life_areas(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Briefe, Mails, Bescheide, Verträge, Kontoauszüge
CREATE TABLE documents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source       text NOT NULL CHECK (source IN ('foto','pdf','mail','scan','upload')),
  source_ref   text,                -- z. B. Message-ID der Mail
  sender_id    uuid REFERENCES actors(id) ON DELETE SET NULL,
  received_at  timestamptz NOT NULL DEFAULT now(),
  title        text,
  storage_key  text,                -- verschlüsselte Datei im Objektspeicher
  text_content text,
  summary      text,                -- Erklärung in einfacher Sprache
  urgency      text CHECK (urgency IN ('gruen','gelb','rot')),
  life_area_id uuid REFERENCES life_areas(id) ON DELETE SET NULL,
  embedding    vector(1024),
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Was jemand wem schuldet: Fristen, Zahlungen, Kündigungstermine, Rückrufe
CREATE TABLE obligations (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('frist','zahlung','kuendigung','termin','antwort','sonstiges')),
  title         text NOT NULL,
  due_at        timestamptz,
  amount_cents  bigint,
  counterparty  uuid REFERENCES actors(id) ON DELETE SET NULL,
  status        text NOT NULL DEFAULT 'offen' CHECK (status IN ('offen','erledigt','verpasst','verworfen')),
  -- Quelle: woher Jarvis das weiß
  source_document_id uuid REFERENCES documents(id) ON DELETE SET NULL,
  source_excerpt     text,
  life_area_id  uuid REFERENCES life_areas(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Ziele des Nutzers
CREATE TABLE goals (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        text NOT NULL,
  life_area_id uuid REFERENCES life_areas(id) ON DELETE SET NULL,
  status       text NOT NULL DEFAULT 'aktiv',
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Vorschläge von Jarvis, die der Nutzer freigibt (Ja, Ändern, Nein)
CREATE TABLE proposals (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_kind   text NOT NULL CHECK (action_kind IN ('mail_senden','brief_senden','termin_eintragen','kuendigung','zahlung_vorbereiten','ablegen')),
  title         text NOT NULL,
  reason        text NOT NULL,      -- warum Jarvis das vorschlägt
  payload       jsonb NOT NULL,     -- genau das, was rausgehen würde
  obligation_id uuid REFERENCES obligations(id) ON DELETE SET NULL,
  status        text NOT NULL DEFAULT 'offen' CHECK (status IN ('offen','freigegeben','geaendert','abgelehnt','ausgefuehrt','fehlgeschlagen')),
  approved_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Unveränderliches Protokoll von allem, was Jarvis getan hat
CREATE TABLE action_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  proposal_id uuid REFERENCES proposals(id) ON DELETE SET NULL,
  action_kind text NOT NULL,
  detail      jsonb NOT NULL,
  result      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON documents (user_id, received_at DESC);
CREATE INDEX ON obligations (user_id, status, due_at);
CREATE INDEX ON proposals (user_id, status);

-- Mandantentrennung
CREATE ROLE lotse_app NOLOGIN;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['life_areas','actors','documents','obligations','goals','proposals','action_log'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY own_rows ON %I USING (user_id = current_setting('app.user_id')::uuid) WITH CHECK (user_id = current_setting('app.user_id')::uuid)$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO lotse_app', t);
  END LOOP;
END $$;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
CREATE POLICY own_user ON users USING (id = current_setting('app.user_id')::uuid);
GRANT SELECT, UPDATE ON users TO lotse_app;
-- Das Protokoll darf nur ergänzt werden
REVOKE UPDATE, DELETE ON action_log FROM lotse_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO lotse_app;
