// Camera frames (#76–93, #239–241): branded panels with transparent windows ("holes") for camera sources.
// The overlay never carries camera video: OBS puts each camera under its window.
// This file is the single source of window geometry. The overlay draws from it, the control page shows
// "OBS position" numbers from it, and the FreeShow link moves OBS cameras with it. Pure: runs anywhere.
import { CAM_DEFAULTS, type Pos } from './types';

export interface Rect { x: number; y: number; w: number; h: number }
export type FrameSource = 'cam1' | 'cam2' | 'cam3' | 'cam4' | 'slides' | 'guest' | 'none';
export const FRAME_SOURCES: [FrameSource, string][] = [
  ['cam1', 'Camera 1'], ['cam2', 'Camera 2'], ['cam3', 'Camera 3'], ['cam4', 'Camera 4'],
  ['slides', 'Slides / FreeShow'], ['guest', 'Guest / video call'], ['none', 'Nothing (leave alone)'],
];
export interface Hole extends Rect {
  /** window number shown to people, from 1 */
  n: number;
  label: string;
  source: FrameSource;
  /** no border or label (the full-screen camera behind a picture-in-picture) */
  plain?: boolean;
}
export type PanelKind = 'scripture' | 'lyrics' | 'announcement' | 'countdown' | 'caption' | 'guest';
export interface Panel extends Rect { kind: PanelKind }
export interface FrameLayout {
  holes: Hole[];
  panels: Panel[];
  /** opaque branded panel everywhere outside the windows */
  backdrop: boolean;
  /** how windows are outlined */
  outline: 'frame' | 'none' | 'corners' | 'animated';
  /** draw window labels only (Multi-Camera ID) */
  labelsOnly?: boolean;
}

