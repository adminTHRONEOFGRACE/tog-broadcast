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

/** A stand-in for the tog-site database. Answers the three queries authorise() makes, from simple tables. */
interface Team { studio?: Record<string, string>; portal?: Record<string, { id: number; role: string }>; media?: number[] }
const db = (t: Team, fail = false) => ({
  prepare: (sql: string) => ({
    bind: (arg: string | number) => ({
      first: async () => {
        if (fail) throw new Error('down');
        if (sql.includes('FROM portal_users')) return t.portal?.[arg as string] ?? null;
        if (sql.includes('FROM portal_depts')) return t.media?.includes(arg as number) ? { ok: 1 } : null;
        if (sql.includes('FROM users')) return t.studio?.[arg as string] ? { r: t.studio[arg as string] } : null;
        return null;
      },
    }),
  }),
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
  const env = (t: Team, extra = {}) => ({ ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, TEAM_DB: db(t), ...extra });
  const media: Team = { portal: { 'm@x.org': { id: 5, role: 'worker' }, 'c@x.org': { id: 6, role: 'worker' }, 'p@x.org': { id: 7, role: 'owner' } }, media: [5], studio: { 'ed@x.org': 'editor', 'ad@x.org': 'admin' } };
  const gate = async (email: string, t = media) => authorise(await req(email), env(t));

  test('every Media team member is let in, whatever their Studio role', async () => {
    expect(await gate('m@x.org')).toEqual({ who: { email: 'm@x.org' } });
  });
  test('portal owner/admin and Studio Owner/Developer/Administrator are let in', async () => {
    expect('who' in (await gate('p@x.org'))).toBe(true);
    expect('who' in (await gate('ad@x.org'))).toBe(true);
  });
  test('signed in but not Media team: refused (the Access policy lets anyone sign in)', async () => {
    for (const e of ['stranger@x.org', 'c@x.org', 'ed@x.org']) expect(await gate(e)).toMatchObject({ status: 403 });
  });
  test('no token: 401', async () => {
    expect(await authorise(await req(), env(media))).toMatchObject({ status: 401 });
  });
  test('wrong audience or expired: 401', async () => {
    const bad = await token({ ...good('m@x.org'), aud: ['other'] });
    const old = await token({ ...good('m@x.org'), exp: 1 });
    for (const t of [bad, old]) {
      expect(await authorise(new Request('https://b/control', { headers: { 'Cf-Access-Jwt-Assertion': t } }), env(media))).toMatchObject({ status: 401 });
    }
  });
  test('fails closed: no ACCESS_AUD, no team list, or the team list is down', async () => {
    expect(await authorise(await req('m@x.org'), { ACCESS_TEAM_DOMAIN: TEAM, TEAM_DB: db(media) })).toMatchObject({ status: 503 });
    expect(await authorise(await req('m@x.org'), { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD })).toMatchObject({ status: 503 });
    expect(await authorise(await req('m@x.org'), { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, TEAM_DB: db(media, true) })).toMatchObject({ status: 503 });
  });
  test('DEV_AUTH=local is ignored once ACCESS_AUD is set', async () => {
    expect(await authorise(await req(), env(media, { DEV_AUTH: 'local' }))).toMatchObject({ status: 401 });
  });
});
