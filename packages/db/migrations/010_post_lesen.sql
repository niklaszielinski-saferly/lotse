-- Post lesen: Lotse liest Briefe, PDFs, Fotos und Mails mit der KI.
-- Fehlversuche werden gezählt, damit ein kaputtes Dokument nicht endlos neu versucht wird.

ALTER TABLE documents
  ADD COLUMN read_attempts int NOT NULL DEFAULT 0,
  ADD COLUMN read_error    text,
  ADD COLUMN read_at       timestamptz;

CREATE INDEX documents_waiting ON documents (user_id, received_at) WHERE status = 'wartet_auf_ki';
