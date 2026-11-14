/**
 * UIState. In-memory sessions only (decision D-14): no snap_manageState, no logging. Each onTransaction gets
 * its own session and interface. A UI event is honoured only when its interface id, session id and nonce all
 * match a live, unexpired session, so a late response for tx A can never render into tx B's interface.
 */
import type { InboundPreviewBodyV1, PreviewRequestV1 } from './contracts/task6';
import type { SafePreviewDisplay } from './presentation';

export type View =
  | { kind: 'summary' }
  | { kind: 'tree'; page: number }
  | { kind: 'why' }
  | { kind: 'evidence' }
  | { kind: 'frame'; index: number }
  | { kind: 'proofs'; index: number }
  | { kind: 'claim'; index: number; claim: number }
  | { kind: 'source'; index: number };
export interface Session {
  sessionId: string;
  nonce: string;
  interfaceId?: string;
  createdAt: number;
  expiresAt: number;
  /** Null when the last attempt produced no usable preview (fallback panel shown). */
  display: SafePreviewDisplay | null;
  /** Kept in memory only for manual Retry; dropped with the session. */
  wire: InboundPreviewBodyV1;
  expected: PreviewRequestV1;
  view: View;
  /** Tree page last shown (for Back from a frame). */
  treePage: number;
}
export interface InterfaceContext {
  poa8: string;
  n: string;
  v: 1;
  [key: string]: string | number;
}
export type RandomBytes = (n: number) => Uint8Array;
const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export class SessionStore {
  private readonly sessions = new Map<string, Session>();
  constructor(
    private readonly opts: { maxSessions: number; ttlMs: number; random?: RandomBytes },
  ) {}
  private rand(n: number): string {
    const r = this.opts.random ?? ((k: number) => crypto.getRandomValues(new Uint8Array(k)));
    return hex(r(n));
  }
  size(): number {
    return this.sessions.size;
  }
  /** Expiry = min(Task 6 expiresAtIso, now + TTL). */
  expiryFor(display: SafePreviewDisplay | null, now: number): number {
    const cap = now + this.opts.ttlMs;
    const t = display ? Date.parse(display.expiresAtIso) : NaN;
    return Number.isFinite(t) ? Math.min(t, cap) : cap;
  }
  create(input: { display: SafePreviewDisplay | null; wire: InboundPreviewBodyV1; expected: PreviewRequestV1; now: number }): Session {
    for (const [k, s] of this.sessions) if (s.expiresAt <= input.now) this.sessions.delete(k);
    while (this.sessions.size >= this.opts.maxSessions) {
      const oldest = this.sessions.keys().next().value;
      if (oldest === undefined) break;
      this.sessions.delete(oldest);
    }
    const s: Session = {
      sessionId: this.rand(16),
      nonce: this.rand(16),
      createdAt: input.now,
      expiresAt: this.expiryFor(input.display, input.now),
      display: input.display,
      wire: input.wire,
      expected: input.expected,
      view: { kind: 'summary' },
      treePage: 0,
    };
    this.sessions.set(s.sessionId, s);
    return s;
  }
  bind(sessionId: string, interfaceId: string): void {
    const s = this.sessions.get(sessionId);
    if (s && s.interfaceId === undefined) s.interfaceId = interfaceId;
  }
  context(s: Session): InterfaceContext {
    return { poa8: s.sessionId, n: s.nonce, v: 1 };
  }
  /** Lookup with interface, nonce and expiry checks. Expired sessions are dropped and reported. */
  get(interfaceId: string, context: unknown, now: number): { session: Session } | { expired: true } | null {
    if (typeof context !== 'object' || context === null) return null;
    const c = context as Record<string, unknown>;
    if (typeof c.poa8 !== 'string' || typeof c.n !== 'string' || c.v !== 1) return null;
    const s = this.sessions.get(c.poa8);
    if (!s || s.interfaceId !== interfaceId || s.nonce !== c.n) return null;
    if (now >= s.expiresAt) {
      this.sessions.delete(s.sessionId);
      return { expired: true };
    }
    return { session: s };
  }
  /** Retry: drop the old display first (no old green), issue a new nonce. */
  reset(s: Session, display: SafePreviewDisplay | null, now: number): void {
    s.display = display;
    s.nonce = this.rand(16);
    s.createdAt = now;
    s.expiresAt = this.expiryFor(display, now);
    s.view = { kind: 'summary' };
    s.treePage = 0;
  }
  drop(sessionId: string): void {
    this.sessions.delete(sessionId);
  }
}
export const EVENT_RE = /^poa8:(summary|tree|why|evidence|retry|next|prev|frame:[0-9]{1,4}|proofs:[0-9]{1,4}|claim:[0-9]{1,4}:[0-9]{1,2}|source:[0-9]{1,4})$/;
export const isPreviewEventName = (name: unknown): name is string => typeof name === 'string' && EVENT_RE.test(name);
export type Action = { kind: 'view'; view: View } | { kind: 'retry' } | { kind: 'ignore' };
/** Validated button dispatch: bounds checked against the session's display; anything else is ignored. */
export function nextAction(s: Session, name: string, pageSize: number): Action {
  if (!isPreviewEventName(name)) return { kind: 'ignore' };
  const [, verb, a, b] = name.split(':') as [string, string, string?, string?];
  if (verb === 'retry') return { kind: 'retry' };
  const d = s.display;
  if (verb === 'summary') return { kind: 'view', view: { kind: 'summary' } };
  if (!d) return { kind: 'ignore' };
  const frames = d.frames.length;
  const pages = Math.max(1, Math.ceil(frames / pageSize));
  const idx = (v: string | undefined): number | null => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n < frames ? n : null;
  };
  switch (verb) {
    case 'tree':
      return { kind: 'view', view: { kind: 'tree', page: s.treePage } };
    case 'why':
      return { kind: 'view', view: { kind: 'why' } };
    case 'evidence':
      return { kind: 'view', view: { kind: 'evidence' } };
    case 'next':
      return s.view.kind === 'tree' && s.view.page + 1 < pages ? { kind: 'view', view: { kind: 'tree', page: s.view.page + 1 } } : { kind: 'ignore' };
    case 'prev':
      return s.view.kind === 'tree' && s.view.page > 0 ? { kind: 'view', view: { kind: 'tree', page: s.view.page - 1 } } : { kind: 'ignore' };
    case 'frame': {
      const i = idx(a);
      return i === null ? { kind: 'ignore' } : { kind: 'view', view: { kind: 'frame', index: i } };
    }
    case 'proofs': {
      const i = idx(a);
      return i === null ? { kind: 'ignore' } : { kind: 'view', view: { kind: 'proofs', index: i } };
    }
    case 'source': {
      const i = idx(a);
      return i === null ? { kind: 'ignore' } : { kind: 'view', view: { kind: 'source', index: i } };
    }
    case 'claim': {
      const i = idx(a);
      const c = Number(b);
      if (i === null || !Number.isInteger(c) || c < 0) return { kind: 'ignore' };
      const f = d.frames[i];
      return f && c < f.claims.length ? { kind: 'view', view: { kind: 'claim', index: i, claim: c } } : { kind: 'ignore' };
    }
    default:
      return { kind: 'ignore' };
  }
}
