// Control page: /control. Signed in with Cloudflare Access (cloud) or the Hub PIN (Phase 3).
import { render as mount } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './control.css';
import { Sync, type Status } from '../core/client';
import type { LinkStatus, LogEntry, Presence } from '../core/protocol';
import { FREESHOW_ITEM } from '../core/room';
import { isItem, makeItem, type Doc } from '../core/state';
import { CATEGORIES, TEMPLATE_LIST, TEMPLATES, type Field } from '../core/templates';
import { fmt, timerView } from '../core/timer';
import { OUTPUT_LABEL, OUTPUTS, type Item, type OutputId } from '../core/types';

type Links = Record<OutputId, string>;
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
const label = (it: Item) => {
  const d = it.data as Record<string, unknown>;
  const detail = String(d.name || d.title || d.reference || d.heading || d.label || d.song || '').trim();
  return detail || TEMPLATES[it.template]?.name || it.template;
};
const initials = (e: string) => e.split(/[@.\s]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

function FieldInput({ f, value, onInput }: { f: Field; value: unknown; onInput: (v: unknown) => void }) {
  const id = 'f-' + f.key;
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

function TimerPanel({ doc, sync, now }: { doc: Doc; sync: Sync; now: number }) {
  const t = doc.state.timer;
  const tv = timerView(t, now);
  const [mins, setMins] = useState(String(Math.round(t.durationMs / 60_000)));
  const shown = tv.phase === 'over' ? fmt(-tv.remainingMs, true) : fmt(Math.max(0, tv.remainingMs));
  const send = (action: 'start' | 'pause' | 'reset' | 'add' | 'set', value = 0) => sync.send({ t: 'timer', action, value });
  return (
    <section class="timer" aria-label="Speaker timer">
      <h2>Speaker timer</h2>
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
    <section class="timer" aria-label="FreeShow link">
      <h2>FreeShow Scripture</h2>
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

      <h3>Activity</h3>
      <ul class="log">{log.length ? log.slice(0, 60).map((e) => <li><time>{new Date(e.at).toLocaleTimeString('en-GB', { timeZone: 'Europe/London' })}</time>{e.who} {e.what}</li>) : <li>Nothing yet.</li>}</ul>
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
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown> | null>(null);
  const [liveTyping, setLiveTyping] = useState(false);
  const [find, setFind] = useState('');
  const [toast, setToast] = useState('');
  const [now, setNow] = useState(Date.now());
  const dlg = useRef<HTMLDialogElement>(null);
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

  const items = useMemo(() => (doc ? Object.values(doc.state.items).filter(isItem).sort((a, b) => a.order - b.order) : []), [doc]);
  const it = sel && doc && isItem(doc.state.items[sel]) ? doc.state.items[sel] : undefined;
  const tpl = it ? TEMPLATES[it.template] : undefined;

  // The editor works on a draft; it goes on air with Save (or as you type, if switched on).
  useEffect(() => { setDraft(it ? { ...it.data } : null); }, [sel, it && JSON.stringify(it.data)]);

  const add = (key: string) => {
    const id = newId();
    const order = items.length ? items[items.length - 1].order + 1 : 1;
    const item = makeItem(key, id, me, order);
    if (sync.send({ t: 'patch', ops: [{ path: ['items', id], value: item, hlc: '' }] })) setSel(id);
    else setToast('Not connected. Wait for “Online” and try again.');
  };
  const saveData = (d = draft) => it && d && sync.send({ t: 'patch', ops: [{ path: ['items', it.id, 'data'], value: d, hlc: '' }] });
  const edit = (k: string, v: unknown) => {
    const d = { ...(draft ?? {}), [k]: v };
    setDraft(d);
    if (liveTyping) saveData(d);
  };
  const dirty = !!(it && draft && JSON.stringify(draft) !== JSON.stringify(it.data));
  const take = (id: string) => {
    if (id === sel && dirty) saveData();
    sync.send({ t: 'take', itemId: id });
  };
  const hide = (id: string) => sync.send({ t: 'hide', itemId: id });
  const step = (dir: 1 | -1) => it && sync.send({ t: 'step', itemId: it.id, dir });
  const remove = (id: string) => {
    if (!confirm('Delete this item from the list?')) return;
    sync.send({ t: 'patch', ops: [{ path: ['items', id], value: null, hlc: '' }] });
    if (sel === id) setSel(null);
  };

  // Hotkeys (laptop): Space = Show / Next, Esc = Hide, ←/→ = Prev/Next, 1–9 = pick an item.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || dlg.current?.open) return;
      if (e.key === ' ' && it) { e.preventDefault(); it.state === 'on' && tpl?.step ? step(1) : take(it.id); }
      else if (e.key === 'Escape' && it) hide(it.id);
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (/^[1-9]$/.test(e.key) && items[Number(e.key) - 1]) setSel(items[Number(e.key) - 1].id);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const screens = Object.values(presence.displays).reduce((a, b) => a + (b ?? 0), 0);
  const q = find.trim().toLowerCase();
  // #228 is filled by the FreeShow link and run from its own panel, so it isn't offered here.
  const gallery = TEMPLATE_LIST.filter((t) => t.key !== 'scripture.freeshow').filter((t) => !q || t.name.toLowerCase().includes(q) || t.nums.some((n) => String(n) === q));
  const cats = [...new Set(gallery.map((t) => t.category))].sort((a, b) => a - b);

  if (!doc) return null;
  return (
    <>
      <header class="top">
        <img src="/brand/logo.webp" alt="" width="80" height="40" />
        <h1>Broadcast control</h1>
        <span class={'conn ' + status} role="status"><i />{status === 'online' ? 'Online' : status === 'connecting' ? 'Connecting…' : 'Offline – retrying'} · {screens} screen{screens === 1 ? '' : 's'} connected</span>
        <div class="who" aria-label="Who is controlling">{presence.controls.map((c) => <span class="av" title={c}>{initials(c)}</span>)}</div>
        <button class="btn" onClick={() => dlg.current?.showModal()}>Settings</button>
      </header>

      <section class="previews" aria-label="What each screen is showing">
        {OUTPUTS.map((o) => (
          <div class={'pv' + (doc.state.outputs[o].enabled ? '' : ' off')}>
            <div class="frame">{links && <iframe src={`/o/${o}?k=${links[o]}`} title={OUTPUT_LABEL[o] + ' preview'} loading="lazy" tabIndex={-1} />}</div>
            <div class="bar"><b>{OUTPUT_LABEL[o]}</b><small>{presence.displays[o] ? `${presence.displays[o]} connected` : 'not connected'}</small>
              <button class="btn sm hide" onClick={() => sync.send({ t: 'clear', output: o })}>Clear {OUTPUT_LABEL[o]}</button></div>
          </div>
        ))}
      </section>

      <div class="main">
        <nav class="col" aria-label="Templates">
          <h2>Templates</h2>
          <input class="search" type="search" placeholder="Find a template or number" value={find} onInput={(e) => setFind(e.currentTarget.value)} aria-label="Find a template" />
          {cats.map((c) => (
            <div class="cat">
              <h3>{c}. {CATEGORIES[c]}</h3>
              {gallery.filter((t) => t.category === c).map((t) => (
                <button class="tpl" onClick={() => add(t.key)} title={'Add “' + t.name + '” to the list'}>
                  <span class="n">#{t.nums.join('/')}</span>{t.name}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <main class="col" aria-label="Edit">
          {it && tpl && draft ? (
            <>
              <div class="editorhead">
                <h3>{tpl.name}</h3>
                <span class={'state ' + it.state}>{it.state === 'on' ? 'On screen' : 'Not showing'}</span>
              </div>
              <Targets it={it} sync={sync} />
              <div class="actions">
                <button class="btn show" onClick={() => take(it.id)} title="Show on the switched-on screens (Space)">SHOW</button>
                <button class="btn hide" onClick={() => hide(it.id)} title="Hide (Esc)">Hide</button>
                {tpl.step && <><button class="btn" onClick={() => step(-1)} title="Previous (←)">◀ Prev</button><button class="btn" onClick={() => step(1)} title="Next (→)">Next ▶</button></>}
                <button class="btn" disabled={!dirty} onClick={() => saveData()}>{dirty ? 'Save changes' : 'Saved'}</button>
              </div>
              <label class="row" style="margin-bottom:14px;gap:8px"><input type="checkbox" checked={liveTyping} onChange={(e) => setLiveTyping(e.currentTarget.checked)} style="width:22px;height:22px" />Update on air as I type</label>
              {tpl.fields.map((f) => <FieldInput f={f} value={draft[f.key]} onInput={(v) => edit(f.key, v)} />)}
              {it.template === 'bar.copyright' && !doc.state.settings.ccliLicence && <p class="note">Add the church's CCLI licence number in Settings so it shows on this bar.</p>}
              {it.template.startsWith('timer.') && <p class="note">All speaker timers share the one timer on the right. Start, pause and add time there.</p>}
            </>
          ) : (
            <p class="empty">Pick a template on the left to add it, or choose an item from the list.</p>
          )}
        </main>

        <aside class="col" aria-label="Running list">
          <FreeShowPanel doc={doc} sync={sync} st={linkSt} select={() => setSel(FREESHOW_ITEM)} />
          <TimerPanel doc={doc} sync={sync} now={now} />
          <h2>Items</h2>
          {items.length === 0 && <p class="empty">No items yet.</p>}
          <ol class="items">
            {items.map((x, i) => (
              <li class={x.state === 'on' ? 'on' : ''} aria-current={x.id === sel}>
                <button class="t" onClick={() => setSel(x.id)}><span class="k">{i < 9 ? i + 1 : ''}</span><b>{label(x)}</b><span class={'state ' + x.state}>{x.state === 'on' ? 'On' : ''}</span></button>
                <div class="r">
                  <Targets it={x} sync={sync} small />
                  {x.state === 'on' ? <button class="btn sm hide" onClick={() => hide(x.id)}>Hide</button> : <button class="btn sm show" style="min-width:0;font-size:14px" onClick={() => take(x.id)}>Show</button>}
                  <button class="btn sm ghost" onClick={() => remove(x.id)} aria-label={'Delete ' + label(x)}>✕</button>
                </div>
              </li>
            ))}
          </ol>
        </aside>
      </div>

      <footer class="clearbar">
        {OUTPUTS.map((o) => <button class="btn hide" onClick={() => sync.send({ t: 'clear', output: o })}>Clear {OUTPUT_LABEL[o]}</button>)}
        <button class="btn clearall" onClick={() => sync.send({ t: 'clear', output: 'all' })}>CLEAR ALL</button>
      </footer>

      <dialog ref={dlg} aria-label="Settings" onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
        <Settings doc={doc} sync={sync} links={links} setLinks={setLinks} log={log} close={() => dlg.current?.close()} />
      </dialog>
      {toast && <div class="toast" role="alert">{toast}</div>}
    </>
  );
}

mount(<App />, document.getElementById('app')!);
