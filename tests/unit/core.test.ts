import { describe, expect, test } from 'bun:test';
import { partsOf } from '../../packages/core/parts';
import { Clock, compare, encode } from '../../packages/core/hlc';
import { RoomCore } from '../../packages/core/room';
import { applyOps, clearOps, makeItem, newDoc, stackOn, takeOps, visibleOn, type Doc } from '../../packages/core/state';
import { KIT_MEDIA, pages, TEMPLATE_LIST, TEMPLATES, youtubeEmbed, youtubeId, youtubeStart } from '../../packages/core/templates';
import { fmt, timerView } from '../../packages/core/timer';
import { londonTimeToday, londonToEpoch } from '../../packages/core/uktime';
import { checkWrite } from '../../packages/core/validate';
import type { Op } from '../../packages/core/types';

const T0 = Date.UTC(2026, 10, 29, 10, 0, 0);

describe('Hybrid Logical Clock', () => {
  test('ticks increase even when the wall clock stands still or goes back', () => {
    let wall = 1000;
    const c = new Clock('a', () => wall);
    const a = c.tick();
    const b = c.tick();
    wall = 500;
    const d = c.tick();
    expect(compare(a, b)).toBe(-1);
    expect(compare(b, d)).toBe(-1);
  });
  test('observing a remote clock moves past it', () => {
    const c = new Clock('a', () => 1000);
    c.observe(encode(5000, 7, 'b'));
    expect(compare(c.tick(), encode(5000, 7, 'b'))).toBe(1);
  });
});

describe('merge (last writer wins per field)', () => {
  const op = (path: string[], value: unknown, ms: number, node = 'x'): Op => ({ path, value, hlc: encode(ms, 0, node) });

  test('any order of the same ops gives the same state', () => {
    const item = makeItem('lowerThird.pastor', 'item000001', 't', 1);
    const ops: Op[] = [
      op(['items', 'item000001'], item, 1),
      op(['items', 'item000001', 'data', 'name'], 'A', 2),
      op(['items', 'item000001', 'data', 'name'], 'B', 3, 'y'),
      op(['items', 'item000001', 'targets', 'stage'], true, 4),
      op(['settings', 'ccliLicence'], '123', 5),
      op(['items', 'item000001', 'data'], { ...item.data, name: 'C', title: 'T' }, 2, 'z'),
      op(['items', 'item000002'], makeItem('badge.live', 'item000002', 't', 2), 6),
      op(['items', 'item000002'], null, 7),
      op(['items', 'item000002', 'data', 'label'], 'late', 8),
    ];
    const ref = newDoc();
    applyOps(ref, ops);
    const want = JSON.stringify(ref.state);
    for (let n = 0; n < 300; n++) {
      const shuffled = [...ops].sort(() => Math.random() - 0.5);
      const d = newDoc();
      applyOps(d, shuffled);
      expect(JSON.stringify(d.state)).toBe(want);
    }
    expect(ref.state.items.item000001.data.name).toBe('B');
    expect(ref.state.items.item000001.data.title).toBe('T');
    expect(ref.state.items.item000002).toBeUndefined();
  });

  test('refuses writes outside the state', () => {
    const d = newDoc();
    expect(applyOps(d, [op(['__proto__', 'x'], 1, 1)]).length).toBe(0);
    expect(applyOps(d, [op(['settings', 'a/b'], 1, 1)]).length).toBe(0);
    // An early field of an item that hasn't arrived is held, but is not an item until the item itself arrives.
    applyOps(d, [op(['items', 'early00001', 'data', 'name'], 'x', 1)]);
    expect(visibleOn(d.state, 'obs')).toEqual([]);
    expect(checkWrite(['items', 'early00001', 'data', 'name'], 'y', d.state.items, 't')).toBeUndefined();
  });
});

