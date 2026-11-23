// Browser side of the sync protocol, used by the overlay page and the control page.
// Connects to the server that delivered the page (cloud or Hub), so links never change.
// Displays keep the last state in localStorage and keep showing it through any network problem.
import { applyOps, newDoc, type Doc } from './state';
import type { ClientMsg, LinkStatus, Presence, ServerMsg, LogEntry } from './protocol';
import type { OutputId } from './types';

export type Status = 'connecting' | 'online' | 'offline';

export interface SyncOptions {
  role: 'display' | 'control';
  output?: OutputId;
  key?: string;
  cacheKey?: string;
  onChange: (doc: Doc) => void;
  onStatus?: (s: Status) => void;
  onPresence?: (p: Presence) => void;
  onLog?: (e: LogEntry) => void;
  onLinkStatus?: (s: (LinkStatus & { connected: boolean; at: number }) | null) => void;
  onError?: (message: string) => void;
}

type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type Send = DistOmit<ClientMsg, 'v'>;

export class Sync {
  doc: Doc = newDoc();
  /** server clock minus local clock, so timers agree on every screen */
  offset = 0;
  status: Status = 'connecting';
  private ws?: WebSocket;
  private retry = 500;
  private pingTimer?: ReturnType<typeof setInterval>;
  private closed = false;

  constructor(private o: SyncOptions) {
    if (o.cacheKey) {
      try {
        const c = localStorage.getItem(o.cacheKey);
        if (c) {
          const parsed = JSON.parse(c);
          if (parsed?.state?.v === 1) this.doc = parsed;
        }
      } catch { /* private mode or blocked storage: start empty */ }
    }
    this.o.onChange(this.doc);
    this.connect();
  }

  now = () => Date.now() + this.offset;

  private url() {
    const u = new URL('/ws', location.href);
    u.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    u.searchParams.set('role', this.o.role);
    if (this.o.output) u.searchParams.set('output', this.o.output);
    if (this.o.key) u.searchParams.set('k', this.o.key);
    return u.toString();
  }

  private setStatus(s: Status) {
    this.status = s;
    this.o.onStatus?.(s);
  }

  private connect() {
    if (this.closed) return;
    this.setStatus('connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url());
    } catch {
      return this.later();
    }
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 500;
      this.setStatus('online');
      this.ping();
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.ping(), 15_000);
    };
    ws.onmessage = (ev) => {
      let m: ServerMsg;
      try {
        m = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      this.receive(m);
    };
    ws.onclose = () => {
      clearInterval(this.pingTimer);
      if (this.ws === ws) this.later();
    };
    ws.onerror = () => ws.close();
  }

  private later() {
    this.setStatus('offline');
    const wait = this.retry;
    this.retry = Math.min(5000, this.retry * 2);
    setTimeout(() => this.connect(), wait);
  }

  private ping() {
    this.send({ t: 'ping', at: Date.now() });
  }

  private receive(m: ServerMsg) {
    switch (m.t) {
      case 'snapshot':
        this.doc = { state: m.state, clocks: m.clocks };
        this.offset = m.now - Date.now();
        this.changed();
        break;
      case 'patch':
        if (applyOps(this.doc, m.ops).length) this.changed();
        break;
      case 'pong': {
        // Half the round trip is the usual estimate of the one-way delay.
        const rtt = Date.now() - m.at;
        this.offset = m.now + rtt / 2 - Date.now();
        break;
      }
      case 'presence':
        this.o.onPresence?.(m.presence);
        break;
      case 'log':
        this.o.onLog?.(m.entry);
        break;
      case 'linkstatus':
        this.o.onLinkStatus?.(m.status);
        break;
      case 'error':
        this.o.onError?.(m.message);
        break;
    }
  }

  private changed() {
    if (this.o.cacheKey) {
      try {
        localStorage.setItem(this.o.cacheKey, JSON.stringify(this.doc));
      } catch { /* storage full or blocked: keep running from memory */ }
    }
    this.o.onChange(this.doc);
  }

  send(m: Send): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ v: 1, ...m }));
    return true;
  }

  close() {
    this.closed = true;
    this.ws?.close();
  }
}
