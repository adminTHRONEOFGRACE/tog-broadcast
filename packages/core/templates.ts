// Template registry. A template = a component + a preset + its fields.
// Phase 1 holds the 12 core templates, #108 (uses the CCLI licence number) and the speaker timers #218–227.
// Fields are plain descriptors (not zod): they build the editor on the control page and validate input,
// and keep the overlay page's JavaScript small.
import type { OutputId, Slot } from './types';
import { FRAME_SOURCES } from './frames';

export type Field =
  | { key: string; label: string; type: 'text'; max?: number; placeholder?: string; help?: string }
  | { key: string; label: string; type: 'textarea'; max?: number; rows?: number; placeholder?: string; help?: string }
  | { key: string; label: string; type: 'number'; min?: number; max?: number; help?: string }
  | { key: string; label: string; type: 'select'; options: [string, string][]; help?: string }
  | { key: string; label: string; type: 'toggle'; help?: string }
  | { key: string; label: string; type: 'datetime'; help?: string };

export type Component = 'lyrics' | 'scripture' | 'title' | 'lowerThird' | 'card' | 'badge' | 'logo' | 'countdown' | 'timer' | 'ticker' | 'bar' | 'frame' | 'kit' | 'youtube';

export interface Template {
  key: string;
  /** numbers in the owner's list (several numbers can share one preset) */
  nums: number[];
  name: string;
  category: number;
  component: Component;
  preset: string;
  slot: Slot;
  fields: Field[];
  defaults: Record<string, unknown>;
  defaultTargets: Record<OutputId, boolean>;
  sampleData: Record<string, unknown>;
  /** what NEXT / PREV move through */
  step?: (data: Record<string, unknown>) => { field: string; max: number };
  sources?: ('calendar' | 'live' | 'settings' | 'bible' | 'song' | 'runningOrder')[];
}

export const CATEGORIES: Record<number, string> = {
  1: 'Worship and praise', 2: 'Scripture and Bible study', 3: 'Sermon and preaching', 4: 'Speaker and minister names',
  5: 'Announcements', 6: 'Camera overlays', 7: 'Live broadcast graphics', 8: 'Countdowns and timers', 9: 'Offering and giving',
  10: 'Welcome and opening', 11: 'Testimony and special ministration', 12: 'Transitions', 13: 'Backgrounds', 14: 'Special broadcast overlays',
  15: 'Stage display', 16: 'Branding', 17: 'Speaker and preacher timers', 18: 'Announcement scrolls (lower third)',
  19: 'YouTube video overlays',
};

const ALL = { obs: true, freeshow: true, stage: false };
const STREAM = { obs: true, freeshow: false, stage: false };
const STAGE = { obs: false, freeshow: false, stage: true };

/** Lines of text, one per line, blanks dropped. */
export const lines = (v: unknown) => String(v ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/** Splits text into pages of at most `max` characters, breaking between words. */
export function pages(text: unknown, max = 300): string[] {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > max) {
      out.push(cur);
      cur = w;
    } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}

