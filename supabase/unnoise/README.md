# Unnoise (B2C) – Supabase-Projekt "unnoise", Frankfurt

Getrennt von Saferly. Migrationen in `migrations/`, Edge Function in `../functions/unnoise-waitlist`.

Vault-Secrets im Projekt "unnoise":
- `unnoise_resend_api_key` – Resend, nur Senden (Double-Opt-in-Mail)
- `unnoise_resend_events_key` – Resend, Full Access (Event `waitlist.confirmed`, Abmeldung)
