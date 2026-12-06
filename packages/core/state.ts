// The live state and how changes (ops) merge. Last writer wins per field, by Hybrid Logical Clock.
// The same code runs in the cloud room, the Hub and every page, so all of them reach the same state.
import { compare, type HLC } from './hlc';
import { CAM_DEFAULTS, OUTPUTS, SLOT_MAX, SLOT_Z, type Item, type Op, type OutputConfig, type OutputId, type State, type TimerState } from './types';
import { EMERGENCY, TEMPLATES } from './templates';

export type Clocks = Record<string, HLC>;

export interface Doc {
  state: State;
  clocks: Clocks;
}

const out = (id: OutputId): OutputConfig => ({
  id, enabled: true, mode: 'overlay', quality: 'lite', fps: 30,
  safeArea: id === 'obs' ? 0 : 5, theme: 'throne', blackout: false, reduceMotion: false,
});

export const TIMER_DEFAULT: TimerState = {
  running: false, startedAt: 0, elapsedMs: 0, durationMs: 30 * 60_000, graceMs: 2 * 60_000, untilMs: 0, label: 'Sermon', silent: false,
};

export function initialState(): State {
  return {
    v: 1,
    outputs: { obs: out('obs'), freeshow: out('freeshow'), stage: out('stage') },
    items: {},
    timer: { ...TIMER_DEFAULT },
    settings: {
      churchName: 'RCCG Throne of Grace',
      location: 'Hessle, United Kingdom',
      ccliLicence: '',
      motto: '',
      website: 'rccgthroneofgracehessleuk.org',
      liveManual: false,
    },
    link: { follow: true, ndiShow: false, ndiSource: 'FreeShow NDI', ...CAM_DEFAULTS },
  };
}

export const newDoc = (): Doc => ({ state: initialState(), clocks: {} });

const key = (path: string[]) => path.join('/');
const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

function getAt(root: any, path: string[]): any {
  let o = root;
  for (const p of path) {
    if (o == null || typeof o !== 'object') return undefined;
    o = o[p];
  }
  return o;
}

/** Sets a value; returns false if the parent doesn't exist (for example a field of a deleted item). */
function setAt(root: any, path: string[], value: unknown, create = false): boolean {
  let o = root;
  for (let i = 0; i < path.length - 1; i++) {
    if (o[path[i]] == null || typeof o[path[i]] !== 'object') {
      if (!create) return false;
      o[path[i]] = {};
    }
    o = o[path[i]];
  }
  const last = path[path.length - 1];
  o[last] = value;
  return true;
}

const ALLOWED_ROOTS = new Set(['outputs', 'items', 'timer', 'settings', 'link']);

/** Applies one op in place. Returns true if it changed anything. The result doesn't depend on the order ops arrive in:
 *  - an equal or newer write to the same field or a parent wins;
 *  - deleting an item is final (ids are random and never reused), whatever the clocks of other writes;
 *  - a field write that arrives before its item exists is kept, and the item fills in around it. */
export function applyOp(doc: Doc, op: Op): boolean {
  const { path, hlc } = op;
  if (!Array.isArray(path) || path.length === 0 || !ALLOWED_ROOTS.has(path[0]) || path.some((p) => typeof p !== 'string' || p === '' || p.includes('/') || p.startsWith('!') || p === '__proto__' || p === 'constructor' || p === 'prototype')) return false;
  const k = key(path);
  const itemKey = path[0] === 'items' && path.length >= 2 ? 'items/' + path[1] : '';
  if (itemKey && doc.clocks['!' + itemKey]) return false; // deleted for good
  if (itemKey && path.length === 2 && op.value === null) {
    for (const ck of Object.keys(doc.clocks)) if (ck === itemKey || ck.startsWith(itemKey + '/')) delete doc.clocks[ck];
    delete doc.state.items[path[1]];
    doc.clocks['!' + itemKey] = hlc;
    return true;
  }
  if (op.value === null || op.value === undefined) return false;
  for (let i = 1; i <= path.length; i++) {
    const c = doc.clocks[key(path.slice(0, i))];
    if (c && compare(c, hlc) >= 0) return false;
  }
  // Newer writes to children survive a whole-object write.
  const keep: [string[], unknown, HLC][] = [];
  for (const [ck, ch] of Object.entries(doc.clocks)) {
    if (ck.startsWith(k + '/')) {
      if (compare(ch, hlc) > 0) keep.push([ck.split('/'), clone(getAt(doc.state, ck.split('/'))), ch]);
      delete doc.clocks[ck];
    }
  }
  if (!setAt(doc.state, path, clone(op.value), !!itemKey)) return false;
  doc.clocks[k] = hlc;
  for (const [p, v, h] of keep) {
    if (setAt(doc.state, p, v, true)) doc.clocks[key(p)] = h;
  }
  return true;
}

