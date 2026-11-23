// Timer maths shared by every timer view (#116, #117, #118, #218–227).
import type { TimerState } from './types';

export type Phase = 'idle' | 'ok' | 'warn5' | 'warn2' | 'warn1' | 'grace' | 'over';

export interface TimerView {
  /** ms left until zero (negative after zero) */
  remainingMs: number;
  elapsedMs: number;
  phase: Phase;
  /** ms into the overtime (after grace), 0 before */
  overMs: number;
  /** ms left in the grace period, 0 outside it */
  graceLeftMs: number;
}

export function timerView(t: TimerState, now: number): TimerView {
  const elapsed = t.running ? t.elapsedMs + (now - t.startedAt) : t.elapsedMs;
  // #220 counts to a clock time instead of a duration.
  const remaining = t.untilMs ? t.untilMs - now : t.durationMs - elapsed;
  const started = t.running || elapsed > 0 || !!t.untilMs;
  let phase: Phase = 'ok';
  let overMs = 0;
  let graceLeftMs = 0;
  if (!started) phase = 'idle';
  else if (remaining > 5 * 60_000) phase = 'ok';
  else if (remaining > 2 * 60_000) phase = 'warn5';
  else if (remaining > 60_000) phase = 'warn2';
  else if (remaining > 0) phase = 'warn1';
  else if (-remaining < t.graceMs) {
    phase = 'grace';
    graceLeftMs = t.graceMs + remaining;
  } else {
    phase = 'over';
    overMs = -remaining - t.graceMs;
  }
  return { remainingMs: remaining, elapsedMs: elapsed, phase, overMs, graceLeftMs };
}

/** 5:07, 1:02:03, or -0:12 */
export function fmt(ms: number, signed = false): string {
  const neg = ms < 0;
  // Count down shows a second as soon as it starts (ceil); a count up shows whole seconds passed (floor).
  const total = neg ? Math.floor(-ms / 1000) : Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const body = (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + ':' + String(s).padStart(2, '0');
  return (neg ? '-' : signed ? '+' : '') + body;
}
