-- Kennenlernen mit KI: Fragen, die Lotse selbst formuliert, landen in derselben Tabelle.
-- source: 'baum' = feste Fragekarte, 'ki' = von der KI gestellt (question_id beginnt mit 'ki-').
-- label: kurze Beschriftung fürs Netz, private: im Netz nur das Thema zeigen.
ALTER TABLE profile_answers
  ADD COLUMN source  text    NOT NULL DEFAULT 'baum' CHECK (source IN ('baum', 'ki')),
  ADD COLUMN label   text,
  ADD COLUMN private boolean NOT NULL DEFAULT false;
