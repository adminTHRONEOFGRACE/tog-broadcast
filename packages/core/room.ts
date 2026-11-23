// The room's rules, independent of where it runs (Cloudflare Durable Object now, the offline Hub in Phase 3).
import { Clock } from './hlc';
import type { ClientMsg, LogEntry } from './protocol';
import { applyOps, clearOps, hideOps, newDoc, stepOps, takeOps, timerOps, type Doc } from './state';
import { TEMPLATES } from './templates';
import { OUTPUT_LABEL, type Op } from './types';
import { checkWrite } from './validate';

export interface Result {
  ops: Op[];
  log?: LogEntry;
  error?: string;
}

export class RoomCore {
  doc: Doc;
  clock: Clock;
  constructor(node: string, doc?: Doc, now: () => number = Date.now) {
    this.doc = doc ?? newDoc();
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
      case 'hide':
        ops = hideOps(s, m.itemId, tick);
        what = 'hid ' + this.name(m.itemId);
        break;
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
