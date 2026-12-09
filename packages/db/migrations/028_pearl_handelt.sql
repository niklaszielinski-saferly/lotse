-- Pearl handelt: Kündigungen, Widersprüche, Anträge und Antworten bereitet Pearl als Freigabe vor.
-- Nach dem Ja geht es raus: per Mail aus dem eigenen Postfach, per Brief über einen Versanddienst
-- oder der Nutzer schickt es selbst. Ohne Ja passiert nichts.
ALTER TABLE proposals DROP CONSTRAINT IF EXISTS proposals_action_kind_check;
ALTER TABLE proposals ADD CONSTRAINT proposals_action_kind_check
  CHECK (action_kind IN ('mail_senden','brief_senden','termin_eintragen','kuendigung','zahlung_vorbereiten','ablegen',
                         'widerspruch','antrag','antwort'));
-- 'sendet': Versand läuft gerade. Verhindert, dass ein doppelter Tipp zweimal verschickt.
ALTER TABLE proposals DROP CONSTRAINT IF EXISTS proposals_status_check;
ALTER TABLE proposals ADD CONSTRAINT proposals_status_check
  CHECK (status IN ('offen','freigegeben','geaendert','abgelehnt','ausgefuehrt','fehlgeschlagen','sendet'));
ALTER TABLE proposals ADD COLUMN sent_at timestamptz;
ALTER TABLE proposals ADD COLUMN versand jsonb;          -- Kanal, Empfänger, Message-ID bzw. Auftragsnummer, Prüfsumme des Textes

-- Senden aus dem eigenen Postfach ist eine eigene Erlaubnis, getrennt vom Lesen.
ALTER TABLE mail_accounts ADD COLUMN send_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE mail_accounts ADD COLUMN smtp_host text;
ALTER TABLE mail_accounts ADD COLUMN smtp_port integer;