// ---- FreeShow & OBS Kit overlays (owner's request, 6 Dec 2026): the 3D videos from the Throne of Grace FreeShow kit
// (versatilesaint/throne-of-grace-freeshow), served from this site at /kit/… so the display pages' security rules allow
// them. Stings play once and end see-through (press Hide afterwards, or Show again to replay); the rest loop.
export const KIT_MEDIA: Record<string, { file: string; loop: boolean; still?: boolean }> = {
  intro: { file: 'TOG-Intro-Sting.webm', loop: false },
  introCrown: { file: 'TOG-Intro-Sting-Crown.webm', loop: false },
  introGlass: { file: 'TOG-Intro-Sting-Glass.webm', loop: false },
  introWelcome: { file: 'TOG-Intro-Sting-Welcome.webm', loop: false },
  transition: { file: 'TOG-Transition-Sting.webm', loop: false },
  transitionIris: { file: 'TOG-Transition-Sting-Iris.webm', loop: false },
  transitionBars: { file: 'TOG-Transition-Sting-Bars.webm', loop: false },
  transitionLight: { file: 'TOG-Transition-Sting-Light.webm', loop: false },
  cornerLogo3D: { file: 'TOG-Corner-Logo-3D.webm', loop: true },
  cornerLogo: { file: 'TOG-Corner-Logo.png', loop: true, still: true },
  lowerThird3D: { file: 'TOG-Lower-Third-3D.webm', loop: true },
  motionBg: { file: 'TOG-Motion-Background.webm', loop: true },
  motionBgDark: { file: 'TOG-Motion-Background-Dark.webm', loop: true },
};
const STING_HELP = 'Plays once, then clears itself. Press Hide afterwards, or Show again to replay.';
const kitSting = (num: number, preset: string, name: string, category: number, secs: number): Template => ({
  key: 'kit.' + preset, nums: [num], name, category, component: 'kit', preset, slot: 'transition',
  fields: [{ key: 'note', label: 'Note for the team (not shown)', type: 'text', max: 80, help: `${secs} s. ${STING_HELP}` }],
  defaults: { note: '' }, defaultTargets: ALL, sampleData: { note: '' },
});
const cornerField: Field = { key: 'corner', label: 'Corner', type: 'select', options: [['tr', 'Top right'], ['tl', 'Top left'], ['br', 'Bottom right'], ['bl', 'Bottom left']] };
const KIT_TEMPLATES: Template[] = [
  kitSting(242, 'intro', 'Intro Sting – 3D Logo Fly-in (kit)', 10, 7),
  kitSting(243, 'introCrown', 'Intro Sting – Crown Rise (kit)', 10, 6),
  kitSting(244, 'introGlass', 'Intro Sting – Glass Panels (kit)', 10, 6),
  kitSting(245, 'introWelcome', 'Intro Sting – Welcome Reveal (kit)', 10, 5),
  kitSting(246, 'transition', 'Transition Sting – Brand Wipe (kit)', 12, 2.5),
  kitSting(247, 'transitionIris', 'Transition Sting – Gold Iris (kit)', 12, 2),
  kitSting(248, 'transitionBars', 'Transition Sting – Brand Bars (kit)', 12, 2.2),
  kitSting(249, 'transitionLight', 'Transition Sting – Light Sweep (kit)', 12, 1.8),
  {
    key: 'kit.cornerLogo3D', nums: [250], name: 'Corner Logo 3D (kit)', category: 16, component: 'kit', preset: 'cornerLogo3D', slot: 'watermark',
    fields: [cornerField], defaults: { corner: 'tr' }, defaultTargets: STREAM, sampleData: { corner: 'tr' },
  },
  {
    key: 'kit.cornerLogo', nums: [251], name: 'Corner Logo – Still (kit)', category: 16, component: 'kit', preset: 'cornerLogo', slot: 'watermark',
    fields: [cornerField], defaults: { corner: 'tr' }, defaultTargets: STREAM, sampleData: { corner: 'tr' },
  },
  {
    key: 'kit.lowerThird3D', nums: [252], name: 'Lower Third 3D (kit)', category: 4, component: 'kit', preset: 'lowerThird3D', slot: 'lower',
    fields: [{ key: 'name', label: 'Name', type: 'text', max: 60 }, { key: 'title', label: 'Title or ministry', type: 'text', max: 70 }],
    defaults: { name: '', title: '' }, defaultTargets: STREAM, sampleData: { name: 'Pastor Sample Name', title: 'Parish Pastor' },
  },
  {
    key: 'kit.motionBg', nums: [253], name: 'Motion Background (kit)', category: 13, component: 'kit', preset: 'motionBg', slot: 'background',
    fields: [{ key: 'note', label: 'Note for the team (not shown)', type: 'text', max: 80, help: 'Loops behind the words on the projector.' }],
    defaults: { note: '' }, defaultTargets: { obs: false, freeshow: true, stage: false }, sampleData: { note: '' },
  },
  {
    key: 'kit.motionBgDark', nums: [254], name: 'Motion Background – Dark (kit)', category: 13, component: 'kit', preset: 'motionBgDark', slot: 'background',
    fields: [{ key: 'note', label: 'Note for the team (not shown)', type: 'text', max: 80, help: 'Loops behind the words on the projector.' }],
    defaults: { note: '' }, defaultTargets: { obs: false, freeshow: true, stage: false }, sampleData: { note: '' },
  },
];

