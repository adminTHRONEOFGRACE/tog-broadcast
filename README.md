# TOG Broadcast

Live broadcast graphics for RCCG Throne of Grace, Hessle: lyrics, Scripture, names, announcements, countdowns,
speaker timers and more, on OBS, FreeShow and a Stage screen, all run from one control page.

- Home page: `https://broadcast.rccgthroneofgracehessleuk.org/` (public; tabs to Control and the Broadcast Kit at `https://versatilesaint.github.io/throne-of-grace-freeshow/`)
- Control page: `https://broadcast.rccgthroneofgracehessleuk.org/control` (Studio dock: "Broadcast overlays ↗")
- Screen links: `/o/obs?k=…`, `/o/freeshow?k=…`, `/o/stage?k=…` (copy them from Settings on the control page)

## Status

| Phase | State |
|---|---|
| 0. Setup | Code ready. Needs the owner's Cloudflare steps: `docs/PHASE-0-OWNER-STEPS.md` |
| 1. Engine + core templates | Built and tested locally (see below). Waiting for deployment and the FreeShow transparency test. |
| 2. Full catalogue + library | Not started |
| 3. Offline Hub | Not started |
| 4. Rehearsal and handover | Not started |

Broadcast OS (owner request, 23 Nov 2026): the control page is an OS-style desktop (windows, dock, Search with Ctrl/⌘K,
Calm mode). The guide for every Media team member is built in (Guide button), in `docs/BROADCAST-GUIDE.md`, and as a PDF at
`/control/guide.pdf` (signed in). Guide text lives in `packages/control/guide.ts`; after changing it run `npm run guide` and
re-make the PDF (`public/guide.pdf`, printed from the Guide app).

Camera frames (owner request, 27 Nov 2026): 17 frames in category 6 (#76, #80–93, #239–241), each with a Bold 3D and a Flat look,
adjustable margins, gaps, ratios and window labels. Geometry: `packages/core/frames.ts` (also used for "OBS position" in the
Editor and by the FreeShow link's automatic camera placement). OBS steps: `docs/SETUP-OBS.md` › Camera frames.

FreeShow link (owner request, 23 Nov 2026): Scripture from FreeShow into the OBS lower third (#228), with Follow mode,
Show/Hide, Prev/Next, and a switch for FreeShow's NDI picture in OBS. Guide: `docs/FREESHOW-LINK.md`. Program: `apps/link`.

Phase 1 templates: #1, #16, #17, #31, #33, #46, #58, #94, #99/#207, #109, #116, #191, plus #108 (CCLI licence) and the
speaker and preacher timers #218–227.

## Run it locally

```bash
npm install
echo DEV_AUTH=local > .dev.vars
npm run build
npx wrangler dev --port 8787
```

Open `http://localhost:8787/control`. Tests: `npm test`, `npm run typecheck`, `node tests/e2e/run.mjs`.
FreeShow link test: `bun tests/e2e/fakes.ts &`, run the link program against the local server, then `node tests/e2e/link.mjs`.
Build the link program: `npm run build:link` (outputs to `dist-link/`).

## Layout

```
packages/core       state, merge rules, sync protocol, templates, timers, UK time (shared by everything)
packages/renderer   the overlay page (/o/:output)
packages/control    the control page (/control)
packages/home       the public home page (/): plain HTML/CSS, no script
apps/cloud          Cloudflare Worker + Durable Object "OverlayRoom"
apps/link           FreeShow link program (Windows, Mac, Linux; Bun-compiled)
apps/hub            offline Hub (Phase 3)
brand/              source/ (owner's files, untouched), processed/ (generated)
docs/               brief, setup guides
tests/              unit (bun) and end-to-end (Playwright)
```
