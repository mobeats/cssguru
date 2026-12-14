# CSSGuru

CSSGuru ist eine Design-zu-Code-Anwendung: Ein PNG-, JPG- oder WEBP-Design wird hochgeladen, durch KI analysiert und in HTML, CSS und JavaScript umgesetzt. Das Ergebnis kann responsiv in der Vorschau geprüft und als ZIP exportiert werden.

## Architektur

- **Website:** https://cssguru.de – GitHub Pages
- **KI-Backend:** Cloudflare Worker `cssguru-analyze-design`
- **Worker-URL:** https://cssguru-analyze-design.mobeats.workers.dev
- **KI-Modell:** OpenAI `gpt-4.1-mini`
- **Secret:** `OPENAI_API_KEY` (nur in Cloudflare)

Supabase wird für die aktuelle Bildanalyse nicht mehr verwendet.

## Worker bearbeiten und deployen

Code: `cloudflare-worker/src/index.ts`

Dort werden Modell, Tokenlimit und Design-Prompt eingestellt. Deployment im Worker-Ordner:

```bash
npm install
npx wrangler deploy
```

Das bestehende Cloudflare-Secret bleibt beim normalen Deployment erhalten.

## Rollback

Eine frühere Version kann im Cloudflare Dashboard unter **Workers & Pages → cssguru-analyze-design → Deployments** wieder aktiviert werden.

**Sicherheit:** API-Keys niemals in GitHub oder im Frontend speichern.
