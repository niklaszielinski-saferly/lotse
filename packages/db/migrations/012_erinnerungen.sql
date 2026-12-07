-- Erinnerung am Vortag einer Frist: einmal pro Frist, danach nicht wieder.
ALTER TABLE obligations ADD COLUMN reminded_at timestamptz;
