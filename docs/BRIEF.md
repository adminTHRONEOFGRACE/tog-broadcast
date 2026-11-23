# TOG Broadcast Overlays: build brief (Throne of Grace edition)

Owner: RCCG Throne of Grace, Hessle UK. Prepared 23 November 2026.

This brief **adapts** the Photizo overlay brief (`BASE-BRIEF-photizo.md`, kept unchanged next to this file) for Throne of Grace.
Read the base brief first. Where this file says something different, **this file wins**.
Everything not mentioned here (template system, sync protocol, Hub, performance budgets, testing, phases) applies as written.

---

## 1. What changes from the Photizo brief

| Topic | Photizo brief | Throne of Grace |
|---|---|---|
| Owner | Photizo-Fire Global Ministries | RCCG Throne of Grace, Hessle UK |
| Overlay address | `overlay.photizofiregm.org` | **`broadcast.rccgthroneofgracehessleuk.org`** |
| Control page | `/control` | `https://broadcast.rccgthroneofgracehessleuk.org/control` |
| Entry point for the team | none | **Studio dock link** on `portal.rccgthroneofgracehessleuk.org/studio` ("Broadcast overlays ↗"), shown to roles with `live.manage` (done, see §6) |
| GitHub | `adminphotizo/photizo-overlays` | **`adminTHRONEOFGRACE/tog-broadcast`** (new, private; the owner creates it, see §7) |
| Cloudflare Worker | `photizo-overlays` | **`tog-broadcast`** |
| D1 database | `photizo-overlays` | **`tog-broadcast`** |
| Durable Object | `OverlayRoom` | `OverlayRoom` (same) |
| R2 | new bucket or prefix | new bucket **`tog-broadcast-media`** |
| Access team | Photizo Zero Trust | **`rccgthroneofgrace.cloudflareaccess.com`** (Free plan, already exists) |
| Access policy | "Photizo Media team" | New Access application on `broadcast.…/control*` and `/api/admin*`. Reuse the **same allow list as the Studio** (Owner + Media team). Ask the owner which existing policy to attach; don't create a second team list. |
| Hub name | `photizo-hub.local`, "Photizo Overlay Hub" | **`tog-hub.local`**, "TOG Broadcast Hub" (port 7400 unchanged) |
| Default theme | "Photizo Fire" (violet, gold, fire) | **"Throne of Grace"** (green, gold, navy, red), see §3 |
| Pre-seeded person | Prophet Segun Adebayo, the Setman | **Ask the owner** for the Pastor-in-charge's name and title. Don't guess. |
| Motto (#213) | "The Nations Are Taken." | **None** (owner, 23 Nov 2026). #213 stays empty and hidden; a motto can be typed in Settings later. |
| Departments (#210) | Photizo departments | Read from the Workers Portal department list (tog-website D1 `tog-site`); ask the owner which ones show on air |
| Location text (#211) | "Scarborough, United Kingdom" | **"Hessle, United Kingdom"**. See the location warning in §4. |

## 2. Existing Throne of Grace systems to reuse (don't duplicate)

All on the Cloudflare account that runs `tog-website`; code in `adminTHRONEOFGRACE/tog-website`.

| System | Address | Use in this build |
|---|---|---|
| Public website | `www.rccgthroneofgracehessleuk.org` (Worker `tog-website`, D1 `tog-site`) | Settings: socials, giving, contacts, church name, logo. |
| Workers Portal + Studio | `portal.rccgthroneofgracehessleuk.org` and `/studio` | Team, roles (`src/roles.js`: `live.manage`, `media.view`), dock link to the control page. |
| Events calendar | `www.…/events.ics` (iCal) | Source for countdowns (#109, #111, #114), "Upcoming events" (#60), "Next programme" (#185). Copy **`src/cal.js`** from tog-website (London time, repeat rules) into `packages/core`. |
| Live status | D1 setting `live_now` (Studio "Go live") | Source for LIVE badge / On-Air / Broadcast Status (#94–97). **No public JSON endpoint exists yet.** Add a small read-only `GET /api/public/live` and `GET /api/public/settings` to tog-website (cached 15 s, no personal data) in Phase 2, or have the overlay Worker read `tog-site` D1 directly through a second binding. Recommend the endpoint: it keeps the two Workers independent. |

Lessons from tog-website to follow:
- `main` equals what is live. Deploy through Cloudflare Workers Builds from `main`.
- The Cloudflare dashboard was linked to the GitHub user **versatilesaint**, which hid adminTHRONEOFGRACE repos from the Builds picker (see `PROJECT_STATUS.md`). Check this is fixed before Phase 0, or Builds can't see `tog-broadcast`.
- `wrangler` config must match the live Worker, with `keep_vars: true` and `preview_urls: false` (control pages must never be on an unprotected preview URL).
- tog-website is plain JavaScript with no build step. The overlay system needs Vite + Preact and a Bun Hub, so it **must be its own repo**, not a folder in tog-website.

## 3. Brand: "Throne of Grace" theme

Source files are in `docs/broadcast/brand-source/` (move them to `/brand/source/` in the new repo, untouched):
- `tog-logo-flat.jpg`: flat logo on white, with the "HU13 9LJ | HESSLE | UK" line.
- `tog-logo-3d.webp`: 3D logo (green bevelled lettering, gold crown, RCCG seal, red/navy swoosh).
- `tog-media-team.png`: Media Team mark on black (neon cyan/magenta).

Palette (matches the website tokens in `src/theme.js`):

| Token | Hex | Use |
|---|---|---|
| deep | `#03271C` | Panel base (dark green-black) |
| green | `#087A49` | Primary slab colour |
| emerald | `#0A9B5B` | Highlights, light sweep tint |
| gold | `#D8A629` | Crown accent, rules, kicker text |
| navy | `#092B57` | Secondary panel, swoosh |
| red | `#D71920` | Swoosh accent, LIVE badge, warnings |
| text | `#FFFFFF` / `#F8F7F2` | Text on dark panels |

- The **red/navy swoosh** from the logo is the signature motion element: lower thirds draw it in under the name strap.
- The **gold crown** is the sting element for the logo animation (#206) and the "O" of transitions.
- Themes: **"Throne of Grace"** (default), **"Royal"** (navy + gold), **"Pure Light"** (white panels, green text, daytime projection), **"Sober"** (charcoal + silver, used automatically by #152 and #153).
- Media Team mark (`tog-media-team.png`) is for the Media team's own stings and "Produced by" credits, not the main broadcast identity.
- Fonts: the website uses **Montserrat** (headings) and **Inter** (body). Use both, bundled as WOFF2 (both OFL). The logo's chunky serif isn't a font file; use the logo image for it, never an imitation.
- Logo files need a **transparent cut-out**: the supplied files sit on white or black. Generate transparent PNG/WebP in `/brand/processed/` and check the edges on a dark and a light background. Ask the owner for an original vector (SVG/AI/PDF) first; a cut-out from a JPEG will have soft edges.

## 4. Location and safeguarding warning

- The flat logo shows the **postcode "HU13 9LJ"**. The base brief's rule is "town and country only on air, never an address".
- **Decision needed from the owner:** either (a) use a logo version without the postcode line on broadcasts (recommended: streams are public and archived), or (b) confirm the postcode is fine because the church address is already public on the website.
- Until the owner answers, crop the postcode line out of the broadcast logo, and #211 shows "Hessle, United Kingdom".
- RCCG seal: confirm the parish may use the RCCG emblem on its stream graphics (it's in the parish logo, so most likely yes; confirm once).
- Children: the tog-website portal already refuses to store children. Keep #149 Baby Dedication rules as in the base brief (child's name only with a consent tick; no child photos).

## 5. Added templates: Speaker and Preacher Timers (#218–227)

The owner's list numbers these 26–35. Those numbers are already used (Scripture and Sermon, #26–35 in the base brief), so they are **renumbered #218–227** and added as **category 17: Speaker & Preacher Timers**. The catalogue grows from 217 to **227 templates**.

All use the existing `timer` component (no new component). **Default targets: Stage on, OBS off, FreeShow off** (the congregation and the stream don't see the preacher's clock). Exception noted below.

| # | Name | Preset (slot) | Behaviour |
|---|---|---|---|
| 218 | Preacher Countdown Timer | `timer.preacher` (badge on Stage) | Counts down from the preacher's allotted time (from the running order, or typed). Thresholds: green, amber at 5 min, red at 1 min. |
| 219 | Guest Minister Speaking Timer | `timer.guestMinister` | As #218, with the guest's name from People. Separate preset so a guest's limit can differ from the house limit. |
| 220 | Sermon Time Limit Timer | `timer.sermonLimit` | Countdown to a fixed **clock time** (e.g. "finish by 12:40"), not a duration. Survives pauses because it's tied to the clock. |
| 221 | Presentation Countdown | `timer.presentation` | Countdown for a presentation or report slot. **Default targets: Stage on, OBS on, FreeShow on** (presentations often show their clock publicly); the operator can switch any off. |
| 222 | Speaker Time Remaining | `timer.remaining` | Large "mm:ss remaining" for a confidence monitor; text only, no progress ring. Same timer as the running item. |
| 223 | 5-Minute Warning Timer | `timer.warn5` | Shows **only** when 5:00 remain: amber full-panel flash for 3 s, then a steady "5 MIN" banner on Stage. Auto-hides at 4:00 unless pinned. |
| 224 | 2-Minute Warning Timer | `timer.warn2` | As #223 at 2:00, amber-red. |
| 225 | 1-Minute Warning Timer | `timer.warn1` | As #223 at 1:00, red, slow pulse. |
| 226 | Overtime Warning Timer | `timer.overtime` | Shows at 0:00: counts **up** in red ("+02:15 over"), flashing every 10 s. Never auto-hides. |
| 227 | Speaker Grace Period Timer | `timer.grace` | After 0:00, a **grace period** (default 2:00, set in settings) counts down in amber before #226 takes over. Lets the pastor finish a point without a red screen. |

Rules for this category:
- **One shared clock.** #218–227 all read the same running timer for the current running-order item; warnings are *views* of that timer, not separate timers. Starting, pausing or adding time on one updates all of them.
- **Warning chain:** 5 min (#223) → 2 min (#224) → 1 min (#225) → zero → grace (#227, if on) → overtime (#226). Each step can be switched off in settings.
- Controls on the control page: **Start · Pause · +1 min · −1 min · Reset**, big buttons, plus "Silent mode" (no flashing, colour change only) for reverent moments such as altar calls.
- Overlap with existing templates: #116 Speaker Time Countdown stays as the simple version; #218–227 are the full set. The gallery lists them together under category 17 and cross-references #116, #117, #118.
- Tests: add unit tests for the warning chain, grace → overtime handover, pause/resume, ±1 min while in a warning, and a timer crossing the UK clock change (last Sunday of October and March).

## 6. Studio dock link (done in this change)

`adminTHRONEOFGRACE/tog-website`:
- `src/osui.js`: new `BROADCAST_URL` constant (`https://broadcast.rccgthroneofgracehessleuk.org/control`), a new `overlay` icon (screen with a lower-third), and the icon mapping.
- `src/studio.js`: "Broadcast overlays ↗" added to the Studio dock, launcher and command palette, after "Go live", for roles with `live.manage`.
- It appears on both `portal.…/studio` and `www.…/studio`. It will show "site can't be reached" until Phase 0 is deployed.

## 7. Phase 0 for Throne of Grace: owner actions first

The build can't start until these are done (they need the owner's accounts):

1. **Create the empty private repo** `adminTHRONEOFGRACE/tog-broadcast` on GitHub (no README), then attach it to the Claude session.
2. **Fix the Cloudflare ↔ GitHub link** (the `versatilesaint` issue in `PROJECT_STATUS.md`) so Workers Builds can see adminTHRONEOFGRACE repos.
3. **Confirm the plan:** SQLite-backed Durable Objects are on the Workers Free plan; if the account shows otherwise, approve Workers Paid (about $5/month).
4. **DNS:** approve adding `broadcast.rccgthroneofgracehessleuk.org` as a Worker custom domain. (The tog-website notes say DNS changes need written approval.)
5. **Access:** approve a new Access application on `broadcast.…/control*` and `/api/admin*`, and say which existing policy (Studio/Media team) it should use.

## 8. Owner answers (23 Nov 2026)

- Repository `adminTHRONEOFGRACE/tog-broadcast` created; Cloudflare re-linked to GitHub.
- Church motto: **none**.
- CCLI licence number: **a field in Settings** (control page → Settings → Church details), used by #108 Copyright Information.
- OBS and FreeShow: **sometimes on different computers, sometimes the same one, usually on the same network.** Both use their own link, so either works; the Hub (Phase 3) must be reachable by LAN address and `tog-hub.local`.
- Grace period for #227: **2 minutes** by default (changeable on the control page).

## 8b. FreeShow link (owner, 23 Nov 2026)

- Scripture shown in FreeShow is read through FreeShow's API and shown in our lower third (#228 Scripture from FreeShow), OBS by default.
- Copyright: the owner confirms all translations used may be streamed.
- Must be fail safe; Next/Prev for long passages; Show/Hide; Follow mode.
- Both ways, switchable: our lower third AND FreeShow's own NDI picture in OBS (shown/hidden from the control page via OBS WebSocket).
- Program runs on the FreeShow computer; must work on any system (Windows, Mac Apple/Intel, Linux, or Node 22+).
- Guide: `docs/FREESHOW-LINK.md`.

## 9. Still open

1. Postcode on broadcast graphics: crop it or keep it? (§4) The broadcast logo currently uses the 3D logo, which has no postcode.
2. Pastor-in-charge: name and title to pre-seed (Phase 2 People library).
3. Departments and colours for #210.
4. An original vector logo (SVG/AI/PDF), and confirmation the RCCG emblem may be used on stream graphics.
5. Should "Presentation Countdown" (#221) show on the stream by default, as proposed?
