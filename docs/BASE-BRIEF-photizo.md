# Photizo Live Overlays: build brief for Claude Code

Owner: Photizo-Fire Global Ministries (photizofiregm.org). Prepared 23 November 2026.

Read all of this before writing code. Build in the phase order in §13 and stop at each phase's acceptance check for the owner to review.

---

## 0. One-paragraph summary

Build a broadcast graphics system for church services: **217 overlay templates** (lyrics, Scripture, sermon, names, announcements, countdowns, live badges, camera frames, backgrounds, transitions, stage display, branding).

- Templates render on a transparent 1920×1080 web page.
- The page is used as a **Browser Source in OBS** and a **Website item in FreeShow**.
- Everything is edited from one **control page**, on any tablet or laptop.
- Changes reach every screen in real time.
- It must work **with internet** (through Cloudflare, so editors can be anywhere) and **without internet** (through a small local **Hub** program on Windows or Mac that serves the same pages on the church's Wi-Fi).
- One design system is used everywhere. Each graphic can be switched on or off separately for **OBS**, **FreeShow** and an optional **Stage** output.
- It must run smoothly on **basic computers**.

---

## 1. Non-negotiable requirements

1. **One link per output, pasted once.** OBS and FreeShow are never touched again during a service.
2. **All content and titles come from the control page.** Nothing is edited inside OBS or FreeShow.
3. **Works with and without internet.** Switching between the two is automatic, and losing the internet mid-service must not blank the screen.
4. **Same designs everywhere.** Each graphic has switches: show on OBS, show on FreeShow, show on Stage.
5. **Basic computers.** Lite mode is the default and must hold 60 fps (or a steady 30 fps) at 1080p on integrated graphics (Intel UHD 620 class, 8 GB RAM). Full mode is optional.
6. **Windows and Mac** for the Hub. The control page works in any modern browser: iPad, Android tablet, laptop.
7. **Operated by anyone,** non-technical, from a tablet or laptop, with large touch targets and plain words.
8. **Secure.** Overlay links are display-only. Editing needs Cloudflare Access sign-in online, or the Hub PIN offline.

---

## 2. Context: existing Photizo systems (reuse, don't duplicate)

These are all on Cloudflare account `admin@photizofiregm.org`, with code in GitHub `adminphotizo/*`.

| System | Address | Relevant to this build |
|---|---|---|
| Media Hub and Studio | media.photizofiregm.org (Worker `photizo-media`, D1 `photizo-media`) | Team list and roles. Cloudflare Access app "photizo-media studio" with reusable policy **"Photizo Media team"** (id `c7f1fa93-f14a-4a0e-ae44-6350de3b698c`). The Team page syncs the sign-in list automatically. |
| Events calendar | `media.photizofiregm.org/calendar.ics` and `/api/public/items?type=event` | Source for event countdowns, "Upcoming events" and "Next programme". Shared engine `src/cal.js`: UK-time events, repeat rules. **Reuse cal.js.** |
| Live status | `GET media.photizofiregm.org/api/public/live` | Source for LIVE badge, On-Air and status indicators (YouTube and Facebook). |
| Website | photizofiregm.org (Worker `photizo-site`) | Settings for socials, giving, contacts. Logo pack. |
| Ledger | finance.photizofiregm.org | Not used. |

**Lessons from the existing repos. Follow them:**
- `main` always equals what is live. Deploy through **Cloudflare Workers Builds from GitHub `main`**. The Cloudflare GitHub app must have every repository selected; removing one silently stops its deploys.
- `wrangler.jsonc` must match the live Worker, with `keep_vars: true`.
- **Dashboard-API writes from Chrome automation get 403** (Cloudflare's firewall). Don't work around it. Use wrangler or the dashboard's own forms, or ask the owner.
- Keep bundled assets small. Large media goes to R2.
- **Location shown publicly:** "Scarborough, United Kingdom" only, never a street or venue address.

---

## 3. Architecture

```
                 ┌───────────────────────── Cloudflare (online) ─────────────────────────┐
 Control page ──►│ Worker photizo-overlays  (overlay.photizofiregm.org)                   │
 (any browser,   │   /control  (Access-protected)   /o/:output (display-only, token)      │
  anywhere)      │   Durable Object "OverlayRoom": live state + WebSocket fan-out         │
                 │   D1 photizo-overlays: library (songs, people, presets, schedules)     │
                 │   R2: brand images, background videos, uploaded media                  │
                 └──────────────▲─────────────────────────────────────────────────────────┘
                                │ outbound WebSocket (when internet is up): sync both ways
 ┌──────────── Church local network (works with no internet) ────────────┐
 │  Photizo Overlay Hub (Windows/Mac, single binary, port 7400)           │
 │   serves the SAME /control and /o/:output pages from bundled files      │
 │   local WebSocket relay + state store (SQLite/JSON) + asset cache        │
 │        ▲                ▲                       ▲                       │
 │  OBS Browser Source   FreeShow Website item   Tablet/laptop control     │
 │  http://localhost:7400/o/obs?k=…   http://photizo-hub.local:7400/o/freeshow?k=…   │
 └────────────────────────────────────────────────────────────────────────┘
```

**Rules:**
- **One codebase for the pages.** The overlay renderer and control UI are a single front-end build, served by both the Worker and the Hub. They connect to whichever server delivered them (same origin), so links never change.
- **The Hub is the primary path at church.** OBS and FreeShow links point to the Hub. When the Hub has internet, it joins the cloud room, so cloud edits reach the screens and local edits reach the cloud.
- **With no Hub installed,** cloud links (`https://overlay.photizofiregm.org/o/obs?k=…`) work the same way, online only.
- **One Hub per site.** Install it on the OBS computer. If FreeShow runs on another computer, its link uses the Hub's LAN address. Advertise the Hub over mDNS as `photizo-hub.local` (Bonjour), and also show the IP address and a QR code on the Hub's status page.

### 3.1 Tech choices (keep them light)

- **Language:** TypeScript everywhere.
- **Front end:** Vite + **Preact** (small) + plain CSS (custom properties). No heavy UI library.
  - Overlay page budget: **≤ 120 KB gzipped JavaScript** for Lite mode.
  - Full-mode effects load on demand.
- **3D look:**
  - **Lite:** CSS 3D transforms (perspective, rotateX/Y, translateZ), layered gradients, light sweeps (animated gradient masks), soft shadows, pre-rendered short WebM loops (VP9 with alpha) for embers and particles. **No WebGL in Lite.**
  - **Full:** a tiny WebGL layer (OGL or hand-written; avoid full three.js unless needed) for particles, god-rays and glass. It's capped and paused when no graphic is visible.
- **Cloud:** Cloudflare Worker + **Durable Object (SQLite-backed)** for the room + D1 + R2.
  - **Check at build time** whether Durable Objects are on the account's current plan (Free has offered SQLite-backed DOs). If not, tell the owner: the Workers Paid plan is about $5 a month.
- **Hub:**
  - Bun, compiled to single executables with `bun build --compile` for `bun-windows-x64`, `bun-darwin-arm64` and `bun-darwin-x64`.
  - It serves the static build (embedded), with HTTP and WebSocket on port 7400 (configurable), mDNS advertisement, and state in `bun:sqlite`.
  - Its local status page is at `http://localhost:7400/` and shows the status, IP, QR code, links, cloud connection, and a "Start with this computer" toggle.
  - Start at login: Windows writes a shortcut to the Startup folder; macOS writes a LaunchAgent plist.
  - **No Electron.**
  - Binaries are unsigned at first. Document the SmartScreen ("More info → Run anyway") and Gatekeeper (right-click → Open) steps, and say in the README that code signing is optional later (Apple Developer about $99 a year; a Windows certificate about £100 or more a year).
- **Fonts:** bundle the font files (WOFF2) in the build. **No Google Fonts or CDN**, because offline must work.

### 3.2 Repository layout (new private repository `adminphotizo/photizo-overlays`)

```
/packages/core        shared types, state model, sync protocol, template registry, theme tokens, cal.js (copied from photizo-media)
/packages/renderer    overlay page (/o/:output), all template components, effects (lite/full)
/packages/control     control page (/control), library, running order, previews
/apps/cloud           Worker + Durable Object + D1 migrations + R2 handlers (wrangler.jsonc)
/apps/hub             Bun server, mDNS, local store, cloud bridge, status page, build scripts per OS
/brand                source/ (owner's images, untouched) and processed/ (generated, optimised)
/docs                 OPERATOR-GUIDE.md, SETUP-OBS.md, SETUP-FREESHOW.md, HUB-INSTALL.md, ARCHITECTURE.md
/tests                unit, sync, Playwright visual + transparency + performance
CLAUDE.md             repository rules (copy §2's lessons + §12 security rules)
```

---

## 4. State model and sync protocol

### 4.1 Core entities (packages/core)

```ts
type OutputId = 'obs' | 'freeshow' | 'stage';
interface OutputConfig {
  id: OutputId; enabled: boolean;
  mode: 'overlay' | 'fullframe';     // fullframe = opaque branded background (FreeShow fallback, see §9)
  quality: 'auto' | 'lite' | 'full'; fps: 30 | 60;
  safeArea: number;                  // % inset, default 5 (screens), 0 (stream)
  theme: string;                     // theme key; default same for all outputs
  blackout: boolean;                 // master clear for this output
}
interface Item {                     // one graphic instance on air or cued
  id: string; template: TemplateKey; // e.g. 'lowerThird.pastor'
  data: Record<string, unknown>;     // content fields, validated by the template's schema
  targets: Record<OutputId, boolean>;// per-output switch (the owner's main requirement)
  state: 'cued' | 'on' | 'off';
  slot: Slot;                        // layering slot, from the template
  autoOutMs?: number;                // optional timed hide
  updatedAt: HLC; updatedBy: string; // hybrid logical clock + who
}
type Slot = 'background' | 'frame' | 'fullscreen' | 'lower' | 'banner' | 'ticker' | 'badge' | 'watermark' | 'transition';
```

**Layering, bottom to top:** background (0), frame (10), fullscreen (20), lower (30), banner (40), ticker (45), badge (50), watermark (55), transition (60).

**Default collision rule:** one `on` item per slot per output. Taking a new one animates the previous one out. These slots may hold several items at once: `badge` (up to 3, auto-arranged in a corner) and `banner` (stacked, up to 2).

### 4.2 Sync

- **Transport:** WebSocket, JSON messages, protocol version `v: 1`.
- **Messages:**
  - `hello {role:'display'|'control'|'hub', output?, token}`;
  - `snapshot {state}`;
  - `patch {ops:[{path, value, hlc}]}`;
  - `take {itemId}`, `clear {output|all}`, `next`, `prev`;
  - `presence`, `ping`/`pong`.
- **Conflicts:** last writer wins per field, by Hybrid Logical Clock. State is small (well under 1 MB), so send a snapshot on every (re)connect.
- **Displays** cache the last snapshot in `localStorage`. On reload or disconnect they keep showing the last state and reconnect with backoff (0.5 s → 5 s max). Never blank the screen because of a network error.
- **Hub ↔ cloud:** the Hub keeps one outbound WebSocket to the room, authenticated with a **Hub token**. The token is created in the cloud control page, shown once, pasted into the Hub, and stored hashed in D1. On reconnect the two exchange op logs since the last shared HLC.
- **Assets:** the Hub mirrors R2 brand and background assets into a local cache on connect, so offline graphics never show missing images. Show the cache size and a "refresh assets" button on the Hub status page.
- **Target latency:** under 150 ms on LAN and under 500 ms through the cloud, measured from Take to first frame.

### 4.3 Links

- **Display links:** `/o/{output}?k={displayKey}`. A display key is read-only, 128-bit random, and can be rotated from the control page; rotating it invalidates old links.
- **Control:** `/control`.
  - **Cloud:** protected by a Cloudflare Access application on `overlay.photizofiregm.org/control*` and `/api/admin*`, using the existing **"Photizo Media team"** reusable policy.
  - **Hub:** a PIN screen (see §12).
- **Query options on display links:**
  - `quality=lite|full|auto`
  - `fps=30|60`
  - `debug=1` shows the FPS meter and safe-area guides

---

## 5. Template system

Each template is a **component plus a preset**. A preset is a named configuration of a component: layout, theme accents, which fields are shown, and animation. Define all 217 presets in `packages/core/templates.ts`. Each entry holds:
- `key`, `name`, `category`
- `component`, `preset`, `slot`
- `fields` (a zod schema)
- `defaultTargets`
- `sampleData` (used by visual tests and the gallery)
- optional `sources` (for example: calendar, live status, settings, Bible)

### 5.1 Base components (19)

| Component | What it draws | Key fields |
|---|---|---|
| `lowerThird` | Name strap with optional second line and department; 3D slab with light sweep | name, title, department, accent, align (L/C/R), size (slim/standard/large) |
| `lyrics` | Song lines in layouts lowerThird / full / twoLine / threeLine, styles worship / praise / hymn (stanza numbers) / responsive (leader vs congregation colours), highlight none / line / word | songId, sectionIndex, lineIndex, layout, highlight |
| `scripture` | Verses in layouts lowerThird / full / reference / reading / passage (paged) / multiple / chapter / highlight / split / sideBySide / scroll / wordHighlight | reference, translation, verses[], emphasis[], layout, reader |
| `title` | Big title, optional subtitle and artwork: sermon, series, topic, song, theme | title, subtitle, kicker, image |
| `points` | Numbered or bulleted points with reveal-one-by-one: sermon points, outline, prayer points, notes, summary | heading, points[], revealIndex, style |
| `quote` | Pull quote with attribution | text, by |
| `card` | Full-screen or panel slide: announcements, welcome, giving, programme, celebration, intro cards. Optional image, list, QR, date and time, progress bar | heading, kicker, body, list[], image, qr, when, where, cta, theme |
| `banner` | Strip banner across the top or bottom: breaking, info, emergency, follow, contact | style, text, icon, url |
| `ticker` | Continuous scrolling ticker at constant speed (GPU-friendly translate3d) | items[], speed |
| `bar` | Persistent header / footer / title / info / copyright bar | left, centre, right, style |
| `badge` | Small indicator: LIVE, On-Air, platform icons, department, status. Can bind to live status | kind, label, bind |
| `countdown` | Countdown to a time or event, or a duration; styles inline / full; warning colours | target (time or event id or duration), style, label, warnAt[] |
| `timer` | Count-up or speaker timer with thresholds (green, amber, red, flash); programme timer showing current item and remaining time | mode, durationMs, thresholds, scheduleId |
| `clock` | Time of day in a chosen time zone, 12 or 24 hour | tz, format |
| `frame` | Camera layouts: opaque branded panels with **transparent holes** for camera sources, plus labels and borders | layout, labels[], border, holes (exported coordinates, see §8) |
| `background` | Full-frame motion backgrounds: procedural CSS/canvas, owner images, looping videos, or a transparent particle overlay | preset, mediaId, intensity |
| `transition` | Section stinger (1.5–3 s) with a title sweep, then auto-out | title, preset |
| `stage` | Stage display: current/next slide, notes, scripture now/next, countdown, clock, schedule, chords. **Opaque, high contrast, large type** | panels[] |
| `logo` | Logo animation sting and corner watermark | variant, position, opacity |

### 5.2 Full mapping of the owner's 217 templates

Format: `#  Name → component.preset (slot)`. Numbers match the owner's list. Where two numbers are the same graphic, they share a preset (noted "= #n"), and the control page lists both names.

**1. Worship and praise**
1 Worship Lyrics – Lower Third → lyrics.ltWorship (lower)
2 Worship Lyrics – Full Screen → lyrics.fullWorship (fullscreen)
3 Praise Lyrics – Lower Third → lyrics.ltPraise (lower), with brighter and faster motion
4 Hymn Display → lyrics.hymn (fullscreen), with stanza number and hymn number
5 Responsive Lyrics → lyrics.responsive (fullscreen), with Leader and All lines in two colours
6 Choir Ministration → card.ministrationChoir (fullscreen), introducing choir name and song
7 Solo Ministration → card.ministrationSolo (fullscreen), introducing minister name, song and photo
8 Worship Leader Name → lowerThird.worshipLeader (lower)
9 Choir Name Identification → lowerThird.choir (lower)
10 Song Title Overlay → title.song (lower)
11 Song Artist / Minister Identification → lowerThird.songMinister (lower)
12 Instrumental Worship Background → background.instrumental (background), with an optional "Instrumental" caption
13 Worship Lyrics – Word-by-Word Highlight → lyrics.wordHighlight (lower or fullscreen); the operator taps "next word" or uses timing
14 Lyrics – Two-Line → lyrics.twoLine (lower)
15 Lyrics – Three-Line → lyrics.threeLine (lower)

**2. Scripture and Bible study**
16 Bible Verse – Lower Third → scripture.lt (lower)
17 Bible Verse – Full Screen → scripture.full (fullscreen)
18 Scripture Reference Overlay → scripture.reference (lower), reference only
19 Scripture Reading → scripture.reading (fullscreen), with reader name and passage, paged
20 Bible Passage → scripture.passage (fullscreen), auto-paged by length
21 Multiple Bible Verses → scripture.multiple (fullscreen), 2–4 references stacked
22 Bible Study Teaching → points.teaching (fullscreen), points with a Scripture panel
23 Bible Study Topic Header → title.topic (lower)
24 Bible Chapter Display → scripture.chapter (fullscreen), scrollable with a verse cursor
25 Bible Verse Highlight → scripture.highlight (fullscreen), one verse emphasised within its context
26 Scripture – Split Screen → scripture.split (frame + fullscreen): camera hole on the left, text on the right
27 Scripture – Side-by-Side → scripture.sideBySide (fullscreen): two translations or two passages
28 Scripture – Scrolling → scripture.scroll (fullscreen), slow auto-scroll the operator can pause
29 Scripture – Word Highlight → scripture.wordHighlight (fullscreen)
30 Daily Bible Reading → card.dailyReading (fullscreen), with date, plan name and references

**3. Sermon and preaching**
31 Sermon Title → title.sermon (lower or fullscreen)
32 Sermon Subtitle → title.sermonSubtitle (lower)
33 Preacher ID – Lower Third → lowerThird.preacher (lower)
34 Preacher ID – Full Screen → card.preacher (fullscreen), with photo, name and title
35 Sermon Points → points.sermon (fullscreen), revealed one by one
36 Sermon Outline → points.outline (fullscreen)
37 Key Points Overlay → points.keyLower (lower), one point at a time
38 Main Teaching Points → points.main (fullscreen)
39 Bible Reference Overlay → = #18 scripture.reference
40 Important Quote → quote.standard (lower or fullscreen)
41 Teaching Notes → points.notes (fullscreen), denser text, smaller type
42 Sermon Series → title.series (fullscreen), with series artwork
43 Sermon Summary → points.summary (fullscreen)
44 Altar Call → card.altarCall (fullscreen), gentle and reverent motion, optional prayer text
45 Prayer Points → points.prayer (fullscreen), revealed one by one

**4. Speaker and minister identification** (all lowerThird, slot lower)
46 Pastor → lowerThird.pastor · 47 Guest Minister → lowerThird.guestMinister · 48 Guest Speaker → lowerThird.guestSpeaker · 49 Assistant Pastor → lowerThird.assistantPastor · 50 Worship Leader → = #8 · 51 Host / MC → lowerThird.host · 52 Moderator → lowerThird.moderator · 53 Panelist → lowerThird.panelist · 54 Interview Guest → lowerThird.interviewGuest · 55 Testimony Speaker → lowerThird.testimony · 56 Minister Title and Department → lowerThird.titleDept · 57 Name and Position → lowerThird.namePosition

**5. Church announcements** (card, fullscreen, unless noted)
58 Announcement → card.announcement · 59 Weekly Activities → card.weekly (list) · 60 Upcoming Events → card.upcomingEvents (**source: calendar**) · 61 Special Programme → card.specialProgramme · 62 Conference → card.conference · 63 Revival Programme → card.revival · 64 Prayer Meeting → card.prayerMeeting · 65 Bible Study → card.bibleStudy · 66 Sunday School → card.sundaySchool · 67 Youth Service → card.youth · 68 Workers' Meeting → card.workers · 69 Registration → card.registration (QR) · 70 Contact Information → card.contact (**source: settings**) · 71 Social Media → card.social (**source: settings**) · 72 Website Promotion → card.website · 73 Giving / Offering Info → card.giving (**source: settings**) · 74 QR Code Announcement → card.qr · 75 Important Notice Overlay → banner.notice (banner)

**6. Broadcast camera overlays** (frame, frame slot, unless noted; see §8)
76 Full Camera Frame → frame.full · 77 Camera Lower Third → lowerThird.camera (lower) · 78 Camera Name Strap → lowerThird.slim (lower) · 79 Camera Location ID → lowerThird.location (lower) · 80 Picture-in-Picture → frame.pip · 81 Dual Camera → frame.dual · 82 Triple Camera → frame.triple · 83 Split-Screen Camera → frame.split · 84 Vertical Camera → frame.vertical (centred 9:16 hole) · 85 Portrait Video → frame.portrait · 86 Camera + Scripture → frame.camScripture (camera hole plus scripture panel, data from scripture) · 87 Camera + Lyrics → frame.camLyrics · 88 Camera + Presentation → frame.camPresentation (camera hole plus slide hole) · 89 Interview Camera → frame.interview (two holes and name labels) · 90 Guest Video Call → frame.videoCall · 91 Live Camera Border → frame.border · 92 Transparent Camera Frame → frame.corners (corner brackets only) · 93 Multi-Camera ID → frame.camLabels (labels only)

**7. Live broadcast graphics**
94 LIVE Badge → badge.live (badge; **source: live status**, or manual) · 95 LIVE NOW Overlay → badge.liveNow (badge, larger, animated) · 96 On-Air Indicator → badge.onAir · 97 Broadcast Status → badge.status (Live / Starting soon / Offline / Recording; **source: live status**) · 98 Live Streaming Frame → frame.liveStream (branded border with a LIVE badge) · 99 Church Logo Watermark → logo.watermark (watermark) · 100 Channel Branding → bar.channel (bar) · 101 Broadcast Header → bar.header · 102 Broadcast Footer → bar.footer · 103 Streaming Information Bar → bar.info · 104 YouTube Channel ID → badge.youtube · 105 Facebook Live ID → badge.facebook · 106 Online Service Indicator → badge.online · 107 Live Service Title Bar → bar.title · 108 Copyright Information → bar.copyright (CCLI licence number, song copyright line; **source: song**)

**8. Countdowns and timers**
109 Service Countdown → countdown.service (lower; **source: calendar**, next service) · 110 Pre-Service Countdown → countdown.preServiceFull (fullscreen, with background) · 111 Event Countdown → countdown.event (choose an event from the calendar) · 112 Worship Countdown → countdown.worship · 113 Prayer Countdown → countdown.prayer · 114 Conference Countdown → countdown.conference (days, hours, minutes, seconds) · 115 Break Countdown → countdown.break (duration) · 116 Speaker Time Countdown → timer.speaker (thresholds; **default targets: Stage on, OBS off**) · 117 Sermon Timer → timer.sermon (count-up) · 118 Session Timer → timer.session · 119 Clock → clock.standard · 120 Programme Schedule Timer → timer.programme (from the running order)

**9. Offering and giving** (card, fullscreen, unless noted)
121 Offering Announcement → card.offering · 122 Tithes and Offering → card.tithes · 123 Bank Details Overlay → lowerThird.bank (lower; **source: settings**, the ministry's published UK account) · 124 Church Account Information → card.account · 125 Online Giving → card.onlineGiving · 126 QR Code Giving → badge.qrGiving (corner QR, badge slot) · 127 Giving Instructions → card.givingSteps · 128 Donation Appeal → card.appeal · 129 Thanksgiving Offering → card.thanksgivingOffering · 130 Project Support → card.project (optional progress bar)

**10. Welcome and service opening** (card, fullscreen, unless noted)
131 Welcome to Church → card.welcome · 132 Welcome to Sunday Service → card.welcomeSunday · 133 Welcome to Online Worship → card.welcomeOnline · 134 Opening Prayer → card.openingPrayer · 135 Opening Worship → card.openingWorship · 136 Service Theme → title.serviceTheme · 137 Theme of the Month → title.monthTheme · 138 Welcome Guest → lowerThird.welcomeGuest (lower) · 139 Service Programme Outline → card.programme (**source: running order**) · 140 Vision and Mission → card.vision · 141 Church Identity → card.identity

**11. Testimony and special ministration** (card, fullscreen, unless noted)
142 Testimony Introduction → card.testimonyIntro · 143 Testimony Speaker Lower Third → = #55 · 144 Testimony Video Frame → frame.testimonyVideo · 145 Special Ministration Intro → card.specialMinistration · 146 Special Guest Intro → card.specialGuest (photo) · 147 Thanksgiving Service → card.thanksgiving · 148 Dedication Service → card.dedication · 149 Baby Dedication → card.babyDedication (**safeguarding: show a child's name only if the "parental consent recorded" box is ticked; no child photos by default**) · 150 Anniversary → card.anniversary · 151 Birthday → card.birthday · 152 Memorial Service → card.memorial (**sober theme: muted colours, slow fades, no particles or fire**) · 153 Divine Remembrance → card.remembrance (same sober rules)

**12. Transitions and sections**
154 Worship → Word · 155 Prayer Session · 156 Scripture Reading · 157 Sermon Introduction · 158 Offering · 159 Announcement · 160 Testimony · 161 Guest Minister · 162 Service Closing → transition.{key} (transition slot, 1.5–3 s, auto-out) · 163 Intermission → card.intermission (with an optional break countdown) · 164 Coming Up Next → card.comingUp (**source: running order**, next item)

**13. Backgrounds and motion graphics** (background slot)
165 Animated Worship → background.worship · 166 Abstract Motion → background.abstract · 167 Particles → background.particles · 168 Light Rays → background.lightRays · 169 Golden Dust → background.goldDust · 170 Blue Gradient → background.blueGradient · 171 Church Auditorium → background.auditorium (**owner's photo**) · 172 Bible-Themed → background.bible · 173 Cross → background.cross · 174 Clouds and Heaven → background.clouds · 175 Fire → background.fire · 176 Water and Ocean → background.water · 177 Nature → background.nature (owner's images or video) · 178 Cinematic → background.cinematic (owner's video) · 179 Looping Video → background.loop (any uploaded MP4 or WebM) · 180 Transparent Animated → background.alphaParticles (transparent: particles and light over the camera)

Procedural presets (165–170, 172–176) are built in CSS or canvas, so they need no media and work offline. Photo and video presets use the owner's images. **Never fetch random stock media from the internet:** licensing is unknown.

**14. Special broadcast overlays** (banner slot, unless noted)
181 Breaking-News Style → banner.breaking · 182 Important Information → banner.info · 183 Emergency Notice → banner.emergency (**highest priority: shows above everything except the transition slot; high-contrast red and white; never auto-hides**) · 184 Guest Welcome → banner.guestWelcome · 185 Next Programme → banner.nextProgramme (**source: calendar**) · 186 Now Playing → bar.nowPlaying (bar) · 187 Upcoming Programme → banner.upcoming · 188 Social Follow → banner.follow · 189 Subscribe and Like → banner.subscribe (animated button) · 190 YouTube Notification → banner.ytBell · 191 Scrolling News Ticker → ticker.news (ticker) · 192 Contact Us → banner.contact · 193 Website URL → banner.website · 194 WhatsApp Contact → banner.whatsapp · 195 Prayer Request Info → banner.prayerRequest

**15. Stage and presenter display** (stage component; **default targets: Stage only**)
196 Current Slide · 197 Next Slide · 198 Speaker Notes · 199 Current Scripture · 200 Next Scripture · 201 Countdown · 202 Clock · 203 Service Schedule · 204 Song Chords · 205 Presenter Notes → stage.{key}.

These panels can be combined into stage layouts: for example "Preacher" (current scripture, timer, clock, notes) and "Worship team" (current and next lyric lines with chords).

**16. Branding and identity**
206 Logo Animation → logo.sting (transition slot, about 3 s) · 207 Logo Watermark → = #99 · 208 Church Name Lower Third → lowerThird.churchName · 209 Theme Banner → banner.theme · 210 Ministry Department ID → badge.department (Administration, Media, Finance, Compliance, Publicity, Lit Nation) · 211 Location Banner → banner.location (**text: "Scarborough, United Kingdom", never a street address**) · 212 Vision Statement → = #140 (statement variant) · 213 Motto Overlay → bar.motto (default "The Nations Are Taken.") · 214 Branded Scripture Frame · 215 Branded Worship Frame · 216 Branded Announcement Frame → **theme skins**: decorative frames wrapped around scripture, lyrics and card components when the skin is on (`skin: 'branded'`) · 217 Branded Broadcast Border → frame.brandedBorder

Total: 217 named templates, built from about 150 distinct presets, because duplicates share one.

---

## 6. Content library (control page, stored in D1 and mirrored to the Hub)

- **People:** name, title, department, photo, default lower-third preset. Pre-seed the Setman ("Prophet Segun Adebayo, the Setman"); everyone else is added by the team.
- **Songs:**
  - title, artist or minister, CCLI song number, copyright line;
  - sections (Verse 1, Chorus, Bridge…) with lines and optional chords for the stage;
  - order and arrangement.
  - Lyrics are split into lines automatically and the operator can adjust. **Don't ship any copyrighted lyrics:** the library starts empty.
  - **Import:** paste plain text, with `[Chorus]` style headings becoming sections.
  - **Optional (investigate first):** importing FreeShow show files. If they turn out to be readable JSON, build an importer; if not, skip it and say so.
- **Bible:**
  - bundle the **King James Version (public domain)** for offline lookup;
  - parse references such as "John 3:16-18", "Ps 23", "1 Cor 13:4–7";
  - other translations are typed or pasted manually and labelled with their name. **Don't bundle copyrighted translations** (NKJV, NIV, ESV and others need licences).
- **Announcements:** reusable cards with dates and an expiry.
- **Settings:** pulled from the website and Media Hub where possible and cached: social handles, website URL, WhatsApp number, contact emails and phones, giving and bank details, CCLI licence number, motto, logos.
- **Running order (service schedule):**
  - an ordered list of items, each with a planned start time and duration;
  - this drives #120, #139, #164, #203 and the **Next** button;
  - can be saved as a template ("Sunday Service", "GOAS", "Prayer night") and loaded.
- **Presets:** saved sets of item configurations and per-output switches.

---

## 7. Control page (UX requirements)

- **Layout (tablet landscape first, then works on laptop and phone):**
  - **Top:** live previews of each enabled output (OBS / FreeShow / Stage), drawn as scaled iframes of the real display page at 25% with transparency shown as a checkerboard;
  - **Left:** the library and template gallery (categories 1–16, with a search box);
  - **Centre:** the item editor (fields from the template schema);
  - **Right:** the running order.
- **Big buttons:** **TAKE** (green), **CLEAR** (per item), **CLEAR ALL** (per output), **NEXT / PREV** (running order, lyric line, scripture page, point reveal).
- **Per-item output switches:** three toggle chips, **OBS · FreeShow · Stage**, always visible on each item. This is the owner's key feature.
- **Live typing option:** "Update on air as I type" on or off per item; off by default.
- **Hotkeys** (laptop): Space = Take/Next, Esc = Clear, ←/→ = Prev/Next, 1–9 = jump to running-order item.
- **Accessibility and ease of use:**
  - touch targets ≥ 48 px;
  - plain English labels and no jargon ("Show", not "Take", in tooltips);
  - clear connection status ("Online · Hub · 3 screens connected");
  - who else is controlling, as presence avatars.
- **Activity log:** who showed what, and when.
- **Settings screen:**
  - output configuration (mode, quality, fps, safe area, theme);
  - display-link management (copy, rotate);
  - Hub tokens (create, revoke);
  - PIN change (on the Hub).

---

## 8. Camera frames (#76–93, #26, #86–90, #98, #144)

- The overlay never handles camera video. **OBS carries the cameras.** Frames are branded panels and borders with transparent holes, plus labels.
- Each frame preset exports its holes in 1920×1080 pixels, for example `pip: [{x:1380,y:700,w:480,h:270}]`.
- The control page shows these numbers with a "Copy OBS transform" button, and `SETUP-OBS.md` explains how to place camera sources under the overlay. Keep the hole coordinates identical across themes, so changing theme never needs any OBS change.
- **Guest video call (#90):** the frame is the same; the call window (for example a Zoom or Teams capture, or VDO.Ninja) is an OBS source under the hole.

---

## 9. FreeShow specifics

- **Setup:** in FreeShow, create an **Overlay**, add a **Website item** filling 1920×1080 with the FreeShow display link, and set the overlay to show on the outputs that need it.
- **Test first (Phase 1 acceptance):** does FreeShow render the page with a transparent background over slides?
  - **Yes:** use `mode: overlay`.
  - **No:** use `mode: fullframe` for the FreeShow output. Each fullscreen graphic then gets an opaque branded background, and lower thirds sit on a branded strip instead of over the slide. That's a per-output setting, so OBS stays transparent.
- FreeShow's own lyric and slide system can still be used. Our lyrics templates are mainly for OBS consistency, and for FreeShow when the team prefers one control point.
- Don't rely on FreeShow refreshing: the page updates itself through its live connection.
- **Stage output:** the `stage` link can be opened on any screen or browser (a confidence monitor or a tablet on the pulpit), or as a FreeShow stage layout's website item if supported.

---

## 10. Design system and brand

- **Brand images:** the owner will supply them. Put them untouched in `/brand/source/`. Then:
  - generate optimised WebP/AVIF and transparent PNGs into `/brand/processed/`;
  - extract the palette;
  - check contrast.
  - Also use the existing Photizo logo pack (3D gold, chrome, royal blue, neon ring; Photizo Nation and Photizo Fire Global marks). Ask the owner for its files if they aren't in the brand upload.
- **Default theme "Photizo Fire":**
  - deep violet `#0b0618` / `#1d1238`, gold `#f7ba49`, fire orange `#ff8a3d`, magenta `#e0337f`, light text `#f4efff`;
  - glass panels at 12–18% white with blur only in Full (Lite uses a solid tint, since blur is expensive);
  - a gold light-sweep accent.
- **Further themes** (switchable per output, same layouts):
  - "Royal" (navy and gold);
  - "Pure Light" (white panels, violet text, good for daytime projection);
  - "Sober" (charcoal and silver), used automatically by memorial and remembrance presets.
- **Typography:**
  - a strong display font for titles and a highly legible sans for body text, both bundled as WOFF2 and open-licence (for example Fraunces or Playfair Display, and Outfit or Inter; check the licences);
  - lower-third name 44–56 px, title 28–34 px, full-screen verse 54–72 px with auto-fit (shrink to fit, never overflow; split into pages beyond the maximum length);
  - text stroke and shadow tuned for readability over any camera image.
- **Motion:**
  - entrances 450–700 ms with an ease-out-back feel and a 3D tilt;
  - exits 300–400 ms;
  - light sweep every 6–8 s on idle lower thirds (Lite: CSS gradient mask);
  - honour `prefers-reduced-motion` and a per-output "Reduce motion" setting.
- **Safe areas:** title-safe 5% inset by default on the FreeShow and Stage outputs, 0–3% on OBS.

---

## 11. Performance (basic computers)

- **Lite is the default.**
  - Animate only `transform` and `opacity`.
  - Use `will-change` only during animation.
  - No `backdrop-filter`, no large blur filters, no WebGL.
  - Particles and embers come from short pre-rendered WebM-with-alpha loops (VP9), at most one playing at a time.
- **Auto quality:** measure frame time for 3 s after load and after each Take. If the 95th percentile exceeds 20 ms, drop to Lite and/or 30 fps, and report it in the control page's output status.
- **Pause** all idle animation loops when no item is on air (important for OBS CPU).
- **Budgets** (test machine profile: Chrome with 4× CPU throttling as a proxy, plus a real low-end laptop in Phase 4):
  - Lite overlay bundle ≤ 120 KB gzipped JS plus fonts;
  - first render ≤ 1 s on LAN;
  - steady state ≤ 10% of one CPU core with one lower third on air;
  - no memory growth over 3 hours (a soak test).
- **OBS settings** to document: Browser Source 1920×1080, FPS 30 or 60 to match the output, "Shutdown source when not visible" **off**, "Refresh browser when scene becomes active" **off**. Hardware acceleration for browser sources is on by default (Settings → Advanced); explain how to check it.

---

## 12. Security and secrets

- **Never commit secrets.** That covers the Hub PIN, Hub tokens, display keys, Cloudflare tokens and any API keys.
- **Hub PIN:**
  - the owner has chosen a PIN. **Don't hardcode it, don't write it in code, tests, docs or commit messages, and don't put it in a config file.**
  - The Hub asks for a PIN at first run (the owner types it), then stores only an **scrypt hash** in its local data folder.
  - Changing it requires the current PIN, from the control page on the Hub.
  - Lock out for 60 s after 5 wrong attempts.
  - Hub control sessions use an HttpOnly cookie, expire after 12 hours, and are scoped to LAN origins.
- **Cloud control** is behind Cloudflare Access (Photizo Media team policy). The Worker also verifies the Access JWT (audience, issuer, expiry), as photizo-media does.
- **Display links** are read-only, use 128-bit keys, and can be rotated. Display WebSockets reject any write messages.
- **Hub token** (Hub ↔ cloud): created in cloud control, shown once, stored hashed in D1, and revocable.
- **The Hub listens on the LAN only.** Document that it must never be port-forwarded. Allow-list request origins to the Hub's own addresses.
- **Content:** escape all text (no HTML injection from fields); URLs http(s) only; QR codes generated locally.
- **Safeguarding:** see #149. No children's photos by default; a consent tick is required for a child's name.

---

## 13. Build phases and acceptance checks

Stop after each phase, deploy or package, and give the owner a short report with screenshots.

**Phase 0: setup**
- Create the repository with its CLAUDE.md.
- Set up the Cloudflare Worker `photizo-overlays` on `overlay.photizofiregm.org`, with D1 `photizo-overlays`, an R2 bucket (or a prefix in the existing one) and a Durable Object class `OverlayRoom`.
- Create an Access application on `/control*` and `/api/admin*` using the existing reusable policy.
- Connect Workers Builds to `main`.
- **Acceptance:** an empty control page loads behind sign-in, and `/o/obs?k=` shows a transparent page.

**Phase 1: engine + 12 core templates**
- Sync protocol, state, display caching, reconnect.
- Control page skeleton with Take, Clear and the per-output switches.
- Templates #1, #16, #17, #31, #33, #46, #58, #94, #99, #109, #116, #191.
- Lite mode. OBS and FreeShow setup guides.
- **Acceptance:**
  - a Take appears in OBS in under 500 ms through the cloud;
  - the OBS/FreeShow switches work independently;
  - the display survives network loss without blanking;
  - **FreeShow transparency tested and reported** (§9);
  - the visual tests pass.

**Phase 2: complete catalogue + library**
- All 217 templates (§5.2).
- People, songs, Bible (offline KJV), announcements, settings, running order, presets.
- Calendar and live-status bindings.
- Themes and skins. Full mode effects.
- **Acceptance:**
  - the gallery page renders every template with its sample data;
  - every preset has a visual snapshot (transparent and fullframe);
  - Lite performance budgets are met.

**Phase 3: offline Hub**
- The Bun server, embedded build, mDNS, QR status page, PIN, local store, cloud bridge with op-log sync, asset mirroring.
- Windows and Mac binaries and the start-at-login option.
- **Acceptance:**
  - unplug the internet: OBS and FreeShow keep working and a tablet on Wi-Fi controls them;
  - plug it back in: edits made offline appear in the cloud, and cloud edits made meanwhile merge by the rules;
  - tested on Windows 10/11 and macOS (Apple silicon and Intel).

**Phase 4: test and hand over**
- A rehearsal on the church's real computers: OBS and FreeShow, a 3-hour soak test, and a basic-laptop performance check.
- Write the operator guide (one page per category, with screenshots) and a "Sunday checklist".
- Record a training walkthrough script.
- Update the project notes.
- **Acceptance:** the owner runs a full mock service from a tablet without help.

---

## 14. Testing

- **Unit:** state reducer, HLC ordering and conflict merge, Bible reference parser, lyric splitter, cal.js bindings, countdown and timer maths (including UK clock changes).
- **Sync:** simulate 3 controls and 4 displays with random disconnects; the final state must be identical everywhere.
- **Visual (Playwright, 1920×1080):**
  - a snapshot per preset × theme;
  - **transparency check:** the pixel alpha of empty areas must be 0 in overlay mode;
  - text-overflow check: no element exceeds its box at maximum sample text lengths.
- **Performance:** a Playwright trace for each of the 12 core templates in Lite under CPU throttling (frame-time p95), and a 3-hour soak with memory sampling.
- **Manual checklist:** OBS (Windows and Mac), FreeShow (Windows and Mac), iPad Safari, Android Chrome, a basic Windows laptop.

---

## 15. Deliverables

1. Repository `adminphotizo/photizo-overlays`, with `main` deployed to `overlay.photizofiregm.org`.
2. Hub binaries for Windows x64 and macOS (arm64 and x64) as GitHub Release assets, with a HUB-INSTALL.md.
3. Docs: SETUP-OBS.md, SETUP-FREESHOW.md, OPERATOR-GUIDE.md, ARCHITECTURE.md.
4. A template gallery page at `/control/gallery`, showing every template with sample data.
5. An update to the project notes (`photizo-live-overlays.md`) recording addresses, IDs, how to deploy, how to rotate links, and how to reset the Hub PIN (delete the hash file locally, then set a new PIN at next start).

---

## 16. Open questions to raise with the owner (don't guess)

- Final domain: `overlay.photizofiregm.org` (proposed).
- CCLI licence number, for #108.
- Which department names and colours to use for #210.
- Whether FreeShow and OBS run on the same computer at Sunday services.
- The fonts the owner prefers, if any, beyond the brand images.
- Whether Durable Objects are on the current plan, or whether the $5 a month Workers Paid plan is approved (only if needed).
