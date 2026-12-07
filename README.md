# Lotse

Adaptiver KI-Life-Manager, Arbeitstitel. Jarvis versteht, organisiert und managt den Alltag eines Menschen und handelt nur nach Freigabe.

Konzept und Bauplan: siehe Konzeptpapier „Jarvis als Produkt“ im Projekt.

## Grundsätze

- **Getrennt von Niklas' Jarvis.** Eigenes Repo, eigene Container, eigene Datenbank, eigene Subdomain, eigene API-Schlüssel. Keine Daten fließen zwischen den Systemen.
- **Mehrnutzerfähig von Anfang an.** Jede Tabelle hat `user_id`, Postgres Row Level Security erzwingt die Trennung.
- **Nichts verlässt das System ohne Freigabe.** Aktionen laufen nur mit gültigem Freigabe-Token.
- **Jeder Fakt kennt seine Quelle.** Erkanntes verweist auf Dokument und Stelle.

## Aufbau

| Ordner | Inhalt |
| --- | --- |
| `apps/api` | HTTP-API (Node 22, TypeScript, Fastify) |
| `packages/db` | Datenmodell des Lebensgraphen und Migrationen (PostgreSQL 16 + pgvector) |
| `deploy` | Docker Compose für Staging auf dem Server |
| `docs` | Architektur und Entscheidungen |

## Lokal starten

```bash
cp .env.example .env   # Werte setzen
docker compose -f deploy/docker-compose.staging.yml --env-file .env up -d --build
curl http://127.0.0.1:4100/health
```

## MVP-Reihenfolge (10 Wochen)

1. Woche 1–2: Grundgerüst, Anmeldung, Mandantentrennung, Staging
2. Woche 2–4: Lebensgraph, Dokumenteingang per Foto und PDF, Einordnung mit Quelle
3. Woche 4–6: Mail-Anbindung, Fristen, Ampel und Morgen-Briefing
4. Woche 6–7: Onboarding-Gespräch, entstehende Lebensbereiche
5. Woche 7–9: Freigabe-Karten, Mailversand, Aktionsprotokoll, Gespräch
6. Woche 9–10: Niklas als erster Testnutzer, dann 10 Testnutzer
