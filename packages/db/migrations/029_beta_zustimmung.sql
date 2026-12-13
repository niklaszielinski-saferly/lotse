-- Beta: Zeitpunkt, zu dem jemand Beta-Bedingungen und Datenschutzerklärung zugestimmt hat (Nachweis).
ALTER TABLE users ADD COLUMN bedingungen_at timestamptz;
