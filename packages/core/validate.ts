// Checks every change a control page sends before the room accepts it. Shared by the cloud room and the Hub.
import { isItem } from './state';
import { cleanData, TEMPLATES } from './templates';
import { OUTPUTS, POS_LIMITS, type Item, type OutputId, type Pos } from './types';
import { partsOf } from './parts';

const isOut = (v: unknown): v is OutputId => OUTPUTS.includes(v as OutputId);
const ID = /^[A-Za-z0-9_-]{6,40}$/;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);

const OUTPUT_FIELDS: Record<string, (v: unknown) => unknown> = {
  enabled: (v) => (typeof v === 'boolean' ? v : undefined),
  blackout: (v) => (typeof v === 'boolean' ? v : undefined),
  reduceMotion: (v) => (typeof v === 'boolean' ? v : undefined),
  mode: (v) => (v === 'overlay' || v === 'fullframe' ? v : undefined),
  quality: (v) => (v === 'auto' || v === 'lite' || v === 'full' ? v : undefined),
  fps: (v) => (v === 30 || v === 60 ? v : undefined),
  safeArea: (v) => (typeof v === 'number' && v >= 0 && v <= 10 ? v : undefined),
  theme: (v) => (v === 'throne' || v === 'royal' || v === 'light' || v === 'sober' ? v : undefined),
};
const TIMER_FIELDS: Record<string, (v: unknown) => unknown> = {
  label: (v) => str(v, 40),
  silent: (v) => (typeof v === 'boolean' ? v : undefined),
  graceMs: (v) => (typeof v === 'number' && v >= 0 && v <= 15 * 60_000 ? Math.round(v) : undefined),
  durationMs: (v) => (typeof v === 'number' && v >= 0 && v <= 6 * 3600_000 ? Math.round(v) : undefined),
};
const SETTINGS_FIELDS: Record<string, (v: unknown) => unknown> = {
  churchName: (v) => str(v, 80),
  location: (v) => str(v, 80),
  ccliLicence: (v) => (typeof v === 'string' && /^[0-9 ]{0,12}$/.test(v) ? v.trim() : undefined),
  motto: (v) => str(v, 120),
  website: (v) => str(v, 120),
  liveManual: (v) => (typeof v === 'boolean' ? v : undefined),
};

const LINK_FIELDS: Record<string, (v: unknown) => unknown> = {
  follow: (v) => (typeof v === 'boolean' ? v : undefined),
  ndiShow: (v) => (typeof v === 'boolean' ? v : undefined),
  ndiSource: (v) => (typeof v === 'string' && v.trim().length > 0 ? v.trim().slice(0, 80) : undefined),
  camAuto: (v) => (typeof v === 'boolean' ? v : undefined),
  camFit: (v) => (v === 'fill' || v === 'fit' ? v : undefined),
  obsTransition: (v) => (typeof v === 'string' ? v.trim().slice(0, 80) : undefined),
  obsTransitionAt: (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined),
  // OBS source names; empty = that camera is not used
  ...Object.fromEntries(['cam1', 'cam2', 'cam3', 'cam4', 'camSlides', 'camGuest'].map((k) => [k, (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 80) : undefined)])),
};

function cleanTargets(v: unknown): Record<OutputId, boolean> | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  return { obs: !!o.obs, freeshow: !!o.freeshow, stage: !!o.stage };
}

/** A hand-set position for each screen. Numbers only, kept inside the stage; a screen left out keeps the template's place. */
/** Layer numbers per screen: whole numbers 0–999. */
export function cleanLayer(v: unknown): Partial<Record<OutputId, number>> | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Partial<Record<OutputId, number>> = {};
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (!isOut(k)) continue;
    if (typeof n !== 'number' || !Number.isFinite(n)) return undefined;
    out[k] = Math.round(Math.min(999, Math.max(0, n)));
  }
  return out;
}

