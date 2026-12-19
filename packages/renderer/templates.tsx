// Template components. Preact escapes all text, so nothing typed on the control page can inject HTML.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { KIT_MEDIA, lines, pages, youtubeEmbed } from '../core/templates';
import { fmt, timerView } from '../core/timer';
import { londonTimeToday, londonToEpoch } from '../core/uktime';
import type { Item, OutputId, State } from '../core/types';
import { Frame } from './frames';

export interface Ctx {
  state: State;
  output: OutputId;
  now: number;
  /** position among visible badges in the same corner */
  badgeIndex: number;
  /** a picture on the control page (Preview, screen monitors): videos play muted there */
  quiet?: boolean;
}

type D = Record<string, any>;
const s = (v: unknown) => (v == null ? '' : String(v));

/** Shrinks text until it fits its box (never overflows); stops at a minimum size. */
function useFit(deps: unknown[], min = 28) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.fontSize = '';
    let size = parseFloat(getComputedStyle(el).fontSize);
    let guard = 40;
    while (guard-- > 0 && size > min && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) {
      size -= 2;
      el.style.fontSize = size + 'px';
    }
  }, deps);
  return ref;
}

const Swoosh = () => (
  <svg class="swoosh" data-part="swoosh" viewBox="0 0 600 22" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 4 C160 22 380 22 600 2 L600 9 C380 26 160 26 0 12Z" fill="var(--red)" />
    <path d="M0 0 C170 14 390 14 600 0 L600 4 C390 18 170 18 0 6Z" fill="var(--navy)" />
  </svg>
);

function LowerThird({ d }: { d: D }) {
  const role = [s(d.title), s(d.department)].filter(Boolean);
  return (
    <div class={'lt ' + (d.align || 'left')}>
      <div class="slab sweep" data-part="name"><div class="name txt">{s(d.name) || ' '}</div></div>
      {role.length > 0 && (
        <div class="role txt" data-part="role">{role[0]}{role[1] && <> · <b>{role[1]}</b></>}</div>
      )}
      <Swoosh />
    </div>
  );
}

function LyricsLower({ d }: { d: D }) {
  const all = lines(d.text);
  const per = Number(d.perScreen) || 2;
  const at = Math.max(0, Number(d.line) || 0) * per;
  const shown = all.slice(at, at + per);
  const ref = useFit([shown.join('|')], 30);
  return (
    <div class="lowerbox">
      <div class="card sweep">
        <div class="ly txt" ref={ref} style="max-height:140px;overflow:hidden">{shown.map((l) => <div>{l}</div>)}</div>
      </div>
    </div>
  );
}

function ScriptureLower({ d }: { d: D }) {
  const pg = pages(d.text, 160);
  const i = Math.min(Number(d.page) || 0, pg.length - 1);
  const ref = useFit([pg[i]], 28);
  return (
    <div class="lowerbox">
      <div class="card sweep">
        <span class="tag" data-part="ref">{s(d.reference)}{d.translation ? ' · ' + s(d.translation) : ''}</span>
        <div class="vs txt" ref={ref} data-part="text">{pg[i]}</div>
      </div>
    </div>
  );
}

function ScriptureFull({ d }: { d: D }) {
  const pg = pages(d.text, 320);
  const i = Math.min(Number(d.page) || 0, pg.length - 1);
  const ref = useFit([pg[i]], 34);
  return (
    <div class="full">
      <div class="ref" data-part="ref">{s(d.reference)}{d.translation ? ' · ' + s(d.translation) : ''}</div>
      <div class="body txt" ref={ref} data-part="text">{pg[i]}</div>
      {pg.length > 1 && <div class="pg" data-part="page">{i + 1} / {pg.length}</div>}
    </div>
  );
}