// ---- 19. YouTube video overlays (owner's request, 19 Dec 2026): a YouTube link played on the OBS and FreeShow screens
// through YouTube's own privacy-enhanced player (youtube-nocookie.com). Only the 11-character video id is kept from the
// link, so nothing typed can point the screens anywhere else.
/** The video id from a YouTube link (watch, youtu.be, shorts, live, embed) or a bare id; '' if it isn't one. */
export function youtubeId(link: unknown): string {
  const raw = String(link ?? '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
  } catch {
    return '';
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  let id = '';
  if (host === 'youtu.be') id = u.pathname.split('/')[1] || '';
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const parts = u.pathname.split('/').filter(Boolean);
    id = parts[0] === 'watch' ? u.searchParams.get('v') || '' : ['shorts', 'live', 'embed', 'v'].includes(parts[0]) ? parts[1] || '' : '';
  }
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
}
/** Seconds from "90", "1:30", "1:02:03" or a link's t=1m30s; 0 if none. */
export function youtubeStart(start: unknown, link?: unknown): number {
  const st = String(start ?? '').trim();
  if (/^\d{1,2}(:\d{1,2}){0,2}$/.test(st)) return st.split(':').reduce((a, n) => a * 60 + Number(n), 0);
  try {
    const t = new URL(String(link ?? '')).searchParams.get('t') || '';
    const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t);
    if (t && m) return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
  } catch {
    /* not a full link */
  }
  return 0;
}
/** The player address for a YouTube overlay, or '' when the link isn't a YouTube video. */
export function youtubeEmbed(d: Record<string, unknown>, quiet = false): string {
  const id = youtubeId(d.url);
  if (!id) return '';
  const q = new URLSearchParams({ autoplay: '1', mute: quiet || d.sound === 'off' ? '1' : '0', controls: '0', rel: '0', playsinline: '1', iv_load_policy: '3', disablekb: '1', fs: '0' });
  const start = youtubeStart(d.start, d.url);
  if (start) q.set('start', String(start));
  if (d.loop) { q.set('loop', '1'); q.set('playlist', id); }
  return `https://www.youtube-nocookie.com/embed/${id}?${q}`;
}
const FRAME_STYLE_YT: Field = { key: 'style', label: 'Border', type: 'select', options: [['gold', 'Gold frame'], ['none', 'No frame']] };
const ytFields = (pip: boolean): Field[] => [
  { key: 'url', label: 'YouTube link', type: 'text', max: 300, placeholder: 'https://www.youtube.com/watch?v=…', help: 'A watch, youtu.be, Shorts or Live link. The video must allow embedding.' },
  { key: 'start', label: 'Start at (optional)', type: 'text', max: 8, placeholder: '1:30', help: 'Minutes:seconds. Leave empty to use the link’s own time, or the start.' },
  { key: 'sound', label: 'Sound', type: 'select', options: [['on', 'On (comes through OBS / FreeShow)'], ['off', 'Muted']], help: 'Previews on the control page are always muted.' },
  { key: 'loop', label: 'Repeat when it ends', type: 'toggle' },
  ...(pip
    ? [
        { key: 'corner', label: 'Corner', type: 'select', options: [['br', 'Bottom right'], ['bl', 'Bottom left'], ['tr', 'Top right'], ['tl', 'Top left']] } as Field,
        { key: 'size', label: 'Size (% of screen width)', type: 'number', min: 15, max: 60 } as Field,
        FRAME_STYLE_YT,
      ]
    : []),
];
const SAMPLE_YT = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const YOUTUBE_TEMPLATES: Template[] = [
  {
    key: 'youtube.full', nums: [255], name: 'YouTube Video – Full Screen', category: 19, component: 'youtube', preset: 'full', slot: 'fullscreen',
    fields: ytFields(false), defaults: { url: '', start: '', sound: 'on', loop: false }, defaultTargets: ALL,
    sampleData: { url: SAMPLE_YT, start: '', sound: 'on', loop: false },
  },
  {
    key: 'youtube.pip', nums: [256], name: 'YouTube Video – Picture in Picture', category: 19, component: 'youtube', preset: 'pip', slot: 'banner',
    fields: ytFields(true), defaults: { url: '', start: '', sound: 'off', loop: false, corner: 'br', size: 32, style: 'gold' }, defaultTargets: ALL,
    sampleData: { url: SAMPLE_YT, start: '', sound: 'off', loop: false, corner: 'br', size: 32, style: 'gold' },
  },
];

const nameFields = (titleDefault: string): Field[] => [
  { key: 'name', label: 'Name', type: 'text', max: 60 },
  { key: 'title', label: 'Title or role', type: 'text', max: 70, placeholder: titleDefault },
  { key: 'department', label: 'Department (optional)', type: 'text', max: 50 },
  { key: 'align', label: 'Position', type: 'select', options: [['left', 'Left'], ['centre', 'Centre'], ['right', 'Right']] },
];

const timerPreset = (num: number, key: string, name: string, view: string, extra: Partial<Template> = {}): Template => ({
  key: 'timer.' + key, nums: [num], name, category: 17, component: 'timer', preset: key, slot: 'badge',
  fields: [{ key: 'label', label: 'Label on screen', type: 'text', max: 40 }],
  defaults: { label: '', view }, defaultTargets: STAGE, sampleData: { label: 'Sermon', view }, ...extra,
});