/** A complete item (not just early fields waiting for the item itself to arrive). */
export const isItem = (it: unknown): it is Item =>
  !!it && typeof it === 'object' && typeof (it as Item).id === 'string' && typeof (it as Item).template === 'string' && !!(it as Item).targets;

export function applyOps(doc: Doc, ops: Op[]): Op[] {
  return ops.filter((op) => applyOp(doc, op));
}

// ---------------------------------------------------------------- commands (run by the room, turned into ops)

type Tick = () => HLC;

/** Show an item. Items in the same slot on the same output make room: the oldest goes off. */
export function takeOps(s: State, itemId: string, tick: Tick, now: number): Op[] {
  const it = s.items[itemId];
  if (!isItem(it)) return [];
  const ops: Op[] = [];
  const off = new Set<string>();
  for (const o of OUTPUTS) {
    if (!it.targets[o]) continue;
    const rivals = Object.values(s.items)
      // An emergency notice is never pushed off by an ordinary graphic (only by another emergency, Hide or Clear).
      .filter((x) => isItem(x) && x.id !== itemId && x.state === 'on' && x.slot === it.slot && x.targets[o] && !off.has(x.id) && (EMERGENCY.has(it.template) || !EMERGENCY.has(x.template)))
      .sort((a, b) => a.takenAt - b.takenAt);
    const extra = rivals.length - (SLOT_MAX[it.slot] - 1);
    for (const r of rivals.slice(0, Math.max(0, extra))) off.add(r.id);
  }
  for (const id of off) ops.push({ path: ['items', id, 'state'], value: 'off', hlc: tick() });
  ops.push(...keepOrderOps(s, it, off, tick));
  ops.push({ path: ['items', itemId, 'takenAt'], value: now, hlc: tick() });
  ops.push({ path: ['items', itemId, 'state'], value: 'on', hlc: tick() });
  return ops;
}

/** On a screen whose front/back order was set by hand, a newly shown graphic keeps that order: it goes in just in
 *  front of the last arranged graphic whose usual layer is at or behind its own (so a background still goes to the
 *  back and a sting to the front), and the screen is renumbered. Screens in their usual order are left alone, and so
 *  is a graphic that already has its own place there. */
function keepOrderOps(s: State, it: Item, off: Set<string>, tick: Tick): Op[] {
  if (EMERGENCY.has(it.template)) return [];
  const next = new Map<string, Partial<Record<OutputId, number>>>();
  const layerOf = (x: Item) => next.get(x.id) ?? { ...(x.layer ?? {}) };
  for (const o of OUTPUTS) {
    if (!it.targets[o] || it.layer?.[o] !== undefined) continue;
    const stack = Object.values(s.items)
      .filter((x) => isItem(x) && x.id !== it.id && x.state === 'on' && x.targets[o] && !off.has(x.id) && !EMERGENCY.has(x.template))
      .sort((a, b) => layerZ(a, o) - layerZ(b, o) || a.takenAt - b.takenAt);
    if (!stack.some((x) => x.layer?.[o] !== undefined)) continue;
    const own = SLOT_Z[it.slot];
    let at = 0;
    stack.forEach((x, i) => { if (SLOT_Z[x.slot] <= own) at = i + 1; });
    stack.splice(at, 0, it);
    stack.forEach((x, i) => {
      const l = layerOf(x);
      if (l[o] === (i + 1) * 10) return;
      l[o] = (i + 1) * 10;
      next.set(x.id, l);
    });
  }
  return [...next].map(([id, l]) => ({ path: ['items', id, 'layer'], value: l, hlc: tick() }));
}

/** Hide an item. With an output, take it off that screen only: if it is also showing on another switched-on
 *  screen it stays there (that screen is untargeted), otherwise it goes off, the same as Clear does per screen. */
