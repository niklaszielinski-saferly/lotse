# Backup und Wiederherstellung

## Was gesichert wird

Eine Backup-Datei (`lotse-backup-JJJJ-MM-TT.lotse`) enthält:

- alle Tabellen der Datenbank außer Sitzungen,
- alle Dokumente aus `FILES_DIR` (weiterhin mit `FILES_KEY` verschlüsselt),
- `FILES_KEY` selbst. Ohne ihn wären Dokumente und Postfach-Passwörter nach einem Serververlust verloren.

Die Datei ist mit X25519 + HKDF-SHA256 + AES-256-GCM verschlüsselt. Der Server kennt nur den öffentlichen Schlüssel.
Den privaten Schlüssel bekommt der Betreiber einmalig als **Wiederherstellungscode** (`LOTSE-XXXX-…`) angezeigt.
Wer nur die Datei hat (z. B. in iCloud Drive), kann nichts damit anfangen.

## Einrichten

Unter „Mehr“ → „Backup“ → „Einrichten“ (nur der zuerst registrierte Nutzer, `users.is_admin`).
Lotse zeigt den Wiederherstellungscode und einen Abholschlüssel für einen iOS-Kurzbefehl:

1. Kurzbefehle → Automation → Tageszeit 03:00, täglich, „Sofort ausführen“.
2. „Inhalte von URL abrufen“: `https://<lotse>/api/backup/download`, GET, Header `Authorization: Bearer <Abholschlüssel>`.
3. „Datei sichern“ nach iCloud Drive/Lotse-Backup.

Das Backup wird bei jedem Abruf frisch erzeugt (höchstens 12 pro Stunde). Auf dem Server bleibt nichts liegen.
Im Browser lädt „Backup jetzt herunterladen“ dieselbe Datei.

## Wiederherstellen

In eine **frische, leere** Datenbank (z. B. neuer Server):

```sh
# Lotse-Container mit leerer DB starten lassen oder nur die DB starten, dann:
podman cp lotse-backup-2026-12-08.lotse lotse-staging_api_1:/tmp/b.lotse
podman exec -it lotse-staging_api_1 node dist/restore.js /tmp/b.lotse
```

Das Skript fragt nach dem Wiederherstellungscode (Groß-/Kleinschreibung und Bindestriche egal),
wendet die Migrationen an, spielt Tabellen und Dateien ein und gibt am Ende `FILES_KEY=…` aus.
Diesen Wert unverändert in die `.env` eintragen und die API neu starten. Danach funktionieren
Anmeldung (inkl. Zwei-Faktor), Dokumente und Postfächer wie vorher.

Das Skript bricht ab, wenn die Datenbank schon Nutzer hat oder das Backup Migrationen enthält,
die diese Lotse-Version nicht kennt.
