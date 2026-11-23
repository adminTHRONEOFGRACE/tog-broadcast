// Durable Object "OverlayRoom": holds the live state and fans every change out to all screens over WebSocket.
// Uses hibernation, so an idle room costs nothing while OBS sits connected for hours.
import { DurableObject } from 'cloudflare:workers';
import { RoomCore } from '../../../packages/core/room';
import { WRITE_TYPES, type ClientMsg, type LogEntry, type Presence, type ServerMsg } from '../../../packages/core/protocol';
import type { Doc } from '../../../packages/core/state';
import { OUTPUTS, type OutputId } from '../../../packages/core/types';

interface Tag {
  role: 'display' | 'control';
  output?: OutputId;
  who: string;
}

export type Links = Record<OutputId, string>;

const randomKey = () => {
  const b = crypto.getRandomValues(new Uint8Array(16)); // 128-bit
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
};

export class OverlayRoom extends DurableObject {
  private core?: RoomCore;
  private links?: Links;
  private log: LogEntry[] = [];

  private async load() {
    if (this.core) return;
    const [doc, links, log] = await Promise.all([
      this.ctx.storage.get<Doc>('doc'), this.ctx.storage.get<Links>('links'), this.ctx.storage.get<LogEntry[]>('log'),
    ]);
    this.core = new RoomCore('cloud', doc);
    this.log = log ?? [];
    if (!links) {
      this.links = { obs: randomKey(), freeshow: randomKey(), stage: randomKey() };
      await this.ctx.storage.put('links', this.links);
    } else this.links = links;
  }

  async getLinks(): Promise<Links> {
    await this.load();
    return this.links!;
  }

  /** New key for one output: its old link stops working at once. */
  async rotate(output: OutputId): Promise<Links> {
    await this.load();
    this.links![output] = randomKey();
    await this.ctx.storage.put('links', this.links);
    for (const ws of this.ctx.getWebSockets()) {
      const t = ws.deserializeAttachment() as Tag;
      if (t.role === 'display' && t.output === output) ws.close(4001, 'Link changed');
    }
    this.presence();
    return this.links!;
  }

  async activity(): Promise<LogEntry[]> {
    await this.load();
    return this.log.slice(-200).reverse();
  }

  async fetch(req: Request): Promise<Response> {
    await this.load();
    const url = new URL(req.url);
    const role = url.searchParams.get('role');
    const output = url.searchParams.get('output') as OutputId;
    let tag: Tag;
    if (role === 'display') {
      // Display links are read-only and need the current key for their output.
      if (!OUTPUTS.includes(output) || url.searchParams.get('k') !== this.links![output]) return new Response('Unknown link', { status: 403 });
      tag = { role: 'display', output, who: output };
    } else if (role === 'control') {
      // The Worker has already checked sign-in and passes the email in this header.
      const who = req.headers.get('X-Who');
      if (!who) return new Response('Sign in first', { status: 401 });
      tag = { role: 'control', who };
    } else return new Response('Bad request', { status: 400 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [tag.role]);
    server.serializeAttachment(tag);
    this.sendTo(server, { v: 1, t: 'snapshot', state: this.core!.doc.state, clocks: this.core!.doc.clocks, now: Date.now() });
    this.presence();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    await this.load();
    const tag = ws.deserializeAttachment() as Tag;
    if (typeof raw !== 'string' || raw.length > 256_000) return;
    let m: ClientMsg;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (m?.v !== 1) return;
    if (m.t === 'ping') return this.sendTo(ws, { v: 1, t: 'pong', at: Number(m.at) || 0, now: Date.now() });
    if (!WRITE_TYPES.has(m.t)) return;
    if (tag.role !== 'control') return this.sendTo(ws, { v: 1, t: 'error', message: 'This link is display-only.' });
    const res = this.core!.handle(m, tag.who);
    if (res.error) this.sendTo(ws, { v: 1, t: 'error', message: res.error });
    if (!res.ops.length) return;
    await this.ctx.storage.put('doc', this.core!.doc);
    this.broadcast({ v: 1, t: 'patch', ops: res.ops, now: Date.now() });
    if (res.log) {
      this.log.push(res.log);
      if (this.log.length > 500) this.log = this.log.slice(-300);
      await this.ctx.storage.put('log', this.log);
      this.broadcast({ v: 1, t: 'log', entry: res.log }, 'control');
    }
  }

  async webSocketClose(ws: WebSocket) {
    try { ws.close(); } catch { /* already closed */ }
    this.presence();
  }

  async webSocketError() {
    this.presence();
  }

  private sendTo(ws: WebSocket, m: ServerMsg) {
    try {
      ws.send(JSON.stringify(m));
    } catch { /* closing */ }
  }

  private broadcast(m: ServerMsg, tag?: string) {
    const s = JSON.stringify(m);
    for (const ws of this.ctx.getWebSockets(tag)) {
      try { ws.send(s); } catch { /* closing */ }
    }
  }

  private presence() {
    const p: Presence = { displays: {}, controls: [] };
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const t = ws.deserializeAttachment() as Tag;
      if (t.role === 'display' && t.output) p.displays[t.output] = (p.displays[t.output] ?? 0) + 1;
      if (t.role === 'control' && !p.controls.includes(t.who)) p.controls.push(t.who);
    }
    this.broadcast({ v: 1, t: 'presence', presence: p }, 'control');
  }
}
