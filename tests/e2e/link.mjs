// End-to-end: fake FreeShow + fake OBS (tests/e2e/fakes.ts) + the real link program + local wrangler dev.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const B = process.argv[2] || 'http://127.0.0.1:8787';
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const set = (scenario) => fetch('http://127.0.0.1:5599/set', { method: 'POST', body: JSON.stringify({ scenario }) });
const obsCalls = async () => (await fetch('http://127.0.0.1:5599/obs')).json();

await set('song'); // start from a song, so the first passage is a change
await new Promise((r) => setTimeout(r, 1500));
const b = await chromium.launch();
const K = (await (await fetch(B + '/api/admin/links')).json()).links;
const c = await b.newPage({ viewport: { width: 1600, height: 1000 } });
await c.goto(B + '/control');
await c.waitForSelector('.conn.online');
await c.click('button.dk.danger');
await c.waitForSelector('.fsstat:has-text("Link connected")', { timeout: 8000 });
ok(true, 'Control page shows the FreeShow link as connected');
const obs = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await obs.goto(`${B}/o/obs?k=${K.obs}`);
const fsPage = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await fsPage.goto(`${B}/o/freeshow?k=${K.freeshow}`);
await obs.waitForTimeout(800);

let t0 = Date.now();
await set('john');
await obs.waitForSelector('.lowerbox .tag:has-text("John 3:16")', { timeout: 5000 });
ok(true, `FreeShow Scripture reached the OBS lower third in ${Date.now() - t0} ms (Follow on)`);
ok((await obs.textContent('.lowerbox .vs')).includes('For God so loved'), 'Verse text is shown');
ok((await fsPage.locator('.lowerbox').count()) === 0, 'Not added on top of FreeShow itself (OBS only by default)');
await obs.screenshot({ path: process.argv[3] ? process.argv[3] + '/obs-freeshow-scripture.png' : 'tests/e2e/shots/obs-freeshow-scripture.png', omitBackground: true });

await set('psalm');
await obs.waitForSelector('.lowerbox .tag:has-text("Psalm 23:1")', { timeout: 5000 });
ok(true, 'Changing passage in FreeShow updates the lower third');

await set('song');
await obs.waitForSelector('.lowerbox', { state: 'detached', timeout: 5000 });
ok(true, 'FreeShow moving to a song takes the Scripture off');

await set('weird');
await c.waitForSelector('.fsstat:has-text("not understood")', { timeout: 5000 });
await obs.waitForTimeout(1500);
ok((await obs.locator('.lowerbox').count()) === 0, 'A FreeShow answer that is not understood shows nothing (fail safe) and the control page says why');

await set('john');
await obs.waitForSelector('.lowerbox .tag:has-text("John 3:16")', { timeout: 5000 });
await c.click('section[aria-label="FreeShow link"] button:has-text("Hide")');
await obs.waitForSelector('.lowerbox', { state: 'detached', timeout: 3000 });
ok(true, 'Hide on the control page takes it off');
await c.click('section[aria-label="FreeShow link"] button:has-text("Follow FreeShow")'); // Follow off
await set('psalm');
await obs.waitForTimeout(1800);
ok((await obs.locator('.lowerbox').count()) === 0, 'With Follow off, a new passage does not show by itself');
await c.click('section[aria-label="FreeShow link"] button.show');
await obs.waitForSelector('.lowerbox .tag:has-text("Psalm 23:1")', { timeout: 3000 });
ok(true, 'With Follow off, Show puts the latest passage on');
await c.click('section[aria-label="FreeShow link"] button:has-text("Follow FreeShow")'); // Follow on again

await c.click('section[aria-label="FreeShow link"] button:has-text("NDI picture")');
await c.waitForTimeout(1500);
let calls = await obsCalls();
ok(calls.some((x) => x.sceneName === 'Service' && x.sceneItemId === 7 && x.sceneItemEnabled === true), 'NDI switch: OBS source "FreeShow NDI" turned on');
await c.click('section[aria-label="FreeShow link"] button:has-text("NDI picture")');
await c.waitForTimeout(1500);
calls = await obsCalls();
ok(calls.at(-1)?.sceneItemEnabled === false, 'NDI switch: OBS source turned off again');

// Camera frames: automatic placement moves the OBS cameras under the windows.
const transforms = async () => (await fetch('http://127.0.0.1:5599/transforms')).json();
await c.click('section[aria-label="FreeShow link"] button:has-text("Hide")').catch(() => {});
await c.click('.menubar button[aria-label="Settings"], button:has-text("Settings")').catch(() => {});
const auto = c.locator('dialog button:has-text("Automatic placement")');
if ((await auto.getAttribute('aria-pressed')) !== 'true') await auto.click();
await c.click('dialog button:has-text("Done")');
await c.fill('.search', 'Quad');
await c.click('button.tpl:has-text("Quad Multi-Camera")');
await c.click('.editor button.btn.show');
await c.waitForTimeout(2000);
let tf = await transforms();
const quad = await c.$$eval('.obspos .mono', (els) => els.map((e) => e.textContent.trim()));
const want = quad.map((q) => q.match(/-?\d+/g).map(Number));
const placedOk = [11, 12, 13, 14].every((id, i) => {
  const t = [...tf].reverse().find((x) => x.id === id);
  return t && t.positionX === want[i][0] && t.positionY === want[i][1] && t.boundsWidth === want[i][2] && t.boundsHeight === want[i][3] && t.boundsType === 'OBS_BOUNDS_SCALE_OUTER';
});
ok(placedOk, 'Quad frame: the link put Camera 1–4 exactly under the 4 windows (same numbers as OBS position)');
await c.click('.editor button.btn.hide');
await c.waitForTimeout(2000);
tf = await transforms();
const last1 = [...tf].reverse().find((x) => x.id === 11);
calls = await obsCalls();
const hidden2 = [...calls].reverse().find((x) => x.sceneItemId === 12);
ok(last1?.positionX === 0 && last1?.boundsWidth === 1920 && hidden2?.sceneItemEnabled === false, 'Frame hidden: Camera 1 back to full screen, the other cameras hidden');

// Link program stops: the room takes the Scripture off.
await set('john');
await obs.waitForSelector('.lowerbox .tag:has-text("John 3:16")', { timeout: 5000 });
execSync('pkill -f "[t]og-link-linux" || true');
t0 = Date.now();
await obs.waitForSelector('.lowerbox', { state: 'detached', timeout: 15000 });
ok(true, `Link program stopped: Scripture taken off after ${Date.now() - t0} ms`);
await c.waitForSelector('.fsstat:has-text("not connected")', { timeout: 5000 });
ok(true, 'Control page shows the link as not connected');
await c.screenshot({ path: process.argv[3] ? process.argv[3] + '/control-freeshow.png' : 'tests/e2e/shots/control-freeshow.png' });
await b.close();
console.log(failed ? `\n${failed} failed` : '\nAll link checks passed');
process.exit(failed ? 1 : 0);
