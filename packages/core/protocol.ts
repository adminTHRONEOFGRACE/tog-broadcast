// Sync protocol v1: JSON over WebSocket. Same messages for the cloud room and the Hub.
import type { Clocks } from './state';
import type { TimerAction } from './state';
import type { Op, OutputId, State } from './types';

export const PROTOCOL = 1;

export type Role = 'display' | 'control' | 'hub' | 'link';

/** Messages a client may send. Displays may send only ping. */
export type ClientMsg =
  | { v: 1; t: 'ping'; at: number }
  | { v: 1; t: 'patch'; ops: Op[] }
  | { v: 1; t: 'take'; itemId: string }
  | { v: 1; t: 'hide'; itemId: string; output?: OutputId }
  | { v: 1; t: 'clear'; output: OutputId | 'all' }
  | { v: 1; t: 'step'; itemId: string; dir: 1 | -1 }
  | { v: 1; t: 'timer'; action: TimerAction; value?: number }
  | { v: 1; t: 'hello'; name: string };

/** Messages from the FreeShow link program (role 'link'). */
export type LinkMsg =
  | { v: 1; t: 'ping'; at: number }
  | { v: 1; t: 'fs'; scripture: { reference: string; text: string; translation: string } | null }
  | { v: 1; t: 'linkstatus'; status: LinkStatus };

export interface LinkStatus {
  /** reading FreeShow: ok, or why not */
  freeshow: 'ok' | 'unreachable' | 'unauthorised' | 'not-understood';
  /** talking to OBS for the NDI switch */
  obs: 'ok' | 'off' | 'unreachable' | 'unauthorised' | 'source-missing';
  /** short detail for the operator, e.g. the FreeShow version problem */
  detail?: string;
  version: string;
  /** OBS's scene transitions, by name (link 1.2.0 and later) */
  transitions?: string[];
  /** the scene transition OBS is using now */
  transition?: string;
}

export interface Presence {
  displays: Partial<Record<OutputId, number>>;
  controls: string[];
}

export type ServerMsg =
  | { v: 1; t: 'snapshot'; state: State; clocks: Clocks; now: number }
  | { v: 1; t: 'patch'; ops: Op[]; now: number }
  | { v: 1; t: 'pong'; at: number; now: number }
  | { v: 1; t: 'presence'; presence: Presence }
  | { v: 1; t: 'log'; entry: LogEntry }
  | { v: 1; t: 'linkstatus'; status: (LinkStatus & { connected: boolean; at: number }) | null }
  | { v: 1; t: 'error'; message: string };

export interface LogEntry {
  at: number;
  who: string;
  what: string;
}

export const WRITE_TYPES = new Set(['patch', 'take', 'hide', 'clear', 'step', 'timer']);