function SermonTitle({ d }: { d: D }) {
  return (
    <div class="tl">
      {d.kicker && <div class="kick" data-part="kicker">{s(d.kicker)}</div>}
      <div class="slab sweep">
        <h2 class="txt" data-part="title">{s(d.title)}</h2>
        {d.subtitle && <div class="sub" data-part="subtitle">{s(d.subtitle)}</div>}
      </div>
      <Swoosh />
    </div>
  );
}

function Announcement({ d }: { d: D }) {
  return (
    <div class="full">
      {d.kicker && <div class="kick" data-part="kicker">{s(d.kicker)}</div>}
      <h1 class="txt" data-part="heading">{s(d.heading)}</h1>
      {d.body && <p data-part="body">{s(d.body)}</p>}
      {(d.when || d.where) && (
        <div class="meta" data-part="meta">{d.when && <span>{s(d.when)}</span>}{d.where && <span>{s(d.where)}</span>}</div>
      )}
    </div>
  );
}

const top = (i: number) => `top:${56 + i * 92}px`;

function Live({ d, c }: { d: D; c: Ctx }) {
  return (
    <div class={'badges ' + (d.corner === 'tl' ? 'tl' : 'tr')} style={top(c.badgeIndex)}>
      <span class="live"><i class="livedot" />{s(d.label) || 'LIVE'}</span>
    </div>
  );
}

function Watermark({ d }: { d: D }) {
  const corner = ['tl', 'tr', 'bl', 'br'].includes(d.corner) ? d.corner : 'tl';
  return <img class={'wm ' + corner} src="/brand/logo.webp" alt="" style={`opacity:${Math.min(100, Math.max(20, Number(d.opacity) || 85)) / 100}`} />;
}

function Copyright({ d, c }: { d: D; c: Ctx }) {
  const lic = c.state.settings.ccliLicence;
  return (
    <div class="cbar">
      <span data-part="song"><b>{s(d.song)}</b>{d.writers ? ' · ' + s(d.writers) : ''}{d.copyright ? ' · ' + s(d.copyright) : ''}</span>
      <span data-part="licence">{d.ccliSong ? `CCLI Song # ${s(d.ccliSong)} · ` : ''}{lic ? `CCLI Licence # ${lic}` : ''}</span>
    </div>
  );
}

function Countdown({ d, c }: { d: D; c: Ctx }) {
  const target = londonToEpoch(s(d.target));
  const left = Number.isFinite(target) ? target - c.now : NaN;
  const text = !Number.isFinite(left) ? '--:--' : left <= 0 ? 'Now' : fmt(left);
  return (
    <div class="cd">
      <div class="l txt" data-part="label">{s(d.label)}</div>
      <div class="n" data-part="number">{text}</div>
    </div>
  );
}

// Scroll presets sit in a raised lower-third slab; the others run along the bottom edge (#191, #229–238).
const SCROLLS = new Set(['churchInfo', 'weekly', 'daily', 'congregational', 'special']);
const ukDay = (now: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(now));

