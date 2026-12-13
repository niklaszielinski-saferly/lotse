-- Suche nach Bedeutung: welches Modell den Vektor eines Dokuments erzeugt hat.
-- Vektoren verschiedener Modelle passen nicht zusammen; gesucht wird nur unter gleichem Modell.
ALTER TABLE documents ADD COLUMN embedding_modell text;
