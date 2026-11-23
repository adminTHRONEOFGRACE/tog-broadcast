import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { authorise } from '../../apps/cloud/src/access';

const TEAM = 'rccgthroneofgrace.cloudflareaccess.com';
const AUD = 'test-aud';
let priv: CryptoKey;
const realFetch = globalThis.fetch;
const b64 = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString('base64url');

async function token(claims: Record<string, unknown>) {
  const head = b64(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', kid: 'k1' })));
  const body = b64(new TextEncoder().encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', priv, new TextEncoder().encode(head + '.' + body));
  return `${head}.${body}.${b64(sig)}`;
}
const good = (email: string) => ({ aud: [AUD], iss: `https://${TEAM}`, exp: Math.floor(Date.now() / 1000) + 600, email });

/** A stand-in for the tog-site database: email -> effective Studio role (inactive users are left out). */
const db = (rows: Record<string, string>, fail = false) => ({
  prepare: () => ({ bind: (email: string) => ({ first: async () => { if (fail) throw new Error('down'); return rows[email] ? { r: rows[email] } : null; } }) }),
}) as unknown as D1Database;

const req = async (email?: string) => new Request('https://broadcast.example/control', { headers: email ? { 'Cf-Access-Jwt-Assertion': await token(good(email)) } : {} });

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  priv = pair.privateKey;
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };
  globalThis.fetch = (async () => new Response(JSON.stringify({ keys: [jwk] }))) as unknown as typeof fetch;
});
afterAll(() => { globalThis.fetch = realFetch; });

describe('control sign-in and team check', () => {
  const env = (rows: Record<string, string>, extra = {}) => ({ ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, TEAM_DB: db(rows), ...extra });

  test('a Studio role that can go live is let in', async () => {
    const g = await authorise(await req('media@example.org'), env({ 'media@example.org': 'contributor' }));
    expect('who' in g && g.who.email).toBe('media@example.org');
  });
  test('signed in but not on the team: refused (the Access policy lets anyone sign in)', async () => {
    const g = await authorise(await req('stranger@example.org'), env({}));
    expect('status' in g && g.status).toBe(403);
  });
  test('Studio members (view only) and pastoral are refused', async () => {
    for (const r of ['member', 'pastoral']) {
      const g = await authorise(await req('x@example.org'), env({ 'x@example.org': r }));
      expect('status' in g && g.status).toBe(403);
    }
  });
  test('no token: 401', async () => {
    const g = await authorise(await req(), env({}));
    expect('status' in g && g.status).toBe(401);
  });
  test('wrong audience or expired: 401', async () => {
    const bad = await token({ ...good('media@example.org'), aud: ['other'] });
    const old = await token({ ...good('media@example.org'), exp: 1 });
    for (const t of [bad, old]) {
      const g = await authorise(new Request('https://b/control', { headers: { 'Cf-Access-Jwt-Assertion': t } }), env({ 'media@example.org': 'admin' }));
      expect('status' in g && g.status).toBe(401);
    }
  });
  test('fails closed: no ACCESS_AUD, no team list, or the team list is down', async () => {
    expect(await authorise(await req('a@b.org'), { ACCESS_TEAM_DOMAIN: TEAM, TEAM_DB: db({ 'a@b.org': 'owner' }) })).toMatchObject({ status: 503 });
    expect(await authorise(await req('a@b.org'), { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD })).toMatchObject({ status: 503 });
    expect(await authorise(await req('a@b.org'), { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, TEAM_DB: db({}, true) })).toMatchObject({ status: 503 });
  });
  test('DEV_AUTH=local is ignored once ACCESS_AUD is set', async () => {
    const g = await authorise(await req(), env({}, { DEV_AUTH: 'local' }));
    expect('status' in g && g.status).toBe(401);
  });
});