function Ticker({ d, preset = 'news', now = Date.now(), safe = 0 }: { d: D; preset?: string; now?: number; safe?: number }) {
  const items = lines(d.items);
  const key = items.join('\n');
  const track = useRef<HTMLDivElement>(null);
  const runRef = useRef<HTMLDivElement>(null);
  // How many times the messages repeat in one lap, so the text always runs from one end of the box to the other
  // (a short message no longer leaves an empty gap on the right), and the lap length in stage pixels.
  const [fit, setFit] = useState({ key: '', reps: 1, px: 0 });
  useLayoutEffect(() => {
    const tr = track.current, run = runRef.current;
    if (!tr || !run) return;
    const reps = fit.key === key ? fit.reps : 1;
    const one = run.scrollWidth / 2 / reps; // the run holds two laps of `reps` copies
    if (!one) return;
    const need = Math.max(1, Math.ceil(tr.clientWidth / one));
    if (fit.key !== key || need !== fit.reps || Math.abs(one * need - fit.px) > 1) setFit({ key, reps: need, px: one * need });
  });
  // Nothing to say: draw nothing rather than an empty bar (the emergency ticker starts empty on purpose).
  if (!items.length) return null;
  const reps = fit.key === key ? fit.reps : 1;
  // Constant reading speed: duration grows with the lap length (measured; estimated from the text until then).
  const pxPerSec = d.speed === 'slow' ? 90 : d.speed === 'fast' ? 200 : 140;
  const lap = fit.key === key && fit.px ? fit.px : (items.join(' ').length + items.length * 10) * 17;
  const dur = Math.max(10, lap / pxPerSec);
  const copy = items.map((t) => <span>{t}</span>);
  const laps = Array.from({ length: reps * 2 }, () => copy);
  // Edge to edge: the bar ignores the screen's safe margin left and right (1% of the 1920 px stage = 19.2 px).
  return (
    <div class={'ticker tk-' + preset + (SCROLLS.has(preset) ? ' scroll' : '')} style={safe ? `left:${(-safe * 19.2).toFixed(1)}px;right:${(-safe * 19.2).toFixed(1)}px` : undefined}>
      {d.label && <div class="tag" data-part="label">{preset === 'emergency' && <i class="dot" />}{s(d.label)}{preset === 'daily' && <small> · {ukDay(now)}</small>}</div>}
      <div class="track" ref={track} data-part="text"><div class="tick-run" ref={runRef} style={`animation-duration:${dur.toFixed(1)}s`}>{laps}</div></div>
    </div>
  );
}

/** A YouTube video in YouTube's own privacy-enhanced player. Full screen, or a framed picture-in-picture in a corner.
 *  The player gets the site's origin as referrer (YouTube refuses to play without one); nothing else is sent. */
function YouTube({ preset, d, c }: { preset: string; d: D; c: Ctx }) {
  const src = youtubeEmbed(d, !!c.quiet);
  const player = src
    ? <iframe class="ytm" src={src} title="YouTube video" allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" />
    : c.quiet ? <div class="ytnone">Paste a YouTube link</div> : null;
  if (!player) return null;
  if (preset === 'pip') {
    const corner = ['tl', 'tr', 'bl', 'br'].includes(d.corner) ? d.corner : 'br';
    const w = Math.min(60, Math.max(15, Number(d.size) || 32)) * 19.2;
    return <div class={'ytpip ' + corner + (d.style === 'none' ? ' plain' : '')} style={`width:${w.toFixed(0)}px`} data-part="video">{player}</div>;
  }
  return <div class="ytfull" data-part="video">{player}</div>;
}

/** All speaker timers read the one shared timer; each view decides when it shows. */
function Timer({ d, c, it }: { d: D; c: Ctx; it: Item }) {
  const t = c.state.timer;
  const view: string = d.view || 'countdown';
  const big = c.output === 'stage';
  const label = s(d.label) || t.label;
  let tv = timerView(t, c.now);
  if (view === 'until') {
    const end = londonTimeToday(s(d.until), c.now);
    if (!Number.isFinite(end)) return null;
    tv = timerView({ ...t, running: true, untilMs: end }, c.now);
  }
  const ph = tv.phase;
  const silent = t.silent ? ' silent' : '';
  // Warning views appear only in their own phase.
  if (view === 'warn5' || view === 'warn2' || view === 'warn1') {
    if (ph !== view) return null;
    const cls = view === 'warn5' ? 'w5' : view === 'warn2' ? 'w2' : 'w1';
    const words = view === 'warn5' ? '5 MINUTES' : view === 'warn2' ? '2 MINUTES' : '1 MINUTE';
    return <div class={'warnbar ' + cls + silent}><span class="flash">{words}</span></div>;
  }
  if (view === 'grace' && ph !== 'grace') return null;
  if (view === 'overtime' && ph !== 'over') return null;

  let num: string;
  let note = '';
  if (view === 'grace') {
    num = fmt(tv.graceLeftMs);
    note = 'Grace period';
  } else if (view === 'overtime' || ph === 'over') {
    num = fmt(tv.overMs + t.graceMs, true);
    note = 'Over time';
  } else if (ph === 'grace') {
    num = fmt(tv.remainingMs);
    note = 'Grace period';
  } else {
    num = fmt(Math.max(0, tv.remainingMs));
  }
  if (big) {
    return (
      <div class={'tbig ph-' + ph + silent} data-item={it.id}>
        <div class="lab" data-part="label">{label}</div>
        <div class={'num' + (ph === 'over' ? ' over-flash' : '')} data-part="number">{num}</div>
        {(note || view === 'remaining') && <div class="note" data-part="note">{note || 'remaining'}</div>}
      </div>
    );
  }
  return (
    <div class="badges tr" style={top(c.badgeIndex)}>
      <span class={'tbadge ph-' + ph + silent}>{num}<small>{note || label}</small></span>
    </div>
  );
}

