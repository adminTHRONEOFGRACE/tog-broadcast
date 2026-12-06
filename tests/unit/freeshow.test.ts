import { describe, expect, test } from 'bun:test';
import { plain, readFreeShowOutput } from '../../packages/core/freeshow';
import { FREESHOW_ITEM, RoomCore } from '../../packages/core/room';
import { visibleOn } from '../../packages/core/state';

// Shaped like FreeShow's get_output answer for a Scripture slide (from its source, Nov 2026).
const run = (value: string, key?: string) => ({ value, style: '', ...(key ? { sourceDynamicKey: key } : {}) });
const scriptureOut = (overrides: Record<string, unknown> = {}) => ({
  action: 'get_output',
  data: {
    slide: {
      id: 'temp',
      tempItems: [
        { style: '', lines: [{ align: '', text: [run('John 3:16')] }] }, // a reference line from the template: no key
        {
          style: '',
          lines: [{
            align: '',
            text: [
              run('16', undefined), // verse number: no key
              run('For God so loved the world, ', 'scripture_text:0'),
              run('that he gave his only begotten Son', 'scripture_text:0'),
              run(' ', 'scripture_text:0'),
              run('<span class="undertitle">A heading</span>', 'scripture_text:0'),
              run('!{whosoever believeth}! in him &amp; lives.', 'scripture_text:0'),
            ],
          }],
        },
      ],
      customDynamicValues: { scripture_reference: 'John 3:16', scripture_verses: '16', '{key_0_0}': 'scripture_text' },
      ...overrides,
    },
  },
});

describe('reading FreeShow (fail safe)', () => {
  test('a Scripture slide gives reference and clean verse text (no verse numbers, headings or markup)', () => {
    const r = readFreeShowOutput(scriptureOut());
    expect(r).toEqual({ kind: 'scripture', reference: 'John 3:16', text: 'For God so loved the world, that he gave his only begotten Son whosoever believeth in him & lives.', translation: '' });
  });
  test('two translations side by side: only the first is used', () => {
    const out = scriptureOut({
      tempItems: [{ style: '', lines: [{ align: '', text: [run('First text', 'scripture1_text:0'), run('Second text', 'scripture2_text:0')] }] }],
      customDynamicValues: { scripture1_reference: 'Psalm 23:1' },
    });
    expect(readFreeShowOutput(out)).toMatchObject({ kind: 'scripture', reference: 'Psalm 23:1', text: 'First text' });
  });
  test('songs, other slides and an empty output are "other" (lower third goes off in Follow mode)', () => {
    expect(readFreeShowOutput({ action: 'get_output', data: { slide: { id: 'show123', index: 2 } } })).toEqual({ kind: 'other' });
    expect(readFreeShowOutput({ action: 'get_output', data: { slide: null } })).toEqual({ kind: 'other' });
    expect(readFreeShowOutput({ action: 'get_output', data: null })).toEqual({ kind: 'other' });
    expect(readFreeShowOutput(null)).toEqual({ kind: 'other' });
  });
  test('anything not fully understood is "unknown" and never gives text', () => {
    const cases: unknown[] = [
      'text',
      { data: 'nope' },
      { data: { slide: 'x' } },
      scriptureOut({ customDynamicValues: undefined }),
      scriptureOut({ tempItems: 'x' }),
      scriptureOut({ customDynamicValues: {} }), // no reference
      scriptureOut({ tempItems: [{ lines: [{ text: [run('Verse with no key')] }] }] }), // older FreeShow: no sourceDynamicKey
      scriptureOut({ tempItems: [{ lines: [{ text: [run('{key_0_0}', 'scripture_text:0')] }] }] }), // placeholder left
      scriptureOut({ tempItems: [{ lines: [{ text: [run('x'.repeat(5000), 'scripture_text:0')] }] }] }), // too long
    ];
    for (const c of cases) expect(readFreeShowOutput(c).kind).toBe('unknown');
  });
  test('plain text strips tags and control characters', () => {
    expect(plain('<b>Hi</b>\u0007 there&nbsp;now')).toBe('Hi there now');
  });
});