// ---- 18. Announcement scrolls (owner's request, 24 Nov 2026). #228 is taken by Scripture from FreeShow, so these are #229–238.
// "Scroll" presets sit in a raised lower-third slab; "Ticker" presets run along the bottom edge. Both use the Ticker component.
const tickerFields = (tag: string): Field[] => [
  { key: 'label', label: 'Tag on the left', type: 'text', max: 30, placeholder: tag },
  { key: 'items', label: 'Messages (one per line)', type: 'textarea', rows: 6, max: 3000, help: 'They scroll across one after another, then repeat.' },
  { key: 'speed', label: 'Speed', type: 'select', options: [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']] },
];
const scrollPreset = (num: number, key: string, name: string, tag: string, sample: string, extra: Partial<Template> = {}): Template => ({
  key: 'ticker.' + key, nums: [num], name, category: 18, component: 'ticker', preset: key, slot: 'ticker',
  // Starts with one line that is always true, so Show never puts an empty bar on screen.
  fields: tickerFields(tag), defaults: { label: tag, items: 'Welcome to RCCG Throne of Grace', speed: 'normal' }, defaultTargets: ALL,
  sampleData: { label: tag, items: sample, speed: 'normal' }, ...extra,
});
/** Emergency notices: never pushed off screen by an ordinary graphic; only Hide or Clear removes them. */
export const EMERGENCY = new Set(['ticker.emergency']);


// ---- 6. Camera overlays (#76–93, owner's extras #239–241). Branded panels with see-through windows; OBS puts the
// cameras under the windows (by hand with "OBS position", or automatically through the FreeShow link).
// Geometry lives in core/frames.ts. Every frame has the two looks (Bold 3D / Flat) and adjustable margins and gaps.
const FRAME_STYLE: Field = { key: 'style', label: 'Look', type: 'select', options: [['bold', 'Bold 3D'], ['flat', 'Flat']] };
const winFields = (n: number, labels: string[], srcs: string[], withLabel = true): Field[] =>
  Array.from({ length: n }, (_, i) => [
    ...(withLabel ? [{ key: 'label' + (i + 1), label: `Window ${i + 1} label`, type: 'text', max: 40, placeholder: labels[i] } as Field] : []),
    { key: 'src' + (i + 1), label: `Window ${i + 1} camera`, type: 'select', options: FRAME_SOURCES, help: 'Which OBS source the FreeShow link puts in this window' } as Field,
  ]).flat();
const winDefaults = (n: number, labels: string[], srcs: string[]) =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [['label' + (i + 1), labels[i]], ['src' + (i + 1), srcs[i]]]).flat());
const MARGIN: Field = { key: 'margin', label: 'Outer margin (px)', type: 'number', min: 0, max: 200 };
const GAP: Field = { key: 'gap', label: 'Gap between windows (px)', type: 'number', min: 0, max: 120 };
const SHOW_LABELS: Field = { key: 'showLabels', label: 'Show window labels', type: 'toggle' };
const SIDE: Field = { key: 'side', label: 'Camera side', type: 'select', options: [['left', 'Left'], ['right', 'Right']] };
const ratio = (label: string, min: number, max: number): Field => ({ key: 'ratio', label, type: 'number', min, max });

function framePreset(num: number[], preset: string, name: string, opts: {
  wins: number; labels: string[]; srcs: string[]; extra?: Field[]; extraDefaults?: Record<string, unknown>; gap?: boolean; labelFields?: boolean;
  margin?: number; sample?: Record<string, unknown>; more?: Partial<Template>;
}): Template {
  const fields: Field[] = [FRAME_STYLE, ...(opts.extra ?? []), MARGIN, ...(opts.gap === false ? [] : [GAP]),
    ...(opts.labelFields === false ? [] : [SHOW_LABELS]), ...winFields(opts.wins, opts.labels, opts.srcs, opts.labelFields !== false)];
  const defaults = { style: 'bold', margin: opts.margin ?? 40, gap: 24, showLabels: true, ...winDefaults(opts.wins, opts.labels, opts.srcs), ...(opts.extraDefaults ?? {}) };
  return {
    key: 'frame.' + preset, nums: num, name, category: 6, component: 'frame', preset, slot: 'frame',
    fields, defaults, defaultTargets: STREAM, sampleData: { ...defaults, ...(opts.sample ?? {}) }, ...(opts.more ?? {}),
  };
}