export const W = 1920, H = 1080;
type D = Record<string, unknown>;
const num = (v: unknown, d: number, lo: number, hi: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const r = (x: number) => Math.round(x);
const R = (x: number, y: number, w: number, h: number): Rect => ({ x: r(x), y: r(y), w: r(w), h: r(h) });
/** largest 16:9 box inside (w × h), centred in it */
function fit169(x: number, y: number, w: number, h: number): Rect {
  const ww = Math.min(w, (h * 16) / 9), hh = (ww * 9) / 16;
  return R(x + (w - ww) / 2, y + (h - hh) / 2, ww, hh);
}

const SRC = new Set(FRAME_SOURCES.map(([k]) => k));
function hole(d: D, n: number, rect: Rect, dSrc: FrameSource, dLabel: string, plain = false): Hole {
  const src = String(d['src' + n] ?? '') as FrameSource;
  const label = d['label' + n];
  return { ...rect, n, source: SRC.has(src) ? src : dSrc, label: typeof label === 'string' ? label : dLabel, ...(plain ? { plain } : {}) };
}

/** Layouts used by several presets (also by Multi-Camera ID). */
function grid(kind: string, d: D, m: number, g: number): Hole[] {
  const iw = W - 2 * m, ih = H - 2 * m;
  if (kind === 'dual') {
    const a = fit169(m, m, (iw - g) / 2, ih), b = fit169(m + (iw + g) / 2, m, (iw - g) / 2, ih);
    return [hole(d, 1, a, 'cam1', 'Camera 1'), hole(d, 2, b, 'cam2', 'Camera 2')];
  }
  if (kind === 'triple') {
    // big 16:9 on the left, two stacked 16:9 on the right, filling the width exactly
    let bw = (iw - g / 9) / 1.5;
    let bh = (bw * 9) / 16;
    if (bh > ih) { bh = ih; bw = (bh * 16) / 9; }
    const sh = (bh - g) / 2, sw = (sh * 16) / 9;
    const x0 = m + (iw - (bw + g + sw)) / 2, y0 = m + (ih - bh) / 2;
    return [
      hole(d, 1, R(x0, y0, bw, bh), 'cam1', 'Camera 1'),
      hole(d, 2, R(x0 + bw + g, y0, sw, sh), 'cam2', 'Camera 2'),
      hole(d, 3, R(x0 + bw + g, y0 + sh + g, sw, sh), 'cam3', 'Camera 3'),
    ];
  }
  if (kind === 'quad') {
    const cw = (iw - g) / 2, ch = (ih - g) / 2;
    const one = fit169(0, 0, cw, ch);
    const x0 = m + (iw - (2 * one.w + g)) / 2, y0 = m + (ih - (2 * one.h + g)) / 2;
    return [0, 1, 2, 3].map((i) => hole(d, i + 1, R(x0 + (i % 2) * (one.w + g), y0 + Math.floor(i / 2) * (one.h + g), one.w, one.h), ('cam' + (i + 1)) as FrameSource, 'Camera ' + (i + 1)));
  }
  // split: two full-height windows, the first takes `ratio` % of the width
  const ratio = num(d.ratio, 60, 30, 75) / 100;
  const aw = (iw - g) * ratio;
  return [hole(d, 1, R(m, m, aw, ih), 'cam1', 'Main camera'), hole(d, 2, R(m + aw + g, m, iw - g - aw, ih), 'cam2', 'Wide shot')];
}

/** Camera window on one side, a text panel on the other (Camera + Scripture / Announcement / Countdown). */
function sideBySide(d: D, m: number, g: number, kind: PanelKind, dRatio: number): FrameLayout {
  const iw = W - 2 * m, ih = H - 2 * m;
  const ratio = num(d.ratio, dRatio, 35, 75) / 100;
  const cw = (iw - g) * ratio;
  const right = d.side === 'right';
  const cam = R(right ? m + iw - cw : m, m, cw, ih);
  const panel = R(right ? m : m + cw + g, m, iw - g - cw, ih);
  return { holes: [hole(d, 1, cam, 'cam1', 'Live')], panels: [{ ...panel, kind }], backdrop: true, outline: 'frame' };
}

export const FRAME_PRESETS = [
  'full', 'pip', 'dual', 'split', 'triple', 'quad', 'camScripture', 'camLyrics', 'camPresentation', 'interview',
  'videoCall', 'vertical', 'border', 'corners', 'camAnnouncement', 'camCountdown', 'camLabels',
] as const;
export type FramePreset = (typeof FRAME_PRESETS)[number];

/** Window geometry for a frame preset and its data, in stage pixels (1920 × 1080), before any move/resize. */
export function frameLayout(preset: string, d: D): FrameLayout {
  const m = num(d.margin, 40, 0, 200), g = num(d.gap, 24, 0, 120);
  const iw = W - 2 * m, ih = H - 2 * m;
  switch (preset as FramePreset) {
    case 'full':
      return { holes: [hole(d, 1, R(m, m, iw, ih), 'cam1', 'Live')], panels: [], backdrop: true, outline: 'frame' };
    case 'pip': {
      const size = num(d.size, 28, 15, 50) / 100;
      const pw = W * size, ph = (pw * 9) / 16;
      const c = String(d.corner || 'br');
      const x = c.endsWith('l') ? m : W - m - pw, y = c.startsWith('t') ? m : H - m - ph;
      return {
        holes: [hole(d, 1, R(0, 0, W, H), 'cam1', 'Main', true), hole(d, 2, R(x, y, pw, ph), 'cam2', 'Camera 2')],
        panels: [], backdrop: false, outline: 'frame',
      };
    }
    case 'dual': case 'triple': case 'quad': case 'split':
      return { holes: grid(preset, d, m, g), panels: [], backdrop: true, outline: 'frame' };
    case 'camScripture': return sideBySide(d, m, g, 'scripture', 55);
    case 'camAnnouncement': return sideBySide(d, m, g, 'announcement', 58);
    case 'camCountdown': return sideBySide(d, m, g, 'countdown', 62);
    case 'camLyrics': {
      const camH = (ih - g) * num(d.ratio, 70, 50, 82) / 100;
      return {
        holes: [hole(d, 1, R(m, m, iw, camH), 'cam1', 'Worship')],
        panels: [{ ...R(m, m + camH + g, iw, ih - camH - g), kind: 'lyrics' }], backdrop: true, outline: 'frame',
      };
    }
    case 'camPresentation': case 'videoCall': {
      // big 16:9 window (slides or the guest) and a smaller one (the church camera)
      const [big, small] = grid('triple', d, m, g);
      const pres = preset === 'camPresentation';
      const out: Hole[] = [
        hole(d, 1, big, pres ? 'slides' : 'guest', pres ? 'Slides' : 'Guest'),
        hole(d, 2, small, 'cam1', pres ? 'Speaker' : 'Throne of Grace'),
      ];
      const below = R(small.x, small.y + small.h + g, small.w, big.y + big.h - (small.y + small.h + g));
      return { holes: out, panels: [{ ...below, kind: pres ? 'caption' : 'guest' }], backdrop: true, outline: 'frame' };
    }
    case 'interview': {
      const [a, b] = grid('dual', d, m, g);
      const lift = 70; // room for the name straps under the windows
      return { holes: [{ ...a, y: a.y - lift }, { ...b, y: b.y - lift }].map((h, i) => ({ ...h, label: '', n: i + 1 })) as Hole[], panels: [], backdrop: true, outline: 'frame' };
    }
    case 'vertical': {
      const vh = ih, vw = (vh * 9) / 16;
      return { holes: [hole(d, 1, R((W - vw) / 2, m, vw, vh), 'cam1', '')], panels: [{ ...R((W + vw) / 2 + g, H - m - 200, (W - vw) / 2 - g - m, 200), kind: 'caption' }], backdrop: true, outline: 'frame' };
    }
    case 'border':
      return { holes: [hole(d, 1, R(m, m, iw, ih), 'cam1', '')], panels: [], backdrop: false, outline: 'animated' };
    case 'corners':
      return { holes: [hole(d, 1, R(m, m, iw, ih), 'cam1', '')], panels: [], backdrop: false, outline: 'corners' };
    case 'camLabels': {
      const layout = ['dual', 'triple', 'quad', 'split'].includes(String(d.layout)) ? String(d.layout) : 'quad';
      return { holes: grid(layout, d, m, g), panels: [], backdrop: false, outline: 'none', labelsOnly: true };
    }
  }
  return { holes: [], panels: [], backdrop: false, outline: 'none' };
}

/** Where a rectangle ends up after the item is moved and resized on the control page.
 *  Frames fill the stage, so the overlay scales them about the stage centre (960, 540). */
export function placed(rc: Rect, pos?: Pos): Rect {
  if (!pos) return rc;
  const s = pos.s || 1;
  return R(W / 2 + (rc.x - W / 2) * s + pos.x, H / 2 + (rc.y - H / 2) * s + pos.y, rc.w * s, rc.h * s);
}

/** The windows as OBS should see them: one entry per window that has a source. */
export function obsPlacements(preset: string, d: D, pos?: Pos) {
  return frameLayout(preset, d).holes
    .filter((h) => h.source !== 'none')
    .map((h) => ({ n: h.n, source: h.source, label: h.label, ...placed(h, pos) }));
}

/** What the FreeShow link should do to the OBS cameras for the current state (automatic placement).
 *  null = automatic placement is off: leave OBS alone. `show` lists each camera source to place;
 *  `hide` lists the other named cameras. With no frame on the OBS screen, Camera 1 goes back to full screen. */
export interface CamPlan {
  fit: 'fill' | 'fit';
  show: { name: string; x: number; y: number; w: number; h: number }[];
  hide: string[];
  /** the frame item on air, if any */
  frame?: string;
}
export function camPlan(state: {
  link?: Record<string, unknown>;
  items: Record<string, { template: string; data: Record<string, unknown>; state: string; targets: Record<string, boolean>; pos?: Record<string, Pos | undefined> }>;
  outputs: Record<string, { enabled: boolean; blackout?: boolean }>;
}): CamPlan | null {
  // Rooms saved before camera frames existed have no camera names yet: use the defaults.
  const link: Record<string, unknown> = { ...CAM_DEFAULTS, ...(state.link ?? {}) };
  if (!link.camAuto) return null;
  const nameOf = (k: FrameSource) => String(link[k === 'slides' ? 'camSlides' : k === 'guest' ? 'camGuest' : k] ?? '').trim();
  const all = (['cam1', 'cam2', 'cam3', 'cam4', 'slides', 'guest'] as FrameSource[]).map(nameOf).filter(Boolean);
  const obsOn = state.outputs.obs?.enabled !== false && !state.outputs.obs?.blackout;
  const frame = obsOn ? Object.entries(state.items).find(([, it]) => it && it.state === 'on' && it.targets?.obs && it.template.startsWith('frame.')) : undefined;
  const fit = link.camFit === 'fit' ? 'fit' : 'fill';
  if (!frame) {
    const c1 = nameOf('cam1');
    return { fit, show: c1 ? [{ name: c1, x: 0, y: 0, w: W, h: H }] : [], hide: all.filter((n) => n !== c1) };
  }
  const [id, it] = frame;
  const show: CamPlan['show'] = [];
  for (const p of obsPlacements(it.template.slice(6), it.data, it.pos?.obs)) {
    const name = nameOf(p.source);
    if (name && !show.some((s) => s.name === name)) show.push({ name, x: p.x, y: p.y, w: p.w, h: p.h });
  }
  return { fit, show, hide: all.filter((n) => !show.some((s) => s.name === n)), frame: id };
}
