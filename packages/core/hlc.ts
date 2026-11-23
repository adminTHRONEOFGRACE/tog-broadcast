// Hybrid Logical Clock. Encoded as a string that sorts correctly as text:
//   <13-digit wall ms>.<5-digit counter>.<node id>
// Last writer wins per field by comparing these strings.

export type HLC = string;

export const HLC_ZERO: HLC = '0000000000000.00000.0';

const pad = (n: number, w: number) => String(n).padStart(w, '0');

export function encode(ms: number, counter: number, node: string): HLC {
  return `${pad(ms, 13)}.${pad(counter, 5)}.${node}`;
}

export function decode(h: HLC): { ms: number; counter: number; node: string } {
  const [ms, counter, ...rest] = h.split('.');
  return { ms: Number(ms), counter: Number(counter), node: rest.join('.') };
}

export const compare = (a: HLC, b: HLC) => (a < b ? -1 : a > b ? 1 : 0);

/** A clock for one node (a control page, the cloud room or a Hub). */
export class Clock {
  private ms = 0;
  private counter = 0;
  constructor(readonly node: string, private now: () => number = Date.now) {}

  /** A new timestamp for a local change. */
  tick(): HLC {
    const wall = this.now();
    if (wall > this.ms) {
      this.ms = wall;
      this.counter = 0;
    } else {
      this.counter++;
    }
    return encode(this.ms, this.counter, this.node);
  }

  /** Move forward past a timestamp seen from another node. */
  observe(h: HLC): void {
    const r = decode(h);
    const wall = this.now();
    const max = Math.max(wall, this.ms, r.ms);
    if (max === this.ms && max === r.ms) this.counter = Math.max(this.counter, r.counter) + 1;
    else if (max === this.ms) this.counter++;
    else if (max === r.ms) this.counter = r.counter + 1;
    else this.counter = 0;
    this.ms = max;
  }
}
