# Webbuilder

Eine kostenlose Webapp, in der man per KI eigene Websites erstellt. Jeder Nutzer hat genau eine Seite, mit täglichem Token-Limit.

## Aufbau
- `index.html`, `app.js`: Frontend (Anmeldung, Chat, Vorschau), statisch, für GitHub Pages
- `supabase/functions/chat/index.ts`: Edge Function mit KI-Anbindung, Limits und Speicherung

## Einrichtung
1. Supabase-Projekt anlegen. Datenbank-Migration aus dem Projekt ausführen (Tabellen `sites`, `token_usage`, Funktion `add_token_usage`).
2. Im Dashboard unter Authentication: E-Mail-Bestätigung und CAPTCHA mit Turnstile aktivieren.
3. Edge-Function-Secrets setzen: `AI_API_KEY` (NVIDIA-Schlüssel) und optional `AI_BASE_URL`, `AI_MODEL`.
4. Function deployen: `supabase functions deploy chat`
5. In `index.html` den Platzhalter `DEIN_SITE_KEY` durch den Turnstile-Site-Key ersetzen.
6. Auf GitHub Pages veröffentlichen.

## Lokal testen
`python3 -m http.server 8000` im Ordner starten und `http://localhost:8000` öffnen. `localhost` muss in den Turnstile-Hostnamen stehen.

## Sicherheit
Geheime Schlüssel gehören nie ins Repo. Sie liegen nur als Supabase-Secrets.
