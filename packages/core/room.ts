// The room's rules, independent of where it runs (Cloudflare Durable Object now, the offline Hub in Phase 3).
import { Clock } from './hlc';
import type { ClientMsg, LogEntry } from './protocol';
import { applyOps, clearOps, hideOps, initialState, isItem, makeItem, newDoc, stepOps, takeOps, timerOps, type Doc } from './state';
import { TEMPLATES } from './templates';
import { OUTPUT_LABEL, type Op } from './types';
import { checkWrite } from './validate';

/** The one item the FreeShow link fills (fixed id, so every room and Hub agree). */
export const FREESHOW_ITEM = 'freeshow-scripture';

export interface Result {
  ops: Op[];
  log?: LogEntry;
  error?: string;
  /** the change can't be sent as a patch (a removed item was brought back): send everyone a fresh snapshot */
  resnapshot?: boolean;
}

export class RoomCore {
  doc: Doc;
  clock: Clock;
  constructor(node: string, doc?: Doc, now: () => number = Date.now) {
    this.doc = doc ?? newDoc();
    // Rooms saved before a part of the state existed get its defaults.
    if (!this.doc.state.link) this.doc.state.link = initialState().link;
    this.clock = new Clock(node, now);
    // Start the clock past everything already stored, so new writes always win over old ones.
    for (const h of Object.values(this.doc.clocks)) this.clock.observe(h);
    this.now = now;
  }
  private now: () => number;

  private name(itemId: string) {
    const it = this.doc.state.items[itemId];
    const t = it && TEMPLATES[it.template];
    const d = (it?.data ?? {}) as Record<string, unknown>;
    const detail = String(d.name || d.title || d.reference || d.heading || d.label || '').slice(0, 60);
    return t ? `${t.name}${detail ? ' (' + detail + ')' : ''}` : 'an item';
  }

  /** What the FreeShow link program read: a Scripture passage, or null (something else, nothing, or not understood).
   *  Fail safe: null never shows anything; in Follow mode it hides the FreeShow lower third. */
  fromLink(read: { reference: string; text: string; translation: string } | null): Result {
    const tick = () => this.clock.tick();
    const now = this.now();
    const applied: Op[] = [];
    const run = (ops: Op[]) => applied.push(...applyOps(this.doc, ops));
    let resnapshot = false;
    if (!isItem(this.doc.state.items[FREESHOW_ITEM])) {
      // Rooms from before it could not be deleted: lift the deletion mark so the link works again.
      const mark = '!items/' + FREESHOW_ITEM;
      if (this.doc.clocks[mark]) {
        delete this.doc.clocks[mark];
        resnapshot = true;
      }
      run([{ path: ['items', FREESHOW_ITEM], value: makeItem('scripture.freeshow', FREESHOW_ITEM, 'FreeShow link', -1), hlc: tick() }]);
    }
    const it = this.doc.state.items[FREESHOW_ITEM];
    if (!isItem(it)) return { ops: applied };
    const follow = this.doc.state.link.follow;
    let what = '';
    if (read) {
      const d = it.data as Record<string, unknown>;
      if (d.reference !== read.reference || d.text !== read.text || d.translation !== read.translation) {
        run([{ path: ['items', FREESHOW_ITEM, 'data'], value: { reference: read.reference, text: read.text, translation: read.translation, page: 0 }, hlc: tick() }]);
      }
      if (follow && it.state !== 'on') {
        run(takeOps(this.doc.state, FREESHOW_ITEM, tick, now));
        what = 'FreeShow link showed ' + read.reference;
      }
    } else if (follow && it.state === 'on') {
      run(hideOps(this.doc.state, FREESHOW_ITEM, tick));
      what = 'FreeShow link hid the Scripture (FreeShow moved on)';
    }
    return { ops: applied, log: what ? { at: now, who: 'FreeShow link', what } : undefined, resnapshot };
  }

  /** The link program went quiet: in Follow mode take the FreeShow lower third off, so nothing stale stays on air. */
  linkLost(): Result {
    const it = this.doc.state.items[FREESHOW_ITEM];
    if (!isItem(it) || !this.doc.state.link.follow || it.state !== 'on') return { ops: [] };
    const ops = applyOps(this.doc, hideOps(this.doc.state, FREESHOW_ITEM, () => this.clock.tick()));
    return { ops, log: { at: this.now(), who: 'FreeShow link', what: 'connection lost: Scripture hidden to be safe' } };
  }

  /** Runs one message from a control page. Returns the accepted ops (already applied). */
  handle(m: ClientMsg, who: string): Result {
    const tick = () => this.clock.tick();
    const now = this.now();
    const s = this.doc.state;
    let ops: Op[] = [];
    let what = '';
    switch (m.t) {
      case 'patch': {
        if (!Array.isArray(m.ops) || m.ops.length > 200) return { ops: [], error: 'Too many changes at once.' };
        for (const op of m.ops) {
          const ok = checkWrite(op?.path, op?.value, s.items, who);
          // Re-stamped with the room's clock: arrival order at the room decides between editors.
          if (ok) ops.push({ path: ok.path, value: ok.value, hlc: tick() });
        }
        if (!ops.length) return { ops: [], error: 'That change was not accepted.' };
        break;
      }
      case 'take':
        ops = takeOps(s, m.itemId, tick, now);
        what = 'showed ' + this.name(m.itemId);
        break;
      case 'hide': {
        if (m.output !== undefined && !(m.output in OUTPUT_LABEL)) return { ops: [] };
        ops = hideOps(s, m.itemId, tick, m.output);
        what = m.output ? `took ${this.name(m.itemId)} off ${OUTPUT_LABEL[m.output]}` : 'hid ' + this.name(m.itemId);
        break;
      }
      case 'clear':
        if (m.output !== 'all' && !(m.output in OUTPUT_LABEL)) return { ops: [] };
        ops = clearOps(s, m.output, tick);
        what = m.output === 'all' ? 'cleared every screen' : 'cleared ' + OUTPUT_LABEL[m.output];
        break;
      case 'step':
        ops = stepOps(s, m.itemId, m.dir === -1 ? -1 : 1, tick);
        break;
      case 'timer': {
        const value = Number(m.value ?? 0);
        if (!['start', 'pause', 'reset', 'add', 'set'].includes(m.action) || !Number.isFinite(value) || Math.abs(value) > 6 * 3600_000) return { ops: [] };
        ops = timerOps(s, m.action, value, tick, now);
        what = m.action === 'add' ? `timer ${value > 0 ? '+' : ''}${Math.round(value / 60_000)} min` : 'timer ' + m.action;
        break;
      }
      default:
        return { ops: [] };
    }
    const applied = applyOps(this.doc, ops);
    return { ops: applied, log: what && applied.length ? { at: now, who, what } : undefined };
  }
}
