// UK (Europe/London) wall time to an instant, correct across the March and October clock changes.

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function parts(ms: number) {
  const p: Record<string, number> = {};
  for (const x of fmt.formatToParts(new Date(ms))) if (x.type !== 'literal') p[x.type] = Number(x.value);
  return p;
}

/** London's offset from UTC at an instant, in ms (0 in winter, 3 600 000 in summer). */
export function londonOffset(ms: number): number {
  const p = parts(ms);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** "2026-11-29T10:30" (London time) to ms since epoch. NaN if it can't be read. */
export function londonToEpoch(local: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(local || '');
  if (!m) return NaN;
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // Two passes settle the offset on either side of a clock change.
  let t = asUtc - londonOffset(asUtc);
  t = asUtc - londonOffset(t);
  return t;
}

/** Today's date in London as YYYY-MM-DD. */
export function londonDate(ms: number): string {
  const p = parts(ms);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** "12:40" today (London) to ms. */
export function londonTimeToday(hhmm: string, now: number): number {
  return /^\d{1,2}:\d{2}$/.test(hhmm || '') ? londonToEpoch(`${londonDate(now)}T${hhmm.padStart(5, '0')}`) : NaN;
}