describe('room rules for the FreeShow link', () => {
  const T = 1_800_000_000_000;
  const read = { reference: 'John 3:16', text: 'For God so loved the world.', translation: 'KJV' };

  test('Follow on: Scripture shows on OBS, and goes off when FreeShow moves on', () => {
    const r = new RoomCore('t', undefined, () => T);
    r.fromLink(read);
    expect(visibleOn(r.doc.state, 'obs').map((i) => i.id)).toEqual([FREESHOW_ITEM]);
    expect(visibleOn(r.doc.state, 'freeshow').length).toBe(0); // OBS only by default
    r.fromLink(null);
    expect(visibleOn(r.doc.state, 'obs').length).toBe(0);
    expect(r.doc.state.items[FREESHOW_ITEM].data.reference).toBe('John 3:16'); // kept for the operator, just hidden
  });
  test('Follow off: the item updates but nothing shows until the operator presses Show', () => {
    const r = new RoomCore('t', undefined, () => T);
    r.handle({ v: 1, t: 'patch', ops: [{ path: ['link', 'follow'], value: false, hlc: '' }] }, 'op');
    r.fromLink(read);
    expect(visibleOn(r.doc.state, 'obs').length).toBe(0);
    expect(r.doc.state.items[FREESHOW_ITEM].data.text).toBe(read.text);
    r.handle({ v: 1, t: 'take', itemId: FREESHOW_ITEM }, 'op');
    r.fromLink(null); // FreeShow moves on: with Follow off, the operator decides
    expect(visibleOn(r.doc.state, 'obs').length).toBe(1);
  });
  test('a new passage starts again at page 1; Next pages through a long one', () => {
    const r = new RoomCore('t', undefined, () => T);
    r.fromLink({ ...read, text: 'word '.repeat(120) });
    r.handle({ v: 1, t: 'step', itemId: FREESHOW_ITEM, dir: 1 }, 'op');
    expect(r.doc.state.items[FREESHOW_ITEM].data.page).toBe(1);
    r.fromLink({ ...read, reference: 'John 3:17', text: 'For God sent not his Son.' });
    expect(r.doc.state.items[FREESHOW_ITEM].data.page).toBe(0);
  });
  test('the link going quiet takes the Scripture off (Follow on)', () => {
    const r = new RoomCore('t', undefined, () => T);
    r.fromLink(read);
    expect(r.linkLost().ops.length).toBeGreaterThan(0);
    expect(visibleOn(r.doc.state, 'obs').length).toBe(0);
  });
  test('the FreeShow item cannot be deleted; a room where it was deleted recovers', () => {
    const r = new RoomCore('t', undefined, () => T);
    r.fromLink(read);
    expect(r.handle({ v: 1, t: 'patch', ops: [{ path: ['items', FREESHOW_ITEM], value: null, hlc: '' }] }, 'op').ops.length).toBe(0);
    // an older room: the item was deleted (deletion mark) before this rule existed
    const old = new RoomCore('t', undefined, () => T);
    old.fromLink(read);
    old.doc.clocks['!items/' + FREESHOW_ITEM] = old.clock.tick();
    delete old.doc.state.items[FREESHOW_ITEM];
    const res = old.fromLink(read);
    expect(res.resnapshot).toBe(true);
    expect(visibleOn(old.doc.state, 'obs').map((i) => i.id)).toEqual([FREESHOW_ITEM]);
  });
  test('the same passage read again changes nothing', () => {
    const r = new RoomCore('t', undefined, () => T);
    r.fromLink(read);
    expect(r.fromLink(read).ops.length).toBe(0);
  });
  test('the control page can switch Follow and the NDI picture; bad values are refused', () => {
    const r = new RoomCore('t', undefined, () => T);
    expect(r.handle({ v: 1, t: 'patch', ops: [{ path: ['link', 'ndiShow'], value: true, hlc: '' }] }, 'op').ops.length).toBe(1);
    expect(r.handle({ v: 1, t: 'patch', ops: [{ path: ['link', 'ndiSource'], value: '   ', hlc: '' }] }, 'op').ops.length).toBe(0);
    expect(r.handle({ v: 1, t: 'patch', ops: [{ path: ['link', 'other'], value: 1, hlc: '' }] }, 'op').ops.length).toBe(0);
  });
  test('the control page can pick the OBS scene transition', () => {
    const r = new RoomCore('t', undefined, () => T);
    const ops = [{ path: ['link', 'obsTransition'], value: '  TOG Stinger – Gold Iris ', hlc: '' }, { path: ['link', 'obsTransitionAt'], value: 5, hlc: '' }];
    expect(r.handle({ v: 1, t: 'patch', ops }, 'op').ops.length).toBe(2);
    expect(r.doc.state.link.obsTransition).toBe('TOG Stinger – Gold Iris');
    expect(r.doc.state.link.obsTransitionAt).toBe(5);
    expect(r.handle({ v: 1, t: 'patch', ops: [{ path: ['link', 'obsTransition'], value: 3, hlc: '' }] }, 'op').ops.length).toBe(0);
    expect(r.handle({ v: 1, t: 'patch', ops: [{ path: ['link', 'obsTransitionAt'], value: -1, hlc: '' }] }, 'op').ops.length).toBe(0);
  });
});

describe('OBS WebSocket v5 authentication', () => {
  test('matches the worked example in the obs-websocket protocol document', async () => {
    process.env.TOG_LINK_NO_START = '1';
    const { obsAuth } = await import('../../apps/link/link');
    expect(obsAuth('supersecretpassword', 'lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=', '+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY=')).toBe('1Ct943GAT+6YQUUX47Ia/ncufilbe6+oD6lY+5kaCu4=');
  });
});
