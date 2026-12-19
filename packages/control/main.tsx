// Control page: /control. Signed in with Cloudflare Access (cloud) or the Hub PIN (Phase 3).
import { render as mount } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './control.css';
import { Sync, type Status } from '../core/client';
import type { LinkStatus, LogEntry, Presence } from '../core/protocol';
import { FREESHOW_ITEM } from '../core/room';
import { isItem, makeItem, stackOn, type Doc } from '../core/state';
import { CATEGORIES, TEMPLATE_LIST, TEMPLATES, type Field } from '../core/templates';
import { fmt, timerView } from '../core/timer';
import { CAM_DEFAULTS, OUTPUT_LABEL, OUTPUTS, POS_LIMITS, type Item, type OutputId, type Pos } from '../core/types';
import { FRAME_SOURCES, obsPlacements } from '../core/frames';
import { partsOf } from '../core/parts';
import { visibleOn } from '../core/state';
import { Boot, Dock, Guide, Icon, Palette, palBuffer, prefersCalm, useLocal, Wallpaper, Win, type Cmd, type DockItem, type WinId, type WinState } from './os';

type Links = Record<OutputId, string>;
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
const label = (it: Item) => {
  const d = it.data as Record<string, unknown>;
  const detail = String(d.name || d.title || d.reference || d.heading || d.label || d.song || '').trim();
  return detail || TEMPLATES[it.template]?.name || it.template;
};
/** A graphic as it was shown, kept on this device so it can be used again (Rundown window › Shown before). */
interface Shot { k: string; template: string; data: Record<string, unknown>; targets: Record<OutputId, boolean>; pos?: Item['pos']; parts?: Item['parts']; name: string; at: number }
const SHOT_MAX = 80;
/** Same graphic = same template and words; the line or page it was on doesn't count. */
const shotKey = (template: string, data: Record<string, unknown>) => {
  const { line: _l, page: _p, ...rest } = data;
  return template + '|' + JSON.stringify(rest);
};
const ago = (ms: number, now: number) => {
  const m = Math.round((now - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  const d = new Date(ms);
  const day = d.toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' });
  return day + ', ' + d.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });
};
const initials = (e: string) => e.split(/[@.\s]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

function FieldInput({ f, value, onInput, prefix = '' }: { f: Field; value: unknown; onInput: (v: unknown) => void; prefix?: string }) {
  // Pane B prefixes its ids, so the two editors never share a field id.
  const id = prefix + 'f-' + f.key;
  const v = value ?? '';
  let input;
  if (f.type === 'textarea') input = <textarea id={id} rows={f.rows ?? 4} maxLength={f.max} placeholder={f.placeholder} value={String(v)} onInput={(e) => onInput(e.currentTarget.value)} />;
  else if (f.type === 'select') input = <select id={id} value={String(v)} onChange={(e) => onInput(e.currentTarget.value)}>{f.options.map(([k, l]) => <option value={k}>{l}</option>)}</select>;
  else if (f.type === 'number') input = <input id={id} type="number" inputMode="numeric" min={f.min} max={f.max} value={String(v)} onInput={(e) => onInput(Number(e.currentTarget.value))} />;
  else if (f.type === 'toggle') input = <input id={id} type="checkbox" checked={!!v} onChange={(e) => onInput(e.currentTarget.checked)} />;
  else if (f.type === 'datetime') input = <input id={id} type="datetime-local" value={String(v)} onInput={(e) => onInput(e.currentTarget.value)} />;
  else input = <input id={id} type="text" maxLength={f.max} placeholder={f.placeholder} value={String(v)} onInput={(e) => onInput(e.currentTarget.value)} />;
  return (
    <label class="field" for={id}>
      <span>{f.label}</span>
      {input}
      {f.help && <small>{f.help}</small>}
    </label>
  );
}

function Targets({ it, sync, small }: { it: Item; sync: Sync; small?: boolean }) {
  return (
    <div class="chips" role="group" aria-label="Show on">
      {OUTPUTS.map((o) => (
        <button type="button" class={'chip' + (small ? ' small' : '')} aria-pressed={it.targets[o]}
          title={(it.targets[o] ? 'Shown on ' : 'Not shown on ') + OUTPUT_LABEL[o]}
          onClick={() => sync.send({ t: 'patch', ops: [{ path: ['items', it.id, 'targets', o], value: !it.targets[o], hlc: '' }] })}>
          {OUTPUT_LABEL[o]}
        </button>
      ))}
    </div>
  );
}

const POS0: Pos = { x: 0, y: 0, s: 1 };
const samePos = (a?: Pos, b?: Pos) => (a?.x ?? 0) === (b?.x ?? 0) && (a?.y ?? 0) === (b?.y ?? 0) && (a?.s ?? 1) === (b?.s ?? 1);
const clampPos = (p: Pos): Pos => ({
  x: Math.round(Math.min(POS_LIMITS.x, Math.max(-POS_LIMITS.x, p.x))),
  y: Math.round(Math.min(POS_LIMITS.y, Math.max(-POS_LIMITS.y, p.y))),
  s: Math.round(Math.min(POS_LIMITS.sMax, Math.max(POS_LIMITS.sMin, p.s)) * 100) / 100,
});

/** Move and resize: drag the graphic on a live picture of the screen. Saved per screen; "Same on every screen" moves all three.
 *  "What to move" picks the whole graphic or one of its parts (name, title, time…), which then moves on its own. */
function PositionPanel({ it: base, doc, sync, links }: { it: Item; doc: Doc; sync: Sync; links: Links | null }) {
  const firstOn = OUTPUTS.find((o) => base.targets[o]) || 'obs';
  // Which graphic to move: the one open in the editor, or any other graphic on the screen picked below.
  const [pickId, setPickId] = useState(base.id);
  const picked = doc.state.items[pickId];
  const it = isItem(picked) ? picked : base;
  const partList = partsOf(it.template);
  const [part, setPart] = useState<string>(''); // '' = the whole graphic
  const posOf = (o: OutputId, k = part): Pos | undefined => (k ? it.parts?.[o]?.[k] : it.pos?.[o]);
  const [screen, setScreen] = useState<OutputId>(firstOn);
  // Unticked by default (owner's request, 6 Dec 2026): a move changes only the screen picked; tick it to move every screen together.
  const [all, setAll] = useState(false);
  const [live, setLive] = useState<Pos | null>(null); // while dragging, before the server echoes back
  const pad = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const drag = useRef<{ x0: number; y0: number; from: Pos; k: number; last: number } | null>(null);
  const cur: Pos = live ?? { ...POS0, ...(posOf(screen) ?? {}) };
  const partMoved = (k: string) => OUTPUTS.some((o) => !samePos(it.parts?.[o]?.[k], POS0));
  const moved = part ? partMoved(part) : OUTPUTS.some((o) => !samePos(it.pos?.[o], POS0));
  const anyMoved = OUTPUTS.some((o) => !samePos(it.pos?.[o], POS0)) || partList.some((p) => partMoved(p.key));
  // Open or closed stays as the operator left it (on this device), so it can be tucked away after moving.
  const [open, setOpen] = useLocal<boolean>('tog-bos-move-open', true);
  useEffect(() => setPart(''), [it.id]); // parts differ between graphics

  // Front to back on the screen picked (front first, as people read a layer list).
  const stack = stackOn(doc.state, screen);
  const front = stack.slice().reverse();
  const choices = [base, ...front.filter((x) => x.id !== base.id)];
  const restack = (order: Item[] | null) => { // back first; null = back to the usual order
    const ops = (order ?? stack).map((x, i) => {
      const next = { ...(x.layer ?? {}) };
      for (const o of all ? OUTPUTS : [screen]) { if (order) next[o] = (i + 1) * 10; else delete next[o]; }
      return { path: ['items', x.id, 'layer'], value: next, hlc: '' };
    });
    if (ops.length) sync.send({ t: 'patch', ops });
  };
  const shift = (id: string, dir: 1 | -1 | 'front' | 'back') => {
    const order = stack.slice();
    const i = order.findIndex((x) => x.id === id);
    if (i < 0) return;
    const [x] = order.splice(i, 1);
    const j = dir === 'front' ? order.length : dir === 'back' ? 0 : Math.min(order.length, Math.max(0, i + dir));
    order.splice(j, 0, x);
    restack(order);
  };
  const ordered = stack.some((x) => x.layer?.[screen] !== undefined);

  // Outline the chosen part on the screen picture (same-origin page, so a style rule is added to it).
  useEffect(() => {
    const mark = () => {
      try {
        const doc = frame.current?.contentDocument;
        if (!doc?.head) return;
        let st = doc.getElementById('tog-part-focus') as HTMLStyleElement | null;
        if (!st) { st = doc.createElement('style'); st.id = 'tog-part-focus'; doc.head.appendChild(st); }
        const sel = `[data-item="${it.id}"]` + (part ? ` [data-part="${part}"]` : ' > .fx > *');
        st.textContent = `${sel}{outline:4px dashed #f3c04d;outline-offset:6px}`;
      } catch { /* picture not loaded yet */ }
    };
    mark();
    const f = frame.current;
    f?.addEventListener('load', mark);
    return () => f?.removeEventListener('load', mark);
  }, [part, screen, it.id, links]);

  const save = (p: Pos | null) => {
    const keep = (q: Pos | null) => q && !samePos(q, POS0) ? clampPos(q) : null;
    if (!part) {
      const next: Partial<Record<OutputId, Pos>> = { ...(it.pos ?? {}) };
      for (const o of all ? OUTPUTS : [screen]) { const q = keep(p); if (q) next[o] = q; else delete next[o]; }
      sync.send({ t: 'patch', ops: [{ path: ['items', it.id, 'pos'], value: next, hlc: '' }] });
      return;
    }
    const next: Partial<Record<OutputId, Record<string, Pos>>> = {};
    for (const o of OUTPUTS) if (it.parts?.[o]) next[o] = { ...it.parts[o] };
    for (const o of all ? OUTPUTS : [screen]) {
      const row = { ...(next[o] ?? {}) };
      const q = keep(p);
      if (q) row[part] = q; else delete row[part];
      if (Object.keys(row).length) next[o] = row; else delete next[o];
    }
    sync.send({ t: 'patch', ops: [{ path: ['items', it.id, 'parts'], value: next, hlc: '' }] });
  };
  const resetEverything = () => sync.send({ t: 'patch', ops: [
    { path: ['items', it.id, 'pos'], value: {}, hlc: '' }, { path: ['items', it.id, 'parts'], value: {}, hlc: '' }] });
  const down = (e: PointerEvent) => {
    if (!pad.current) return;
    pad.current.setPointerCapture(e.pointerId);
    drag.current = { x0: e.clientX, y0: e.clientY, from: cur, k: 1920 / pad.current.clientWidth, last: 0 };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    // A part inside a resized graphic moves in the graphic's own pixels.
    const k = d.k / (part ? (it.pos?.[screen]?.s ?? 1) : 1);
    const p = clampPos({ x: d.from.x + (e.clientX - d.x0) * k, y: d.from.y + (e.clientY - d.y0) * k, s: d.from.s });
    setLive(p);
    if (e.timeStamp - d.last > 60) { d.last = e.timeStamp; save(p); } // the screens follow while you drag
  };
  const up = () => { if (drag.current && live) save(live); drag.current = null; setLive(null); };
  const nudge = (dx: number, dy: number) => save(clampPos({ ...cur, x: cur.x + dx, y: cur.y + dy }));
  const key = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 50 : 10;
    const m: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!m[e.key]) return;
    e.preventDefault(); e.stopPropagation(); // arrows here move the graphic, not Prev/Next
    nudge(...m[e.key]);
  };
  const partLabel = part ? partList.find((p) => p.key === part)?.label ?? part : '';

  return (
    <section class={'pos' + (open ? ' open' : '')} aria-label="Move and resize on screen">
      <button type="button" class="poshead" aria-expanded={open} aria-controls={'pos-' + it.id} onClick={() => setOpen(!open)}>
        <span>Move and resize on screen{anyMoved ? <em> · moved</em> : ''}</span>
        <span class="postog">{open ? 'Hide' : 'Show'}<i aria-hidden="true">{open ? '▴' : '▾'}</i></span>
      </button>
      {open && <div id={'pos-' + it.id}>
      <div class="row pos-pick">
        <span class="routel">Graphic</span>
        <select value={it.id} onChange={(e) => setPickId(e.currentTarget.value)} aria-label="Which graphic to move and resize">
          {choices.map((x) => <option value={x.id}>{label(x)}{x.id === base.id ? ' (in the editor)' : ''}{x.state === 'on' && x.targets[screen] ? '' : ' · not on ' + OUTPUT_LABEL[screen]}</option>)}
        </select>
        {it.id !== base.id && <button type="button" class="btn sm ghost" onClick={() => setPickId(base.id)}>Back to the editor's graphic</button>}
      </div>
      {partList.length > 0 && <div class="row pos-parts" role="radiogroup" aria-label="What to move">
        <span class="routel">What to move</span>
        <button type="button" role="radio" aria-checked={!part} class={'chip' + (!part ? ' on' : '')} onClick={() => setPart('')}>Whole graphic{OUTPUTS.some((o) => !samePos(it.pos?.[o], POS0)) ? ' •' : ''}</button>
        {partList.map((p) => <button type="button" role="radio" aria-checked={part === p.key} class={'chip' + (part === p.key ? ' on' : '')} onClick={() => setPart(p.key)}>{p.label}{partMoved(p.key) ? ' •' : ''}</button>)}
      </div>}
      <div class="row pos-screens" role="group" aria-label="Which screen to position on">
        {OUTPUTS.map((o) => <button class={'btn sm' + (o === screen ? ' show' : '')} aria-pressed={o === screen} onClick={() => setScreen(o)}>{OUTPUT_LABEL[o]}</button>)}
        <label class="row" style="gap:8px;margin-left:auto"><input type="checkbox" checked={all} onChange={(e) => setAll(e.currentTarget.checked)} style="width:22px;height:22px" />Same on every screen</label>
      </div>
      <div class="pospad" ref={pad} tabIndex={0} role="application" aria-label={`Drag to move it on ${OUTPUT_LABEL[screen]}. Arrow keys move 10 pixels, Shift and an arrow 50.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
        {links ? <iframe ref={frame} src={`/o/${screen}?k=${links[screen]}&quiet=1`} title={OUTPUT_LABEL[screen] + ' picture'} tabIndex={-1} /> : <p class="empty">The screen picture appears once the links have loaded.</p>}
        <span class="poshint">{it.state === 'on' ? (part ? `Drag anywhere to move the ${partLabel.toLowerCase()} on its own` : 'Drag anywhere to move it') : 'Press SHOW to see it here, then drag to move it'}</span>
      </div>
      <div class="row pos-tools">
        <button class="btn sm" onClick={() => nudge(-10, 0)} aria-label="Move left">←</button>
        <button class="btn sm" onClick={() => nudge(0, -10)} aria-label="Move up">↑</button>
        <button class="btn sm" onClick={() => nudge(0, 10)} aria-label="Move down">↓</button>
        <button class="btn sm" onClick={() => nudge(10, 0)} aria-label="Move right">→</button>
        <label class="possize">Size {Math.round(cur.s * 100)}%
          <input type="range" min={POS_LIMITS.sMin * 100} max={POS_LIMITS.sMax * 100} step={5} value={Math.round(cur.s * 100)}
            onInput={(e) => save(clampPos({ ...cur, s: Number(e.currentTarget.value) / 100 }))} aria-label="Size" /></label>
        <small class="muted">x {cur.x} · y {cur.y}</small>
        <button class="btn sm ghost" disabled={!moved} onClick={() => save(null)}>Reset{part ? ' ' + partLabel.toLowerCase() : ''}{all ? '' : ' on ' + OUTPUT_LABEL[screen]}</button>
        {partList.length > 0 && <button class="btn sm ghost" disabled={!anyMoved} onClick={resetEverything}>Reset everything</button>}
      </div>
      {front.length > 1 && <div class="layers">
        <div class="row" style="justify-content:space-between">
          <span class="routel">In front / behind on {all ? 'every screen' : OUTPUT_LABEL[screen]}</span>
          <button type="button" class="btn sm ghost" disabled={!ordered} onClick={() => restack(null)}>Usual order</button>
        </div>
        <ol aria-label={`Graphics on ${OUTPUT_LABEL[screen]}, front first`}>
          {front.map((x, i) => (
            <li key={x.id} class={x.id === it.id ? 'on' : ''}>
              <button type="button" class="ly-name" onClick={() => setPickId(x.id)} aria-pressed={x.id === it.id} title="Move and resize this one">
                <small>{i === 0 ? 'Front' : i === front.length - 1 ? 'Back' : String(i + 1)}</small>{label(x)}</button>
              <button type="button" class="btn sm" disabled={i === 0} onClick={() => shift(x.id, 'front')} title="Bring to front" aria-label={`Bring ${label(x)} to the front`}>⤒</button>
              <button type="button" class="btn sm" disabled={i === 0} onClick={() => shift(x.id, 1)} title="Bring forward" aria-label={`Bring ${label(x)} forward`}>↑</button>
              <button type="button" class="btn sm" disabled={i === front.length - 1} onClick={() => shift(x.id, -1)} title="Send backward" aria-label={`Send ${label(x)} backward`}>↓</button>
              <button type="button" class="btn sm" disabled={i === front.length - 1} onClick={() => shift(x.id, 'back')} title="Send to back" aria-label={`Send ${label(x)} to the back`}>⤓</button>
            </li>
          ))}
        </ol>
      </div>}
      </div>}
    </section>
  );
}


/** Preview (not on air): the graphic as it will look, with the editor's unsaved words, on a private copy of a screen.
 *  The picture is /o/preview, which has no key or connection and draws only what this page posts to it. */
function PreviewPanel({ it, draft, doc, compact }: { it: Item; draft: Record<string, unknown>; doc: Doc; compact?: boolean }) {
  const firstOn = OUTPUTS.find((o) => it.targets[o]) || 'obs';
  const [screen, setScreen] = useState<OutputId>(firstOn);
  const [withLive, setWithLive] = useLocal<boolean>('tog-bos-prev-live', false);
  const [open, setOpen] = useLocal<boolean>('tog-bos-prev-open', true);
  const frame = useRef<HTMLIFrameElement>(null);
  const send = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    const st = doc.state;
    const items: Record<string, Item> = {};
    if (withLive) for (const x of visibleOn(st, screen)) if (x.id !== it.id) items[x.id] = x;
    items[it.id] = { ...it, data: draft, state: 'on', targets: { obs: true, freeshow: true, stage: true }, takenAt: Date.now() + 1 };
    const cfg = st.outputs[screen];
    const state = { ...st, items, outputs: { ...st.outputs, [screen]: { ...cfg, enabled: true, blackout: false } } };
    w.postMessage({ t: 'tog-preview', state }, location.origin);
  };
  // Send on every change, and again whenever the preview page says it is ready (first load or reload).
  useEffect(send, [draft, screen, withLive, doc, it]);
  useEffect(() => {
    const on = (e: MessageEvent) => { if (e.origin === location.origin && e.source === frame.current?.contentWindow && (e.data as { t?: string })?.t === 'tog-preview-ready') send(); };
    addEventListener('message', on);
    return () => removeEventListener('message', on);
  });
  return (
    <section class={'pos prev' + (open ? ' open' : '')} aria-label="Preview, not on air">
      <button type="button" class="poshead" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>Preview <em>· not on air{it.state === 'on' ? ' (this graphic is on screen now)' : ''}</em></span>
        <span class="postog">{open ? 'Hide' : 'Show'}<i aria-hidden="true">{open ? '▴' : '▾'}</i></span>
      </button>
      {open && <div>
        {!compact && <div class="row pos-screens" role="group" aria-label="Which screen to preview">
          {OUTPUTS.map((o) => <button class={'btn sm' + (o === screen ? ' show' : '')} aria-pressed={o === screen} onClick={() => setScreen(o)}>{OUTPUT_LABEL[o]}</button>)}
          <label class="row" style="gap:8px;margin-left:auto"><input type="checkbox" checked={withLive} onChange={(e) => setWithLive(e.currentTarget.checked)} style="width:22px;height:22px" />With what is on screen now</label>
        </div>}
        <div class={'pospad prevpad' + (screen === 'stage' ? ' opaque' : '')}>
          <iframe ref={frame} src={'/o/preview?out=' + screen} title={'Preview on ' + OUTPUT_LABEL[screen]} tabIndex={-1} />
        </div>
        <p class="note" style="margin:6px 0 0">Shows your unsaved changes. Nothing goes on air until you press <b>SHOW</b>.</p>
      </div>}
    </section>
  );
}

/** Camera frames: where each camera goes in OBS (stage pixels, after any move/resize on the OBS screen). */
function FramePositions({ it, draft, doc }: { it: Item; draft: Record<string, unknown>; doc: Doc }) {
  const rows = obsPlacements(it.template.slice(6), draft, it.pos?.obs);
  const link = { ...CAM_DEFAULTS, ...(doc.state.link ?? {}) } as Record<string, unknown>;
  const srcName = (k: string) => String(link[k === 'slides' ? 'camSlides' : k === 'guest' ? 'camGuest' : k] || '');
  const txt = (r: (typeof rows)[number]) => `X ${r.x}  Y ${r.y}  W ${r.w}  H ${r.h}`;
  const all = rows.map((r) => `Window ${r.n} (${srcName(r.source) || r.source}): ${txt(r)}`).join('\n');
  if (!rows.length) return null;
  return (
    <section class="obspos" aria-label="OBS position">
      <div class="row" style="justify-content:space-between;gap:8px">
        <b>OBS position</b>
        <button class="btn sm" onClick={() => navigator.clipboard?.writeText(all)}>Copy all</button>
      </div>
      <p class="note" style="margin:6px 0 8px">
        {link.camAuto ? 'The FreeShow link moves these cameras in OBS by itself when this frame is shown.' : 'Place each camera in OBS with these numbers (right-click the source › Transform › Edit Transform: Position, and Bounding Box size). Or switch on automatic placement in Settings.'}
      </p>
      <table>
        <tbody>
          {rows.map((r) => (
            <tr>
              <td><b>{r.n}</b> {FRAME_SOURCES.find(([k]) => k === r.source)?.[1]}<small>{srcName(r.source) ? ' · ' + srcName(r.source) : ''}</small></td>
              <td class="mono">{txt(r)}</td>
              <td><button class="btn sm ghost" onClick={() => navigator.clipboard?.writeText(txt(r))}>Copy</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Settings › Camera frames: which OBS sources are the cameras, and whether the link moves them. */
function CameraSettings({ doc, sync }: { doc: Doc; sync: Sync }) {
  const link = { ...CAM_DEFAULTS, ...(doc.state.link ?? {}) } as Record<string, any>;
  const set = (k: string, v: unknown) => sync.send({ t: 'patch', ops: [{ path: ['link', k], value: v, hlc: '' }] });
  const names: [string, string][] = [['cam1', 'Camera 1'], ['cam2', 'Camera 2'], ['cam3', 'Camera 3'], ['cam4', 'Camera 4'], ['camSlides', 'Slides / FreeShow'], ['camGuest', 'Guest / video call']];
  return (
    <>
      <h3>Camera frames in OBS</h3>
      <p class="note">Camera frames have see-through windows. Type the name of each camera source exactly as it appears in OBS. With automatic placement on, the FreeShow link moves and sizes those sources under the windows in the scene that is on air, and hides the cameras a frame doesn't use. Put the overlay's Browser Source above the cameras.</p>
      <div class="chips" style="margin:8px 0 12px">
        <button class="chip" aria-pressed={!!link.camAuto} onClick={() => set('camAuto', !link.camAuto)}>Automatic placement: {link.camAuto ? 'On' : 'Off'}</button>
        <button class="chip" aria-pressed={link.camFit === 'fill'} onClick={() => set('camFit', 'fill')}>Fill the window (crop edges)</button>
        <button class="chip" aria-pressed={link.camFit === 'fit'} onClick={() => set('camFit', 'fit')}>Fit the whole picture</button>
      </div>
      <div class="grid2">
        {names.map(([k, l]) => (
          <label class="field"><span>{l}: OBS source name</span><input value={String(link[k] ?? '')} maxLength={80} placeholder="not used" onChange={(e) => set(k, e.currentTarget.value)} /></label>
        ))}
      </div>
    </>
  );
}

function TimerPanel({ doc, sync, now }: { doc: Doc; sync: Sync; now: number }) {
  const t = doc.state.timer;
  const tv = timerView(t, now);
  const [mins, setMins] = useState(String(Math.round(t.durationMs / 60_000)));
  const shown = tv.phase === 'over' ? fmt(-tv.remainingMs, true) : fmt(Math.max(0, tv.remainingMs));
  const send = (action: 'start' | 'pause' | 'reset' | 'add' | 'set', value = 0) => sync.send({ t: 'timer', action, value });
  return (
    <section class="widget timer" aria-label="Speaker timer">
      <div class={'big ph-' + tv.phase} aria-live="off">{shown}</div>
      <div class="row">
        {t.running ? <button class="btn" onClick={() => send('pause')}>Pause</button> : <button class="btn show" onClick={() => send('start')}>Start</button>}
        <button class="btn" onClick={() => send('add', 60_000)}>+1 min</button>
        <button class="btn" onClick={() => send('add', -60_000)}>−1 min</button>
        <button class="btn ghost" onClick={() => send('reset')}>Reset</button>
      </div>
      <div class="row" style="margin-top:10px">
        <label class="field" style="flex:1;margin:0"><span>Minutes</span>
          <input type="number" inputMode="numeric" min="1" max="360" value={mins} onInput={(e) => setMins(e.currentTarget.value)} /></label>
        <button class="btn" style="align-self:flex-end" onClick={() => send('set', Math.max(1, Number(mins) || 30) * 60_000)}>Set</button>
      </div>
      <div class="row" style="margin-top:10px">
        <label class="field" style="flex:1;margin:0"><span>Grace after zero (minutes)</span>
          <input type="number" inputMode="numeric" min="0" max="15" value={String(Math.round(t.graceMs / 60_000))}
            onChange={(e) => sync.send({ t: 'patch', ops: [{ path: ['timer', 'graceMs'], value: Math.max(0, Number(e.currentTarget.value) || 0) * 60_000, hlc: '' }] })} /></label>
        <button class="chip" aria-pressed={t.silent} style="align-self:flex-end"
          onClick={() => sync.send({ t: 'patch', ops: [{ path: ['timer', 'silent'], value: !t.silent, hlc: '' }] })}>Silent (no flashing)</button>
      </div>
    </section>
  );
}


type LinkState = (LinkStatus & { connected: boolean; at: number }) | null;
const FS_TEXT: Record<string, string> = { ok: 'reading', unreachable: 'not answering', unauthorised: 'wrong API password', 'not-understood': 'answer not understood' };
const OBS_TEXT: Record<string, string> = { ok: 'connected', off: 'not used', unreachable: 'not answering', unauthorised: 'wrong password', 'source-missing': 'source not found' };

/** FreeShow link: Scripture from FreeShow into our lower third, and FreeShow's NDI picture in OBS on/off. */
function FreeShowPanel({ doc, sync, st, select }: { doc: Doc; sync: Sync; st: LinkState; select: () => void }) {
  const link = doc.state.link ?? { follow: true, ndiShow: false, ndiSource: 'FreeShow NDI' };
  const it = doc.state.items[FREESHOW_ITEM];
  const set = (k: string, v: unknown) => sync.send({ t: 'patch', ops: [{ path: ['link', k], value: v, hlc: '' }] });
  const up = !!st?.connected;
  const d = (isItem(it) ? it.data : {}) as Record<string, unknown>;
  return (
    <section class="widget fs" aria-label="FreeShow link">
      <p class="fsstat" role="status">
        <span class={'dot ' + (up ? 'ok' : 'bad')} />Link {up ? 'connected' : 'not connected'}
        {up && st && <> · FreeShow {FS_TEXT[st.freeshow] || st.freeshow} · OBS {OBS_TEXT[st.obs] || st.obs}</>}
      </p>
      {up && st?.detail && st.freeshow !== 'ok' && <p class="note">{st.detail}. Nothing from FreeShow goes on air until this is fixed.</p>}
      {isItem(it) && d.reference ? (
        <p style="margin:8px 0"><b>{String(d.reference)}</b>{d.translation ? ' · ' + String(d.translation) : ''} <span class={'state ' + it.state}>{it.state === 'on' ? 'On screen' : 'Not showing'}</span></p>
      ) : <p class="empty" style="padding:6px 0">No Scripture from FreeShow yet.</p>}
      <div class="row">
        <button class="chip" aria-pressed={link.follow} onClick={() => set('follow', !link.follow)} title="When on, the lower third shows whenever FreeShow shows Scripture, and goes off when FreeShow moves on">Follow FreeShow</button>
        {isItem(it) && (it.state === 'on'
          ? <button class="btn hide" onClick={() => sync.send({ t: 'hide', itemId: FREESHOW_ITEM })}>Hide</button>
          : <button class="btn show" style="min-width:0" disabled={!d.reference} onClick={() => sync.send({ t: 'take', itemId: FREESHOW_ITEM })}>Show</button>)}
      </div>
      {isItem(it) && (
        <div class="row" style="margin-top:8px">
          <button class="btn" onClick={() => sync.send({ t: 'step', itemId: FREESHOW_ITEM, dir: -1 })}>◀ Prev</button>
          <button class="btn" onClick={() => sync.send({ t: 'step', itemId: FREESHOW_ITEM, dir: 1 })}>Next ▶</button>
          <button class="btn ghost sm" onClick={select}>Edit / screens</button>
        </div>
      )}
      <div class="row" style="margin-top:12px">
        <button class="chip" aria-pressed={link.ndiShow} disabled={!up || st?.obs === 'off'} onClick={() => set('ndiShow', !link.ndiShow)}
          title="Switches FreeShow's own NDI picture in OBS on or off">FreeShow NDI picture in OBS: {link.ndiShow ? 'Shown' : 'Hidden'}</button>
      </div>
      <label class="field" style="margin:10px 0 0"><span>OBS source name for FreeShow NDI</span>
        <input value={link.ndiSource} maxLength={80} onChange={(e) => set('ndiSource', e.currentTarget.value)} /></label>
    </section>
  );
}

/** The stingers in the OBS kit, shown (greyed out) until the link reports OBS's own list. */
const KIT_TRANSITIONS = ['TOG Stinger', 'TOG Stinger – Gold Iris', 'TOG Stinger – Brand Bars', 'TOG Stinger – Light Sweep'];
const trLabel = (n: string) => (n === 'TOG Stinger' ? 'TOG Stinger – Brand Wipe' : n);

/** OBS scene transition, under the OBS preview: which stinger (or Fade / Cut) OBS plays when it changes scene.
 *  The FreeShow link program (1.2.0+) reads OBS's list and sets the one picked here. */
function ObsTransitionSelect({ doc, sync, st }: { doc: Doc; sync: Sync; st: LinkState }) {
  const ready = !!st?.connected && st.obs !== 'off' && st.obs !== 'unreachable' && st.obs !== 'unauthorised';
  const list = ready && st?.transitions?.length ? st.transitions : null;
  const cur = list ? st?.transition ?? '' : '';
  const asked = doc.state.link?.obsTransition || '';
  const why = list ? `What OBS plays when it changes scene${list.some((n) => KIT_TRANSITIONS.slice(1).includes(n)) ? '' : '. Gold Iris, Brand Bars and Light Sweep come with the latest OBS kit scene collection'}.`
    : !st?.connected ? 'Needs the FreeShow link program running, connected to OBS.'
    : st.obs !== 'ok' && st.obs !== 'source-missing' ? 'The FreeShow link is not connected to OBS.'
    : 'Update the FreeShow link program to version 1.2.0 or later to pick the transition here.';
  const pick = (name: string) => name && sync.send({ t: 'patch', ops: [
    { path: ['link', 'obsTransition'], value: name, hlc: '' },
    { path: ['link', 'obsTransitionAt'], value: Date.now(), hlc: '' },
  ] });
  return (
    <label class="obstr" title={why}>
      <span>Transition</span>
      <select disabled={!list} value={cur} onChange={(e) => pick(e.currentTarget.value)} aria-label="OBS scene transition">
        {!list && <option value="">{asked ? trLabel(asked) : 'Not connected'}</option>}
        {list && !list.includes(cur) && <option value="">Choose…</option>}
        {(list ?? []).map((n) => <option value={n}>{trLabel(n)}</option>)}
      </select>
    </label>
  );
}

function LinkToken() {
  const [exists, setExists] = useState<boolean | null>(null);
  const [fresh, setFresh] = useState('');
  useEffect(() => { fetch('/api/admin/link-token').then((r) => (r.ok ? r.json() : null)).then((j: any) => j && setExists(j.exists)).catch(() => {}); }, []);
  const make = async () => {
    if (exists && !confirm('Make a new token? The FreeShow link program stops until it is given the new one.')) return;
    const r = await fetch('/api/admin/link-token', { method: 'POST' });
    if (r.ok) { setFresh(((await r.json()) as { token: string }).token); setExists(true); }
  };
  const revoke = async () => {
    if (!confirm('Disconnect the FreeShow link program? Its token stops working straight away.')) return;
    const r = await fetch('/api/admin/link-token', { method: 'DELETE' });
    if (r.ok) { setExists(false); setFresh(''); }
  };
  return (
    <>
      <h3>FreeShow link</h3>
      <p class="note">The FreeShow link program runs on the FreeShow computer. It needs this token once (see the FreeShow link guide).
        The token is shown only when it is made. Keep it private; if it leaks, make a new one.</p>
      {fresh && (
        <div class="linkrow" style="grid-template-columns:90px 1fr auto">
          <b>Token</b><input readOnly value={fresh} onFocus={(e) => e.currentTarget.select()} aria-label="New link token" />
          <button class="btn sm" onClick={() => navigator.clipboard?.writeText(fresh)}>Copy</button>
        </div>
      )}
      <div class="row">
        <button class="btn" onClick={make}>{exists ? 'New token' : 'Make a token'}</button>
        {exists && <button class="btn ghost" onClick={revoke}>Disconnect the link</button>}
        <small>{exists === null ? '' : exists ? 'A token exists.' : 'No token yet.'}</small>
      </div>
    </>
  );
}

function Settings({ doc, sync, links, setLinks, log, close }: { doc: Doc; sync: Sync; links: Links | null; setLinks: (l: Links) => void; log: LogEntry[]; close: () => void }) {
  const s = doc.state.settings;
  const set = (k: string, v: unknown) => sync.send({ t: 'patch', ops: [{ path: ['settings', k], value: v, hlc: '' }] });
  const setOut = (o: OutputId, k: string, v: unknown) => sync.send({ t: 'patch', ops: [{ path: ['outputs', o, k], value: v, hlc: '' }] });
  const url = (o: OutputId) => (links ? `${location.origin}/o/${o}?k=${links[o]}` : '');
  const rotate = async (o: OutputId) => {
    if (!confirm(`Make a new ${OUTPUT_LABEL[o]} link? The old link stops working straight away, so ${OUTPUT_LABEL[o]} must be given the new one.`)) return;
    const r = await fetch('/api/admin/links/rotate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ output: o }) });
    if (r.ok) setLinks(((await r.json()) as { links: Links }).links);
  };
  return (
    <div class="dlg">
      <div class="row"><h2 style="flex:1">Settings</h2><button class="btn" onClick={close}>Done</button></div>

      <h3>Screen links (paste once into OBS or FreeShow)</h3>
      <p class="note">Each link only shows graphics; it can't change anything. Keep them private. If one leaks, make a new one.</p>
      {OUTPUTS.map((o) => (
        <div class="linkrow">
          <b>{OUTPUT_LABEL[o]}</b>
          <input readOnly value={url(o)} aria-label={OUTPUT_LABEL[o] + ' link'} onFocus={(e) => e.currentTarget.select()} />
          <button class="btn sm" onClick={() => navigator.clipboard?.writeText(url(o))}>Copy</button>
          <button class="btn sm ghost" onClick={() => rotate(o)}>New link</button>
        </div>
      ))}

      <h3>Church details</h3>
      <div class="grid2">
        <label class="field"><span>Church name</span><input value={s.churchName} maxLength={80} onChange={(e) => set('churchName', e.currentTarget.value)} /></label>
        <label class="field"><span>Location shown on screen</span><input value={s.location} maxLength={80} onChange={(e) => set('location', e.currentTarget.value)} /><small>Town and country only, never a street address.</small></label>
        <label class="field"><span>CCLI licence number</span><input value={s.ccliLicence} inputMode="numeric" maxLength={12} placeholder="e.g. 1234567" onChange={(e) => set('ccliLicence', e.currentTarget.value.replace(/[^0-9 ]/g, ''))} /><small>Shown on the Copyright Information bar with each song.</small></label>
        <label class="field"><span>Website</span><input value={s.website} maxLength={120} onChange={(e) => set('website', e.currentTarget.value)} /></label>
      </div>

      <h3>Screens</h3>
      <div class="grid2">
        {OUTPUTS.map((o) => {
          const c = doc.state.outputs[o];
          return (
            <div class="timer">
              <b>{OUTPUT_LABEL[o]}</b>
              <div class="chips" style="margin:8px 0"><button class="chip small" aria-pressed={c.enabled} onClick={() => setOut(o, 'enabled', !c.enabled)}>Switched on</button>
                <button class="chip small" aria-pressed={c.reduceMotion} onClick={() => setOut(o, 'reduceMotion', !c.reduceMotion)}>Reduce motion</button></div>
              {o !== 'stage' && <label class="field"><span>Background</span><select value={c.mode} onChange={(e) => setOut(o, 'mode', e.currentTarget.value)}><option value="overlay">See-through (over video or slides)</option><option value="fullframe">Solid branded background</option></select></label>}
              <label class="field"><span>Colours</span><select value={c.theme} onChange={(e) => setOut(o, 'theme', e.currentTarget.value)}><option value="throne">Throne of Grace</option><option value="royal">Royal</option><option value="light">Pure Light</option><option value="sober">Sober</option></select></label>
              <label class="field"><span>Safe margin (%)</span><select value={String(c.safeArea)} onChange={(e) => setOut(o, 'safeArea', Number(e.currentTarget.value))}>{[0, 2, 3, 5, 8].map((n) => <option value={n}>{n}%</option>)}</select></label>
            </div>
          );
        })}
      </div>

      <LinkToken />

      <CameraSettings doc={doc} sync={sync} />

      <h3>Activity</h3>
      <ul class="log">{log.length ? log.slice(0, 60).map((e) => <li><time>{new Date(e.at).toLocaleTimeString('en-GB', { timeZone: 'Europe/London' })}</time>{e.who} {e.what}</li>) : <li>Nothing yet.</li>}</ul>
    </div>
  );
}


const WIN_DEFAULT: WinState = { closed: [], folded: [], max: null };
const WINS: { id: WinId; title: string; icon: string }[] = [
  { id: 'screens', title: 'Screens', icon: 'screens' },
  { id: 'rundown', title: 'Rundown', icon: 'rundown' },
  { id: 'templates', title: 'Templates', icon: 'templates' },
  { id: 'editor', title: 'Editor', icon: 'editor' },
  { id: 'freeshow', title: 'FreeShow Scripture', icon: 'bible' },
  { id: 'timer', title: 'Speaker timer', icon: 'timer' },
];
const ukTime = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** A live preview that leans towards the pointer (3D), with a moving border while that screen has a graphic on it. */
function Monitor({ o, doc, links, count, live, calm, clear, remove, select, selected, sync, st }: { o: OutputId; doc: Doc; links: Links | null; count: number; live: boolean; calm: boolean; clear: () => void; remove: (id: string) => void; select: (id: string) => void; selected: (string | null)[]; sync: Sync; st: LinkState }) {
  const ref = useRef<HTMLDivElement>(null);
  const tilt = (e: PointerEvent) => {
    if (calm || e.pointerType !== 'mouse' || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    ref.current.style.setProperty('--rx', ((0.5 - (e.clientY - r.top) / r.height) * 8).toFixed(2) + 'deg');
    ref.current.style.setProperty('--ry', (((e.clientX - r.left) / r.width - 0.5) * 10).toFixed(2) + 'deg');
  };
  const reset = () => { ref.current?.style.setProperty('--rx', '0deg'); ref.current?.style.setProperty('--ry', '0deg'); };
  const on = doc.state.outputs[o].enabled;
  // Everything taken to this screen, bottom layer first (also while the screen is switched off or blacked out).
  const showing = Object.values(doc.state.items).filter((it) => isItem(it) && it.state === 'on' && it.targets[o]).sort((a, b) => a.takenAt - b.takenAt);
  return (
    <div class={'mon' + (on ? '' : ' off') + (live ? ' live' : '')}>
      <div class="mon-3d" ref={ref} onPointerMove={tilt} onPointerLeave={reset}>
        <div class="beam" aria-hidden="true" />
        <div class="frame">{links && <iframe src={`/o/${o}?k=${links[o]}&quiet=1`} title={OUTPUT_LABEL[o] + ' preview'} loading="lazy" tabIndex={-1} />}</div>
        {live && <span class="livetag">ON AIR</span>}
      </div>
      <div class="bar"><b>{OUTPUT_LABEL[o]}</b><small><i class={'dot ' + (count ? 'ok' : 'bad')} />{count ? `${count} connected` : 'not connected'}{on ? '' : ' · switched off'}</small>
        <button class="btn sm hide" onClick={clear} disabled={!showing.length}>Clear {OUTPUT_LABEL[o]}</button></div>
      {o === 'obs' && <ObsTransitionSelect doc={doc} sync={sync} st={st} />}
      <ul class="onscreen" aria-label={`On ${OUTPUT_LABEL[o]} now`}>
        {showing.length ? showing.map((it) => (
          <li key={it.id} aria-current={selected.includes(it.id)}>
            <button type="button" class="os-pick" onClick={() => select(it.id)} title={`Edit “${label(it)}” in the Editor`}>
              <span class="os-name">{label(it)}</span><small>{(TEMPLATES[it.template]?.name ?? it.template) === label(it) ? '' : TEMPLATES[it.template]?.name ?? it.template}</small>
            </button>
            <button type="button" class="os-x" onClick={() => remove(it.id)} title={`Take “${label(it)}” off ${OUTPUT_LABEL[o]}`} aria-label={`Take ${label(it)} off ${OUTPUT_LABEL[o]}`}>✕</button></li>
        )) : <li class="os-none">Nothing on screen</li>}
      </ul>
    </div>
  );
}

/** One flick: send a graphic to OBS, to FreeShow, to both, to the Stage screen only, or to all three. Each option is "only here":
 *  it sets all three screens. Other mixes (e.g. OBS and Stage) use the OBS / FreeShow / Stage chips below it.
 *  If the graphic is already on screen, it is taken again so it replaces whatever sits in its place on the new screen. */
type Route = 'obs' | 'both' | 'freeshow' | 'stage' | 'all';
const ROUTES: Record<Route, Record<OutputId, boolean>> = {
  obs: { obs: true, freeshow: false, stage: false },
  both: { obs: true, freeshow: true, stage: false },
  freeshow: { obs: false, freeshow: true, stage: false },
  stage: { obs: false, freeshow: false, stage: true },
  all: { obs: true, freeshow: true, stage: true },
};
function RouteSwitch({ it, sync }: { it: Item; sync: Sync }) {
  const cur = (Object.keys(ROUTES) as Route[]).find((r) => OUTPUTS.every((o) => !!it.targets[o] === ROUTES[r][o])) ?? '';
  const set = (r: Route) => {
    sync.send({ t: 'patch', ops: OUTPUTS.map((o) => ({ path: ['items', it.id, 'targets', o], value: ROUTES[r][o], hlc: '' })) });
    if (it.state === 'on') sync.send({ t: 'take', itemId: it.id });
  };
  const opt = (r: Route, l: string, hint: string) => (
    <button type="button" role="radio" aria-checked={cur === r} class={'seg' + (cur === r ? ' on' : '')} onClick={() => set(r)} title={hint}>{l}</button>
  );
  return (
    <div class="route" role="radiogroup" aria-label="Send to">
      <span class="routel">Send to</span>
      {opt('obs', 'OBS', 'Live stream only')}
      {opt('both', 'Both', 'Live stream and the projector')}
      {opt('freeshow', 'FreeShow', 'Projector only')}
      {opt('stage', 'Stage', 'Stage screen (facing the pulpit) only')}
      {opt('all', 'All', 'All three screens: stream, projector and Stage')}
    </div>
  );
}

/** The editor for one graphic. In split mode there are two of these (A and B), each with its own draft. */
function EditorPane({ it, doc, sync, links, name, active, onFocus, onTake, onHide, onStep, savers, compact }: {
  it: Item | undefined; doc: Doc; sync: Sync; links: Links | null; name?: string; active?: boolean; onFocus?: () => void;
  onTake: (id: string) => void; onHide: (id: string) => void; onStep: (id: string, dir: 1 | -1) => void;
  savers: { current: Record<string, () => void> }; compact?: boolean;
}) {
  const tpl = it ? TEMPLATES[it.template] : undefined;
  const [draft, setDraft] = useState<Record<string, unknown> | null>(null);
  const [liveTyping, setLiveTyping] = useState(false);
  // The editor works on a draft; it goes on air with Save (or as you type, if switched on).
  useEffect(() => { setDraft(it ? { ...it.data } : null); }, [it?.id, it && JSON.stringify(it.data)]);
  const saveData = (d = draft) => it && d && sync.send({ t: 'patch', ops: [{ path: ['items', it.id, 'data'], value: d, hlc: '' }] });
  const dirty = !!(it && draft && JSON.stringify(draft) !== JSON.stringify(it.data));
  // Show (from anywhere) saves this pane's unsaved edits first. Registered per render, removed when the pane changes item.
  useEffect(() => {
    if (!it) return;
    const id = it.id;
    const fn = () => { if (dirty) saveData(); };
    savers.current[id] = fn;
    return () => { if (savers.current[id] === fn) delete savers.current[id]; };
  });
  const edit = (k: string, v: unknown) => {
    const d = { ...(draft ?? {}), [k]: v };
    setDraft(d);
    if (liveTyping) saveData(d);
  };
  return (
    <div class={'pane' + (name ? ' named' : '') + (active ? ' active' : '')} onPointerDown={onFocus} onFocusCapture={onFocus} aria-label={name ? 'Editor ' + name : 'Edit'}>
      {name && <div class="panetag"><b>{name}</b>{active ? <span>picks from Templates and the Rundown</span> : <span>click to make active</span>}</div>}
      {it && tpl && draft ? (
        <>
          <div class="editorhead">
            <h3>{tpl.name}</h3>
            <span class={'state ' + it.state}>{it.state === 'on' ? 'On screen' : 'Not showing'}</span>
          </div>
          <RouteSwitch it={it} sync={sync} />
          <Targets it={it} sync={sync} />
          <div class="actions">
            <button class="btn show" onClick={() => onTake(it.id)} title="Show on the switched-on screens (Space)">SHOW</button>
            <button class="btn hide" onClick={() => onHide(it.id)} title="Hide (Esc)">Hide</button>
            {tpl.step && <><button class="btn" onClick={() => onStep(it.id, -1)} title="Previous (←)">◀ Prev</button><button class="btn" onClick={() => onStep(it.id, 1)} title="Next (→)">Next ▶</button></>}
            <button class="btn" disabled={!dirty} onClick={() => saveData()}>{dirty ? 'Save changes' : 'Saved'}</button>
          </div>
          <PreviewPanel key={'prev-' + it.id} it={it} draft={draft} doc={doc} compact={compact} />
          {!compact && <PositionPanel key={it.id} it={it} doc={doc} sync={sync} links={links} />}
          <label class="row" style="margin-bottom:14px;gap:8px"><input type="checkbox" checked={liveTyping} onChange={(e) => setLiveTyping(e.currentTarget.checked)} style="width:22px;height:22px" />Update on air as I type</label>
          {tpl.fields.map((f) => <FieldInput f={f} value={draft[f.key]} onInput={(v) => edit(f.key, v)} prefix={name === 'B' ? 'b-' : ''} />)}
          {it.template === 'bar.copyright' && !doc.state.settings.ccliLicence && <p class="note">Add the church's CCLI licence number in Settings so it shows on this bar.</p>}
          {it.template.startsWith('timer.') && <p class="note">All speaker timers share the one Speaker timer window. Start, pause and add time there.</p>}
          {tpl.component === 'frame' && <FramePositions it={it} draft={draft} doc={doc} />}
        </>
      ) : (
        <div class="empty hero">
          <Icon n="editor" size={40} />
          <p>{name ? `Pick a template or a Rundown item for ${name}.` : 'Pick a template to add it, or open an item from the Rundown.'}</p>
        </div>
      )}
    </div>
  );
}

function App() {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [status, setStatus] = useState<Status>('connecting');
  const [presence, setPresence] = useState<Presence>({ displays: {}, controls: [] });
  const [log, setLog] = useState<LogEntry[]>([]);
  const [linkSt, setLinkSt] = useState<LinkState>(null);
  const [links, setLinks] = useState<Links | null>(null);
  const [me, setMe] = useState('');
  const [selA, setSelA] = useState<string | null>(null);
  const [selB, setSelB] = useState<string | null>(null);
  // Split editor: two panes (A and B) side by side; Templates and Rundown load into the active one.
  const [split, setSplit] = useLocal<boolean>('tog-bos-split', false);
  const [active, setActive] = useState<'A' | 'B'>('A');
  const paneB = split && active === 'B';
  const sel = paneB ? selB : selA;
  const setSel = (id: string | null) => (paneB ? setSelB : setSelA)(id);
  const savers = useRef<Record<string, () => void>>({});
  const [find, setFind] = useState('');
  const [toast, setToast] = useState('');
  const [now, setNow] = useState(Date.now());
  const [wins, setWins] = useLocal<WinState>('tog-bos-wins', WIN_DEFAULT);
  // Rundown window (owner's request, 6 Dec 2026: Templates now has its own window): Rundown or Shown before (kept on this device).
  const [ltab, setLtab] = useLocal<'rundown' | 'shown'>('tog-bos-ltab2', 'rundown');
  const [shown, setShown] = useLocal<Shot[]>('tog-bos-shown', []);
  const [findShown, setFindShown] = useState('');
  const [calm, setCalm] = useLocal<boolean>('tog-bos-calm', prefersCalm());
  const [pal, setPal] = useState(false);
  const dlg = useRef<HTMLDialogElement>(null);
  const gdlg = useRef<HTMLDialogElement>(null);
  const [sync] = useState(
    () => new Sync({
      role: 'control', onChange: (d) => setDoc({ ...d }), onStatus: setStatus, onPresence: setPresence,
      onLog: (e) => setLog((l) => [e, ...l].slice(0, 200)), onError: (m) => setToast(m), onLinkStatus: setLinkSt,
    }),
  );

  useEffect(() => {
    fetch('/api/admin/links').then((r) => (r.ok ? r.json() : null)).then((j: any) => { if (j) { setLinks(j.links); setMe(j.who); } }).catch(() => {});
    fetch('/api/admin/activity').then((r) => (r.ok ? r.json() : null)).then((j: any) => j && setLog(j.log)).catch(() => {});
    const id = setInterval(() => setNow(sync.now()), 250);
    return () => clearInterval(id);
  }, []);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); } }, [toast]);
  useEffect(() => { document.documentElement.classList.toggle('calm', calm); }, [calm]);

  const items = useMemo(() => (doc ? Object.values(doc.state.items).filter(isItem).sort((a, b) => a.order - b.order) : []), [doc]);
  const itemOf = (id: string | null) => (id && doc && isItem(doc.state.items[id]) ? doc.state.items[id] : undefined);
  const it = itemOf(sel);
  const itA = itemOf(selA), itB = itemOf(selB);
  const tpl = it ? TEMPLATES[it.template] : undefined;

  // Every graphic that goes on screen (from any control page or the FreeShow link) is remembered here, newest first.
  useEffect(() => {
    if (!doc) return;
    let list = shown, changed = false;
    for (const x of items) {
      if (x.state !== 'on' || x.id === FREESHOW_ITEM || !TEMPLATES[x.template]) continue;
      const k = shotKey(x.template, x.data as Record<string, unknown>);
      const prev = list.find((y) => y.k === k);
      if (prev && prev.at >= x.takenAt && JSON.stringify(prev.pos ?? {}) === JSON.stringify(x.pos ?? {}) && JSON.stringify(prev.parts ?? {}) === JSON.stringify(x.parts ?? {})) continue;
      const shot: Shot = { k, template: x.template, data: { ...(x.data as Record<string, unknown>) }, targets: { ...x.targets }, pos: x.pos, parts: x.parts, name: label(x), at: Math.max(x.takenAt || 0, prev?.at ?? 0) || Date.now() };
      list = [shot, ...list.filter((y) => y.k !== k)].slice(0, SHOT_MAX);
      changed = true;
    }
    if (changed) setShown(list);
  }, [doc]);

  /** Use a graphic again: open it if it is still in the Rundown, otherwise put a copy (words, screens and place) back in. */
  const reuse = (sh: Shot, show = false) => {
    if (!TEMPLATES[sh.template]) { setToast('That template is no longer available.'); return; }
    const same = items.find((x) => shotKey(x.template, x.data as Record<string, unknown>) === sh.k);
    if (same) {
      // Back to the words it last had on screen, ready to edit (only if it changed since).
      if (!show && JSON.stringify(same.data) !== JSON.stringify(sh.data)) sync.send({ t: 'patch', ops: [{ path: ['items', same.id, 'data'], value: sh.data, hlc: '' }] });
      setSel(same.id); openWin('editor');
      if (show) take(same.id);
      setToast(show ? 'Shown again from the Rundown.' : 'Opened in the Editor with its last words. Check the Preview, then press SHOW.');
      return;
    }
    const id = newId();
    const order = items.length ? items[items.length - 1].order + 1 : 1;
    const item = makeItem(sh.template, id, me, order, sh.data);
    item.targets = { ...item.targets, ...sh.targets };
    if (!sync.send({ t: 'patch', ops: [{ path: ['items', id], value: item, hlc: '' }] })) { setToast('Not connected. Wait for “Online” and try again.'); return; }
    const ops: { path: string[]; value: unknown; hlc: string }[] = [];
    if (sh.pos && Object.keys(sh.pos).length) ops.push({ path: ['items', id, 'pos'], value: sh.pos, hlc: '' });
    if (sh.parts && Object.keys(sh.parts).length) ops.push({ path: ['items', id, 'parts'], value: sh.parts, hlc: '' });
    if (ops.length) sync.send({ t: 'patch', ops });
    setSel(id); openWin('editor');
    if (show) sync.send({ t: 'take', itemId: id });
    setToast(show ? 'Added back to the Rundown and shown.' : 'Opened in the Editor with its last words. Check the Preview, then press SHOW.');
  };
  const forget = (k: string) => setShown(shown.filter((y) => y.k !== k));

  const add = (key: string) => {
    const id = newId();
    const order = items.length ? items[items.length - 1].order + 1 : 1;
    const item = makeItem(key, id, me, order);
    if (sync.send({ t: 'patch', ops: [{ path: ['items', id], value: item, hlc: '' }] })) { setSel(id); openWin('editor', false); setToast('Added to the Rundown.'); }
    else setToast('Not connected. Wait for “Online” and try again.');
  };
  const take = (id: string) => {
    savers.current[id]?.(); // unsaved edits in an editor pane go on air with it
    sync.send({ t: 'take', itemId: id });
  };
  const hide = (id: string) => sync.send({ t: 'hide', itemId: id });
  const stepItem = (id: string, dir: 1 | -1) => sync.send({ t: 'step', itemId: id, dir });
  const step = (dir: 1 | -1) => it && stepItem(it.id, dir);
  /** Rundown order: drag the ⠿ handle (mouse or touch) or press ↑/↓ on it. One patch sets the item's new `order`,
   *  half-way between its new neighbours, so nobody else's items change. */
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const moveTo = (id: string, to: number) => {
    const rest = items.filter((x) => x.id !== id);
    const from = items.findIndex((x) => x.id === id);
    if (from < 0 || to === from) return;
    const prev = rest[to - 1]?.order, next = rest[to]?.order;
    const order = prev === undefined ? (next ?? 1) - 1 : next === undefined ? prev + 1 : (prev + next) / 2;
    sync.send({ t: 'patch', ops: [{ path: ['items', id, 'order'], value: order, hlc: '' }] });
  };
  const dropIndex = (y: number) => {
    const lis = [...(listRef.current?.children ?? [])] as HTMLElement[];
    const i = lis.findIndex((li) => { const r = li.getBoundingClientRect(); return y < r.top + r.height / 2; });
    return i < 0 ? lis.length : i;
  };
  const gripDown = (e: PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id, over: items.findIndex((x) => x.id === id) });
  };
  const gripMove = (e: PointerEvent) => { if (drag) { const over = dropIndex(e.clientY); if (over !== drag.over) setDrag({ ...drag, over }); } };
  const gripUp = () => {
    if (!drag) return;
    const from = items.findIndex((x) => x.id === drag.id);
    // dropIndex counts the dragged item itself; after taking it out, slots below it shift up by one.
    const to = drag.over > from ? drag.over - 1 : drag.over;
    setDrag(null);
    moveTo(drag.id, to);
  };
  const gripKey = (e: KeyboardEvent, id: string) => {
    const from = items.findIndex((x) => x.id === id);
    if (e.key === 'ArrowUp' && from > 0) { e.preventDefault(); e.stopPropagation(); moveTo(id, from - 1); }
    else if (e.key === 'ArrowDown' && from < items.length - 1) { e.preventDefault(); e.stopPropagation(); moveTo(id, from + 1); }
  };
  const remove = (id: string) => {
    if (!confirm('Delete this item from the list?')) return;
    sync.send({ t: 'patch', ops: [{ path: ['items', id], value: null, hlc: '' }] });
    if (selA === id) setSelA(null);
    if (selB === id) setSelB(null);
  };
  // Split editor actions
  const both = [itA, itB].filter(Boolean) as Item[];
  const takeBoth = () => both.forEach((x) => take(x.id));
  const hideBoth = () => both.forEach((x) => hide(x.id));
  /** A goes where B was going and B where A was going (OBS / FreeShow / Stage switches swap). */
  const swapScreens = () => {
    if (!itA || !itB) return;
    const ops = OUTPUTS.flatMap((o) => [
      { path: ['items', itA.id, 'targets', o], value: itB.targets[o], hlc: '' },
      { path: ['items', itB.id, 'targets', o], value: itA.targets[o], hlc: '' },
    ]);
    sync.send({ t: 'patch', ops });
    for (const x of [itA, itB]) if (x.state === 'on') sync.send({ t: 'take', itemId: x.id });
  };
  /** One click: A on the live stream only, B on the projector only. */
  const aObsBFs = () => {
    if (!itA || !itB) return;
    sync.send({ t: 'patch', ops: [
      { path: ['items', itA.id, 'targets', 'obs'], value: true, hlc: '' }, { path: ['items', itA.id, 'targets', 'freeshow'], value: false, hlc: '' },
      { path: ['items', itB.id, 'targets', 'obs'], value: false, hlc: '' }, { path: ['items', itB.id, 'targets', 'freeshow'], value: true, hlc: '' },
    ] });
    for (const x of [itA, itB]) if (x.state === 'on') sync.send({ t: 'take', itemId: x.id });
  };
  const clear = (o: OutputId | 'all') => sync.send({ t: 'clear', output: o });
  const timer = (action: 'start' | 'pause' | 'reset' | 'add', value = 0) => sync.send({ t: 'timer', action, value });

  /** Bring a window back (from the dock or Search) and jump to it. */
  const openWin = (id: WinId, jump = true) => {
    setWins({ closed: wins.closed.filter((x) => x !== id), folded: wins.folded.filter((x) => x !== id), max: wins.max && wins.max !== id ? id : wins.max });
    if (jump) setTimeout(() => {
      const el = document.getElementById('win-' + id);
      if (!el) return;
      el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'nearest' });
      el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    }, 30);
  };
  const openSettings = () => dlg.current?.showModal();
  const openGuide = () => gdlg.current?.showModal();

  // Keys (laptop): Ctrl/⌘K = Search, Space = Show / Next, Esc = Hide, ←/→ = Prev/Next, 1–9 = pick an item.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palBuffer.opening = true; palBuffer.text = ''; setPal(true); return; }
      if (palBuffer.opening && e.key.length === 1 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); palBuffer.text += e.key; return; }
      const tag = (e.target as HTMLElement)?.tagName;
      if (pal || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || dlg.current?.open || gdlg.current?.open) return;
      if (e.key === ' ' && it) { e.preventDefault(); it.state === 'on' && tpl?.step ? step(1) : take(it.id); }
      else if (e.key === 'Escape' && it) hide(it.id);
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (/^[1-9]$/.test(e.key) && items[Number(e.key) - 1]) setSel(items[Number(e.key) - 1].id);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  if (!doc) return <><Wallpaper calm={calm} /><Boot /></>;

  const screens = Object.values(presence.displays).reduce((a, b) => a + (b ?? 0), 0);
  const anyOn = Object.values(doc.state.items).some((it) => isItem(it) && it.state === 'on');
  const liveOn = Object.fromEntries(OUTPUTS.map((o) => [o, visibleOn(doc.state, o).length > 0])) as Record<OutputId, boolean>;
  const q = find.trim().toLowerCase();
  // #228 is filled by the FreeShow link and run from its own panel, so it isn't offered here.
  const all = TEMPLATE_LIST.filter((t) => t.key !== 'scripture.freeshow');
  const gallery = all.filter((t) => !q || t.name.toLowerCase().includes(q) || t.nums.some((n) => String(n) === q));
  const cats = [...new Set(gallery.map((t) => t.category))].sort((a, b) => a - b);
  const tv = timerView(doc.state.timer, now);

  const cmds: Cmd[] = [
    ...(it ? [
      { id: 'show', label: `Show “${label(it)}”`, hint: 'Space', icon: 'play', run: () => take(it.id) },
      { id: 'hide', label: `Hide “${label(it)}”`, hint: 'Esc', icon: 'clear', run: () => hide(it.id) },
      ...(tpl?.step ? [{ id: 'next', label: 'Next line / page', hint: '→', icon: 'play', run: () => step(1) }, { id: 'prev', label: 'Previous line / page', hint: '←', icon: 'play', run: () => step(-1) }] : []),
    ] : []),
    { id: 'clearall', label: 'CLEAR ALL screens', hint: 'Emergency', icon: 'clear', keywords: 'clear all off', run: () => clear('all') },
    ...OUTPUTS.map((o) => ({ id: 'clear-' + o, label: `Clear ${OUTPUT_LABEL[o]}`, hint: 'Screen', icon: 'clear', run: () => clear(o) })),
    { id: 't-start', label: doc.state.timer.running ? 'Pause the speaker timer' : 'Start the speaker timer', hint: 'Timer', icon: 'timer', run: () => timer(doc.state.timer.running ? 'pause' : 'start') },
    { id: 't-plus', label: 'Timer +1 minute', hint: 'Timer', icon: 'timer', run: () => timer('add', 60_000) },
    { id: 't-minus', label: 'Timer −1 minute', hint: 'Timer', icon: 'timer', run: () => timer('add', -60_000) },
    { id: 't-reset', label: 'Reset the speaker timer', hint: 'Timer', icon: 'timer', run: () => timer('reset') },
    { id: 'layout', label: 'Reset window layout', hint: 'Put every moved or resized window back', icon: 'screens', keywords: 'windows move resize arrange', run: () => setWins({ ...wins, geo: {} }) },
    { id: 'guide', label: 'Open the guide', hint: 'Help', icon: 'guide', keywords: 'help how', run: openGuide },
    { id: 'settings', label: 'Settings', hint: 'Links, church details, screens', icon: 'settings', run: openSettings },
    { id: 'calm', label: calm ? 'Turn effects back on' : 'Calm mode (no moving background)', hint: 'Display', icon: 'sparkle', run: () => setCalm(!calm) },
    ...WINS.map((w) => ({ id: 'win-' + w.id, label: `Go to ${w.title}`, hint: 'Window', icon: w.icon, run: () => openWin(w.id) })),
    ...items.map((x, n) => ({ id: 'item-' + x.id, label: label(x), hint: (x.state === 'on' ? 'On screen · ' : '') + (n < 9 ? `Rundown ${n + 1}` : 'Rundown'), icon: 'rundown', run: () => { setSel(x.id); openWin('editor'); } })),
    { id: 'go-rundown', label: 'Go to the Rundown', hint: 'Rundown', icon: 'rundown', run: () => { setLtab('rundown'); openWin('rundown'); } },
    { id: 'go-shown', label: 'Graphics shown before', hint: 'Use one again', icon: 'rundown', keywords: 'previous history reuse again', run: () => { setLtab('shown'); openWin('rundown'); } },
    ...shown.slice(0, 30).map((sh) => ({ id: 'shot-' + sh.k, label: `Use again: ${sh.name}`, hint: 'Shown before · ' + (TEMPLATES[sh.template]?.name ?? ''), icon: 'rundown', run: () => reuse(sh) })),
    ...all.map((t) => ({ id: 'tpl-' + t.key, label: `Add ${t.name}`, hint: '#' + t.nums.join('/'), icon: 'plus', keywords: CATEGORIES[t.category], run: () => add(t.key) })),
  ];

  const dock: DockItem[] = [
    ...WINS.map((w) => ({
      id: w.id, label: w.title, icon: w.icon, active: !wins.closed.includes(w.id), onClick: () => openWin(w.id),
      dot: (w.id === 'screens' && liveOn.obs) || (w.id === 'timer' && doc.state.timer.running) || (w.id === 'freeshow' && !!linkSt?.connected),
    })),
    { id: 'guide', label: 'Guide', icon: 'guide', onClick: openGuide, sep: true },
    { id: 'settings', label: 'Settings', icon: 'settings', onClick: openSettings },
    { id: 'clearall', label: 'CLEAR ALL: take everything off every screen', icon: 'clear', danger: true, sep: true, onClick: () => clear('all') },
  ];
  const winProps = (id: WinId) => ({ id, title: WINS.find((w) => w.id === id)!.title, icon: WINS.find((w) => w.id === id)!.icon, state: wins, setState: setWins });

  return (
    <>
      <Wallpaper calm={calm} />
      <Boot />
      <header class="menubar">
        <span class="brand"><img src="/brand/logo.webp" alt="" width="64" height="32" /><b class="grad">Broadcast OS</b></span>
        <span class={'pill onair' + (liveOn.obs ? ' on' : '')} role="status" aria-label={liveOn.obs ? 'On air: something is showing on the stream' : 'Off air: nothing on the stream'}><i />{liveOn.obs ? 'ON AIR' : 'OFF AIR'}</span>
        <span class={'pill conn ' + status} role="status"><i />{status === 'online' ? 'Online' : status === 'connecting' ? 'Connecting…' : 'Offline – retrying'}<span class="hide-s"> · {screens} screen{screens === 1 ? '' : 's'} connected</span></span>
        <span class="pill clock hide-s" aria-label="UK time">{ukTime(now)} UK</span>
        <span class="mright">
          <span class="who" aria-label="Who is signed in">{presence.controls.map((c) => <span class="av" title={c}>{initials(c)}</span>)}</span>
          <button class="mbtn" onClick={() => setPal(true)} aria-label="Search (Ctrl K)"><Icon n="search" size={18} /><span class="hide-s">Search</span><kbd class="hide-s">⌘K</kbd></button>
          <button class="mbtn" aria-pressed={calm} onClick={() => setCalm(!calm)} aria-label={calm ? 'Calm mode is on: turn effects back on' : 'Calm mode: turn off the moving background'} title="Calm mode"><Icon n="sparkle" size={18} /></button>
          {Object.keys(wins.geo ?? {}).length > 0 && <button class="mbtn" onClick={() => setWins({ ...wins, geo: {} })} title="Put every window back in its place" aria-label="Reset window layout"><Icon n="screens" size={18} /><span class="hide-s">Reset layout</span></button>}
          <button class="mbtn" onClick={openGuide} aria-label="Guide"><Icon n="guide" size={18} /><span class="hide-s">Guide</span></button>
          <button class="mbtn" onClick={openSettings} aria-label="Settings"><Icon n="settings" size={18} /><span class="hide-s">Settings</span></button>
        </span>
      </header>

      <main class={'desk' + (wins.max ? ' has-max' : '')} aria-label="Broadcast OS desktop">
        <Win {...winProps('screens')} live={liveOn.obs || liveOn.freeshow || liveOn.stage} badge={liveOn.obs ? 'ON AIR' : undefined}
          actions={<button type="button" class="btn sm hide" disabled={!anyOn} onClick={() => { if (confirm('Clear all screens? Everything comes off OBS, FreeShow and Stage.')) clear('all'); }}>Clear all</button>}>
          <div class="mons">
            {OUTPUTS.map((o) => <Monitor o={o} doc={doc} links={links} count={presence.displays[o] ?? 0} live={liveOn[o]} calm={calm} clear={() => clear(o)} remove={(id) => sync.send({ t: 'hide', itemId: id, output: o })}
              select={(id) => { setSel(id); openWin('editor'); }} selected={split ? [selA, selB] : [selA]} sync={sync} st={linkSt} />)}
          </div>
        </Win>

        <Win {...winProps('rundown')} badge={items.length ? String(items.length) : undefined}>
          <div class="ltabs" role="tablist" aria-label="Rundown and graphics shown before">
            <button role="tab" aria-selected={ltab === 'rundown'} class={'ltab' + (ltab === 'rundown' ? ' on' : '')} onClick={() => setLtab('rundown')}>Rundown{items.length ? <span class="lc">{items.length}</span> : null}</button>
            <button role="tab" aria-selected={ltab === 'shown'} class={'ltab' + (ltab === 'shown' ? ' on' : '')} onClick={() => setLtab('shown')}>Shown before{shown.length ? <span class="lc">{shown.length}</span> : null}</button>
          </div>
          {ltab === 'rundown' && <>
            {items.length === 0 && <p class="empty">No items yet. Add one from <button class="linkbtn" onClick={() => openWin('templates')}>Templates</button>, or use one again from <button class="linkbtn" onClick={() => setLtab('shown')}>Shown before</button>.</p>}
            <ol class={'items rd' + (drag ? ' dragging' : '')} ref={listRef}>
              {items.map((x, i) => (
                <li key={x.id} class={'spot' + (x.state === 'on' ? ' on' : '') + (drag?.id === x.id ? ' lifted' : '') + (drag && drag.id !== x.id && drag.over === i ? ' drop-before' : '') + (drag && drag.id !== x.id && i === items.length - 1 && drag.over === items.length ? ' drop-after' : '')} aria-current={x.id === sel}>
                  <div class="row1">
                  <button type="button" class="grip" aria-label={`Move ${label(x)}: drag, or press the up and down arrows`} title="Drag to reorder (or ↑ / ↓)"
                    onPointerDown={(e) => gripDown(e, x.id)} onPointerMove={gripMove} onPointerUp={gripUp} onPointerCancel={() => setDrag(null)} onKeyDown={(e) => gripKey(e, x.id)}>
                    <svg width="14" height="20" viewBox="0 0 14 20" aria-hidden="true" fill="currentColor"><circle cx="4" cy="4" r="1.6"/><circle cx="10" cy="4" r="1.6"/><circle cx="4" cy="10" r="1.6"/><circle cx="10" cy="10" r="1.6"/><circle cx="4" cy="16" r="1.6"/><circle cx="10" cy="16" r="1.6"/></svg>
                  </button>
                  <button class="t" onClick={() => { setSel(x.id); openWin('editor', false); }}><span class="k">{i < 9 ? i + 1 : ''}</span><b>{label(x)}</b>{split && x.id === selA && <span class="ab">A</span>}{split && x.id === selB && <span class="ab b">B</span>}<span class={'state ' + x.state}>{x.state === 'on' ? 'On' : ''}</span></button>
                  </div>
                  <div class="r">
                    <Targets it={x} sync={sync} small />
                    {x.state === 'on' ? <button class="btn sm hide" onClick={() => hide(x.id)}>Hide</button> : <button class="btn sm show" style="min-width:0;font-size:14px" onClick={() => take(x.id)}>Show</button>}
                    {x.id !== FREESHOW_ITEM && <button class="btn sm ghost" onClick={() => remove(x.id)} aria-label={'Delete ' + label(x)}>✕</button>}
                  </div>
                </li>
              ))}
            </ol>
          </>}
          {ltab === 'shown' && <>
            <p class="note" style="margin:0 0 8px">Every graphic shown while this page was open, newest first, with its words, screens and place. <b>Use again</b> opens it in the Editor with its last words, so you can change and preview it before pressing SHOW. Kept on this device.</p>
            {shown.length > 6 && <input class="search" type="search" placeholder="Find a graphic shown before" value={findShown} onInput={(e) => setFindShown(e.currentTarget.value)} aria-label="Find a graphic shown before" />}
            {shown.length === 0 && <p class="empty">Nothing shown yet. Graphics appear here once they have been on screen.</p>}
            <ol class="items">
              {shown.filter((sh) => !findShown.trim().toLowerCase() || (sh.name + ' ' + (TEMPLATES[sh.template]?.name ?? '')).toLowerCase().includes(findShown.trim().toLowerCase())).map((sh) => {
                const inRundown = items.some((x) => shotKey(x.template, x.data as Record<string, unknown>) === sh.k);
                return (
                  <li class="spot">
                    <button class="t" onClick={() => reuse(sh)} title="Use again"><b>{sh.name}</b><span class="state">{TEMPLATES[sh.template]?.name ?? sh.template}</span></button>
                    <div class="r">
                      <small class="muted">{ago(sh.at, now)}{inRundown ? ' · in Rundown' : ''}</small>
                      <button class="btn sm" onClick={() => reuse(sh)}>Use again</button>
                      <button class="btn sm show" style="min-width:0;font-size:14px" onClick={() => reuse(sh, true)} title="Put it back and show it straight away, without editing">Show now</button>
                      <button class="btn sm ghost" onClick={() => forget(sh.k)} aria-label={'Remove ' + sh.name + ' from Shown before'}>✕</button>
                    </div>
                  </li>
                );
              })}
            </ol>
            {shown.length > 0 && <button class="btn sm ghost" onClick={() => { if (confirm('Clear the whole Shown before list on this device?')) setShown([]); }}>Clear list</button>}
          </>}
        </Win>

        <Win {...winProps('templates')} badge={String(all.length)}>
          <nav aria-label="Templates">
            <input class="search" type="search" placeholder="Find a template or number" value={find} onInput={(e) => setFind(e.currentTarget.value)} aria-label="Find a template" />
            {cats.map((c) => (
              <div class="cat">
                <h3>{c}. {CATEGORIES[c]}</h3>
                {gallery.filter((t) => t.category === c).map((t) => (
                  <button class="tpl spot" onClick={() => add(t.key)} title={'Add “' + t.name + '” to the Rundown'}>
                    <span class="n">#{t.nums.join('/')}</span>{t.name}<Icon n="plus" size={16} />
                  </button>
                ))}
              </div>
            ))}
            {!cats.length && <p class="empty">No template matches “{find}”.</p>}
          </nav>
        </Win>

        <Win {...winProps('editor')} live={it?.state === 'on'} badge={it?.state === 'on' ? 'ON SCREEN' : undefined}>
          <div class={'editor' + (split ? ' split' : '')} aria-label="Edit">
            <div class="splitbar">
              <button class="chip" aria-pressed={split} onClick={() => { setSplit(!split); setActive('A'); }} title="Two editors side by side, for different graphics on OBS and FreeShow">
                {split ? 'Split editor: On' : 'Split editor'}
              </button>
              {split && (
                <>
                  <button class="btn sm show" style="min-width:0" disabled={!both.length} onClick={takeBoth} title="Show A and B together">Show A + B</button>
                  <button class="btn sm hide" disabled={!both.length} onClick={hideBoth}>Hide A + B</button>
                  <button class="btn sm" disabled={!itA || !itB} onClick={aObsBFs} title="A to OBS only, B to FreeShow only">A › OBS · B › FreeShow</button>
                  <button class="btn sm ghost" disabled={!itA || !itB} onClick={swapScreens} title="Swap the screens of A and B">⇄ Swap screens</button>
                </>
              )}
            </div>
            {split ? (
              <div class="panes">
                <EditorPane key={'A-' + (itA?.id ?? '')} it={itA} doc={doc} sync={sync} links={links} name="A" active={active === 'A'} onFocus={() => setActive('A')} onTake={take} onHide={hide} onStep={stepItem} savers={savers} compact />
                <EditorPane key={'B-' + (itB?.id ?? '')} it={itB} doc={doc} sync={sync} links={links} name="B" active={active === 'B'} onFocus={() => setActive('B')} onTake={take} onHide={hide} onStep={stepItem} savers={savers} compact />
              </div>
            ) : (
              <>
                <EditorPane key={'A-' + (itA?.id ?? '')} it={itA} doc={doc} sync={sync} links={links} onTake={take} onHide={hide} onStep={stepItem} savers={savers} />
                {!itA && <div class="row" style="justify-content:center"><button class="btn" onClick={() => setPal(true)}><Icon n="search" size={18} />Search everything (Ctrl K)</button></div>}
              </>
            )}
            {split && <p class="note" style="margin-top:10px">Tip: use <b>Move and resize</b> with the split editor off. Each pane's <b>Send to</b> switch picks OBS, FreeShow or both.</p>}
          </div>
        </Win>

        <Win {...winProps('freeshow')} live={!!linkSt?.connected && doc.state.items[FREESHOW_ITEM]?.state === 'on'} badge={linkSt?.connected ? 'LINKED' : undefined}>
          <FreeShowPanel doc={doc} sync={sync} st={linkSt} select={() => { setSel(FREESHOW_ITEM); openWin('editor'); }} />
        </Win>

        <Win {...winProps('timer')} live={doc.state.timer.running} badge={doc.state.timer.running ? fmt(Math.max(0, tv.remainingMs)) : undefined}>
          <TimerPanel doc={doc} sync={sync} now={now} />
        </Win>
      </main>

      <Dock items={dock} calm={calm} />
      <Palette open={pal} close={() => setPal(false)} cmds={cmds} />

      <dialog ref={dlg} aria-label="Settings" onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
        <Settings doc={doc} sync={sync} links={links} setLinks={setLinks} log={log} close={() => dlg.current?.close()} />
      </dialog>
      <dialog ref={gdlg} class="gdlg" aria-label="Guide" onClick={(e) => { if (e.target === gdlg.current) gdlg.current?.close(); }}>
        <Guide close={() => gdlg.current?.close()} />
      </dialog>
      {toast && <div class="toast" role="alert">{toast}</div>}
    </>
  );
}

// Magic UI "spotlight": cards light up where the pointer is (one listener for the whole page).
addEventListener('pointermove', (e) => {
  const el = (e.target as HTMLElement)?.closest?.('.spot') as HTMLElement | null;
  if (!el || document.documentElement.classList.contains('calm')) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${e.clientX - r.left}px`);
  el.style.setProperty('--my', `${e.clientY - r.top}px`);
}, { passive: true });

mount(<App />, document.getElementById('app')!);
