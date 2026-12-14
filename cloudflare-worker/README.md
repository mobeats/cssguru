# CSSGuru analyze-design — Cloudflare Worker

This directory contains the Cloudflare Worker used by CSSGuru for image analysis. The Worker is deployed separately at:

`https://cssguru-analyze-design.mobeats.workers.dev`

The frontend change in this branch sends image-analysis requests to that Worker. The production GitHub Pages site uses the code on `main`; it will switch to the Worker only after this pull request is merged and the Pages deployment completes.

## Supabase status and fallback

- The existing Supabase Edge Function `analyze-design` is retained unchanged.
- The frontend in this branch calls the Cloudflare Worker only.
- There is **no automatic fallback** to Supabase if the Worker request fails. To return to Supabase, the frontend endpoint must be changed back manually.
- Keep the Supabase function available until the Cloudflare integration has been verified in production.

## Local development

Requirements: Node.js 22+ and npm.

```bash
cd cloudflare-worker
npm install
npm run typecheck
npm run dev
```

For local development, create a `.dev.vars` file (this file is ignored by Git) containing:

```dotenv
OPENAI_API_KEY=your_openai_api_key
```

## Deploying the Worker

The Worker is already deployed. To deploy a later code change:

```bash
npx wrangler login
npx wrangler secret put OPENAI_API_KEY
npx wrangler deploy
```

Wrangler prompts for the secret value. Never put the API key in source files, `wrangler.toml`, the frontend, or committed files.

## API contract

- `OPTIONS`: CORS preflight.
- `POST`: JSON body containing an `image` data URL.
- Success response: `files`, `assets`, `assetWarnings`, and `imageRegions`.
- Error response: JSON object with an `error` string.

Allowed browser origins are `https://cssguru.de` and `https://www.cssguru.de`.

## Operational checks

The Worker calls the OpenAI API and may download and bundle image assets. A successful basic image request does not guarantee every image-heavy design will stay within the Cloudflare account's CPU and resource limits. After publishing, test representative small and large screenshots and designs containing external images. Check Cloudflare Workers Logs for CPU-time or resource-limit errors.

The OpenAI API key is stored as the Cloudflare Worker secret `OPENAI_API_KEY`. Keep it valid; if it expires or is revoked, update the Worker secret and verify an image-analysis request again.
