-- Begleiten: Jemand, dem du vertraust (Kind, Partner, Freundin), sieht, was bei dir wichtig ist.
-- Nur du lädst ein, nur du bestimmst, wie viel er sieht, beide können jederzeit beenden.
-- Verknüpfungen liest nur der Server (Eigentümer-Rolle), nie die App-Rolle direkt.

CREATE TABLE care_invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash   text NOT NULL UNIQUE,
  scope       text NOT NULL CHECK (scope IN ('wichtiges','alles')),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE care_links (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- wird begleitet
  helper_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- begleitet
  scope       text NOT NULL CHECK (scope IN ('wichtiges','alles')),
  status      text NOT NULL DEFAULT 'aktiv' CHECK (status IN ('aktiv','beendet')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  ended_at    timestamptz,
  CHECK (owner_id <> helper_id)
);
CREATE UNIQUE INDEX care_links_aktiv ON care_links (owner_id, helper_id) WHERE status = 'aktiv';

-- „Ich kümmere mich": sichtbar für beide
CREATE TABLE care_claims (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id       uuid NOT NULL REFERENCES care_links(id) ON DELETE CASCADE,
  owner_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  helper_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  helper_name   text NOT NULL,
  obligation_id uuid NOT NULL REFERENCES obligations(id) ON DELETE CASCADE,
  note          text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (link_id, obligation_id)
);
ALTER TABLE care_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_claims FORCE ROW LEVEL SECURITY;
CREATE POLICY own_or_helper ON care_claims FOR SELECT
  USING (owner_id = current_setting('app.user_id')::uuid OR helper_id = current_setting('app.user_id')::uuid);
GRANT SELECT ON care_claims TO lotse_app;