export function hideOps(s: State, itemId: string, tick: Tick, output?: OutputId): Op[] {
  const it = s.items[itemId];
  if (!it) return [];
  if (output && isItem(it) && it.state === 'on') {
    if (!it.targets[output]) return [];
    const others = OUTPUTS.filter((o) => o !== output && it.targets[o] && s.outputs[o].enabled);
    if (others.length) return [{ path: ['items', itemId, 'targets', output], value: false, hlc: tick() }];
  }
  return [{ path: ['items', itemId, 'state'], value: 'off', hlc: tick() }];
}

/** Clear one output (or all). An item also showing elsewhere is only switched off for this output. */
export function clearOps(s: State, output: OutputId | 'all', tick: Tick): Op[] {
  const ops: Op[] = [];
  for (const it of Object.values(s.items)) {
    if (!isItem(it) || it.state !== 'on') continue;
    if (output === 'all') {
      ops.push({ path: ['items', it.id, 'state'], value: 'off', hlc: tick() });
      continue;
    }
    if (!it.targets[output]) continue;
    const others = OUTPUTS.filter((o) => o !== output && it.targets[o] && s.outputs[o].enabled);
    if (others.length) ops.push({ path: ['items', it.id, 'targets', output], value: false, hlc: tick() });
    else ops.push({ path: ['items', it.id, 'state'], value: 'off', hlc: tick() });
  }
  return ops;
}

/** Next / previous inside an item: lyric line, scripture page, point reveal. */
export function stepOps(s: State, itemId: string, dir: 1 | -1, tick: Tick): Op[] {
  const it = s.items[itemId];
  const t = it && TEMPLATES[it.template];
  if (!isItem(it) || !t?.step) return [];
  const { field, max } = t.step(it.data);
  const cur = Number(it.data[field] ?? 0) || 0;
  const next = Math.min(Math.max(0, cur + dir), Math.max(0, max));
  return next === cur ? [] : [{ path: ['items', itemId, 'data', field], value: next, hlc: tick() }];
}

export type TimerAction = 'start' | 'pause' | 'reset' | 'add' | 'set';

/** Timer commands run on the room's clock so every screen counts from the same moment. */
export function timerOps(s: State, action: TimerAction, value: number, tick: Tick, now: number): Op[] {
  const t = s.timer;
  const elapsed = t.running ? t.elapsedMs + (now - t.startedAt) : t.elapsedMs;
  const set = (field: keyof TimerState, v: unknown): Op => ({ path: ['timer', field], value: v, hlc: tick() });
  switch (action) {
    case 'start': return t.running ? [] : [set('startedAt', now), set('running', true)];
    case 'pause': return t.running ? [set('elapsedMs', elapsed), set('running', false)] : [];
    case 'reset': return [set('elapsedMs', 0), set('startedAt', now), set('running', false)];
    case 'add': return [set('durationMs', Math.max(0, t.durationMs + value))];
    case 'set': return [set('durationMs', Math.max(0, value)), set('elapsedMs', 0), set('startedAt', now), set('running', false)];
  }
}

export function makeItem(template: string, id: string, by: string, order: number, data?: Record<string, unknown>): Item {
  const t = TEMPLATES[template];
  if (!t) throw new Error('Unknown template ' + template);
  return {
    id, template, data: { ...t.defaults, ...(data ?? {}) }, targets: { ...t.defaultTargets }, state: 'cued', slot: t.slot,
    takenAt: 0, order, updatedBy: by,
  };
}

/** Where an item sits front to back on one screen: the order set by hand, else its slot's usual place.
 *  An emergency notice always stays in front of everything. */
export function layerZ(it: Item, output: OutputId): number {
  if (EMERGENCY.has(it.template)) return 2000;
  return it.layer?.[output] ?? SLOT_Z[it.slot];
}

/** Items visible on one output in drawing order: back first, front last. */
export function stackOn(s: State, output: OutputId): Item[] {
  return visibleOn(s, output).sort((a, b) => layerZ(a, output) - layerZ(b, output) || a.takenAt - b.takenAt);
}

/** Items visible on one output, bottom layer first. */
export function visibleOn(s: State, output: OutputId): Item[] {
  const o = s.outputs[output];
  if (!o?.enabled || o.blackout) return [];
  return Object.values(s.items).filter((it) => isItem(it) && it.state === 'on' && it.targets[output]).sort((a, b) => a.takenAt - b.takenAt);
}
