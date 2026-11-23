# tog-broadcast: repository rules

RCCG Throne of Grace broadcast overlays. Brief: `docs/BRIEF.md` (Throne of Grace edition) on top of `docs/BASE-BRIEF-photizo.md`.
Where they differ, `docs/BRIEF.md` wins. Build in the brief's phase order and stop at each phase's acceptance check.

## Deploying
- `main` equals what is live. Cloudflare Workers Builds deploys `main` (build `npm run build`, deploy `npx wrangler deploy`).
- `wrangler.jsonc` must match the live Worker, with `keep_vars: true` and `preview_urls: false`.
- Writes to the Cloudflare dashboard API from browser automation get 403. Don't work around it: use wrangler, the dashboard's own forms, or ask the owner.
- DNS changes on rccgthroneofgracehessleuk.org need the owner's written approval.
- Keep bundled assets small (overlay JS budget: 120 KB gzipped in Lite). Large media goes to R2 (Phase 2).

## Security (never break these)
- Never commit secrets: Hub PIN, Hub tokens, display keys, Cloudflare tokens, API keys. `.dev.vars` is git-ignored.
- The Hub PIN is chosen by the owner at first run and stored only as an scrypt hash. Never write it in code, tests, docs or commits.
- Display links are read-only (128-bit keys, rotatable). Display WebSockets must refuse every write message.
- `/control`, `/api/admin/*` and control WebSockets need a verified Cloudflare Access token (`ACCESS_AUD`) AND Media team membership:
  an active MEDIA department member on the Workers Portal (any level), a portal admin/owner, or a Studio Owner/Developer/Administrator,
  read from tog-website's `tog-site` D1 (`TEAM_DB`, SELECT only, never migrate or write). Same people who see the Studio dock link. The Access policy lets anyone sign in, so the team check
  is the real gate. Missing `ACCESS_AUD` or `TEAM_DB`: 503, never open.
- `DEV_AUTH=local` is for `wrangler dev` only and is ignored once `ACCESS_AUD` is set.
- Escape all text (Preact does); URLs http(s) only; QR codes generated locally.
- On-air location: "Hessle, United Kingdom". No street address or postcode on broadcast graphics.
- Safeguarding: no children's photos by default; a child's name only with the consent tick (#149).
- Don't ship copyrighted lyrics or Bible translations other than KJV. Never fetch stock media from the internet.

## Code
- TypeScript, Preact, plain CSS. No heavy UI libraries. Lite mode animates only `transform` and `opacity`; no backdrop-filter, no WebGL.
- `packages/core` runs everywhere (Worker, Hub, browser): no DOM or Node APIs there except in `client.ts`.
- Checks: `npm test` (bun unit tests), `npm run typecheck`, `npm run build`, then `node tests/e2e/run.mjs` against `wrangler dev`.