/** FreeShow & OBS Kit overlays: the kit's own 3D videos (see KIT_MEDIA). A new mount plays from the start. */
function Kit({ preset, d }: { preset: string; d: D }) {
  const m = KIT_MEDIA[preset];
  if (!m) return null;
  const src = '/kit/' + m.file;
  const media = m.still ? <img src={src} alt="" class="kitm" /> : <video src={src} class="kitm" autoplay muted playsInline loop={m.loop} preload="auto" />;
  if (preset === 'cornerLogo3D' || preset === 'cornerLogo') return <div class={'kitcorner ' + (d.corner || 'tr')} data-part="logo">{media}</div>;
  if (preset === 'lowerThird3D') {
    return (
      <div class="kitfull">
        {media}
        <div class="kitname txt" data-part="name">{s(d.name)}</div>
        {d.title ? <div class="kittitle txt" data-part="role">{s(d.title)}</div> : null}
      </div>
    );
  }
  return <div class="kitfull">{media}</div>;
}

export function render(it: Item, c: Ctx) {
  const d = it.data as D;
  switch (it.template) {
    case 'lyrics.ltWorship': return <LyricsLower d={d} />;
    case 'scripture.lt':
    case 'scripture.freeshow': return <ScriptureLower d={d} />;
    case 'scripture.full': return <ScriptureFull d={d} />;
    case 'title.sermon': return <SermonTitle d={d} />;
    case 'lowerThird.preacher':
    case 'lowerThird.pastor': return <LowerThird d={d} />;
    case 'card.announcement': return <Announcement d={d} />;
    case 'badge.live': return <Live d={d} c={c} />;
    case 'logo.watermark': return <Watermark d={d} />;
    case 'bar.copyright': return <Copyright d={d} c={c} />;
    case 'countdown.service': return <Countdown d={d} c={c} />;
    case 'ticker.news': return <Ticker d={d} safe={c.state.outputs[c.output]?.safeArea ?? 0} />;
    default:
      if (it.template.startsWith('frame.')) {
        // Frames use exact stage pixels (OBS lines cameras up with them), so they ignore the safe margin.
        const sa = c.state.outputs[c.output]?.safeArea ?? 0;
        return <Frame preset={it.template.slice(6)} d={d} now={c.now} safe={sa} />;
      }
      if (it.template.startsWith('timer.')) return <Timer d={d} c={c} it={it} />;
      if (it.template.startsWith('kit.')) return <Kit preset={it.template.slice(4)} d={d} />;
      if (it.template.startsWith('youtube.')) return <YouTube preset={it.template.slice(8)} d={d} c={c} />;
      if (it.template.startsWith('ticker.')) return <Ticker d={d} preset={it.template.slice(7)} now={c.now} safe={c.state.outputs[c.output]?.safeArea ?? 0} />;
      return null;
  }
}

/** Templates that need a redraw every second while on air. */
export const TICKING = (tpl: string) => tpl.startsWith('timer.') || tpl.startsWith('countdown.') || tpl === 'frame.camCountdown';
