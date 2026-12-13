-- Creator-Partnerprogramm: keine Fixgage. Wer über einen Creator-Code kommt, spart 10 % in den ersten 12 Monaten,
-- der Creator bekommt 10 % von dem, was diese Person in ihren ersten 12 Monaten netto zahlt.
-- Nur der Server schreibt hier (kein Zugriff für lotse_app), der Betreiber verwaltet über die API.

CREATE TABLE partner (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{3,20}$'),  -- öffentlich, z. B. LENA
  name             text NOT NULL,                                           -- wie der Creator in der App genannt wird
  kontakt          text,                                                    -- E-Mail oder Handle, nur für den Betreiber
  notiz            text,
  einblick_hash    text NOT NULL UNIQUE,                                    -- Link, über den der Creator seine Zahlen sieht
  -- Beta: so viele Menschen kommen mit dem Code direkt in die Beta (0 = keine)
  beta_plaetze     int NOT NULL DEFAULT 0 CHECK (beta_plaetze BETWEEN 0 AND 1000),
  beta_welle       int CHECK (beta_welle BETWEEN 0 AND 20),
  vertrag_am       date,                                                    -- Partnervertrag unterschrieben
  pausiert_at      timestamptz,                                             -- Code nimmt niemanden Neues mehr an
  created_at       timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE partner ENABLE ROW LEVEL SECURITY;

-- Wer über welchen Creator kam. Bleibt fest, sobald das erste Abo gebucht ist.
ALTER TABLE users ADD COLUMN partner_id uuid REFERENCES partner(id) ON DELETE SET NULL, ADD COLUMN partner_seit timestamptz;

-- Eine Zeile je bezahlter Rechnung. user_id wird beim Löschen eines Kontos leer, der Betrag bleibt für die Buchhaltung.
CREATE TABLE partner_provisionen (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id       uuid NOT NULL REFERENCES partner(id) ON DELETE RESTRICT,
  user_id          uuid REFERENCES users(id) ON DELETE SET NULL,
  stripe_invoice   text NOT NULL UNIQUE,
  monat_nr         int NOT NULL CHECK (monat_nr BETWEEN 1 AND 12),
  netto_cent       int NOT NULL CHECK (netto_cent >= 0),
  provision_cent   int NOT NULL CHECK (provision_cent >= 0),
  bezahlt_am       timestamptz NOT NULL,
  faellig_ab       timestamptz NOT NULL,   -- 30 Tage später: Widerruf und Rückbuchungen abwarten
  storniert_at     timestamptz,
  ausgezahlt_at    timestamptz,
  auszahlung_ref   text,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON partner_provisionen (partner_id, ausgezahlt_at);
CREATE INDEX ON partner_provisionen (user_id);
ALTER TABLE partner_provisionen ENABLE ROW LEVEL SECURITY;
