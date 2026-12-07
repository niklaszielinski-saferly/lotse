# Architektur

Fünf Schichten: Quellen → Verstehen → Lebensgraph → Planen → Handeln. Zwischen Planen und Handeln steht immer die Freigabe durch den Menschen.

## Entscheidungen

| Nr. | Entscheidung | Grund |
| --- | --- | --- |
| 1 | Eigenes Repo und eigenes Staging, getrennt von Niklas' Jarvis | Echte Fristen dürfen nie durch Experimente gefährdet werden |
| 2 | PostgreSQL mit Row Level Security pro Nutzer | Mandantentrennung in der Datenbank erzwingen, nicht nur im Code |
| 3 | pgvector in derselben Datenbank | Ein System statt zwei für das MVP |
| 4 | Node 22 + TypeScript + Fastify | Schnell, verbreitet, gut für KI-Anbindung |
| 5 | Modellmix: Haiku einordnen, Sonnet Gespräch, Opus Autopilot und Entwürfe | Kosten pro Nutzer um 10 € im Monat halten |
| 6 | Proposals + unveränderliches action_log | Nichts ohne Freigabe, alles nachvollziehbar |

## Wechsel von Jarvis zu Lotse

Beide laufen parallel. Sobald Lotse alles kann, was Jarvis heute für Niklas leistet, werden seine Daten per einmaligem Import übernommen und Jarvis abgeschaltet.