describe('take and clear', () => {
  const room = () => {
    const r = new RoomCore('test', undefined, () => T0);
    const add = (tpl: string, id: string) => r.handle({ v: 1, t: 'patch', ops: [{ path: ['items', id], value: makeItem(tpl, id, 't', 1), hlc: '' }] }, 't');
    return { r, add };
  };

  test('one item per slot per screen: taking a second lower third hides the first', () => {
    const { r, add } = room();
    add('lowerThird.pastor', 'pastor0001');
    add('title.sermon', 'sermon0001');
    r.handle({ v: 1, t: 'take', itemId: 'pastor0001' }, 't');
    r.handle({ v: 1, t: 'take', itemId: 'sermon0001' }, 't');
    expect(r.doc.state.items.pastor0001.state).toBe('off');
    expect(r.doc.state.items.sermon0001.state).toBe('on');
  });

  test('different screens do not collide', () => {
    const { r, add } = room();
    add('lowerThird.pastor', 'pastor0001');
    add('title.sermon', 'sermon0001');
    r.handle({ v: 1, t: 'patch', ops: [{ path: ['items', 'pastor0001', 'targets', 'freeshow'], value: false, hlc: '' }] }, 't');
    r.handle({ v: 1, t: 'patch', ops: [{ path: ['items', 'sermon0001', 'targets', 'obs'], value: false, hlc: '' }] }, 't');
    r.handle({ v: 1, t: 'take', itemId: 'pastor0001' }, 't');
    r.handle({ v: 1, t: 'take', itemId: 'sermon0001' }, 't');
    expect(visibleOn(r.doc.state, 'obs').map((i) => i.id)).toEqual(['pastor0001']);
    expect(visibleOn(r.doc.state, 'freeshow').map((i) => i.id)).toEqual(['sermon0001']);
  });

  test('badges stack up to three', () => {
    const { r, add } = room();
    for (const id of ['badge00001', 'badge00002', 'badge00003', 'badge00004']) {
      add('badge.live', id);
      r.handle({ v: 1, t: 'take', itemId: id }, 't');
    }
    expect(visibleOn(r.doc.state, 'obs').length).toBe(3);
    expect(r.doc.state.items.badge00001.state).toBe('off');
  });

  test('an emergency ticker is never pushed off by an ordinary scroll', () => {
    const { r, add } = room();
    add('ticker.weekly', 'weekly0001');
    add('ticker.emergency', 'emerg00001');
    add('ticker.daily', 'daily00001');
    r.handle({ v: 1, t: 'take', itemId: 'weekly0001' }, 't');
    r.handle({ v: 1, t: 'take', itemId: 'emerg00001' }, 't');
    expect(r.doc.state.items.weekly0001.state).toBe('off');
    r.handle({ v: 1, t: 'take', itemId: 'daily00001' }, 't');
    expect(r.doc.state.items.emerg00001.state).toBe('on');
    expect(r.doc.state.items.daily00001.state).toBe('on');
  });

  test('clearing one screen keeps the item on the other', () => {
    const { r, add } = room();
    add('lowerThird.pastor', 'pastor0001');
    r.handle({ v: 1, t: 'take', itemId: 'pastor0001' }, 't');
    r.handle({ v: 1, t: 'clear', output: 'obs' }, 't');
    expect(visibleOn(r.doc.state, 'obs').length).toBe(0);
    expect(visibleOn(r.doc.state, 'freeshow').length).toBe(1);
    r.handle({ v: 1, t: 'clear', output: 'all' }, 't');
    expect(visibleOn(r.doc.state, 'freeshow').length).toBe(0);
  });

  test('one graphic can be taken off one screen, leaving the others', () => {
    const { r, add } = room();
    add('lowerThird.pastor', 'pastor0001');
    add('lowerThird.pastor', 'pastor0002');
    r.handle({ v: 1, t: 'take', itemId: 'pastor0001' }, 't');
    r.handle({ v: 1, t: 'hide', itemId: 'pastor0001', output: 'obs' }, 't');
    expect(visibleOn(r.doc.state, 'obs').length).toBe(0);
    expect(visibleOn(r.doc.state, 'freeshow').map((i) => i.id)).toEqual(['pastor0001']);
    // last screen it is on: it goes off altogether
    r.handle({ v: 1, t: 'hide', itemId: 'pastor0001', output: 'freeshow' }, 't');
    expect(r.doc.state.items.pastor0001.state).toBe('off');
    // a bad screen name changes nothing; a screen it is not on changes nothing
    expect(r.handle({ v: 1, t: 'hide', itemId: 'pastor0002', output: 'nope' as any }, 't').ops).toEqual([]);
    r.handle({ v: 1, t: 'take', itemId: 'pastor0002' }, 't');
    r.handle({ v: 1, t: 'hide', itemId: 'pastor0001', output: 'obs' }, 't');
    expect(r.doc.state.items.pastor0002.state).toBe('on');
  });

  test('front/back order can be set per screen and goes back to the usual order', () => {
    const { r, add } = room();
    add('lowerThird.pastor', 'pastor0001');
    add('kit.cornerLogo3D', 'corner0001');
    r.handle({ v: 1, t: 'take', itemId: 'pastor0001' }, 't');
    r.handle({ v: 1, t: 'take', itemId: 'corner0001' }, 't');
    r.doc.state.items.corner0001.targets.obs = true;
    const ids = () => stackOn(r.doc.state, 'obs').map((i) => i.id);
    expect(ids()).toEqual(['pastor0001', 'corner0001']); // usual: watermark in front of a lower third
    expect(r.handle({ v: 1, t: 'patch', ops: [{ path: ['items', 'corner0001', 'layer'], value: { obs: 10 }, hlc: '' }, { path: ['items', 'pastor0001', 'layer'], value: { obs: 20 }, hlc: '' }] }, 't').ops.length).toBe(2);
    expect(ids()).toEqual(['corner0001', 'pastor0001']);
    // only that screen changes
    expect(r.doc.state.items.pastor0001.layer).toEqual({ obs: 20 });
    // bad values are refused; out-of-range ones are clamped
    expect(r.handle({ v: 1, t: 'patch', ops: [{ path: ['items', 'pastor0001', 'layer'], value: { obs: 'x' }, hlc: '' }] }, 't').ops.length).toBe(0);
    r.handle({ v: 1, t: 'patch', ops: [{ path: ['items', 'pastor0001', 'layer'], value: { obs: 5000, nope: 1 }, hlc: '' }] }, 't');
    expect(r.doc.state.items.pastor0001.layer).toEqual({ obs: 999 });
    r.handle({ v: 1, t: 'patch', ops: [{ path: ['items', 'pastor0001', 'layer'], value: {}, hlc: '' }, { path: ['items', 'corner0001', 'layer'], value: {}, hlc: '' }] }, 't');
    expect(ids()).toEqual(['pastor0001', 'corner0001']);
  });

  test('a newly shown graphic keeps the front/back order set by hand', () => {
    const { r, add } = room();
    add('lowerThird.pastor', 'pastor0001');
    add('kit.cornerLogo', 'corner0001');
    add('kit.motionBg', 'motion0001');
    add('kit.transitionIris', 'sting00001');
    for (const id of ['pastor0001', 'corner0001', 'motion0001', 'sting00001']) r.doc.state.items[id].targets = { obs: true, freeshow: false, stage: false };
    const ids = () => stackOn(r.doc.state, 'obs').map((i) => i.id);
    r.handle({ v: 1, t: 'take', itemId: 'pastor0001' }, 't');
    r.handle({ v: 1, t: 'take', itemId: 'corner0001' }, 't');
    // usual order untouched: showing does not add layer numbers
    expect(r.doc.state.items.pastor0001.layer).toBeUndefined();
    // the operator puts the logo behind the name strap
    r.handle({ v: 1, t: 'patch', ops: [{ path: ['items', 'corner0001', 'layer'], value: { obs: 10 }, hlc: '' }, { path: ['items', 'pastor0001', 'layer'], value: { obs: 20 }, hlc: '' }] }, 't');
    expect(ids()).toEqual(['corner0001', 'pastor0001']);
    // a background goes to the back, a sting to the front; the logo stays behind the name strap
    r.handle({ v: 1, t: 'take', itemId: 'motion0001' }, 't');
    expect(ids()).toEqual(['motion0001', 'corner0001', 'pastor0001']);
    r.handle({ v: 1, t: 'take', itemId: 'sting00001' }, 't');
    expect(ids()).toEqual(['motion0001', 'corner0001', 'pastor0001', 'sting00001']);
    // hidden and shown again: it keeps its place
    r.handle({ v: 1, t: 'hide', itemId: 'corner0001' }, 't');
    r.handle({ v: 1, t: 'take', itemId: 'corner0001' }, 't');
    expect(ids()).toEqual(['motion0001', 'corner0001', 'pastor0001', 'sting00001']);
  });

  test('next/previous stay inside the lyrics', () => {
    const { r, add } = room();
    add('lyrics.ltWorship', 'lyrics0001');
    r.handle({ v: 1, t: 'patch', ops: [{ path: ['items', 'lyrics0001', 'data', 'text'], value: 'a\nb\nc\nd\ne', hlc: '' }] }, 't');
    for (let i = 0; i < 5; i++) r.handle({ v: 1, t: 'step', itemId: 'lyrics0001', dir: 1 }, 't');
    expect(r.doc.state.items.lyrics0001.data.line).toBe(2); // 5 lines, 2 per screen = 3 screens
    r.handle({ v: 1, t: 'step', itemId: 'lyrics0001', dir: -1 }, 't');
    expect(r.doc.state.items.lyrics0001.data.line).toBe(1);
  });

  test('takeOps ignores unknown items', () => {
    const d: Doc = newDoc();
    expect(takeOps(d.state, 'missing', () => encode(1, 0, 'a'), 1)).toEqual([]);
    expect(clearOps(d.state, 'all', () => encode(1, 0, 'a'))).toEqual([]);
  });
});

