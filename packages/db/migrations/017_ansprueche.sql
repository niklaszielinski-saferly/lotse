-- Anspruchs-Check: Leistungen, die dir zustehen könnten, laufen als eigene Art im Geld-Radar.
ALTER TABLE geld_funde DROP CONSTRAINT geld_funde_art_check;
ALTER TABLE geld_funde ADD CONSTRAINT geld_funde_art_check
  CHECK (art IN ('doppelt','preiserhoehung','gebuehren','mahngebuehr','bestandskunde','anspruch'));