export function cleanPos(v: unknown): Partial<Record<OutputId, Pos>> | undefined {
  if (v === null) return {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Partial<Record<OutputId, Pos>> = {};
  for (const o of OUTPUTS) {
    const p = (v as Record<string, unknown>)[o];
    if (p === undefined || p === null) continue;
    if (typeof p !== 'object') return undefined;
    const { x, y, s } = p as Record<string, unknown>;
    if (typeof x !== 'number' || typeof y !== 'number' || typeof s !== 'number' || ![x, y, s].every(Number.isFinite)) return undefined;
    const lim = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
    out[o] = { x: Math.round(lim(x, -POS_LIMITS.x, POS_LIMITS.x)), y: Math.round(lim(y, -POS_LIMITS.y, POS_LIMITS.y)), s: Math.round(lim(s, POS_LIMITS.sMin, POS_LIMITS.sMax) * 100) / 100 };
  }
  return out;
}

/** Hand-set positions of a graphic's parts, per screen. Only the template's own part keys are kept. */
export function cleanParts(template: string, v: unknown): Partial<Record<OutputId, Record<string, Pos>>> | undefined {
  if (v === null) return {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const keys = new Set(partsOf(template).map((p) => p.key));
  const out: Partial<Record<OutputId, Record<string, Pos>>> = {};
  for (const o of OUTPUTS) {
    const per = (v as Record<string, unknown>)[o];
    if (per === undefined || per === null) continue;
    if (typeof per !== 'object' || Array.isArray(per)) return undefined;
    const row: Record<string, Pos> = {};
    for (const [k, p] of Object.entries(per as Record<string, unknown>)) {
      if (!keys.has(k)) return undefined;
      const c = cleanPos({ obs: p });
      if (!c || !c.obs) return undefined;
      row[k] = c.obs;
    }
    if (Object.keys(row).length) out[o] = row;
  }
  return out;
}

export function cleanItem(v: unknown, by: string): Item | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const t = typeof o.template === 'string' ? TEMPLATES[o.template] : undefined;
  if (!t || typeof o.id !== 'string' || !ID.test(o.id)) return undefined;
  return {
    id: o.id, template: t.key, data: cleanData(t.key, (o.data as Record<string, unknown>) || {}),
    targets: cleanTargets(o.targets) || { ...t.defaultTargets }, state: 'cued', slot: t.slot, takenAt: 0,
    order: typeof o.order === 'number' ? o.order : 0, updatedBy: by,
  };
}

/** Returns the cleaned value for a path, or undefined to refuse the change.
 *  Showing and hiding go through take/hide/clear, never a direct write of "state". */
export function checkWrite(path: unknown, value: unknown, items: Record<string, Item>, by: string): { path: string[]; value: unknown } | undefined {
  if (!Array.isArray(path) || !path.every((p) => typeof p === 'string')) return undefined;
  const [root, a, b, c] = path as string[];
  if (root === 'items' && a && ID.test(a)) {
    if (path.length === 2) {
      // The FreeShow link's own item is never deleted (the link fills it); hide it instead.
      if (value === null) return a === 'freeshow-scripture' ? undefined : { path, value: null };
      if (items[a]) return undefined; // an item is created once; then fields change
      const it = cleanItem(value, by);
      return it && it.id === a ? { path, value: it } : undefined;
    }
    const it = items[a];
    if (!isItem(it)) return undefined;
    if (b === 'data' && path.length === 2 + 1) return { path, value: cleanData(it.template, (value as Record<string, unknown>) || {}) };
    if (b === 'data' && path.length === 4 && c) {
      const cleaned = cleanData(it.template, { [c]: value });
      return c in cleaned && TEMPLATES[it.template].fields.some((f) => f.key === c) ? { path, value: cleaned[c] } : undefined;
    }
    if (b === 'targets' && path.length === 4 && isOut(c) && typeof value === 'boolean') return { path, value };
    if (b === 'order' && path.length === 3 && typeof value === 'number') return { path, value };
    if (b === 'pos' && path.length === 3) { const p = cleanPos(value); return p ? { path, value: p } : undefined; }
    if (b === 'layer' && path.length === 3) { const l = cleanLayer(value); return l ? { path, value: l } : undefined; }
    if (b === 'parts' && path.length === 3) { const p = cleanParts(it.template, value); return p ? { path, value: p } : undefined; }
    if (b === 'state' && path.length === 3 && value === 'cued') return { path, value };
    return undefined;
  }
  if (root === 'outputs' && isOut(a) && b && path.length === 3 && OUTPUT_FIELDS[b]) {
    const v = OUTPUT_FIELDS[b](value);
    return v === undefined ? undefined : { path, value: v };
  }
  if (root === 'timer' && a && path.length === 2 && TIMER_FIELDS[a]) {
    const v = TIMER_FIELDS[a](value);
    return v === undefined ? undefined : { path, value: v };
  }
  if (root === 'link' && a && path.length === 2 && LINK_FIELDS[a]) {
    const v = LINK_FIELDS[a](value);
    return v === undefined ? undefined : { path, value: v };
  }
  if (root === 'settings' && a && path.length === 2 && SETTINGS_FIELDS[a]) {
    const v = SETTINGS_FIELDS[a](value);
    return v === undefined ? undefined : { path, value: v };
  }
  return undefined;
}
