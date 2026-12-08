-- Bezahlen mit Stripe: Stripe ist die Quelle für bezahlte Tarife, users.plan bleibt das, was die App prüft.
-- Kündigen oder Zahlungsausfall setzt nur plan = 'free'. Daten werden dabei nie gelöscht.
ALTER TABLE users
  ADD COLUMN stripe_customer_id text UNIQUE,
  ADD COLUMN abo_id text,
  ADD COLUMN abo_status text,
  ADD COLUMN abo_bis timestamptz,
  ADD COLUMN abo_kuendigt boolean NOT NULL DEFAULT false,
  ADD COLUMN abo_stand bigint;

-- Jedes Webhook-Ereignis nur einmal verarbeiten (Stripe liefert mitunter doppelt).
-- Nur der Server schreibt hier, die App-Rolle sieht die Tabelle nicht.
CREATE TABLE stripe_events (
  id          text PRIMARY KEY,
  typ         text NOT NULL,
  empfangen   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE stripe_events ENABLE ROW LEVEL SECURITY;
