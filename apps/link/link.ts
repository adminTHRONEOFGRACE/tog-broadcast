// TOG FreeShow Link — runs on the FreeShow computer (Windows, Mac or Linux).
//  1. Asks FreeShow what is on screen (REST API, port 5506) about 3 times a second.
//  2. When it is a Scripture passage, sends the reference and text to the broadcast room, which fills the
//     "Scripture from FreeShow" lower third (and in Follow mode shows / hides it by itself).
//  3. Switches the OBS source that carries FreeShow's NDI picture on or off, as asked on the control page
//     (OBS WebSocket v5, port 4455).
//  4. Camera frames (when "Automatic placement" is on): moves and sizes the OBS camera sources under the
//     windows of the frame on air, in the scene that is on air, and hides the cameras the frame doesn't use.
// FAIL SAFE: if FreeShow can't be reached or its answer isn't fully understood, nothing is sent to air,
// and in Follow mode the lower third is taken off. If this program stops, the room takes it off within 10 s.
//
// Run:  tog-link            (first run asks for the settings and saves them)
//       tog-link --setup    (change the settings)
// Settings file: Windows %APPDATA%\tog-link\config.json, Mac/Linux ~/.tog-link/config.json (only this user can read it).
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { readFreeShowOutput, type FreeShowRead } from '../../packages/core/freeshow';
import { camPlan, H as STAGE_H, W as STAGE_W } from '../../packages/core/frames';
import type { LinkStatus } from '../../packages/core/protocol';
import { applyOps, newDoc, type Doc } from '../../packages/core/state';

const VERSION = '1.2.0';
const POLL_MS = 330;
const STATUS_MS = 3000;
const PING_MS = 4000;

interface Config {
  cloud: string;
  token: string;
  freeshowUrl: string;
  freeshowPassword: string;
  obsUrl: string;
  obsPassword: string;
}

// ---------------------------------------------------------------- settings
const dir = process.platform === 'win32' ? join(process.env.APPDATA || homedir(), 'tog-link') : join(homedir(), '.tog-link');
const file = join(dir, 'config.json');
const log = (...a: unknown[]) => console.log(new Date().toLocaleTimeString('en-GB'), ...a);

async function setup(old?: Partial<Config>): Promise<Config> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (q: string, dflt = '', secret = false) => {
    const shown = dflt ? (secret ? ' [keep current]' : ` [${dflt}]`) : '';
    const a = (await rl.question(`${q}${shown}: `)).trim();
    return a || dflt;
  };
  console.log('\nTOG FreeShow Link: settings. Press Enter to keep the value in [brackets].\n');
  const c: Config = {
    cloud: await ask('Broadcast address', old?.cloud || 'https://broadcast.rccgthroneofgracehessleuk.org'),
    token: await ask('Link token (control page > Settings > FreeShow link > New token)', old?.token, true),
    freeshowUrl: await ask('FreeShow API address (FreeShow > Settings > Connections > API)', old?.freeshowUrl || 'http://127.0.0.1:5506'),
    freeshowPassword: await ask('FreeShow API password (leave empty if none)', old?.freeshowPassword, true),
    obsUrl: await ask('OBS WebSocket address (empty = don\'t switch the NDI source)', old?.obsUrl ?? 'ws://127.0.0.1:4455'),
    obsPassword: await ask('OBS WebSocket password (OBS > Tools > WebSocket Server Settings)', old?.obsPassword, true),
  };
  rl.close();
  if (!/^https:\/\//.test(c.cloud) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(c.cloud)) throw new Error('The broadcast address must start with https://');
  if (!/^tog_link_[0-9a-f]{64}$/.test(c.token)) throw new Error('That link token does not look right. Make a new one on the control page and paste it exactly.');
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(c, null, 2), { mode: 0o600 });
  try { chmodSync(file, 0o600); } catch { /* Windows: the folder is already private to the user */ }
  console.log(`\nSaved to ${file}\n`);
  return c;
}

async function loadConfig(): Promise<Config> {
  let c: Partial<Config> | undefined;
  if (existsSync(file)) {
    try { c = JSON.parse(readFileSync(file, 'utf8')); } catch { c = undefined; }
  }
  if (process.argv.includes('--setup') || !c?.token) return setup(c);
  return c as Config;
}

// ---------------------------------------------------------------- state shared by the parts below
const status: LinkStatus = { freeshow: 'unreachable', obs: 'off', version: VERSION };
let doc: Doc = newDoc();
/** OBS is left alone until the room's real settings have arrived. */
let haveState = false;
let cloud: WebSocket | undefined;
let lastSent: string | undefined; // JSON of the last scripture value sent (undefined = nothing sent yet)

