-- Kapitel im Gespräch: beginnt mit einer Nachricht ein neues Thema, wandert sie in eine eigene Episode.
-- Dafür darf die App die Episode einer eigenen Nachricht ändern (RLS auf chat_messages bleibt).
GRANT UPDATE (episode_id) ON chat_messages TO lotse_app;
