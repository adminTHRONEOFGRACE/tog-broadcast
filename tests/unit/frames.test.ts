import { describe, expect, test } from 'bun:test';
import { camPlan, FRAME_PRESETS, frameLayout, H, obsPlacements, placed, W } from '../../packages/core/frames';
import { makeItem, newDoc } from '../../packages/core/state';
import { cleanData, TEMPLATE_LIST, TEMPLATES } from '../../packages/core/templates';
import { checkWrite } from '../../packages/core/validate';

const frames = TEMPLATE_LIST.filter((t) => t.component === 'frame');
const inside = (r: { x: number; y: number; w: number; h: number }) => r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H && r.w > 0 && r.h > 0;
const overlap = (a: any, b: any) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('camera frames', () => {
  test('17 frames in category 6, one per preset, each with the Bold 3D / Flat look', () => {
    expect(frames.length).toBe(17);
    expect(new Set(frames.map((t) => t.preset))).toEqual(new Set(FRAME_PRESETS));
    for (const t of frames) {
      expect(t.category).toBe(6);
      expect(t.slot).toBe('frame');
      expect(t.fields.find((f) => f.key === 'style')).toBeTruthy();
      expect(['bold', 'flat']).toContain(String(t.defaults.style));
    }
  });

  test('template numbers stay unique across the whole library', () => {
    const nums = TEMPLATE_LIST.flatMap((t) => t.nums);
    expect(new Set(nums).size).toBe(nums.length);
  });

  test('every window is inside the 1920×1080 stage, in both looks and at extreme margins', () => {
    for (const t of frames) for (const style of ['bold', 'flat']) for (const margin of [0, 40, 200]) {
      const L = frameLayout(t.preset, { ...t.defaults, style, margin, gap: 120 });
      expect(L.holes.length).toBeGreaterThan(0);
      for (const h of L.holes) expect(inside(h)).toBe(true);
      for (const p of L.panels) expect(inside(p)).toBe(true);
    }
  });

  test('windows of a grid never overlap each other or their text panels', () => {
    for (const t of frames.filter((x) => !['pip'].includes(x.preset))) {
      const L = frameLayout(t.preset, t.defaults);
      const all = [...L.holes, ...L.panels];
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i], all[j])).toBe(false);
    }
  });

  test('dual, triple and quad windows are 16:9', () => {
    for (const k of ['dual', 'triple', 'quad']) for (const h of frameLayout(k, { margin: 40, gap: 24 }).holes) expect(Math.abs(h.w / h.h - 16 / 9)).toBeLessThan(0.02);
  });

  test('adjustable: split ratio, picture-in-picture size and corner change the windows', () => {
    const a = frameLayout('split', { ratio: 50 }).holes[0].w, b = frameLayout('split', { ratio: 70 }).holes[0].w;
    expect(b).toBeGreaterThan(a);
    const pip = frameLayout('pip', { size: 40, corner: 'tl', margin: 40 }).holes[1];
    expect(pip.x).toBe(40);
    expect(pip.y).toBe(40);
    expect(pip.w).toBe(768);
  });

  test('moving and resizing a frame moves its OBS positions the same way (scaled about the centre)', () => {
    expect(placed({ x: 0, y: 0, w: W, h: H }, { x: 0, y: 0, s: 0.5 })).toEqual({ x: 480, y: 270, w: 960, h: 540 });
    expect(placed({ x: 100, y: 100, w: 200, h: 100 }, { x: 30, y: -20, s: 1 })).toEqual({ x: 130, y: 80, w: 200, h: 100 });
    const p = obsPlacements('quad', { margin: 40, gap: 24 }, { x: 10, y: 0, s: 1 });
    expect(p[0].x).toBe(frameLayout('quad', { margin: 40, gap: 24 }).holes[0].x + 10);
  });

  test('field values are cleaned: unknown camera sources are refused, numbers are clamped', () => {
    const d = cleanData('frame.split', { ratio: 999, src1: 'evil', margin: -5 });
    expect(d.ratio).toBe(75);
    expect(d.margin).toBe(0);
    expect(d.src1).toBe('cam1');
  });

  test('camera settings: only booleans, fill/fit and short names are accepted', () => {
    expect(checkWrite(['link', 'camAuto'], 'yes', {}, 'x')).toBeUndefined();
    expect(checkWrite(['link', 'camAuto'], true, {}, 'x')?.value).toBe(true);
    expect(checkWrite(['link', 'camFit'], 'stretch', {}, 'x')).toBeUndefined();
    expect(checkWrite(['link', 'cam1'], '  Pulpit cam  ', {}, 'x')?.value).toBe('Pulpit cam');
    expect(String(checkWrite(['link', 'cam2'], 'x'.repeat(300), {}, 'x')?.value).length).toBe(80);
  });
});

describe('automatic camera placement plan', () => {
  const docWith = (template?: string, data: Record<string, unknown> = {}, on = true) => {
    const doc = newDoc();
    doc.state.link = { ...doc.state.link, camAuto: true };
    if (template) {
      const it = makeItem(template, 'item-frame-1', 'test', 0);
      it.data = { ...TEMPLATES[template].defaults, ...data };
      it.state = on ? 'on' : 'cued';
      doc.state.items[it.id] = it;
    }
    return doc.state;
  };

  test('a room saved before camera frames existed still gets the default camera names', () => {
    const st = docWith() as any;
    st.link = { follow: true, ndiShow: false, ndiSource: 'FreeShow NDI', camAuto: true };
    expect(camPlan(st)!.show[0].name).toBe('Camera 1');
  });

  test('off by default: the link leaves OBS alone', () => {
    expect(camPlan(newDoc().state as never)).toBeNull();
  });

  test('no frame on air: Camera 1 full screen, the other cameras hidden', () => {
    const p = camPlan(docWith() as never)!;
    expect(p.show).toEqual([{ name: 'Camera 1', x: 0, y: 0, w: 1920, h: 1080 }]);
    expect(p.hide).toEqual(['Camera 2', 'Camera 3', 'Camera 4', 'Slides', 'Guest']);
  });

  test('quad on air: four cameras placed under the four windows', () => {
    const p = camPlan(docWith('frame.quad') as never)!;
    expect(p.show.map((s) => s.name)).toEqual(['Camera 1', 'Camera 2', 'Camera 3', 'Camera 4']);
    expect(p.hide).toEqual(['Slides', 'Guest']);
    const { x, y, w, h } = frameLayout('quad', TEMPLATES['frame.quad'].defaults).holes[0];
    expect(p.show[0]).toEqual({ name: 'Camera 1', x, y, w, h });
  });

  test('a frame that is only cued does not move anything', () => {
    expect(camPlan(docWith('frame.quad', {}, false) as never)!.frame).toBeUndefined();
  });

  test('window sources can be re-assigned, and "nothing" leaves that window alone', () => {
    const p = camPlan(docWith('frame.dual', { src1: 'slides', src2: 'none' }) as never)!;
    expect(p.show.map((s) => s.name)).toEqual(['Slides']);
  });
});