describe('sync: three controls, four displays, random delivery', () => {
  test('every copy ends identical', () => {
    const room = new RoomCore('cloud', undefined, () => T0);
    const displays: Doc[] = [newDoc(), newDoc(), newDoc(), newDoc()];
    const queues: Op[][][] = displays.map(() => []);
    const ids = ['item000001', 'item000002', 'item000003'];
    const send = (m: any, who: string) => {
      const res = room.handle(m, who);
      // Each display gets the patch, but connections drop and reconnect at random.
      queues.forEach((q) => q.push(res.ops));
    };
    ids.forEach((id, i) => send({ v: 1, t: 'patch', ops: [{ path: ['items', id], value: makeItem(i ? 'title.sermon' : 'lowerThird.pastor', id, 'c', i), hlc: '' }] }, 'c' + i));
    for (let n = 0; n < 400; n++) {
      const id = ids[n % 3];
      const r = Math.random();
      if (r < 0.3) send({ v: 1, t: 'take', itemId: id }, 'c' + (n % 3));
      else if (r < 0.5) send({ v: 1, t: 'hide', itemId: id }, 'c1');
      else if (r < 0.8) send({ v: 1, t: 'patch', ops: [{ path: ['items', id, 'data', 'title'], value: 'v' + n, hlc: '' }] }, 'c2');
      else send({ v: 1, t: 'patch', ops: [{ path: ['items', id, 'targets', 'freeshow'], value: r < 0.9, hlc: '' }] }, 'c0');
      // A display that "reconnects" gets a snapshot; others get the queued patches in shuffled order.
      displays.forEach((d, i) => {
        if (Math.random() < 0.05) {
          displays[i] = JSON.parse(JSON.stringify(room.doc));
          queues[i] = [];
        }
      });
    }
    displays.forEach((d, i) => applyOps(d, queues[i].flat().sort(() => Math.random() - 0.5)));
    for (const d of displays) expect(JSON.stringify(d.state)).toBe(JSON.stringify(room.doc.state));
  });
});

