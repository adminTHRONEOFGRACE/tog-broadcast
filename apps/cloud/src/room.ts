// Durable Object "OverlayRoom": holds the live state and fans every change out to all screens over WebSocket.
// Uses hibernation, so an idle room costs nothing while OBS sits connected for hours.
import { DurableObject } from 'cloudflare:workers';
import { RoomCore, type Result } from '../../../packages/core/room';
import { WRITE_TYPES, type ClientMsg, type LinkMsg, type LinkStatus, type LogEntry, type Presence, type ServerMsg } from '../../../packages/core/protocol';
import type { Doc } from '../../../packages/core/state';
import { OUTPUTS, type OutputId } from '../../../packages/core/types';

interface Tag {
  role: 'display' | 'control' | 'link';
  output?: OutputId;
  who: string;
}

export type Links = Record<OutputId, string>;

const sha256 = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, '0')).join('');
const LINK_SILENT_MS = 10_000;

const randomKey = () => {
  const b = crypto.getRandomValues(new Uint8Array(16)); // 128-bit
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
};

export class OverlayRoom extends DurableObject {
  private core?: RoomCore;
  private links?: Links;
  private log: LogEntry[] = [];
  private linkStatus: (LinkStatus & { connected: boolean; at: number }) | null = null;
  private linkSeen = 0;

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

  /** A new token for the FreeShow link program. Shown once; only its SHA-256 is kept. Replaces any old one. */
  async newLinkToken(): Promise<string> {
    const token = 'tog_link_' + randomKey() + randomKey();
    await this.ctx.storage.put('linkTokenHash', await sha256(token));
    for (const ws of this.ctx.getWebSockets('link')) ws.close(4001, 'Token replaced');
    return token;
  }

  async revokeLinkToken(): Promise<void> {
    await this.ctx.storage.delete('linkTokenHash');
    for (const ws of this.ctx.getWebSockets('link')) ws.close(4001, 'Token revoked');
    await this.lostLink();
  }

  async linkTokenExists(): Promise<boolean> {
    return !!(await this.ctx.storage.get<string>('linkTokenHash'));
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
    } else if (role === 'link') {
      // The FreeShow link program on the church computer: its own revocable token, checked by hash.
      const hash = await this.ctx.storage.get<string>('linkTokenHash');
      const given = url.searchParams.get('t') || '';
      if (!hash || !given || (await sha256(given)) !== hash) return new Response('Unknown link token', { status: 403 });
      for (const old of this.ctx.getWebSockets('link')) old.close(4002, 'Replaced by a newer connection');
      tag = { role: 'link', who: 'FreeShow link' };
    } else return new Response('Bad request', { status: 400 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [tag.role]);
    server.serializeAttachment(tag);
    this.sendTo(server, { v: 1, t: 'snapshot', state: this.core!.doc.state, clocks: this.core!.doc.clocks, now: Date.now() });
    if (tag.role === 'control') this.sendTo(server, { v: 1, t: 'linkstatus', status: this.linkStatus });
    if (tag.role === 'link') {
      this.linkSeen = Date.now();
      await this.ctx.storage.setAlarm(Date.now() + LINK_SILENT_MS);
    }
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
    if (m.t === 'ping') {
      if (tag.role === 'link') this.linkSeen = Date.now();
      return this.sendTo(ws, { v: 1, t: 'pong', at: Number(m.at) || 0, now: Date.now() });
    }
    if (tag.role === 'link') return this.fromLink(m as unknown as LinkMsg);
    if (!WRITE_TYPES.has(m.t)) return;
    if (tag.role !== 'control') return this.sendTo(ws, { v: 1, t: 'error', message: 'This link is display-only.' });
    const res = this.core!.handle(m, tag.who);
    if (res.error) this.sendTo(ws, { v: 1, t: 'error', message: res.error });
    await this.commit(res);
  }

