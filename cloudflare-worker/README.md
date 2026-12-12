# CSSGuru analyze-design — Cloudflare Worker (test branch)

This directory contains a first Cloudflare Workers port of the existing Supabase Edge Function.

## Safety

- This Worker is isolated in the `feature/cloudflare-worker` branch.
- The production frontend still calls Supabase.
- No Cloudflare deployment, DNS change, GitHub Pages change, or Supabase change is performed by committing these files.
- The Worker has no custom domain or route configured; the first deployment should use its `workers.dev` URL.

## Local setup

Requirements: Node.js 22+ and npm.

```bash
cd cloudflare-worker
npm install
npm run typecheck
npm run dev
```

Set a local development secret in `.dev.vars` (never commit this file):

```dotenv
OPENAI_API_KEY=your_openai_api_key
```

## First Cloudflare test deployment

After local type-checking and testing:

```bash
npx wrangler login
npx wrangler secret put OPENAI_API_KEY
npx wrangler deploy
```

The secret command prompts for the value. Do not put the key in `wrangler.toml`, source files, GitHub Actions variables exposed to logs, or the frontend.

The resulting `workers.dev` endpoint is the test API. Keep the Supabase endpoint in the production frontend until the Worker has passed the same real-image tests.

## API contract

- `OPTIONS`: CORS preflight.
- `POST`: JSON body `{"image":"data:image/...;base64,..."}`.
- Success: `files`, `assets`, `assetWarnings`, and `imageRegions`.
- Errors: JSON object with an `error` string.

Allowed browser origins are currently `https://cssguru.de` and `https://www.cssguru.de`.

## Important Free-plan test

Cloudflare Workers Free allows 10 ms CPU time per invocation. Network waiting time for OpenAI and remote images does not count, but JSON parsing, Base64 conversion, and asset bundling do. Test with small and large screenshots and with generated external images. Watch Workers Logs for CPU-time and resource-limit errors before considering the frontend switch.

The current implementation intentionally keeps the existing asset-bundling behavior for compatibility. If CPU usage exceeds the Free limit, optimize or simplify image bundling before migration.
