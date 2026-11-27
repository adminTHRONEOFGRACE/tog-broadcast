// Camera frames (#76–93, #239–241). Branded panels with see-through windows; OBS puts the cameras underneath.
// Geometry comes from core/frames.ts, the same numbers the control page and the FreeShow link use.
// Lite-safe: SVG shapes and gradients, no filters; the only animations are transform/opacity.
import { useLayoutEffect, useRef } from 'preact/hooks';
import { frameLayout, H, W, type Hole, type Panel } from '../core/frames';
import { lines, pages } from '../core/templates';
import { fmt } from '../core/timer';
import { londonToEpoch } from '../core/uktime';

type D = Record<string, any>;
const s = (v: unknown) => (v == null ? '' : String(v));

function useFit(deps: unknown[], min = 24) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.fontSize = '';
    let size = parseFloat(getComputedStyle(el).fontSize);
    let guard = 50;
    while (guard-- > 0 && size > min && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) {
      size -= 2;
      el.style.fontSize = size + 'px';
    }
  }, deps);
  return ref;
}

/** Rounded-rectangle path (clockwise); with the stage rectangle and fill-rule evenodd it becomes a hole. */
const rr = (h: { x: number; y: number; w: number; h: number }, r: number) => {
  const k = Math.min(r, h.w / 2, h.h / 2);
  return `M${h.x + k} ${h.y}H${h.x + h.w - k}A${k} ${k} 0 0 1 ${h.x + h.w} ${h.y + k}V${h.y + h.h - k}A${k} ${k} 0 0 1 ${h.x + h.w - k} ${h.y + h.h}H${h.x + k}A${k} ${k} 0 0 1 ${h.x} ${h.y + h.h - k}V${h.y + k}A${k} ${k} 0 0 1 ${h.x + k} ${h.y}Z`;
};

function PanelBody({ p, d, now, bold }: { p: Panel; d: D; now: number; bold: boolean }) {
  const st = `left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px`;
  const cls = 'fpanel ' + (bold ? 'b' : 'f') + ' k-' + p.kind;
  if (p.kind === 'scripture') {
    const pg = pages(d.text, 220);
    const i = Math.min(Number(d.page) || 0, pg.length - 1);
    const ref = useFit([pg[i], p.w, p.h], 26);
    return (
      <div class={cls} style={st}>
        <div class="fref">{s(d.reference)}{d.translation ? ' · ' + s(d.translation) : ''}</div>
        <div class="fbody txt" ref={ref}>{pg[i]}</div>
        {pg.length > 1 && <div class="fpg">{i + 1} / {pg.length}</div>}
      </div>
    );
  }
  if (p.kind === 'lyrics') {
    const all = lines(d.text);
    const at = Math.max(0, Number(d.line) || 0) * 2;
    const shown = all.slice(at, at + 2);
    const ref = useFit([shown.join('|'), p.w, p.h], 26);
    return <div class={cls} style={st}><div class="fly txt" ref={ref}>{shown.map((l) => <div>{l}</div>)}</div></div>;
  }
  if (p.kind === 'announcement') {
    return (
      <div class={cls} style={st}>
        {d.kicker && <div class="fkick">{s(d.kicker)}</div>}
        <div class="fhead txt">{s(d.heading)}</div>
        {d.body && <p>{s(d.body)}</p>}
        {d.when && <div class="fwhen">{s(d.when)}</div>}
      </div>
    );
  }
  if (p.kind === 'countdown') {
    const target = londonToEpoch(s(d.target));
    const left = Number.isFinite(target) ? target - now : NaN;
    const days = Number.isFinite(left) && left > 0 ? Math.floor(left / 86_400_000) : 0;
    const text = !Number.isFinite(left) ? '--:--' : left <= 0 ? 'Now' : fmt(left - days * 86_400_000);
    const ref = useFit([text, days, p.w], 40);
    return (
      <div class={cls} style={st}>
        <div class="fkick">{s(d.label)}</div>
        <div class="fnum" ref={ref}>{text}</div>
        {days > 0 && <div class="fwhen">+ {days} {days === 1 ? 'day' : 'days'}</div>}
      </div>
    );
  }
  if (p.kind === 'guest') {
    return (
      <div class={cls} style={st}>
        <div class="fkick">Joining us from</div>
        <div class="fhead sm txt">{s(d.guestPlace) || '—'}</div>
        {d.guestName && <div class="fwhen">{s(d.guestName)}</div>}
      </div>
    );
  }
  // caption
  return d.caption ? <div class={cls} style={st}><div class="fcap txt">{s(d.caption)}</div></div> : null;
}

function Label({ h, bold, text, sub }: { h: Hole; bold: boolean; text: string; sub?: string }) {
  if (!text) return null;
  return (
    <div class={'flabel ' + (bold ? 'b' : 'f')} style={`left:${h.x + 18}px;top:${h.y + h.h - 18}px`}>
      <b>{text}</b>{sub && <span>{sub}</span>}
    </div>
  );
}

