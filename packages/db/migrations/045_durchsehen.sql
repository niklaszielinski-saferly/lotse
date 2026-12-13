-- Mails durchsehen: jede eingegangene Mail einmal als Karte, nach rechts behalten, nach links aussortieren.
-- Aussortieren löscht nichts, es verschiebt nur nach „Aussortiert“. Aus den Entscheidungen lernt Pearl ohne KI,
-- welche Absender jemand aussortiert, und schreibt das als sichtbare, löschbare Regel in sender_rules.

ALTER TABLE documents
  ADD COLUMN gesehen_am      timestamptz,
  ADD COLUMN wisch           text CHECK (wisch IN ('behalten', 'aussortiert')),
  ADD COLUMN wisch_vorschlag text CHECK (wisch_vorschlag IN ('behalten', 'aussortiert')),
  ADD COLUMN wisch_vorher    text CHECK (wisch_vorher IN ('post', 'newsletter')),
  -- Warum Pearl unsicher ist und die Mail ausdrücklich zum Durchsehen legt, statt sie zu melden (z. B. alt_ohne_frist, alt_dringend).
  -- Setzt das Lesen bei alter Post. NULL heißt: nichts Besonderes.
  ADD COLUMN pruefen_grund   text CHECK (pruefen_grund IS NULL OR length(pruefen_grund) <= 40);

-- Was schon länger da ist oder keine Mail ist, gilt als gesehen. Die letzten 14 Tage Mails bleiben zum Durchsehen.
UPDATE documents SET gesehen_am = created_at WHERE source <> 'mail' OR received_at < now() - interval '14 days';

CREATE INDEX documents_zu_sichten ON documents (user_id, received_at DESC) WHERE gesehen_am IS NULL AND source = 'mail';
CREATE INDEX documents_wisch_absender ON documents (user_id, sender_address) WHERE wisch IS NOT NULL;

-- Woher eine Absender-Regel kommt: von dir (Tipp auf „Ist Werbung“ / „Doch wichtig“) oder aus deinem Wischen gelernt.
-- sender_address kann auch eine ganze Domain sein, dann beginnt sie mit @ (z. B. @news.beispiel.de).
ALTER TABLE sender_rules
  ADD COLUMN quelle text NOT NULL DEFAULT 'du' CHECK (quelle IN ('du', 'wischen')),
  ADD COLUMN belege int NOT NULL DEFAULT 0;
