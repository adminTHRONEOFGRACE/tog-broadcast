// Cloudflare Access sign-in check (team rccgthroneofgrace). The Access application stops strangers at the edge;
// the Worker checks the token again (signature, audience, issuer, expiry), as tog-website does.

export interface AccessEnv {
  /** tog-website's database (tog-site), read only: the Studio team list decides who may control. */
  TEAM_DB?: D1Database;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  /** "local" only for `wrangler dev` on localhost: skips sign-in. Never set in production. */
  DEV_AUTH?: string;
}

export interface Who {
  email: string;
}

let jwks: { at: number; keys: Map<string, CryptoKey> } | undefined;

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));

async function keys(team: string): Promise<Map<string, CryptoKey>> {
  if (jwks && Date.now() - jwks.at < 3600_000) return jwks.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error('Access keys unavailable');
  const body = (await r.json()) as { keys: (JsonWebKey & { kid: string })[] };
  const map = new Map<string, CryptoKey>();
  for (const k of body.keys) {
    map.set(k.kid, await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
  }
  jwks = { at: Date.now(), keys: map };
  return map;
}

function cookie(req: Request, name: string) {
  const m = (req.headers.get('Cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? m[1] : '';
}

export async function verifyAccess(req: Request, env: AccessEnv): Promise<Who | null> {
  // Local development only: .dev.vars sets DEV_AUTH=local (never uploaded). Refused whenever an Access app is configured.
  if (env.DEV_AUTH === 'local' && !env.ACCESS_AUD) return { email: 'dev@localhost' };
  const team = env.ACCESS_TEAM_DOMAIN;
  const aud = env.ACCESS_AUD;
  if (!team || !aud) return null;
  // The header is added on paths the Access app covers; the cookie also comes with the WebSocket upgrade on /ws.
  const token = req.headers.get('Cf-Access-Jwt-Assertion') || cookie(req, 'CF_Authorization');
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const head = JSON.parse(new TextDecoder().decode(b64url(parts[0])));
    const claims = JSON.parse(new TextDecoder().decode(b64url(parts[1])));
    if (head.alg !== 'RS256') return null;
    const key = (await keys(team)).get(head.kid);
    if (!key) return null;
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
    if (!ok) return null;
    const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const now = Math.floor(Date.now() / 1000);
    if (!auds.includes(aud) || claims.iss !== `https://${team}` || !(claims.exp > now) || (claims.nbf && claims.nbf > now + 60)) return null;
    if (typeof claims.email !== 'string') return null;
    return { email: claims.email.toLowerCase() };
  } catch {
    return null;
  }
}

/** Studio roles that always may run broadcast graphics (top of the Studio ladder). */
export const STUDIO_TOP = ['owner', 'developer', 'admin'];
/** Portal roles that count as admins (tog-website src/studio.js mediaMembership). */
export const PORTAL_ADMIN = ['admin', 'site_admin', 'owner'];

export type Gate = { who: Who } | { status: 401 | 403 | 503; message: string };

/** Signed in AND one of: an active Media team member on the Workers Portal (any level), a portal admin/owner, or a Studio
 *  Owner/Developer/Administrator. Exactly the people who see the "Broadcast overlays" dock link in the Studio
 *  (owner's request, 23 Nov 2026). The Access policy lets anyone sign in, so this check is what keeps strangers out.
 *  Read-only; fails closed. */
export async function authorise(req: Request, env: AccessEnv): Promise<Gate> {
  if (env.DEV_AUTH === 'local' && !env.ACCESS_AUD) return { who: { email: 'dev@localhost' } };
  if (!env.ACCESS_AUD || !env.TEAM_DB) return { status: 503, message: 'The control page is not switched on yet (sign-in or team list not connected).' };
  const who = await verifyAccess(req, env);
  if (!who) return { status: 401, message: 'Please sign in.' };
  try {
    const db = env.TEAM_DB;
    const pu = await db.prepare(`SELECT id, role FROM portal_users WHERE lower(email) = ? AND status = 'active'`).bind(who.email).first<{ id: number; role: string }>();
    if (pu && PORTAL_ADMIN.includes(pu.role)) return { who };
    if (pu && (await db.prepare(`SELECT 1 AS ok FROM portal_depts WHERE user_id = ? AND dept = 'MEDIA' AND status = 'active'`).bind(pu.id).first())) return { who };
    const u = await db.prepare('SELECT COALESCE(studio_role, role) AS r FROM users WHERE lower(email) = ? AND active = 1').bind(who.email).first<{ r: string }>();
    if (u && STUDIO_TOP.includes(u.r)) return { who };
  } catch {
    return { status: 503, message: 'The team list could not be checked. Try again in a moment.' };
  }
  return { status: 403, message: `Signed in as ${who.email}, but broadcast graphics are for the Media team. Ask the head of Media to add you to the Media department on the Workers Portal.` };
}
