-- Aus der App heraus handeln: neben „Erledigt“ steht die passende Handlung (bezahlen, antworten, um Zeit bitten).
-- Was Pearl beim Lesen schon gesehen hat, wird gemerkt, damit Vorlagen ohne neuen KI-Aufruf auskommen.

-- Bezug für Antworten (z. B. „Rechnungsnummer 2026-114, Kundennummer 55120“) und eine Antwortadresse aus dem Brief
ALTER TABLE documents
  ADD COLUMN IF NOT EXISTS bezug      text CHECK (bezug IS NULL OR length(bezug) <= 200),
  ADD COLUMN IF NOT EXISTS antwort_an text CHECK (antwort_an IS NULL OR length(antwort_an) <= 200);

-- Überweisungsdaten einer Zahlung ({ empfaenger, iban, bic, verwendungszweck }), nur mit gültiger IBAN.
-- handlung: was die Person zuletzt aus der App heraus getan hat ({ art, am, bis }), z. B. um Raten gebeten.
ALTER TABLE obligations
  ADD COLUMN IF NOT EXISTS zahlung  jsonb,
  ADD COLUMN IF NOT EXISTS handlung jsonb;
