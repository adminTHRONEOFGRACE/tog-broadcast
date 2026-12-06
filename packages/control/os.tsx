// Broadcast OS: the control page as the inside of an operating system.
// Ideas synthesised from Magic UI (dock magnification, border beam, spotlight card, particles), UI/UX Pro Max
// (dark glass style, 44 px targets, contrast, reduced motion), the GPT-3 modern UI project (gradient text, scale-up
// entrances) and the UX/UI agent skills (status always visible, recognition over recall, help built in).
// Effects use transform and opacity only, stop when the tab is hidden, and switch off in Calm mode or with reduced motion.
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { GUIDE, TAGS, type Section, type Tag } from './guide';

// ---------------------------------------------------------------- icons (one consistent line set)
const P: Record<string, string> = {
  screens: '<rect x="2.5" y="4" width="8.5" height="6.5" rx="1.2"/><rect x="13" y="4" width="8.5" height="6.5" rx="1.2"/><rect x="7.75" y="13.5" width="8.5" height="6.5" rx="1.2"/>',
  templates: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><path d="M17.25 13.5v7.5M13.5 17.25h7.5"/>',
  editor: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  rundown: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/>',
  bible: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19M12 6.5v7M9.5 9h5"/>',
  guide: '<path d="M4 5.5C6.5 4 9.5 4 12 5.5 14.5 4 17.5 4 20 5.5V19c-2.5-1.5-5.5-1.5-8 0-2.5-1.5-5.5-1.5-8 0z"/><path d="M12 5.5V19"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2.5 12h3M18.5 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  clear: '<circle cx="12" cy="12" r="9"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  print: '<path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/>',
};
export const Icon = ({ n, size = 22 }: { n: string; size?: number }) => (
  <svg class="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: P[n] || '' }} />
);

// ---------------------------------------------------------------- preferences kept on this device
export function useLocal<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem(key);
      return s ? (JSON.parse(s) as T) : init;
    } catch {
      return init;
    }
  });
  const set = (n: T) => {
    setV(n);
    try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* private mode: keep it for this visit only */ }
  };
  return [v, set];
}

export const prefersCalm = () =>
  typeof matchMedia !== 'undefined' && (matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(pointer: coarse)').matches);

// ---------------------------------------------------------------- wallpaper: glows + a slow constellation (Magic UI "particles")
export function Wallpaper({ calm }: { calm: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || calm) return;
    const g = c.getContext('2d');
    if (!g) return;
    let w = 0, h = 0, raf = 0, last = 0;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const n = innerWidth < 900 ? 26 : 46;
    const pts = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), vx: (Math.random() - 0.5) * 0.00012, vy: (Math.random() - 0.5) * 0.00012 }));
    const size = () => {
      w = c.clientWidth; h = c.clientHeight;
      c.width = w * dpr; c.height = h * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    addEventListener('resize', size);
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (document.hidden || t - last < 50) return; // ~20 fps is plenty for a background
      const dt = Math.min(100, t - (last || t));
      last = t;
      g.clearRect(0, 0, w, h);
      for (const p of pts) {
        p.x = (p.x + p.vx * dt + 1) % 1; p.y = (p.y + p.vy * dt + 1) % 1;
      }
      g.lineWidth = 1;
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        for (let j = i + 1; j < n; j++) {
          const b = pts[j];
          const dx = (a.x - b.x) * w, dy = (a.y - b.y) * h, d = dx * dx + dy * dy;
          if (d < 160 * 160) {
            g.strokeStyle = `rgba(80,220,160,${(0.16 * (1 - Math.sqrt(d) / 160)).toFixed(3)})`;
            g.beginPath(); g.moveTo(a.x * w, a.y * h); g.lineTo(b.x * w, b.y * h); g.stroke();
          }
        }
        g.fillStyle = 'rgba(216,166,41,.55)';
        g.fillRect(a.x * w - 1, a.y * h - 1, 2, 2);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); g.clearRect(0, 0, w, h); };
  }, [calm]);
  return (
    <div class="wall" aria-hidden="true">
      <i class="blob b1" /><i class="blob b2" /><i class="blob b3" />
      <canvas ref={ref} />
    </div>
  );
}