describe('speaker timer', () => {
  const base = { running: true, startedAt: T0, elapsedMs: 0, durationMs: 10 * 60_000, graceMs: 2 * 60_000, untilMs: 0, label: '', silent: false };
  test('warning chain: 5 → 2 → 1 → grace → overtime', () => {
    const at = (min: number) => timerView(base, T0 + min * 60_000).phase;
    expect(at(1)).toBe('ok');
    expect(at(5.5)).toBe('warn5');
    expect(at(8.5)).toBe('warn2');
    expect(at(9.5)).toBe('warn1');
    expect(at(10.5)).toBe('grace');
    expect(at(12.5)).toBe('over');
    expect(timerView(base, T0 + 12.5 * 60_000).overMs).toBe(30_000);
  });
  test('no grace period goes straight to overtime', () => {
    expect(timerView({ ...base, graceMs: 0 }, T0 + 10 * 60_000 + 1000).phase).toBe('over');
  });
  test('pause keeps the elapsed time', () => {
    const r = new RoomCore('t', undefined, () => T0);
    r.handle({ v: 1, t: 'timer', action: 'set', value: 10 * 60_000 }, 'x');
    r.handle({ v: 1, t: 'timer', action: 'start' }, 'x');
    const later = new RoomCore('t', r.doc, () => T0 + 60_000);
    later.handle({ v: 1, t: 'timer', action: 'pause' }, 'x');
    expect(later.doc.state.timer.elapsedMs).toBe(60_000);
    expect(timerView(later.doc.state.timer, T0 + 999_999).remainingMs).toBe(9 * 60_000);
  });
  test('adding a minute during a warning moves out of it', () => {
    const t = { ...base };
    expect(timerView(t, T0 + 9.5 * 60_000).phase).toBe('warn1');
    expect(timerView({ ...t, durationMs: t.durationMs + 60_000 }, T0 + 9.5 * 60_000).phase).toBe('warn2');
  });
  test('formatting', () => {
    expect(fmt(65_000)).toBe('1:05');
    expect(fmt(64_001)).toBe('1:05');
    expect(fmt(3_725_000)).toBe('1:02:05');
    expect(fmt(-12_000)).toBe('-0:12');
    expect(fmt(12_000, true)).toBe('+0:12');
  });
});

