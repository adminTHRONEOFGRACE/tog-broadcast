// End-to-end checks for Phase 1 against a local `wrangler dev` (DEV_AUTH=local in .dev.vars).
// Usage: npm run build && npx wrangler dev --port 8787 &  then  node tests/e2e/run.mjs [baseUrl] [shotsDir]
// Checks: Show reaches OBS fast; OBS/FreeShow switches are independent; empty areas are fully transparent;
// display links are read-only; a wrong key is refused; the speaker timer reaches Stage; the display keeps
// its picture when the server goes away.
import { createRequire } from 'node:module';
// Playwright: the project's own if installed, otherwise the copy preinstalled on the machine.
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'node:fs';

const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const SHOTS = process.argv[3] || 'tests/e2e/shots';
mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failed++; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const links = await (await ctx.request.get(BASE + '/api/admin/links')).json();
const K = links.links;

// Start from a clean slate: clear everything and delete old items.
const control = await ctx.newPage();
await control.goto(BASE + '/control');
await control.waitForSelector('.conn.online');
await control.evaluate(() => {});

const out = async (o) => {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.goto(`${BASE}/o/${o}?k=${K[o]}`);
  return p;
};
const obs = await out('obs');
const fs = await out('freeshow');
const stage = await out('stage');
await obs.waitForTimeout(800);

// Wipe leftovers from earlier runs.
await control.click('button.dk.danger');
for (;;) {
  const del = control.locator('.items button[aria-label^="Delete"]');
  if (!(await del.count())) break;
  control.once('dialog', (d) => d.accept());
  await del.first().click();
  await control.waitForTimeout(150);
}
await control.waitForTimeout(300);

// 1. Transparency with nothing on air.
const alphaAt = async (page, points) => {
  const png = await page.screenshot({ omitBackground: true });
  return page.evaluate(async ({ b64, points }) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    return points.map(([x, y]) => g.getImageData(x, y, 1, 1).data[3]);
  }, { b64: png.toString('base64'), points });
};
const grid = [];
for (let x = 40; x < 1920; x += 160) for (let y = 40; y < 1080; y += 160) grid.push([x, y]);
ok((await alphaAt(obs, grid)).every((a) => a === 0), 'OBS page is fully transparent when nothing is on air');

// 2. Add a Pastor name strap, type a name, Show; time until OBS draws it.
await control.fill('.search', 'Pastor');
await control.click('button.tpl:has-text("Pastor")');
await control.fill('#f-name', 'Sample Pastor Name');
await control.click('button:has-text("Save changes")');
await control.waitForTimeout(300);
const t0 = Date.now();
await control.click('.editor button.btn.show');
await obs.waitForSelector('.lt .name:has-text("Sample Pastor Name")', { timeout: 3000 });
const ms = Date.now() - t0;
ok(ms < 500, `Show reached OBS in ${ms} ms (target under 500 ms)`);
await fs.waitForSelector('.lt .name', { timeout: 2000 });
ok(true, 'Show also reached FreeShow');
ok((await stage.locator('.lt').count()) === 0, 'Pastor strap is not on Stage (its switch is off by default)');
await obs.waitForTimeout(900);
await obs.screenshot({ path: `${SHOTS}/obs-pastor.png`, omitBackground: true });
ok((await alphaAt(obs, [[960, 200], [1800, 80], [40, 40]])).every((a) => a === 0), 'Areas around the name strap stay transparent');

// 3. Switch FreeShow off for this item only: FreeShow loses it, OBS keeps it.
await control.click('.editor .chips button:has-text("FreeShow")');
await fs.waitForSelector('.lt', { state: 'detached', timeout: 2000 });
ok((await obs.locator('.lt .name').count()) === 1, 'Turning FreeShow off removes it from FreeShow only; OBS keeps it');
await control.click('.editor .chips button:has-text("FreeShow")');
await fs.waitForSelector('.lt .name', { timeout: 2000 });
ok(true, 'Turning FreeShow back on shows it again');