// ---------------------------------------------------------------- start-up screen (once per visit)
export function Boot() {
  const [gone, setGone] = useState(() => {
    try { return sessionStorage.getItem('tog-bos-boot') === '1' || prefersCalm(); } catch { return true; }
  });
  useEffect(() => {
    if (gone) return;
    const t = setTimeout(() => { setGone(true); try { sessionStorage.setItem('tog-bos-boot', '1'); } catch { /* fine */ } }, 1100);
    return () => clearTimeout(t);
  }, []);
  if (gone) return null;
  return (
    <div class="boot" aria-hidden="true">
      <img src="/brand/logo.webp" alt="" width="220" height="111" />
      <b>Broadcast OS</b>
      <i class="bootbar"><i /></i>
    </div>
  );
}

// ---------------------------------------------------------------- windows
export type WinId = 'screens' | 'templates' | 'editor' | 'rundown' | 'timer' | 'freeshow';
/** A window moved or resized by hand: desk pixels. */
export interface Geo { x: number; y: number; w: number; h: number }
export interface WinState { closed: WinId[]; folded: WinId[]; max: WinId | null; geo?: Partial<Record<WinId, Geo>>; front?: WinId[] }
/** Windows move and resize freely on wide screens only; phones and narrow windows keep the tidy column. */
export const FREE_MIN_WIDTH = 900;
const MIN_W = 280, MIN_H = 140;