const scriptureFields: Field[] = [
  { key: 'reference', label: 'Reference', type: 'text', max: 60, placeholder: 'John 3:16' },
  { key: 'translation', label: 'Translation', type: 'text', max: 20 },
  { key: 'text', label: 'Verse text (long passages split into pages)', type: 'textarea', rows: 6, max: 8000 },
  { key: 'page', label: 'Page', type: 'number', min: 0 },
];
const JOHN316 = { reference: 'John 3:16', translation: 'KJV', text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.', page: 0 };

const FRAMES: Template[] = [
  framePreset([76], 'full', 'Full Camera Frame', { wins: 1, labels: ['Live'], srcs: ['cam1'], gap: false, margin: 28,
    extra: [{ key: 'logo', label: 'Show church logo', type: 'toggle' }], extraDefaults: { logo: true, showLabels: false } }),
  framePreset([80], 'pip', 'Picture-in-Picture', { wins: 2, labels: ['Main', 'Camera 2'], srcs: ['cam1', 'cam2'], gap: false,
    extra: [{ key: 'size', label: 'Small window size (% of width)', type: 'number', min: 15, max: 50 },
      { key: 'corner', label: 'Small window corner', type: 'select', options: [['br', 'Bottom right'], ['bl', 'Bottom left'], ['tr', 'Top right'], ['tl', 'Top left']] }],
    extraDefaults: { size: 28, corner: 'br' } }),
  framePreset([81], 'dual', 'Dual Camera', { wins: 2, labels: ['Pulpit', 'Choir'], srcs: ['cam1', 'cam2'] }),
  framePreset([83], 'split', 'Split-Screen Camera', { wins: 2, labels: ['Main camera', 'Wide shot'], srcs: ['cam1', 'cam2'],
    extra: [ratio('First window width (%)', 30, 75)], extraDefaults: { ratio: 60 } }),
  framePreset([82], 'triple', 'Triple Camera', { wins: 3, labels: ['Pulpit', 'Choir', 'Congregation'], srcs: ['cam1', 'cam2', 'cam3'] }),
  framePreset([239], 'quad', 'Quad Multi-Camera', { wins: 4, labels: ['Camera 1', 'Camera 2', 'Camera 3', 'Camera 4'], srcs: ['cam1', 'cam2', 'cam3', 'cam4'] }),
  framePreset([86, 26], 'camScripture', 'Camera + Scripture', { wins: 1, labels: ['Live'], srcs: ['cam1'], labelFields: false,
    extra: [...scriptureFields, SIDE, ratio('Camera width (%)', 35, 75)], extraDefaults: { reference: '', translation: 'KJV', text: '', page: 0, side: 'left', ratio: 55 },
    sample: JOHN316, more: { step: (d) => ({ field: 'page', max: pages(d.text, 220).length - 1 }), sources: ['bible'] } }),
  framePreset([87], 'camLyrics', 'Camera + Lyrics', { wins: 1, labels: ['Worship'], srcs: ['cam1'], labelFields: false,
    extra: [{ key: 'text', label: 'Lyrics (one line per line; NEXT moves down)', type: 'textarea', rows: 8, max: 6000 },
      { key: 'line', label: 'Current line', type: 'number', min: 0 }, ratio('Camera height (%)', 50, 82)],
    extraDefaults: { text: '', line: 0, ratio: 70 }, sample: { text: 'This is a sample first line of a song\nAnd this is the second sample line\nA third line follows here' },
    more: { step: (d) => ({ field: 'line', max: Math.max(0, Math.ceil(lines(d.text).length / 2) - 1) }), sources: ['song'] } }),
  framePreset([88], 'camPresentation', 'Camera + Presentation', { wins: 2, labels: ['Slides', 'Speaker'], srcs: ['slides', 'cam1'],
    extra: [{ key: 'caption', label: 'Caption under the speaker', type: 'text', max: 60 }], extraDefaults: { caption: '' }, sample: { caption: 'Sunday Service' } }),
  framePreset([89], 'interview', 'Interview / Testimony', { wins: 2, labels: ['', ''], srcs: ['cam1', 'cam2'], labelFields: false,
    extra: [{ key: 'name1', label: 'Left person: name', type: 'text', max: 50 }, { key: 'title1', label: 'Left person: title', type: 'text', max: 60 },
      { key: 'name2', label: 'Right person: name', type: 'text', max: 50 }, { key: 'title2', label: 'Right person: title', type: 'text', max: 60 }],
    extraDefaults: { name1: '', title1: '', name2: '', title2: '' }, sample: { name1: 'Pastor (host)', title1: 'Throne of Grace', name2: 'Guest name', title2: 'Testimony' } }),
  framePreset([90], 'videoCall', 'Guest Video Call', { wins: 2, labels: ['Guest', 'Throne of Grace'], srcs: ['guest', 'cam1'],
    extra: [{ key: 'guestName', label: 'Guest name', type: 'text', max: 50 }, { key: 'guestPlace', label: 'Joining from (town, country)', type: 'text', max: 60 }],
    extraDefaults: { guestName: '', guestPlace: '' }, sample: { guestName: 'Guest Minister', guestPlace: 'Lagos, Nigeria' } }),
  framePreset([84, 85], 'vertical', 'Vertical Camera (9:16)', { wins: 1, labels: [''], srcs: ['cam1'], labelFields: false,
    extra: [{ key: 'caption', label: 'Caption', type: 'text', max: 60 }], extraDefaults: { caption: '' }, sample: { caption: 'Live from Hessle' } }),
  framePreset([91], 'border', 'Live Camera Border', { wins: 1, labels: [''], srcs: ['cam1'], labelFields: false, gap: false, margin: 18 }),
  framePreset([92], 'corners', 'Transparent Camera Frame (corners)', { wins: 1, labels: [''], srcs: ['cam1'], labelFields: false, gap: false, margin: 48 }),
  framePreset([240], 'camAnnouncement', 'Camera + Announcement', { wins: 1, labels: ['Live'], srcs: ['cam1'], labelFields: false,
    extra: [{ key: 'kicker', label: 'Small heading', type: 'text', max: 40 }, { key: 'heading', label: 'Heading', type: 'text', max: 80 },
      { key: 'body', label: 'Details', type: 'textarea', rows: 4, max: 400 }, { key: 'when', label: 'When', type: 'text', max: 60 }, SIDE, ratio('Camera width (%)', 35, 75)],
    extraDefaults: { kicker: 'Announcement', heading: '', body: '', when: '', side: 'left', ratio: 58 },
    sample: { heading: 'Workers’ meeting', body: 'All workers are invited straight after the service.', when: 'Sunday, after service' } }),
  framePreset([241], 'camCountdown', 'Camera + Countdown', { wins: 1, labels: ['Live'], srcs: ['cam1'], labelFields: false,
    extra: [{ key: 'label', label: 'Text', type: 'text', max: 50 }, { key: 'target', label: 'Counts down to', type: 'datetime', help: 'UK time' }, SIDE, ratio('Camera width (%)', 35, 75)],
    extraDefaults: { label: 'Service starts in', target: '', side: 'left', ratio: 62 }, sample: { target: '2026-11-29T10:30' }, more: { sources: ['calendar'] } }),
  framePreset([93], 'camLabels', 'Multi-Camera ID (labels only)', { wins: 4, labels: ['CAM 1', 'CAM 2', 'CAM 3', 'CAM 4'], srcs: ['cam1', 'cam2', 'cam3', 'cam4'],
    extra: [{ key: 'layout', label: 'Labels for which layout', type: 'select', options: [['quad', 'Quad'], ['triple', 'Triple'], ['dual', 'Dual'], ['split', 'Split screen']] }],
    extraDefaults: { layout: 'quad' } }),
];

const LIST: Template[] = [
  {
    key: 'lyrics.ltWorship', nums: [1], name: 'Worship Lyrics – Lower Third', category: 1, component: 'lyrics', preset: 'ltWorship', slot: 'lower',
    fields: [
      { key: 'title', label: 'Song title', type: 'text', max: 80 },
      { key: 'text', label: 'Lyrics (one line per line; NEXT moves down)', type: 'textarea', rows: 10, max: 6000 },
      { key: 'line', label: 'Current line', type: 'number', min: 0 },
      { key: 'perScreen', label: 'Lines on screen', type: 'select', options: [['1', '1'], ['2', '2']] },
    ],
    defaults: { title: '', text: '', line: 0, perScreen: '2' },
    defaultTargets: ALL,
    sampleData: { title: 'Sample song', text: 'This is a sample first line of a song\nAnd this is the second sample line\nA third line follows here', line: 0, perScreen: '2' },
    step: (d) => ({ field: 'line', max: Math.max(0, Math.ceil(lines(d.text).length / (Number(d.perScreen) || 2)) - 1) }),
    sources: ['song'],
  },
  {
    key: 'scripture.lt', nums: [16], name: 'Bible Verse – Lower Third', category: 2, component: 'scripture', preset: 'lt', slot: 'lower',
    fields: [
      { key: 'reference', label: 'Reference', type: 'text', max: 60, placeholder: 'John 3:16' },
      { key: 'translation', label: 'Translation', type: 'text', max: 20 },
      { key: 'text', label: 'Verse text', type: 'textarea', rows: 5, max: 4000 },
      { key: 'page', label: 'Page', type: 'number', min: 0 },
    ],
    defaults: { reference: '', translation: 'KJV', text: '', page: 0 },
    defaultTargets: ALL,
    sampleData: { reference: 'John 3:16', translation: 'KJV', text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.', page: 0 },
    step: (d) => ({ field: 'page', max: pages(d.text, 160).length - 1 }),
    sources: ['bible'],
  },
  {
    key: 'scripture.full', nums: [17], name: 'Bible Verse – Full Screen', category: 2, component: 'scripture', preset: 'full', slot: 'fullscreen',
    fields: [
      { key: 'reference', label: 'Reference', type: 'text', max: 60, placeholder: 'Psalm 23:1-3' },
      { key: 'translation', label: 'Translation', type: 'text', max: 20 },
      { key: 'text', label: 'Verse text (long passages split into pages)', type: 'textarea', rows: 8, max: 12000 },
      { key: 'page', label: 'Page', type: 'number', min: 0 },
    ],
    defaults: { reference: '', translation: 'KJV', text: '', page: 0 },
    defaultTargets: ALL,
    sampleData: { reference: 'Psalm 23:1-3', translation: 'KJV', text: 'The LORD is my shepherd; I shall not want. He maketh me to lie down in green pastures: he leadeth me beside the still waters. He restoreth my soul: he leadeth me in the paths of righteousness for his name’s sake.', page: 0 },
    step: (d) => ({ field: 'page', max: pages(d.text, 320).length - 1 }),
    sources: ['bible'],
  },
  {
    key: 'scripture.freeshow', nums: [228], name: 'Scripture from FreeShow – Lower Third', category: 2, component: 'scripture', preset: 'freeshow', slot: 'lower',
    fields: [
      { key: 'reference', label: 'Reference (from FreeShow)', type: 'text', max: 80 },
      { key: 'translation', label: 'Translation', type: 'text', max: 20 },
      { key: 'text', label: 'Verse text (from FreeShow)', type: 'textarea', rows: 5, max: 4000 },
      { key: 'page', label: 'Page', type: 'number', min: 0 },
    ],
    defaults: { reference: '', translation: '', text: '', page: 0 },
    defaultTargets: { obs: true, freeshow: false, stage: false },
    sampleData: { reference: 'John 3:16', translation: 'KJV', text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.', page: 0 },
    step: (d) => ({ field: 'page', max: pages(d.text, 160).length - 1 }),
    sources: ['bible'],
  },
  {
    key: 'title.sermon', nums: [31], name: 'Sermon Title', category: 3, component: 'title', preset: 'sermon', slot: 'lower',
    fields: [
      { key: 'kicker', label: 'Small heading', type: 'text', max: 40 },
      { key: 'title', label: 'Sermon title', type: 'text', max: 90 },
      { key: 'subtitle', label: 'Subtitle (optional)', type: 'text', max: 120 },
    ],
    defaults: { kicker: 'Today’s message', title: '', subtitle: '' },
    defaultTargets: ALL,
    sampleData: { kicker: 'Today’s message', title: 'Grace that reigns', subtitle: 'Romans 5:17–21' },
  },
  {
    key: 'lowerThird.preacher', nums: [33], name: 'Preacher ID – Lower Third', category: 3, component: 'lowerThird', preset: 'preacher', slot: 'lower',
    fields: nameFields('Preacher'), defaults: { name: '', title: 'Preacher', department: '', align: 'left' }, defaultTargets: ALL,
    sampleData: { name: 'Sample Name', title: 'Preacher', department: '', align: 'left' },
  },
  {
    key: 'lowerThird.pastor', nums: [46], name: 'Pastor', category: 4, component: 'lowerThird', preset: 'pastor', slot: 'lower',
    fields: nameFields('Pastor'), defaults: { name: '', title: 'Pastor', department: '', align: 'left' }, defaultTargets: ALL,
    sampleData: { name: 'Sample Name', title: 'Pastor', department: '', align: 'left' },
  },
  {
    key: 'card.announcement', nums: [58], name: 'Announcement', category: 5, component: 'card', preset: 'announcement', slot: 'fullscreen',
    fields: [
      { key: 'kicker', label: 'Small heading', type: 'text', max: 40 },
      { key: 'heading', label: 'Heading', type: 'text', max: 80 },
      { key: 'body', label: 'Details', type: 'textarea', rows: 4, max: 500 },
      { key: 'when', label: 'When', type: 'text', max: 60 },
      { key: 'where', label: 'Where', type: 'text', max: 60 },
    ],
    defaults: { kicker: 'Announcement', heading: '', body: '', when: '', where: '' },
    defaultTargets: ALL,
    sampleData: { kicker: 'Announcement', heading: 'Workers’ meeting', body: 'All workers are invited to a short meeting straight after the service.', when: 'Sunday, after service', where: 'Main hall' },
  },
  {
    key: 'badge.live', nums: [94], name: 'LIVE Badge', category: 7, component: 'badge', preset: 'live', slot: 'badge',
    fields: [
      { key: 'label', label: 'Text', type: 'text', max: 16 },
      { key: 'corner', label: 'Corner', type: 'select', options: [['tr', 'Top right'], ['tl', 'Top left']] },
    ],
    defaults: { label: 'LIVE', corner: 'tr' }, defaultTargets: STREAM, sampleData: { label: 'LIVE', corner: 'tr' }, sources: ['live'],
  },
  {
    key: 'logo.watermark', nums: [99, 207], name: 'Church Logo Watermark', category: 7, component: 'logo', preset: 'watermark', slot: 'watermark',
    fields: [
      { key: 'corner', label: 'Corner', type: 'select', options: [['tr', 'Top right'], ['tl', 'Top left'], ['br', 'Bottom right'], ['bl', 'Bottom left']] },
      { key: 'opacity', label: 'Opacity (%)', type: 'number', min: 20, max: 100 },
    ],
    defaults: { corner: 'tl', opacity: 85 }, defaultTargets: STREAM, sampleData: { corner: 'tl', opacity: 85 },
  },
  {
    key: 'bar.copyright', nums: [108], name: 'Copyright Information', category: 7, component: 'bar', preset: 'copyright', slot: 'banner',
    fields: [
      { key: 'song', label: 'Song title', type: 'text', max: 80 },
      { key: 'writers', label: 'Writers', type: 'text', max: 120 },
      { key: 'copyright', label: 'Copyright line', type: 'text', max: 160, placeholder: '© 2020 Publisher' },
      { key: 'ccliSong', label: 'CCLI song number', type: 'text', max: 12 },
    ],
    defaults: { song: '', writers: '', copyright: '', ccliSong: '' }, defaultTargets: STREAM,
    sampleData: { song: 'Sample song', writers: 'Sample Writer', copyright: '© Sample Publisher', ccliSong: '1234567' }, sources: ['settings', 'song'],
  },
  {
    key: 'countdown.service', nums: [109], name: 'Service Countdown', category: 8, component: 'countdown', preset: 'service', slot: 'lower',
    fields: [
      { key: 'label', label: 'Text', type: 'text', max: 50 },
      { key: 'target', label: 'Counts down to', type: 'datetime', help: 'UK time' },
    ],
    defaults: { label: 'Service starts in', target: '' }, defaultTargets: ALL,
    sampleData: { label: 'Service starts in', target: '2026-11-29T10:30' }, sources: ['calendar'],
  },
  {
    key: 'timer.speaker', nums: [116], name: 'Speaker Time Countdown', category: 8, component: 'timer', preset: 'speaker', slot: 'badge',
    fields: [{ key: 'label', label: 'Label on screen', type: 'text', max: 40 }],
    defaults: { label: '', view: 'countdown' }, defaultTargets: STAGE, sampleData: { label: 'Sermon', view: 'countdown' },
  },
  {
    key: 'ticker.news', nums: [191], name: 'Scrolling News Ticker', category: 14, component: 'ticker', preset: 'news', slot: 'ticker',
    fields: [
      { key: 'label', label: 'Tag', type: 'text', max: 20 },
      { key: 'items', label: 'Messages (one per line)', type: 'textarea', rows: 5, max: 2000 },
      { key: 'speed', label: 'Speed', type: 'select', options: [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']] },
    ],
    defaults: { label: 'News', items: '', speed: 'normal' }, defaultTargets: STREAM,
    sampleData: { label: 'News', items: 'Welcome to RCCG Throne of Grace\nPrayer meeting every Wednesday\nVisit our website for sermons and events', speed: 'normal' },
  },
  // ---- 17. Speaker and preacher timers. All are views of the one shared timer.
  timerPreset(218, 'preacher', 'Preacher Countdown Timer', 'countdown'),
  timerPreset(219, 'guestMinister', 'Guest Minister Speaking Timer', 'countdown'),
  timerPreset(220, 'sermonLimit', 'Sermon Time Limit Timer', 'until', {
    fields: [{ key: 'label', label: 'Label on screen', type: 'text', max: 40 }, { key: 'until', label: 'Finish by (UK time)', type: 'text', max: 5, placeholder: '12:40' }],
    defaults: { label: 'Finish by', view: 'until', until: '' }, sampleData: { label: 'Finish by', view: 'until', until: '12:40' },
  }),
  timerPreset(221, 'presentation', 'Presentation Countdown', 'countdown', { defaultTargets: { obs: true, freeshow: true, stage: true } }),
  timerPreset(222, 'remaining', 'Speaker Time Remaining', 'remaining'),
  timerPreset(223, 'warn5', '5-Minute Warning Timer', 'warn5'),
  timerPreset(224, 'warn2', '2-Minute Warning Timer', 'warn2'),
  timerPreset(225, 'warn1', '1-Minute Warning Timer', 'warn1'),
  timerPreset(226, 'overtime', 'Overtime Warning Timer', 'overtime'),
  timerPreset(227, 'grace', 'Speaker Grace Period Timer', 'grace'),
  scrollPreset(229, 'general', 'General Announcement Ticker', 'Announcements', 'Welcome to RCCG Throne of Grace\nWorkers’ meeting after service today\nPlease switch your phone to silent'),
  scrollPreset(230, 'churchInfo', 'Church Information Scroll', 'Church info', 'Sunday Service · 10am\nBible Study · Tuesdays 7pm\nrccgthroneofgracehessleuk.org'),
  scrollPreset(231, 'weekly', 'Weekly Announcement Scroll', 'This week', 'Tuesday · Bible Study · 7pm\nFriday · Prayer Meeting · 7pm\nSaturday · Choir rehearsal · 4pm'),
  scrollPreset(232, 'daily', 'Daily Announcement Scroll', 'Today', 'Refreshments in the hall after service\nNew here? Please fill in a first-timer card'),
  scrollPreset(233, 'important', 'Important Notice Ticker', 'Important', 'Car park: please do not block the side gate'),
  scrollPreset(234, 'churchNews', 'Church News Ticker', 'Church news', 'Thanksgiving service next Sunday\nYouth conference registration is open'),
  scrollPreset(235, 'congregational', 'Congregational Information Scroll', 'For you', 'Children’s church is in the back hall\nToilets are by the main entrance'),
  scrollPreset(236, 'serviceUpdates', 'Service Updates Ticker', 'Service update', 'Next: Praise and worship\nThe Word follows at 11:00'),
  scrollPreset(237, 'special', 'Special Notice Scroll', 'Special notice', 'Special guest minister this evening at 6pm'),
  scrollPreset(238, 'emergency', 'Emergency Announcement Ticker', 'Emergency', 'Please remain seated and follow the ushers’ instructions', {
    defaultTargets: { obs: true, freeshow: true, stage: true },
    defaults: { label: 'Emergency', items: '', speed: 'slow' }, sampleData: { label: 'Emergency', items: 'Please remain seated and follow the ushers’ instructions', speed: 'slow' },
  }),
  ...FRAMES,
  ...KIT_TEMPLATES,
  ...YOUTUBE_TEMPLATES,
];

export const TEMPLATES: Record<string, Template> = Object.fromEntries(LIST.map((t) => [t.key, t]));
export const TEMPLATE_LIST = LIST;

/** Checks and cleans data typed on the control page. Unknown keys are dropped; text is cut to its maximum. */
export function cleanData(template: string, data: Record<string, unknown>): Record<string, unknown> {
  const t = TEMPLATES[template];
  if (!t) return {};
  const out: Record<string, unknown> = { ...t.defaults };
  for (const f of t.fields) {
    const v = data[f.key];
    if (v === undefined) continue;
    if (f.type === 'number') {
      const n = Number(v);
      if (Number.isFinite(n)) out[f.key] = Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, Math.round(n)));
    } else if (f.type === 'toggle') out[f.key] = !!v;
    else if (f.type === 'select') {
      if (f.options.some(([k]) => k === String(v))) out[f.key] = String(v);
    } else out[f.key] = String(v).slice(0, (f as { max?: number }).max ?? 500);
  }
  return out;
}