describe('UK time (Europe/London)', () => {
  test('winter is UTC, summer is UTC+1', () => {
    expect(londonToEpoch('2026-11-29T10:30')).toBe(Date.UTC(2026, 10, 29, 10, 30));
    expect(londonToEpoch('2026-07-05T10:30')).toBe(Date.UTC(2026, 6, 5, 9, 30));
  });
  test('either side of the October and March clock changes', () => {
    expect(londonToEpoch('2026-10-24T10:00')).toBe(Date.UTC(2026, 9, 24, 9, 0)); // Saturday, still BST
    expect(londonToEpoch('2026-10-25T10:00')).toBe(Date.UTC(2026, 9, 25, 10, 0)); // Sunday, GMT
    expect(londonToEpoch('2027-03-27T10:00')).toBe(Date.UTC(2027, 2, 27, 10, 0)); // Saturday, GMT
    expect(londonToEpoch('2027-03-28T10:00')).toBe(Date.UTC(2027, 2, 28, 9, 0)); // Sunday, BST
  });
  test('#220 finish-by time today', () => {
    expect(londonTimeToday('12:40', Date.UTC(2026, 10, 29, 11, 0))).toBe(Date.UTC(2026, 10, 29, 12, 40));
    expect(Number.isNaN(londonTimeToday('lunch', T0))).toBe(true);
  });
});