export function Win({ id, title, icon, state, setState, children, live, badge, actions }: {
  id: WinId; title: string; icon: string; state: WinState; setState: (s: WinState) => void; children: ComponentChildren; live?: boolean; badge?: string;
  /** buttons in the title bar, e.g. Clear all screens */
  actions?: ComponentChildren;
}) {
  const ref = useRef<HTMLElement>(null);
  const [drag, setDrag] = useState<Geo | null>(null); // while moving or resizing, before it is saved
  const op = useRef<{ kind: 'move' | 'size'; x0: number; y0: number; from: Geo; max: number } | null>(null);
  if (state.closed.includes(id)) return null;
  const folded = state.folded.includes(id);
  const max = state.max === id;
  const toggle = (list: WinId[]) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const wide = typeof innerWidth === 'number' && innerWidth >= FREE_MIN_WIDTH;
  const geo = drag ?? state.geo?.[id];
  const free = !!geo && wide && !max;
  const z = 2 + Math.max(0, (state.front ?? []).indexOf(id));

  /** Where the window is now on the desk (its grid place, if it has not been moved yet). */
  const here = (): Geo | null => {
    const el = ref.current, desk = el?.parentElement;
    if (!el || !desk) return null;
    const a = el.getBoundingClientRect(), d = desk.getBoundingClientRect();
    return { x: Math.round(a.left - d.left), y: Math.round(a.top - d.top), w: Math.round(a.width), h: Math.round(a.height) };
  };
  const start = (kind: 'move' | 'size') => (e: PointerEvent) => {
    if (!wide || max || e.button !== 0) return;
    if (kind === 'move' && (e.target as HTMLElement).closest('button,input,select,a')) return;
    const from = geo ?? here();
    if (!from) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    op.current = { kind, x0: e.clientX, y0: e.clientY, from, max: (ref.current?.parentElement?.clientWidth ?? 1920) };
    setDrag(from);
  };
  const move = (e: PointerEvent) => {
    const o = op.current;
    if (!o) return;
    const dx = e.clientX - o.x0, dy = e.clientY - o.y0, f = o.from;
    setDrag(o.kind === 'move'
      ? { ...f, x: Math.round(Math.min(o.max - 120, Math.max(0, f.x + dx))), y: Math.round(Math.max(0, f.y + dy)) }
      : { ...f, w: Math.round(Math.min(o.max - f.x, Math.max(MIN_W, f.w + dx))), h: Math.round(Math.max(MIN_H, f.h + dy)) });
  };
  const end = () => {
    const o = op.current;
    op.current = null;
    if (!o || !drag) { setDrag(null); return; }
    const moved = drag.x !== o.from.x || drag.y !== o.from.y || drag.w !== o.from.w || drag.h !== o.from.h;
    if (moved || state.geo?.[id]) setState({ ...state, geo: { ...(state.geo ?? {}), [id]: drag }, front: [...(state.front ?? []).filter((x) => x !== id), id] });
    setDrag(null);
  };
  const reset = () => { const g = { ...(state.geo ?? {}) }; delete g[id]; setState({ ...state, geo: g }); };
  const style = free ? `position:absolute;left:${geo!.x}px;top:${geo!.y}px;width:${geo!.w}px;${folded ? '' : `height:${geo!.h}px;`}z-index:${z};margin:0` : '';

  return (
    <section ref={ref} id={'win-' + id} class={'win w-' + id + (folded ? ' folded' : '') + (max ? ' max' : '') + (live ? ' live' : '') + (free ? ' free' : '') + (drag ? ' dragging' : '')} style={style} aria-labelledby={'wt-' + id}
      onPointerDown={() => { if (free && (state.front ?? []).slice(-1)[0] !== id) setState({ ...state, front: [...(state.front ?? []).filter((x) => x !== id), id] }); }}>
      <header class={'titlebar' + (wide && !max ? ' grab' : '')} onPointerDown={start('move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        onDblClick={(e) => { if (!(e.target as HTMLElement).closest('button') && state.geo?.[id]) reset(); }}
        title={wide && !max ? 'Drag to move · double-click to put it back' : undefined}>
        <span class="lights">
          <button type="button" class="l-close" aria-label={`Close the ${title} window (bring it back from the dock)`} onClick={() => setState({ ...state, closed: [...state.closed, id], max: max ? null : state.max })} />
          <button type="button" class="l-fold" aria-label={folded ? `Unfold ${title}` : `Fold ${title}`} aria-pressed={folded} onClick={() => setState({ ...state, folded: toggle(state.folded) })} />
          <button type="button" class="l-max" aria-label={max ? `Back to normal size` : `Make ${title} fill the screen`} aria-pressed={max} onClick={() => setState({ ...state, max: max ? null : id, folded: state.folded.filter((x) => x !== id) })} />
        </span>
        <h2 id={'wt-' + id}><Icon n={icon} size={16} />{title}</h2>
        {badge && <span class="wbadge">{badge}</span>}
        {actions && <span class="wact">{actions}</span>}
        {state.geo?.[id] && wide && !max && <button type="button" class="wreset" onClick={reset} title="Put this window back in its place" aria-label={`Put ${title} back in its place`}>↺</button>}
      </header>
      {!folded && <div class="wbody">{children}</div>}
      {wide && !max && !folded && <span class="wgrip" aria-hidden="true" title="Drag to resize" onPointerDown={start('size')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />}
    </section>
  );
}

// ---------------------------------------------------------------- dock (Magic UI style magnification)
export interface DockItem { id: string; label: string; icon: string; onClick: () => void; active?: boolean; danger?: boolean; sep?: boolean; dot?: boolean }

export function Dock({ items, calm }: { items: DockItem[]; calm: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const move = (e: PointerEvent) => {
    if (calm || e.pointerType !== 'mouse' || !ref.current) return;
    for (const b of Array.from(ref.current.querySelectorAll<HTMLElement>('.dk'))) {
      const r = b.getBoundingClientRect();
      const d = Math.abs(e.clientX - (r.left + r.width / 2));
      b.style.setProperty('--s', (1 + Math.max(0, 1 - d / 140) * 0.5).toFixed(3));
    }
  };
  const leave = () => ref.current?.querySelectorAll<HTMLElement>('.dk').forEach((b) => b.style.setProperty('--s', '1'));
  return (
    <nav class="dock" ref={ref} aria-label="Dock" onPointerMove={move} onPointerLeave={leave}>
      {items.map((it) => (
        <>
          {it.sep && <span class="dsep" aria-hidden="true" />}
          <button type="button" class={'dk' + (it.active ? ' on' : '') + (it.danger ? ' danger' : '')} onClick={it.onClick} aria-label={it.label} title={it.label}>
            <Icon n={it.icon} />
            {it.danger && <b>CLEAR ALL</b>}
            {it.dot && <i class="ddot" aria-hidden="true" />}
            <span class="tip" aria-hidden="true">{it.label}</span>
          </button>
        </>
      ))}
    </nav>
  );
}

// ---------------------------------------------------------------- command palette (Ctrl/⌘ K)
export interface Cmd { id: string; label: string; hint: string; icon: string; run: () => void; keywords?: string }

/** Keys typed between Ctrl/⌘K and the search box appearing, so none are lost. */
export const palBuffer = { opening: false, text: '' };

export function Palette({ open, close, cmds }: { open: boolean; close: () => void; cmds: Cmd[] }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) { setQ(palBuffer.text); setI(0); input.current?.focus(); }
    palBuffer.opening = false; palBuffer.text = '';
  }, [open]);
  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return cmds.filter((c) => words.every((w) => (c.label + ' ' + c.hint + ' ' + (c.keywords || '')).toLowerCase().includes(w))).slice(0, 40);
  }, [q, cmds]);
  if (!open) return null;
  const run = (c?: Cmd) => { if (!c) return; close(); c.run(); };
  return (
    <div class="pal-back" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="pal" role="dialog" aria-modal="true" aria-label="Search">
        <div class="pal-in"><Icon n="search" />
          <input ref={input} autoFocus value={q} placeholder="Search templates, items and actions…" aria-label="Search" role="combobox" aria-expanded="true" aria-controls="pal-list"
            aria-activedescendant={list[i] ? 'pal-' + i : undefined}
            onInput={(e) => { setQ(e.currentTarget.value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(list.length - 1, i + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, i - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); run(list[i]); }
              else if (e.key === 'Escape') { e.preventDefault(); close(); }
            }} />
          <kbd>Esc</kbd></div>
        <ul id="pal-list" role="listbox" class="pal-list">
          {list.map((c, n) => (
            <li id={'pal-' + n} role="option" aria-selected={n === i} class={n === i ? 'sel' : ''} onMouseMove={() => setI(n)} onClick={() => run(c)}>
              <Icon n={c.icon} size={18} /><span>{c.label}</span><small>{c.hint}</small>
            </li>
          ))}
          {!list.length && <li class="none">Nothing found.</li>}
        </ul>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the guide, tagged for every member of the Media team
function Para({ text }: { text: string }) {
  return <>{text}</>;
}
function SectionBody({ s }: { s: Section }) {
  const out: preact.JSX.Element[] = [];
  let bullets: string[] = [], steps: string[] = [], rows: string[][] = [];
  const flush = () => {
    if (bullets.length) out.push(<ul>{bullets.map((b) => <li><Para text={b} /></li>)}</ul>);
    if (steps.length) out.push(<ol>{steps.map((b) => <li><Para text={b} /></li>)}</ol>);
    if (rows.length) out.push(<div class="gtable"><table><thead><tr>{rows[0].map((c) => <th>{c}</th>)}</tr></thead><tbody>{rows.slice(1).map((r) => <tr>{r.map((c) => <td>{c}</td>)}</tr>)}</tbody></table></div>);
    bullets = []; steps = []; rows = [];
  };
  for (const line of s.body) {
    if (line.startsWith('- ')) { if (steps.length || rows.length) flush(); bullets.push(line.slice(2)); }
    else if (/^\d+\. /.test(line)) { if (bullets.length || rows.length) flush(); steps.push(line.replace(/^\d+\. /, '')); }
    else if (line.startsWith('| ')) { if (bullets.length || steps.length) flush(); rows.push(line.slice(2).split(' | ').map((c) => c.trim())); }
    else { flush(); out.push(<p><Para text={line} /></p>); }
  }
  flush();
  return <>{out}</>;
}

export function Guide({ close }: { close: () => void }) {
  const [tag, setTag] = useState<Tag | 'all'>('all');
  const [q, setQ] = useState('');
  const shown = GUIDE.filter((s) => (tag === 'all' || s.tags.includes(tag)) && (!q || (s.title + ' ' + s.body.join(' ')).toLowerCase().includes(q.toLowerCase())));
  return (
    <div class="guide">
      <div class="ghead">
        <div><h2>Broadcast OS guide</h2><p>For every member of the Media team. Each part is tagged with who it is for: pick a tag to see just your part.</p></div>
        <div class="row"><button class="btn" onClick={() => { document.querySelectorAll<HTMLDetailsElement>('.gsec').forEach((d) => { d.open = true; }); print(); }}><Icon n="print" size={18} />Print or save as PDF</button><a class="btn" href="/control/guide.pdf" target="_blank" rel="noopener">Download PDF</a><button class="btn" onClick={close}>Close</button></div>
      </div>
      <div class="gtools">
        <input class="search" type="search" placeholder="Search the guide" value={q} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search the guide" />
        <div class="chips" role="group" aria-label="Show parts for">
          <button class="chip small" aria-pressed={tag === 'all'} onClick={() => setTag('all')}>All</button>
          {(Object.keys(TAGS) as Tag[]).map((t) => <button class={'chip small tag-' + t} aria-pressed={tag === t} onClick={() => setTag(t)} title={TAGS[t].who}>{TAGS[t].label}</button>)}
        </div>
      </div>
      {shown.map((s) => (
        <details class="gsec" open={tag !== 'all' || !!q || s.id === 'what'}>
          <summary><h3>{s.title}</h3><span class="gtags">{s.tags.map((t) => <span class={'gtag tag-' + t}>{TAGS[t].label}</span>)}</span></summary>
          <div class="gbody"><SectionBody s={s} /></div>
        </details>
      ))}
      {!shown.length && <p class="empty">Nothing matches.</p>}
    </div>
  );
}
