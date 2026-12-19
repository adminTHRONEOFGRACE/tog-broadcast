// Overlay page: /o/:output?k=KEY[&quality=lite|full|auto][&fps=30|60][&debug=1][&quiet=1]
// Transparent 1920×1080 for OBS Browser Source and FreeShow Website item. Never blanks on a network error.
import { render as mount } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import './overlay.css';
import { Sync, type Status } from '../core/client';
import { layerZ, visibleOn, type Doc } from '../core/state';
import { OUTPUTS, type Item, type OutputId, type Pos } from '../core/types';
import { render, TICKING, type Ctx } from './templates';

const q = new URLSearchParams(location.search);
// /o/preview?out=obs|freeshow|stage: the control page's Preview. It has no key and no connection: it draws only what
// the control page (same site, its parent window) posts to it, so nothing here can reach a live screen.
const preview = location.pathname.split('/')[2] === 'preview';
const output = (preview ? (OUTPUTS.includes(q.get('out') as OutputId) ? q.get('out') : 'obs') : location.pathname.split('/')[2] || 'obs') as OutputId;
const key = q.get('k') || '';
const debug = q.get('debug') === '1';
// Pictures on the control page (Preview, and the screen monitors with &quiet=1) play videos muted.
const quiet = preview || q.get('quiet') === '1';
const OUT_MS = 380;

/** Fits the 1920×1080 stage inside the window and centres it, so a screen that isn't 16:9 gets equal bars on both sides
 *  (or top and bottom) instead of one strip on the right or bottom. */
function fit(w: number, h: number) {
  const s = Math.min(w / 1920, h / 1080);
  return { s, x: Math.round((w - 1920 * s) / 2), y: Math.round((h - 1080 * s) / 2) };
}
function useScale() {
  const [s, set] = useState(() => fit(innerWidth, innerHeight));
  useEffect(() => {
    const f = () => set(fit(innerWidth, innerHeight));
    f();
    addEventListener('resize', f);
    return () => removeEventListener('resize', f);
  }, []);
  return s;
}

/** Keeps items that just went off on screen long enough to animate out. */
function useLeaving(items: Item[]) {
  const [leaving, setLeaving] = useState<Item[]>([]);
  const prev = useRef<Item[]>([]);
  useEffect(() => {
    const ids = new Set(items.map((i) => i.id));
    const gone = prev.current.filter((p) => !ids.has(p.id));
    prev.current = items;
    if (!gone.length) return;
    const goneIds = new Set(gone.map((g) => g.id));
    setLeaving((l) => [...l.filter((x) => !goneIds.has(x.id)), ...gone]);
    // Not cancelled by later updates: the item must always finish leaving.
    setTimeout(() => setLeaving((l) => l.filter((x) => !gone.includes(x))), OUT_MS);
  }, [items]);
  return leaving.filter((l) => !items.some((i) => i.id === l.id));
}

/** One graphic. A hand-set position (moved and resized on the control page) is a transform on the wrapper, so it
 *  stays within Lite mode. Resizing grows from the graphic's own centre, measured from its layout box. */
function Placed({ id, pos, parts, z, out, template, children }: { id: string; pos?: Pos; parts?: Record<string, Pos>; z: number; out: boolean; template: string; children: preact.ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const moved = !!pos && (pos.x !== 0 || pos.y !== 0 || pos.s !== 1);
  // Parts moved on their own (name, title, time…): a transform on each data-part element, growing from its own centre.
  // A box that clips its contents (overflow hidden) is opened so a moved part is not cut off; its light sweep is paused.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.querySelectorAll('.pm-open').forEach((n) => n.classList.remove('pm-open'));
    el.querySelectorAll<HTMLElement>('[data-part]').forEach((p) => {
      const q = parts?.[p.dataset.part || ''];
      if (!q || (q.x === 0 && q.y === 0 && q.s === 1)) { p.style.transform = ''; p.style.transformOrigin = ''; return; }
      p.style.transformOrigin = '50% 50%';
      p.style.transform = `translate3d(${q.x}px,${q.y}px,0) scale(${q.s})`;
      for (let a = p.parentElement; a && a !== el; a = a.parentElement) {
        if (getComputedStyle(a).overflow !== 'visible') a.classList.add('pm-open');
      }
    });
  });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!moved || pos!.s === 1) { el.style.transformOrigin = ''; return; }
    const fx = el.firstElementChild as HTMLElement | null;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const c of Array.from(fx?.children ?? []) as HTMLElement[]) {
      if (!c.offsetWidth && !c.offsetHeight) continue;
      l = Math.min(l, c.offsetLeft); t = Math.min(t, c.offsetTop);
      r = Math.max(r, c.offsetLeft + c.offsetWidth); b = Math.max(b, c.offsetTop + c.offsetHeight);
    }
    el.style.transformOrigin = l === Infinity ? '' : `${(l + r) / 2}px ${(t + b) / 2}px`;
  });
  const tf = moved ? `;transform:translate3d(${pos!.x}px,${pos!.y}px,0) scale(${pos!.s})` : '';
  return <div ref={ref} class={'it' + (out ? ' out' : '')} style={`z-index:${z}${tf}`} data-template={template} data-item={id}>{children}</div>;
}