describe('templates and validation', () => {
  test('every template has its fields, defaults and sample data', () => {
    for (const t of TEMPLATE_LIST) {
      for (const f of t.fields) expect(f.key in t.defaults).toBe(true);
      expect(Object.keys(t.sampleData).length).toBeGreaterThan(0);
    }
  });
  test('FreeShow kit overlays: every kit preset has a template and its media file is bundled under public/kit', () => {
    for (const [preset, m] of Object.entries(KIT_MEDIA)) {
      expect(TEMPLATES['kit.' + preset]).toBeDefined();
      expect(require('node:fs').existsSync(new URL('../../public/kit/' + m.file, import.meta.url))).toBe(true);
    }
    const kitNums = TEMPLATE_LIST.filter((t) => t.component === 'kit').flatMap((t) => t.nums);
    const other = new Set(TEMPLATE_LIST.filter((t) => t.component !== 'kit').flatMap((t) => t.nums));
    expect(kitNums.length).toBe(Object.keys(KIT_MEDIA).length);
    for (const n of kitNums) expect(other.has(n)).toBe(false);
  });
  test('speaker timers #218–227 are all there, Stage only by default except #221', () => {
    for (let n = 218; n <= 227; n++) {
      const t = TEMPLATE_LIST.find((x) => x.nums.includes(n));
      expect(t).toBeDefined();
      expect(t!.defaultTargets.stage).toBe(true);
      expect(t!.defaultTargets.obs).toBe(n === 221);
    }
  });
  test('announcement scrolls #229–238: on OBS and FreeShow, emergency also on Stage', () => {
    for (let n = 229; n <= 238; n++) {
      const t = TEMPLATE_LIST.find((x) => x.nums.includes(n));
      expect(t?.component).toBe('ticker');
      expect(t!.category).toBe(18);
      expect(t!.defaultTargets.obs && t!.defaultTargets.freeshow).toBe(true);
      expect(t!.defaultTargets.stage).toBe(n === 238);
    }
  });
  test('YouTube overlays #255–256: links become a privacy-enhanced player address, anything else is refused', () => {
    for (const n of [255, 256]) expect(TEMPLATE_LIST.find((x) => x.nums.includes(n))?.component).toBe('youtube');
    const id = 'aqz-KE-bpKQ';
    for (const l of [id, `https://www.youtube.com/watch?v=${id}&t=90`, `youtu.be/${id}`, `https://youtube.com/shorts/${id}`, `https://www.youtube.com/live/${id}?si=x`, `https://m.youtube.com/watch?v=${id}`, `https://www.youtube-nocookie.com/embed/${id}`]) {
      expect(youtubeId(l)).toBe(id);
    }
    for (const l of ['', 'javascript:alert(1)', 'https://evil.example/watch?v=' + id, 'https://www.youtube.com/watch?v=bad"id', 'https://youtube.com.evil.example/watch?v=' + id]) expect(youtubeId(l)).toBe('');
    expect(youtubeStart('1:30')).toBe(90);
    expect(youtubeStart('', `https://youtu.be/${id}?t=1m5s`)).toBe(65);
    expect(youtubeStart('', `https://youtu.be/${id}?t=42`)).toBe(42);
    const src = youtubeEmbed({ url: `https://youtu.be/${id}`, sound: 'on', loop: true, start: '0:10' });
    expect(src.startsWith(`https://www.youtube-nocookie.com/embed/${id}?`)).toBe(true);
    expect(src).toContain('mute=0');
    expect(src).toContain('start=10');
    expect(src).toContain('playlist=' + id);
    expect(youtubeEmbed({ url: id, sound: 'on' }, true)).toContain('mute=1');
    expect(youtubeEmbed({ url: 'https://vimeo.com/1' })).toBe('');
  });
  test('the 12 core templates are present', () => {
    for (const n of [1, 16, 17, 31, 33, 46, 58, 94, 99, 109, 116, 191]) expect(TEMPLATE_LIST.some((t) => t.nums.includes(n))).toBe(true);
  });
  test('long passages split into pages without breaking words', () => {
    const p = pages('word '.repeat(200), 100);
    expect(p.length).toBeGreaterThan(5);
    expect(p.every((x) => x.length <= 100 && !x.startsWith(' '))).toBe(true);
  });
  test('control writes are checked', () => {
    const items = { item000001: makeItem('lowerThird.pastor', 'item000001', 't', 1) };
    expect(checkWrite(['items', 'item000001', 'state'], 'on', items, 't')).toBeUndefined();
    expect(checkWrite(['items', 'item000001', 'data', 'name'], 'x'.repeat(500), items, 't')!.value).toHaveLength(60);
    expect(checkWrite(['items', 'item000001', 'data', 'evil'], 'x', items, 't')).toBeUndefined();
    expect(checkWrite(['settings', 'ccliLicence'], '1234567', items, 't')!.value).toBe('1234567');
    expect(checkWrite(['settings', 'ccliLicence'], 'abc', items, 't')).toBeUndefined();
    expect(checkWrite(['outputs', 'obs', 'fps'], 144, items, 't')).toBeUndefined();
    expect(checkWrite(['items', 'item000001'], makeItem('badge.live', 'item000001', 't', 1), items, 't')).toBeUndefined();
    const created = checkWrite(['items', 'item000002'], { id: 'item000002', template: 'badge.live', data: { label: '<b>LIVE</b>' }, state: 'on' }, items, 't');
    expect((created!.value as any).state).toBe('cued');
    expect(TEMPLATES['badge.live']).toBeDefined();
  });
  test('hand-set positions are checked and kept inside the stage', () => {
    const items = { item000001: makeItem('lowerThird.pastor', 'item000001', 't', 1) };
    const ok = checkWrite(['items', 'item000001', 'pos'], { freeshow: { x: 120.4, y: -9999, s: 9 }, obs: null, evil: { x: 1, y: 1, s: 1 } }, items, 't')!;
    expect(ok.value).toEqual({ freeshow: { x: 120, y: -1080, s: 2.5 } });
    expect(checkWrite(['items', 'item000001', 'pos'], null, items, 't')!.value).toEqual({});
    expect(checkWrite(['items', 'item000001', 'pos'], { obs: { x: 'left', y: 0, s: 1 } }, items, 't')).toBeUndefined();
    expect(checkWrite(['items', 'item000001', 'pos'], { obs: { x: Infinity, y: 0, s: 1 } }, items, 't')).toBeUndefined();
    expect(checkWrite(['items', 'item000001', 'pos', 'obs'], { x: 1, y: 1, s: 1 }, items, 't')).toBeUndefined();
    // a position survives taking the item and a FreeShow data update
    const d = newDoc();
    applyOps(d, [{ path: ['items', 'item000001'], value: items.item000001, hlc: encode(1, 0, 'a') }]);
    applyOps(d, [{ path: ['items', 'item000001', 'pos'], value: ok.value, hlc: encode(2, 0, 'a') }]);
    applyOps(d, takeOps(d.state, 'item000001', () => encode(3, 0, 'a'), 3));
    applyOps(d, [{ path: ['items', 'item000001', 'data'], value: { name: 'New name' }, hlc: encode(4, 0, 'a') }]);
    expect(d.state.items.item000001.pos).toEqual({ freeshow: { x: 120, y: -1080, s: 2.5 } });
  });
  test('parts of a graphic move on their own: only the template\'s parts, kept inside the stage', () => {
    const items = { item000001: makeItem('lowerThird.pastor', 'item000001', 't', 1), item000002: makeItem('badge.live', 'item000002', 't', 2) };
    const ok = checkWrite(['items', 'item000001', 'parts'], { obs: { name: { x: 40.6, y: -5000, s: 9 }, role: { x: 0, y: 30, s: 1 } }, stage: null }, items, 't')!;
    expect(ok.value).toEqual({ obs: { name: { x: 41, y: -1080, s: 2.5 }, role: { x: 0, y: 30, s: 1 } } });
    expect(checkWrite(['items', 'item000001', 'parts'], { obs: { evil: { x: 1, y: 1, s: 1 } } }, items, 't')).toBeUndefined();
    expect(checkWrite(['items', 'item000001', 'parts'], { obs: { name: { x: 'left', y: 0, s: 1 } } }, items, 't')).toBeUndefined();
    expect(checkWrite(['items', 'item000002', 'parts'], { obs: { name: { x: 1, y: 1, s: 1 } } }, items, 't')).toBeUndefined(); // the LIVE badge has no parts
    expect(checkWrite(['items', 'item000001', 'parts'], null, items, 't')!.value).toEqual({});
    expect(checkWrite(['items', 'item000001', 'parts', 'obs'], { name: { x: 1, y: 1, s: 1 } }, items, 't')).toBeUndefined();
    expect(partsOf('timer.countdown').map((p) => p.key)).toEqual(['label', 'number', 'note']);
    expect(partsOf('frame.camCountdown')).toEqual([]);
  });
});