function sendCloud(m: object) {
  if (cloud?.readyState === WebSocket.OPEN) cloud.send(JSON.stringify({ v: 1, ...m }));
}
function sendStatus() {
  sendCloud({ t: 'linkstatus', status });
}

// ---------------------------------------------------------------- FreeShow
async function readFreeShow(c: Config): Promise<FreeShowRead | 'unreachable' | 'unauthorised'> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1500);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (c.freeshowPassword) headers.Authorization = 'Bearer ' + c.freeshowPassword;
    const r = await fetch(c.freeshowUrl.replace(/\/+$/, '') + '/', { method: 'POST', headers, body: JSON.stringify({ action: 'get_output' }), signal: ctrl.signal });
    if (r.status === 401) return 'unauthorised';
    if (r.status === 204) return { kind: 'other' };
    if (!r.ok) return { kind: 'unknown', why: 'FreeShow answered ' + r.status };
    const text = await r.text();
    if (!text.trim()) return { kind: 'other' };
    try {
      return readFreeShowOutput(JSON.parse(text));
    } catch {
      return { kind: 'unknown', why: 'answer was not JSON' };
    }
  } catch {
    return 'unreachable';
  } finally {
    clearTimeout(timer);
  }
}

/** Polls FreeShow. A new value must be read twice in a row before it is sent (no flicker during FreeShow's transitions). */
async function freeShowLoop(c: Config) {
  let candidate: string | undefined;
  for (;;) {
    const res = await readFreeShow(c);
    let value: { reference: string; text: string; translation: string } | null = null;
    const before = JSON.stringify(status);
    if (res === 'unreachable' || res === 'unauthorised') {
      status.freeshow = res;
      status.detail = res === 'unauthorised' ? 'FreeShow API password is wrong' : 'FreeShow API not answering: is FreeShow open with the API switched on?';
    } else if (res.kind === 'unknown') {
      status.freeshow = 'not-understood';
      status.detail = res.why;
    } else {
      status.freeshow = 'ok';
      status.detail = undefined;
      if (res.kind === 'scripture') value = { reference: res.reference, text: res.text, translation: res.translation };
    }
    if (JSON.stringify(status) !== before) sendStatus();
    const key = JSON.stringify(value);
    // Problems (null) are sent straight away: taking text off air is always safe. New text waits for a second read.
    if (key !== lastSent && (value === null || key === candidate)) {
      sendCloud({ t: 'fs', scripture: value });
      if (cloud?.readyState === WebSocket.OPEN) lastSent = key;
      if (value) log('Scripture:', value.reference);
      else if (lastSent !== undefined) log('Scripture off', status.detail ? `(${status.detail})` : '');
    }
    candidate = key;
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

// ---------------------------------------------------------------- broadcast room
function cloudLoop(c: Config) {
  let wait = 1000;
  let ping: ReturnType<typeof setInterval> | undefined;
  const connect = () => {
    const u = new URL('/ws', c.cloud);
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    u.searchParams.set('role', 'link');
    u.searchParams.set('t', c.token);
    const ws = new WebSocket(u.toString());
    cloud = ws;
    ws.onopen = () => {
      wait = 1000;
      lastSent = undefined; // send the current value again
      log('Connected to the broadcast room');
      sendStatus();
      clearInterval(ping);
      ping = setInterval(() => {
        sendCloud({ t: 'ping', at: Date.now() });
        sendStatus();
      }, PING_MS);
    };
    ws.onmessage = (e) => {
      let m: any;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.t === 'snapshot') {
        doc = { state: m.state, clocks: m.clocks };
        haveState = true;
      }
      else if (m.t === 'patch') applyOps(doc, m.ops || []);
      else return;
      obsWant();
      camWant();
      transitionWant();
    };
    ws.onclose = (e) => {
      clearInterval(ping);
      if (cloud !== ws) return;
      if (e.code === 1008 || e.code === 4001) log('The link token was replaced or revoked. Run with --setup and paste the new token.');
      else log(`Broadcast room not reachable, trying again in ${wait / 1000}s`);
      setTimeout(connect, wait);
      wait = Math.min(15_000, wait * 2);
    };
    ws.onerror = () => { /* onclose follows */ };
  };
  connect();
}

// ---------------------------------------------------------------- OBS (WebSocket v5): FreeShow NDI source on/off
let obs: WebSocket | undefined;
let obsReady = false;
let reqId = 0;
const pending = new Map<string, (d: any) => void>();
let applied: string | undefined;

const sha = (s: string) => createHash('sha256').update(s).digest('base64');
/** OBS WebSocket v5 authentication string. */
export const obsAuth = (password: string, salt: string, challenge: string) => sha(sha(password + salt) + challenge);

function obsRequest(requestType: string, requestData: object = {}): Promise<any> {
  return new Promise((resolve) => {
    if (!obs || !obsReady) return resolve({ requestStatus: { result: false } });
    const requestId = String(++reqId);
    const t = setTimeout(() => { pending.delete(requestId); resolve({ requestStatus: { result: false } }); }, 3000);
    pending.set(requestId, (d) => { clearTimeout(t); resolve(d); });
    obs.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
  });
}

let syncing = false;
async function obsWant() {
  const want = doc.state.link ? { show: !!doc.state.link.ndiShow, source: doc.state.link.ndiSource || 'FreeShow NDI' } : null;
  if (!want || !haveState || !obsReady || syncing) return;
  const key = JSON.stringify(want);
  if (key === applied) return;
  syncing = true;
  try {
    const scenes = (await obsRequest('GetSceneList')).responseData?.scenes ?? [];
    let found = 0;
    for (const sc of scenes) {
      const id = (await obsRequest('GetSceneItemId', { sceneName: sc.sceneName, sourceName: want.source })).responseData?.sceneItemId;
      if (typeof id !== 'number') continue;
      const r = await obsRequest('SetSceneItemEnabled', { sceneName: sc.sceneName, sceneItemId: id, sceneItemEnabled: want.show });
      if (r.requestStatus?.result) found++;
    }
    const before = status.obs;
    status.obs = found ? 'ok' : 'source-missing';
    if (!found) status.detail = `OBS has no source called "${want.source}"`;
    if (found) {
      applied = key;
      log(`OBS: "${want.source}" ${want.show ? 'shown' : 'hidden'} in ${found} scene(s)`);
    }
    if (status.obs !== before || !found) sendStatus();
  } finally {
    syncing = false;
  }
  // The wanted state may have changed while we were busy.
  if (JSON.stringify({ show: !!doc.state.link?.ndiShow, source: doc.state.link?.ndiSource || 'FreeShow NDI' }) !== applied) setTimeout(obsWant, 200);
}

// ---------------------------------------------------------------- OBS: scene transition picked on the control page
let trApplied: string | undefined;
/** Reads OBS's transitions and the one in use, for the picker on the control page. */
async function obsTransitions() {
  if (!obsReady) return;
  const r = (await obsRequest('GetSceneTransitionList')).responseData;
  if (!r) return;
  const list = (Array.isArray(r.transitions) ? r.transitions : []).map((t: any) => String(t?.transitionName ?? '')).filter(Boolean).slice(0, 40);
  const cur = typeof r.currentSceneTransitionName === 'string' ? r.currentSceneTransitionName : undefined;
  const changed = JSON.stringify(list) !== JSON.stringify(status.transitions ?? []) || cur !== status.transition;
  status.transitions = list;
  status.transition = cur;
  if (changed) sendStatus();
}
/** Applies each pick once. A change made in OBS afterwards stays until the next pick. */
async function transitionWant() {
  const l = doc.state.link;
  const name = l?.obsTransition?.trim() || '';
  if (!name || !haveState || !obsReady) return;
  const key = name + '|' + (l?.obsTransitionAt ?? 0);
  if (key === trApplied) return;
  trApplied = key;
  const r = await obsRequest('SetCurrentSceneTransition', { transitionName: name });
  log(r.requestStatus?.result ? `OBS scene transition: ${name}` : `OBS has no scene transition called "${name}"`);
  await obsTransitions();
}

function obsLoop(c: Config) {
  if (!c.obsUrl) {
    status.obs = 'off';
    return;
  }
  let wait = 2000;
  const connect = () => {
    let ws: WebSocket;
    try { ws = new WebSocket(c.obsUrl, 'obswebsocket.json'); } catch { status.obs = 'unreachable'; return setTimeout(connect, wait); }
    obs = ws;
    ws.onmessage = (e) => {
      let m: any;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.op === 0) {
        const a = m.d?.authentication;
        // Scenes events (1 << 2): re-place the cameras when another scene goes on air.
        // Transitions events (1 << 4): keep the control page's transition picker up to date.
        const d: any = { rpcVersion: 1, eventSubscriptions: (1 << 2) | (1 << 4) };
        if (a) d.authentication = obsAuth(c.obsPassword || '', a.salt, a.challenge);
        ws.send(JSON.stringify({ op: 1, d }));
      } else if (m.op === 2) {
        obsReady = true;
        wait = 2000;
        applied = undefined; // OBS may have restarted: apply the wanted state again
        log('Connected to OBS');
        status.obs = 'ok';
        sendStatus();
        obsWant();
        camApplied = undefined;
        camWant();
        trApplied = undefined; // OBS may have restarted: use the transition picked on the control page again
        obsTransitions().then(transitionWant);
      } else if (m.op === 5 && /^(CurrentSceneTransitionChanged|SceneTransitionCreated|SceneTransitionRemoved|SceneTransitionNameChanged)$/.test(m.d?.eventType)) {
        obsTransitions();
      } else if (m.op === 5 && m.d?.eventType === 'CurrentProgramSceneChanged') {
        camApplied = undefined;
        camWant();
      } else if (m.op === 7) {
        pending.get(m.d?.requestId)?.(m.d);
        pending.delete(m.d?.requestId);
      }
    };
    ws.onclose = (e) => {
      obsReady = false;
      status.transitions = undefined;
      status.transition = undefined;
      status.obs = e.code === 4009 ? 'unauthorised' : 'unreachable';
      status.detail = e.code === 4009 ? 'OBS WebSocket password is wrong' : 'OBS WebSocket not answering (OBS > Tools > WebSocket Server Settings)';
      sendStatus();
      setTimeout(connect, wait);
      wait = Math.min(15_000, wait * 2);
    };
    ws.onerror = () => { /* onclose follows */ };
  };
  connect();
}