function Fps() {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    let n = 0, t0 = performance.now(), raf = 0;
    const loop = (t: number) => {
      n++;
      if (t - t0 >= 1000) { setFps(n); n = 0; t0 = t; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div class="fps">{fps} fps</div>;
}

function App() {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [status, setStatus] = useState<Status>('connecting');
  const [now, setNow] = useState(Date.now());
  const [sync] = useState(() =>
    !preview && OUTPUTS.includes(output) && key
      ? new Sync({ role: 'display', output, key, cacheKey: 'tog-o-' + output, onChange: (d) => setDoc({ ...d }), onStatus: setStatus })
      : null,
  );
  const scale = useScale();
  const items = useMemo(() => (doc ? visibleOn(doc.state, output) : []), [doc]);
  const leaving = useLeaving(items);

  // Preview: take what the control page sends (same site, parent window only), and say when ready for it.
  useEffect(() => {
    if (!preview) return;
    const on = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== parent) return;
      const m = e.data as { t?: string; state?: Doc['state'] };
      if (m?.t === 'tog-preview' && m.state && typeof m.state === 'object') setDoc({ state: m.state, clocks: {} } as unknown as Doc);
    };
    addEventListener('message', on);
    if (parent !== window) parent.postMessage({ t: 'tog-preview-ready' }, location.origin);
    return () => removeEventListener('message', on);
  }, []);

  // Redraw every second only while a clock or countdown is on air (idle pages cost no CPU).
  const ticking = items.some((i) => TICKING(i.template));
  useEffect(() => {
    if (!ticking || (!sync && !preview)) return;
    const id = setInterval(() => setNow(sync ? sync.now() : Date.now()), 250);
    return () => clearInterval(id);
  }, [ticking]);

  if (!doc) return null;
  const cfg = doc.state.outputs[output];
  const opaque = output === 'stage';
  const cls = ['stage', cfg?.mode === 'fullframe' && !opaque ? 'fullframe' : '', opaque ? 'opaque' : '', cfg?.reduceMotion ? 'reduce' : ''].join(' ');
  const all = [...items.map((i) => ({ i, out: false })), ...leaving.map((i) => ({ i, out: true }))].sort((a, b) => layerZ(a.i, output) - layerZ(b.i, output) || a.i.takenAt - b.i.takenAt);
  const corner: Record<string, number> = {};
  const t = sync ? sync.now() : now;
  return (
    <div class={cls} data-theme={cfg?.theme || 'throne'} style={`transform:translate(${scale.x}px,${scale.y}px) scale(${scale.s});--safe:${cfg?.safeArea ?? 0}%`}>
      <div class="safe">
        {all.map(({ i, out }) => {
          let badgeIndex = 0;
          if (i.slot === 'badge') {
            const c = String((i.data as Record<string, unknown>).corner || 'tr');
            badgeIndex = corner[c] = (corner[c] ?? -1) + 1;
          }
          const c: Ctx = { state: doc.state, output, now: t, badgeIndex, quiet };
          return (
            <Placed key={i.id} id={i.id} pos={i.pos?.[output]} parts={i.parts?.[output]} z={layerZ(i, output)} out={out} template={i.template}>
              <div class="fx">{render(i, c)}</div>
            </Placed>
          );
        })}
      </div>
      {debug && <><div class="guide" /><Fps /><div class="status">{output} · {status}</div></>}
    </div>
  );
}

mount(<App />, document.getElementById('app')!);