  /** Save, send the changes to every screen, and log. */
  private async commit(res: Result) {
    if (!res.ops.length) return;
    await this.ctx.storage.put('doc', this.core!.doc);
    if (res.resnapshot) this.broadcast({ v: 1, t: 'snapshot', state: this.core!.doc.state, clocks: this.core!.doc.clocks, now: Date.now() });
    else this.broadcast({ v: 1, t: 'patch', ops: res.ops, now: Date.now() });
    if (res.log) {
      this.log.push(res.log);
      if (this.log.length > 500) this.log = this.log.slice(-300);
      await this.ctx.storage.put('log', this.log);
      this.broadcast({ v: 1, t: 'log', entry: res.log }, 'control');
    }
  }

  private async fromLink(m: LinkMsg) {
    this.linkSeen = Date.now();
    if (m.t === 'linkstatus') {
      const st = m.status || ({} as LinkStatus);
      const pick = <T extends string>(v: unknown, ok: readonly T[], dflt: T): T => (ok.includes(v as T) ? (v as T) : dflt);
      this.linkStatus = {
        freeshow: pick(st.freeshow, ['ok', 'unreachable', 'unauthorised', 'not-understood'] as const, 'not-understood'),
        obs: pick(st.obs, ['ok', 'off', 'unreachable', 'unauthorised', 'source-missing'] as const, 'off'),
        detail: typeof st.detail === 'string' ? st.detail.slice(0, 200) : undefined,
        version: typeof st.version === 'string' ? st.version.slice(0, 20) : '',
        transitions: Array.isArray(st.transitions) ? st.transitions.filter((t): t is string => typeof t === 'string' && !!t.trim()).slice(0, 40).map((t) => t.slice(0, 80)) : undefined,
        transition: typeof st.transition === 'string' ? st.transition.slice(0, 80) : undefined,
        connected: true, at: Date.now(),
      };
      this.broadcast({ v: 1, t: 'linkstatus', status: this.linkStatus }, 'control');
      return;
    }
    if (m.t !== 'fs') return;
    // Check everything the program sends: strings only, sizes capped. Anything odd counts as "nothing on screen".
    const sc = m.scripture;
    const ok = sc && typeof sc === 'object' && typeof sc.reference === 'string' && typeof sc.text === 'string' && sc.reference.trim() && sc.text.trim()
      && sc.reference.length <= 80 && sc.text.length <= 4000;
    const read = ok ? { reference: sc!.reference.trim(), text: sc!.text.trim(), translation: typeof sc!.translation === 'string' ? sc!.translation.slice(0, 20) : '' } : null;
    await this.commit(this.core!.fromLink(read));
  }

  private async lostLink() {
    await this.load();
    if (this.linkStatus) this.linkStatus = { ...this.linkStatus, connected: false, at: Date.now() };
    this.broadcast({ v: 1, t: 'linkstatus', status: this.linkStatus }, 'control');
    await this.commit(this.core!.linkLost());
  }

  /** Watchdog: a link that stops talking for 10 s is treated as gone (fail safe). */
  async alarm() {
    await this.load();
    const open = this.ctx.getWebSockets('link').filter((w) => w.readyState === WebSocket.OPEN);
    if (!open.length) return this.lostLink();
    if (this.linkSeen && Date.now() - this.linkSeen > LINK_SILENT_MS) {
      for (const w of open) w.close(4003, 'Silent too long');
      return this.lostLink();
    }
    // After a restart linkSeen is 0: give the open link one more period to speak.
    if (!this.linkSeen) this.linkSeen = Date.now();
    await this.ctx.storage.setAlarm(Date.now() + LINK_SILENT_MS);
  }

  async webSocketClose(ws: WebSocket) {
    try { ws.close(); } catch { /* already closed */ }
    const t = ws.deserializeAttachment() as Tag;
    if (t?.role === 'link' && !this.ctx.getWebSockets('link').some((w) => w !== ws && w.readyState === WebSocket.OPEN)) await this.lostLink();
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
