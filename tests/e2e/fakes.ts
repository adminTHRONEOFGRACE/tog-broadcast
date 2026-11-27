// Stand-ins for FreeShow's REST API (port 5506) and OBS WebSocket v5 (port 4455), for testing the link program.
// Control them over HTTP on port 5599: POST /set {scenario}  GET /obs (calls seen).
import { createHash } from 'node:crypto';
const sha = (s: string) => createHash('sha256').update(s).digest('base64');
let scenario = 'song';
const PW = 'fs-test-pw';
const OBS_PW = 'obs-test-pw';
const run = (value: string, key?: string) => ({ value, style: '', ...(key ? { sourceDynamicKey: key } : {}) });
const scripture = (ref: string, text: string) => ({ action: 'get_output', data: { slide: { id: 'temp', tempItems: [{ style: '', lines: [{ align: '', text: [run('3'), run(text, 'scripture_text:0')] }] }], customDynamicValues: { scripture_reference: ref } } } });
const answers: Record<string, unknown> = {
  song: { action: 'get_output', data: { slide: { id: 'abc', index: 1 } } },
  john: scripture('John 3:16', 'For God so loved the world, that he gave his only begotten Son.'),
  psalm: scripture('Psalm 23:1', 'The LORD is my shepherd; I shall not want.'),
  weird: { action: 'get_output', data: { slide: { id: 'temp', tempItems: [{ lines: [{ text: [run('{key_0_0}', 'scripture_text:0')] }] }], customDynamicValues: { scripture_reference: 'John 1:1' } } } },
};
Bun.serve({ port: 5506, async fetch(req) {
  if ((req.headers.get('authorization') || '') !== 'Bearer ' + PW) return Response.json({ status: 401 }, { status: 401 });
  if (scenario === 'down') return new Response('', { status: 500 });
  return Response.json(answers[scenario]);
} });
const calls: unknown[] = [];
const transforms: Record<string, unknown>[] = [];
const CAMS: Record<string, number> = { 'Camera 1': 11, 'Camera 2': 12, 'Camera 3': 13, 'Camera 4': 14 };
const salt = 'c2FsdA==', challenge = 'Y2hhbA==';
Bun.serve({ port: 4455, fetch(req, srv) { return srv.upgrade(req) ? undefined : new Response('ws only', { status: 400 }); }, websocket: {
  open(ws) { ws.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1, authentication: { salt, challenge } } })); },
  message(ws, raw) {
    const m = JSON.parse(String(raw));
    if (m.op === 1) return m.d.authentication === sha(sha(OBS_PW + salt) + challenge) ? ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } })) : ws.close(4009, 'auth');
    if (m.op !== 6) return;
    const { requestType: t, requestId, requestData: d } = m.d;
    const reply = (responseData: unknown, ok = true) => ws.send(JSON.stringify({ op: 7, d: { requestType: t, requestId, requestStatus: { result: ok, code: ok ? 100 : 600 }, responseData } }));
    if (t === 'GetSceneList') return reply({ scenes: [{ sceneName: 'Service' }, { sceneName: 'Worship' }] });
    if (t === 'GetSceneItemId') {
      if (d.sceneName === 'Service' && d.sourceName === 'FreeShow NDI') return reply({ sceneItemId: 7 });
      if (d.sceneName === 'Service' && CAMS[d.sourceName]) return reply({ sceneItemId: CAMS[d.sourceName] });
      return reply(null, false);
    }
    if (t === 'SetSceneItemEnabled') { calls.push(d); return reply({}); }
    // camera frames (automatic placement)
    if (t === 'GetCurrentProgramScene') return reply({ currentProgramSceneName: 'Service', sceneName: 'Service' });
    if (t === 'GetVideoSettings') return reply({ baseWidth: 1920, baseHeight: 1080, outputWidth: 1920, outputHeight: 1080 });
    if (t === 'SetSceneItemTransform') { transforms.push({ id: d.sceneItemId, ...d.sceneItemTransform }); return reply({}); }
  },
} });
Bun.serve({ port: 5599, async fetch(req) {
  const u = new URL(req.url);
  if (u.pathname === '/set') { scenario = (await req.json()).scenario; return Response.json({ ok: true }); }
  if (u.pathname === '/obs') return Response.json(calls);
  if (u.pathname === '/transforms') return Response.json(transforms);
  return new Response('?', { status: 404 });
} });
console.log('fakes ready');
