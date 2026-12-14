# CSSGuru

CSSGuru wandelt einen Screenshot oder ein Designbild in eine responsive Website um. Unterstützt werden PNG, JPG und WEBP. Das Ergebnis besteht aus HTML, CSS und optional JavaScript, kann in der Browser-Vorschau geprüft und als ZIP exportiert werden.

## Aktuelle Architektur

- **Website / Frontend:** statisches HTML, CSS und JavaScript auf GitHub Pages
- **Domain:** https://cssguru.de
- **KI-Backend:** Cloudflare Worker `cssguru-analyze-design`
- **Worker-URL:** https://cssguru-analyze-design.mobeats.workers.dev
- **KI-Anbieter:** OpenAI API
- **Aktuelles Modell:** `gpt-4.1-mini`
- **Hosting der Website:** GitHub Pages; Domainverwaltung bei Hetzner

Die Bildanalyse von CSSGuru läuft aktuell über den Cloudflare Worker. Die frühere Supabase Edge Function `analyze-design` ist nicht mehr der aktive Analyse-Endpunkt der Website. Supabase wird für den aktuellen Bildanalyse-Ablauf nicht benötigt; vorhandene alte Supabase-Dateien bzw. Funktionen werden dadurch nicht automatisch gelöscht.

## Ablauf der Konvertierung

1. Der Nutzer wählt ein PNG-, JPG- oder WEBP-Bild aus (maximal 12 MB).
2. Beim Klick auf **„In Code umwandeln“** liest das Frontend das Bild ein und sendet es an den Cloudflare Worker.
3. Der Worker ruft die OpenAI API mit dem Bild und dem Design-Prompt auf.
4. Das Modell liefert ein JSON-Objekt mit `index.html`, `styles.css`, optional `script.js` und Bildbereichen (`imageRegions`).
5. Das Frontend schneidet erkannte Bildbereiche aus dem Original-Screenshot aus. Der Worker bündelt zusätzlich erreichbare externe Bilddateien in den Export.
6. Das Frontend zeigt das Ergebnis in einer Vorschau an und erstellt den ZIP-Export im Browser.

CSSGuru speichert die hochgeladenen Screenshots nicht dauerhaft in einem eigenen Datei-Speicher.

## Cloudflare Worker

Der Worker-Code befindet sich in:

`cloudflare-worker/src/index.ts`

Wichtige Einstellungen:

- `model`: OpenAI-Modell, derzeit `gpt-4.1-mini`
- `max_tokens`: maximales Ausgabe-Tokenlimit, derzeit `16000`
- `DESIGN_PROMPT`: Anweisungen zur Rekonstruktion des Designs
- `OPENAI_API_KEY`: serverseitiges Cloudflare Worker Secret

Das Tokenlimit ist eine Obergrenze und keine feste Ausgabemenge. Wenn die API meldet, dass die Ausgabe wegen des Limits abgeschnitten wurde (`finish_reason: "length"`), gibt der Worker eine verständliche Fehlermeldung zurück.

### Secret und Sicherheit

Der OpenAI-Key wird ausschließlich als Cloudflare Worker Secret mit dem Namen `OPENAI_API_KEY` gespeichert. Er darf niemals in das Frontend, in GitHub-Dateien oder in die öffentliche README geschrieben werden.

Ein vorhandenes Secret muss bei normalen Code-Deployments nicht erneut gesetzt werden. Für einen Key-Wechsel wird das Cloudflare Secret aktualisiert; der Schlüssel selbst gehört nicht ins Repository.

Für lokale Tests kann Wrangler eine lokale Datei `.dev.vars` verwenden. Diese Datei darf nicht committed oder veröffentlicht werden.

## Entwicklung und Deployment

Voraussetzungen: Node.js/npm und ein bei Cloudflare angemeldetes Wrangler.

Im Terminal auf dem Entwicklungsrechner:

```bash
cd ~/cssguru-main/cloudflare-worker
npm install
npx wrangler whoami
npx wrangler deploy
```

Der letzte Befehl veröffentlicht den Worker `cssguru-analyze-design`. Das bestehende Secret `OPENAI_API_KEY` bleibt bei einem normalen Code-Deployment erhalten.

Nach dem Deployment sollte die Live-Seite https://cssguru.de mit einem repräsentativen Screenshot getestet werden.

### Frühere Worker-Version wiederherstellen

Cloudflare speichert veröffentlichte Worker-Versionen. Eine frühere Version kann im Cloudflare Dashboard unter **Workers & Pages → cssguru-analyze-design → Deployments** ausgewählt und über **Rollback** wieder aktiviert werden.

Alternativ mit Wrangler:

```bash
npx wrangler rollback <VERSION_ID>
```

Nur eine zuvor veröffentlichte Version auswählen, die nachweislich funktioniert hat. Ein Rollback des Workers setzt nicht automatisch Änderungen am GitHub-Pages-Frontend zurück. Cloudflare beschreibt den Ablauf in der [Rollback-Dokumentation](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).

## Frontend veröffentlichen

Änderungen an den Website-Dateien (zum Beispiel `app.js`, `index.html` oder CSS-Dateien) werden im GitHub-Repository vorgenommen. Die Veröffentlichung der Website erfolgt über GitHub Pages. Ein Worker-Deployment veröffentlicht nicht automatisch Änderungen am Frontend.

## Wichtige Dienste

- **GitHub / GitHub Pages:** Quellcode und Veröffentlichung des Frontends
- **Cloudflare Workers:** serverseitiger Endpunkt für die KI-Anfrage
- **OpenAI API:** Bildanalyse und Erzeugung von HTML/CSS/JavaScript
- **Hetzner:** Domainverwaltung
- **Supabase:** frühere Implementierung der KI-Edge-Function; derzeit nicht im aktiven CSSGuru-Analysepfad

## Hinweise

- API-Schlüssel und andere Geheimnisse niemals in öffentliche Dateien oder ins Frontend schreiben.
- Das Modell und das Ausgabe-Tokenlimit werden im Worker-Code konfiguriert.
- Die ZIP-Datei wird im Browser erstellt; es ist kein zusätzlicher Datei-Server erforderlich.
