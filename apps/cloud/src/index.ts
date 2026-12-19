// Worker tog-broadcast: broadcast.rccgthroneofgracehessleuk.org
//   /                public home page (tabs: Control, Broadcast Kit)
//   /o/:output?k=…   overlay page for OBS, FreeShow or Stage (display-only link)
//   /control         control page (Cloudflare Access sign-in)
//   /ws              live connection (displays with their key; controls signed in)
//   /api/admin/*     display links and activity (signed in)
import { authorise, type AccessEnv } from './access';
import { OUTPUTS, type OutputId } from '../../../packages/core/types';
import type { OverlayRoom } from './room';

export { OverlayRoom } from './room';

interface Env extends AccessEnv {
  ASSETS: Fetcher;
  ROOM: DurableObjectNamespace<OverlayRoom>;
}

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
};
// Overlay pages may be framed only by our own control page (its live previews). They may frame only YouTube's
// privacy-enhanced player (YouTube video overlays #255–256).
const CSP_DISPLAY = "default-src 'self'; img-src 'self' data:; media-src 'self'; frame-src https://www.youtube-nocookie.com; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";
const CSP_HOME = "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const CSP_CONTROL = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

/** Same-site check for writes and control WebSockets. Compares with the Host the browser used
 *  (local development rewrites the URL to the custom domain, but keeps the Host header). */
function sameOrigin(req: Request, url: URL) {
  const o = req.headers.get('Origin');
  if (!o) return false;
  try {
    const h = new URL(o).host;
    return h === url.host || h === req.headers.get('Host');
  } catch {
    return false;
  }
}

const room = (env: Env) => env.ROOM.get(env.ROOM.idFromName('main'));

async function page(env: Env, req: Request, file: string, csp: string) {
  const r = await env.ASSETS.fetch(new Request(new URL('/' + file, req.url), { method: 'GET' }));
  const h = new Headers(r.headers);
  for (const [k, v] of Object.entries(SECURITY)) h.set(k, v);
  h.set('Content-Security-Policy', csp);
  h.set('Cache-Control', 'no-store');
  return new Response(r.body, { status: r.status, headers: h });
}

const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...SECURITY } });

const refuse = (g: { status: number; message: string }) =>
  new Response(g.message, { status: g.status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname;

    if (p === '/healthz') return json({ ok: true });

    // ---- overlay pages: no sign-in; the key is checked when the page connects
    const o = /^\/o\/([a-z]+)\/?$/.exec(p);
    if (o) {
      // /o/preview is the control page's Preview: no key, no connection; it only draws what its parent page posts.
      if (!OUTPUTS.includes(o[1] as OutputId) && o[1] !== 'preview') return new Response('Not found', { status: 404, headers: SECURITY });
      return page(env, req, 'o.html', CSP_DISPLAY);
    }

    // ---- live connection
    if (p === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      const role = url.searchParams.get('role');
      const fwd = new Request(req);
      if (role === 'control') {
        // Browsers send Origin on WebSocket upgrades: refuse other sites (cross-site WebSocket hijacking).
        if (!sameOrigin(req, url)) return new Response('Forbidden', { status: 403 });
        const g = await authorise(req, env);
        if (!('who' in g)) return refuse(g);
        fwd.headers.set('X-Who', g.who.email);
      } else fwd.headers.delete('X-Who');
      return room(env).fetch(fwd);
    }

    // ---- control page and admin API: signed in only
    if (p === '/control' || p.startsWith('/control/') || p.startsWith('/api/admin/')) {
      const g = await authorise(req, env);
      if (!('who' in g)) return refuse(g);
      const who = g.who;
      if (p.startsWith('/api/admin/')) {
        if (req.method === 'POST' && !sameOrigin(req, url)) return json({ error: 'Forbidden' }, 403);
        if (p === '/api/admin/links' && req.method === 'GET') return json({ links: await room(env).getLinks(), who: who.email });
        if (p === '/api/admin/links/rotate' && req.method === 'POST') {
          const body = (await req.json().catch(() => ({}))) as { output?: string };
          if (!OUTPUTS.includes(body.output as OutputId)) return json({ error: 'Unknown output' }, 400);
          return json({ links: await room(env).rotate(body.output as OutputId) });
        }
        if (p === '/api/admin/activity' && req.method === 'GET') return json({ log: await room(env).activity() });
        // FreeShow link token: shown once on creation; only a hash is stored.
        if (p === '/api/admin/link-token') {
          if (req.method === 'GET') return json({ exists: await room(env).linkTokenExists() });
          if (req.method === 'POST') return json({ token: await room(env).newLinkToken() });
          if (req.method === 'DELETE') {
            if (!sameOrigin(req, url)) return json({ error: 'Forbidden' }, 403);
            await room(env).revokeLinkToken();
            return json({ ok: true });
          }
        }
        return json({ error: 'Not found' }, 404);
      }
      if (p === '/control/guide.pdf') {
        const r = await env.ASSETS.fetch(new Request(new URL('/guide.pdf', req.url), { method: 'GET' }));
        return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="Broadcast-OS-guide.pdf"', 'Cache-Control': 'private, max-age=300', ...SECURITY } });
      }
      return page(env, req, 'control.html', CSP_CONTROL);
    }

    // ---- public home page: links to /control (signed in) and the Broadcast Kit site. No data, no script.
    if (p === '/' || p === '/index.html') return page(env, req, 'home.html', CSP_HOME);

    // The guide PDF is for signed-in Media team members only (served above at /control/guide.pdf).
    if (p === '/guide.pdf') return new Response('Not found', { status: 404, headers: SECURITY });

    // ---- built files (scripts, styles, fonts, logo)
    const r = await env.ASSETS.fetch(req);
    const h = new Headers(r.headers);
    for (const [k, v] of Object.entries(SECURITY)) h.set(k, v);
    if (p.startsWith('/assets/') && r.ok) h.set('Cache-Control', 'public, max-age=31536000, immutable');
    return new Response(r.body, { status: r.status, headers: h });
  },
};