function Corners({ h, bold }: { h: Hole; bold: boolean }) {
  const L = Math.min(140, h.w / 5, h.h / 5);
  const t = bold ? 12 : 6;
  const pts = [
    `M${h.x} ${h.y + L}V${h.y}H${h.x + L}`, `M${h.x + h.w - L} ${h.y}H${h.x + h.w}V${h.y + L}`,
    `M${h.x + h.w} ${h.y + h.h - L}V${h.y + h.h}H${h.x + h.w - L}`, `M${h.x + L} ${h.y + h.h}H${h.x}V${h.y + h.h - L}`,
  ];
  return <g fill="none" stroke-linecap="square">{bold && pts.map((p) => <path d={p} stroke="rgba(0,0,0,.45)" stroke-width={t + 8} />)}{pts.map((p) => <path d={p} stroke={bold ? 'url(#fgold)' : 'var(--gold)'} stroke-width={t} />)}</g>;
}

export function Frame({ preset, d, now, safe = 0 }: { preset: string; d: D; now: number; safe?: number }) {
  const L = frameLayout(preset, d);
  const bold = d.style !== 'flat';
  const rad = bold ? 22 : 10;
  const framed = L.holes.filter((h) => !h.plain);
  const showLabels = d.showLabels !== false;
  return (
    <div class={'frame ' + (bold ? 'bold' : 'flat') + ' fp-' + preset} style={safe ? `left:${-(safe * W) / 100}px;top:${-(safe * H) / 100}px` : undefined}>
      <svg class="fsvg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <defs>
          <linearGradient id="fbg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="var(--emerald)" /><stop offset=".45" stop-color="var(--deep)" /><stop offset="1" stop-color="var(--navy)" />
          </linearGradient>
          <linearGradient id="fgold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#fff3c4" /><stop offset=".35" stop-color="var(--gold2)" /><stop offset=".7" stop-color="var(--gold)" /><stop offset="1" stop-color="#7a5a0c" />
          </linearGradient>
          <radialGradient id="fglow" cx=".5" cy="0" r=".9">
            <stop offset="0" stop-color="var(--gold2)" stop-opacity=".28" /><stop offset="1" stop-color="var(--gold2)" stop-opacity="0" />
          </radialGradient>
        </defs>
        {L.backdrop && (
          <>
            <path fill-rule="evenodd" fill={bold ? 'url(#fbg)' : 'var(--deep)'} d={`M0 0H${W}V${H}H0Z ` + framed.map((h) => rr(h, rad)).join(' ')} />
            {bold && <path fill-rule="evenodd" fill="url(#fglow)" d={`M0 0H${W}V${H}H0Z ` + framed.map((h) => rr(h, rad)).join(' ')} />}
            {bold && <path d={`M0 ${H - 26} C${W * 0.3} ${H - 4} ${W * 0.62} ${H - 52} ${W} ${H - 20}V${H}H0Z`} fill="var(--red)" />}
            {bold && <path d={`M0 ${H - 34} C${W * 0.3} ${H - 14} ${W * 0.62} ${H - 62} ${W} ${H - 30}V${H - 20}C${W * 0.62} ${H - 52} ${W * 0.3} ${H - 4} 0 ${H - 26}Z`} fill="var(--navy)" />}
          </>
        )}
        {L.outline === 'frame' && !L.labelsOnly && framed.map((h) => bold ? (
          <g>
            <path d={rr({ x: h.x - 9, y: h.y - 9, w: h.w + 18, h: h.h + 18 }, rad + 9)} fill="none" stroke="rgba(0,0,0,.5)" stroke-width="8" />
            <path d={rr({ x: h.x - 5, y: h.y - 5, w: h.w + 10, h: h.h + 10 }, rad + 5)} fill="none" stroke="url(#fgold)" stroke-width="10" />
            <path d={rr({ x: h.x - 1, y: h.y - 1, w: h.w + 2, h: h.h + 2 }, rad)} fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2" />
          </g>
        ) : <path d={rr({ x: h.x - 2, y: h.y - 2, w: h.w + 4, h: h.h + 4 }, rad + 2)} fill="none" stroke="var(--gold)" stroke-width="4" />)}
        {L.outline === 'corners' && framed.map((h) => <Corners h={h} bold={bold} />)}
      </svg>

      {L.outline === 'animated' && framed.map((h) => (
        <div class={'fring ' + (bold ? 'b' : 'f')} style={`left:${h.x}px;top:${h.y}px;width:${h.w}px;height:${h.h}px;border-radius:${rad}px`}><i /></div>
      ))}

      {L.panels.map((p) => <PanelBody key={p.kind} p={p} d={d} now={now} bold={bold} />)}

      {preset === 'interview'
        ? L.holes.map((h, i) => <Label h={{ ...h, h: h.h + 96 }} bold={bold} text={s(d['name' + (i + 1)])} sub={s(d['title' + (i + 1)])} />)
        : showLabels && framed.map((h) => <Label h={h} bold={bold} text={h.label} />)}

      {preset === 'full' && d.logo !== false && <img class="flogo" src="/brand/logo.webp" alt="" style={`left:${L.holes[0].x + 26}px;top:${L.holes[0].y + 22}px`} />}
    </div>
  );
}
