# Phase 0: what the owner does in Cloudflare

The code is on GitHub `main`. These steps need your Cloudflare login, so they can't be done from Claude's side.
Do them in this order.

## 1. Create the Worker from GitHub
1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Import a repository**.
2. Git account **adminTHRONEOFGRACE**, repository **tog-broadcast**, branch **main**.
3. Project name: **tog-broadcast** (it must match `name` in `wrangler.jsonc`).
4. Build command: `npm run build`. Deploy command: `npx wrangler deploy`. Non-production branch builds: **off**.
5. Save and deploy.

The first deploy:
- creates the Durable Object `OverlayRoom` (SQLite, Workers Free plan);
- adds **broadcast.rccgthroneofgracehessleuk.org** as the Worker's custom domain. Cloudflare creates that one DNS record itself.
  No other DNS record is touched. If the deploy says the name is already in use, tell Claude before changing anything.

Check: `https://broadcast.rccgthroneofgracehessleuk.org/healthz` shows `{"ok":true}`, and
`https://broadcast.rccgthroneofgracehessleuk.org/control` shows "The control page is not switched on yet". That is correct:
it stays locked until step 2.

## 2. Lock the control page with Access
1. **Zero Trust** (team `rccgthroneofgrace`) → **Access** → **Applications** → **Add an application** → **Self-hosted**.
2. Name: **TOG Broadcast control**. Session: 24 hours.
3. Add two public hostnames on `broadcast.rccgthroneofgracehessleuk.org`:
   - path `control`
   - path `api/admin`
4. Policy: choose the existing **"Studio: anyone can sign in (Studio team list …)"** policy. Don't make a new list of people.
   That policy lets anyone with an email code sign in, exactly as for the Studio. The Worker then checks the
   **Media team list** (read only, tog-site database) and only lets in active **Media department** members on the
   Workers Portal (any level), portal admins/owner, and Studio Owners, Developers and Administrators.
   Everyone else gets "broadcast graphics are for the Media team".
   To give someone access, the head of Media adds them to the Media department on the Workers Portal.
5. Save, then open the application and copy its **Application Audience (AUD) Tag**.
6. **Workers & Pages** → **tog-broadcast** → **Settings** → **Variables and secrets** → add a **Text** variable
   `ACCESS_AUD` = the AUD tag. Save and deploy. (`keep_vars` keeps it on later deploys.)

Check: open `/control` in a private window. Access asks you to sign in; after signing in with a Studio account, the control page opens and says "Online".
Sign in with an address that isn't on the Studio team: you should get "can't run broadcast graphics".

Don't put `/o/` or `/ws` behind Access: OBS and FreeShow can't sign in. Their links carry their own keys instead.

## 3. Tell Claude
Say "Phase 0 done". Claude then checks the live pages and finishes Phase 1 acceptance with you (FreeShow transparency test included).