// ---------------------------------------------------------------- OBS: camera frames (automatic placement)
let camApplied: string | undefined;
let camBusy = false;
/** Moves the camera sources under the windows of the frame on air (see core/frames.ts camPlan). */
async function camWant() {
  if (!haveState || !obsReady || camBusy) return;
  const plan = camPlan(doc.state as never);
  if (!plan) return; // automatic placement off: never touch OBS
  const planKey = JSON.stringify(plan);
  camBusy = true;
  try {
    const scene = (await obsRequest('GetCurrentProgramScene')).responseData;
    const sceneName: string | undefined = scene?.currentProgramSceneName ?? scene?.sceneName;
    if (!sceneName) return;
    const key = JSON.stringify([sceneName, plan]);
    if (key === camApplied) return;
    // Canvas size: windows are in 1920×1080 stage pixels.
    const v = (await obsRequest('GetVideoSettings')).responseData;
    const kx = (v?.baseWidth || STAGE_W) / STAGE_W, ky = (v?.baseHeight || STAGE_H) / STAGE_H;
    const idOf = async (name: string) => (await obsRequest('GetSceneItemId', { sceneName, sourceName: name })).responseData?.sceneItemId as number | undefined;
    let placed = 0;
    const missing: string[] = [];
    for (const s of plan.show) {
      const id = await idOf(s.name);
      if (typeof id !== 'number') { missing.push(s.name); continue; }
      await obsRequest('SetSceneItemTransform', {
        sceneName, sceneItemId: id,
        sceneItemTransform: {
          positionX: Math.round(s.x * kx), positionY: Math.round(s.y * ky), alignment: 5, rotation: 0,
          boundsType: plan.fit === 'fit' ? 'OBS_BOUNDS_SCALE_INNER' : 'OBS_BOUNDS_SCALE_OUTER',
          boundsWidth: Math.max(1, Math.round(s.w * kx)), boundsHeight: Math.max(1, Math.round(s.h * ky)), boundsAlignment: 0,
          cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0,
          // OBS 31+: keep a filled camera inside its window (older OBS ignores it)
          cropToBounds: plan.fit === 'fill',
        },
      });
      await obsRequest('SetSceneItemEnabled', { sceneName, sceneItemId: id, sceneItemEnabled: true });
      placed++;
    }
    for (const name of plan.hide) {
      const id = await idOf(name);
      if (typeof id === 'number') await obsRequest('SetSceneItemEnabled', { sceneName, sceneItemId: id, sceneItemEnabled: false });
    }
    camApplied = key;
    log(`OBS cameras: ${plan.frame ? 'frame layout' : 'Camera 1 full screen'} in "${sceneName}" (${placed} placed${missing.length ? `, not in this scene: ${missing.join(', ')}` : ''})`);
  } finally {
    camBusy = false;
  }
  // The state may have changed while we were busy: go again only if the plan is different now.
  if (JSON.stringify(camPlan(doc.state as never)) !== planKey) setTimeout(camWant, 250);
}

// ---------------------------------------------------------------- start
async function main() {
  if (typeof WebSocket === 'undefined') {
    console.error('This program needs Node.js 22 or newer, or Bun. Or use the ready-made program for your computer.');
    process.exit(1);
  }
  const c = await loadConfig();
  log(`TOG FreeShow Link ${VERSION}. FreeShow: ${c.freeshowUrl}. OBS: ${c.obsUrl || 'not used'}. Broadcast: ${c.cloud}`);
  cloudLoop(c);
  obsLoop(c);
  freeShowLoop(c);
}

// Keep running through unexpected errors; the room's watchdog covers a real stop.
process.on('unhandledRejection', (e) => log('Error:', e));
process.on('uncaughtException', (e) => log('Error:', e));
if (!process.env.TOG_LINK_NO_START) main().catch((e) => {
  console.error(String(e?.message || e));
  process.exit(1);
});