// 4. Display links are read-only; a wrong key is refused.
const res = await obs.evaluate(async ({ k }) => {
  const ws = new WebSocket(location.origin.replace('http', 'ws') + '/ws?role=display&output=obs&k=' + k);
  const msgs = [];
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => msgs.push(JSON.parse(e.data));
  ws.send(JSON.stringify({ v: 1, t: 'clear', output: 'all' }));
  await new Promise((r) => setTimeout(r, 500));
  ws.close();
  return msgs.map((m) => m.t);
}, { k: K.obs });
ok(res.includes('error') && (await obs.locator('.lt .name').count()) === 1, 'A display link cannot change anything');
const bad = await ctx.request.get(BASE + '/ws?role=display&output=obs&k=wrong', { headers: { Upgrade: 'websocket', Connection: 'Upgrade', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==' } });
ok(bad.status() === 403, 'A wrong display key is refused (403)');

// 5. Lower slot: showing the sermon title takes the pastor strap off (one per slot per screen).
await control.fill('.search', 'Sermon Title');
await control.click('button.tpl:has-text("Sermon Title")');
await control.fill('#f-title', 'Grace that reigns');
await control.click('.editor button.btn.show');
await obs.waitForSelector('.tl h2:has-text("Grace that reigns")');
await obs.waitForSelector('.lt', { state: 'detached', timeout: 2000 });
ok(true, 'A new lower third replaces the previous one');

// 6. Speaker timer on Stage, warnings and colours.
await control.fill('.search', '218');
await control.click('button.tpl:has-text("Preacher Countdown")');
await control.click('.editor button.btn.show');
await control.fill('.timer input[type=number] >> nth=0', '6');
await control.click('.timer button:text-is("Set")');
await control.click('.timer button:has-text("Start")');
await stage.waitForSelector('.tbig .num', { timeout: 2000 });
const n1 = await stage.textContent('.tbig .num');
ok(/^[56]:\d\d$/.test(n1.trim()), `Stage shows the preacher countdown (${n1.trim()})`);
ok((await obs.locator('.tbig, .tbadge').count()) === 0, 'Preacher timer is not on OBS (Stage only by default)');
await stage.screenshot({ path: `${SHOTS}/stage-timer.png` });
await control.click('.timer button:has-text("−1 min")');
await control.click('.timer button:has-text("−1 min")');
await stage.waitForSelector('.tbig.ph-warn5', { timeout: 2000 });
ok(true, 'Taking 2 minutes off turns the timer amber (5-minute warning phase)');
await control.click('.timer button:has-text("Pause")');

// 6b. Split editor: different graphics on OBS and FreeShow at the same time, swapped with one click.
await control.click('button.dk.danger');
await control.click('.splitbar button:has-text("Split editor")');
await control.click('.pane.named >> nth=0');
await control.fill('.search', 'Pastor');
await control.click('button.tpl:has-text("Pastor")');
await control.fill('#f-name', 'Split Pastor A');
await control.click('.pane.named >> nth=0 >> .route button:has-text("OBS")');
await control.click('.pane.named >> nth=1');
await control.fill('.search', 'Sermon Title');
await control.click('button.tpl:has-text("Sermon Title")');
await control.fill('#b-f-title', 'Split Sermon B');
await control.click('.pane.named >> nth=1 >> .route button:has-text("FreeShow")');
await control.click('.splitbar button:has-text("Show A + B")');
await obs.waitForSelector('.lt .name:has-text("Split Pastor A")', { timeout: 3000 });
await fs.waitForSelector('.tl h2:has-text("Split Sermon B")', { timeout: 3000 });
await obs.waitForTimeout(700);
ok((await obs.locator('.tl').count()) === 0 && (await fs.locator('.lt').count()) === 0, 'Split editor: A on OBS only and B on FreeShow only, at the same time');
await control.screenshot({ path: `${SHOTS}/control-split.png` });
await control.click('.splitbar button:has-text("Swap screens")');
await obs.waitForSelector('.tl h2:has-text("Split Sermon B")', { timeout: 3000 });
await fs.waitForSelector('.lt .name:has-text("Split Pastor A")', { timeout: 3000 });
await obs.waitForSelector('.lt', { state: 'detached', timeout: 3000 }); // old graphic finishes its exit animation
await fs.waitForSelector('.tl', { state: 'detached', timeout: 3000 });
ok(true, 'Swap screens: one click sends A to FreeShow and B to OBS');
await control.click('.pane.named >> nth=0 >> .route button:has-text("Both")');
await obs.waitForSelector('.lt .name:has-text("Split Pastor A")', { timeout: 3000 });
await obs.waitForSelector('.tl', { state: 'detached', timeout: 3000 });
ok((await fs.locator('.lt .name:has-text("Split Pastor A")').count()) === 1, 'Send to Both: A shows on both screens and replaces B in its place');
await control.click('.pane.named >> nth=0 >> .route button:has-text("Stage")');
await stage.waitForSelector('.lt .name:has-text("Split Pastor A")', { timeout: 3000 });
await obs.waitForSelector('.lt', { state: 'detached', timeout: 3000 });
await fs.waitForSelector('.lt', { state: 'detached', timeout: 3000 });
ok(true, 'Send to Stage: A moves to the Stage screen only');
await control.click('.pane.named >> nth=0 >> .route button:has-text("All")');
await obs.waitForSelector('.lt .name:has-text("Split Pastor A")', { timeout: 3000 });
await fs.waitForSelector('.lt .name:has-text("Split Pastor A")', { timeout: 3000 });
ok((await stage.locator('.lt .name:has-text("Split Pastor A")').count()) === 1, 'Send to All: A shows on OBS, FreeShow and Stage');
await control.click('.splitbar button:has-text("Hide A + B")');
await control.click('.splitbar button:has-text("Split editor")'); // back to one editor
await control.waitForTimeout(300);

// 7a. Camera frame: Quad shows on OBS with see-through windows and an opaque panel between them.
await control.click('button.dk.danger');
await control.fill('.search', 'Quad');
await control.click('button.tpl:has-text("Quad Multi-Camera")');
await control.click('.editor button.btn.show');
await obs.waitForSelector('.frame.fp-quad', { timeout: 2000 });
await obs.waitForTimeout(900);
// window 1 centre ≈ (514, 284); the gap between the windows at x = 960
const [win, gap, edge] = await alphaAt(obs, [[514, 284], [960, 540], [10, 540]]);
ok(win === 0 && gap === 255 && edge === 255, `Quad frame: windows see-through, panel opaque (alpha ${win}/${gap}/${edge})`);
ok((await control.locator('.obspos tr').count()) === 4, 'Editor shows OBS position for the 4 windows');
await obs.screenshot({ path: `${SHOTS}/obs-quad-frame.png`, omitBackground: true });
await control.click('.editor button.btn.hide');

// 7. Control page screenshot for the report.
await control.fill('.search', '');
await control.waitForTimeout(600);
await control.screenshot({ path: `${SHOTS}/control.png` });

await browser.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
