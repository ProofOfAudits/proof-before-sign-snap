/**
 * Task 8 handler wiring: previewTransaction() for onTransaction and handlePreviewInput() for onUserInput.
 * Never throws to MetaMask, never signs or sends, never writes snap_manageState, never logs tx data.
 * One Task 6 request per onTransaction; Retry is a user button only.
 */
import type { Task8Config } from './config';
import { verifyPreview } from './integrity';
import { normalizeSnapTx } from './normalize';
import { toDisplay, type SafePreviewDisplay } from './presentation';
import { SessionStore, isPreviewEventName, nextAction, type Session, type View } from './session';
import { requestPreview, type TransportOptions } from './transport';
import type { El } from './ui/common';
import { fallbackScreen, type FallbackKind } from './ui/Fallback';
import { frameScreen, sourceScreen } from './ui/Frame';
import { claimScreen, evidenceScreen, proofsScreen } from './ui/Proof';
import { summaryScreen } from './ui/Summary';
import { treeScreen } from './ui/Tree';
import { whyScreen } from './ui/Why';

export interface SnapLike {
  request(args: { method: string; params?: unknown }): Promise<unknown>;
}
export interface PreviewDeps {
  config: Task8Config;
  snap?: SnapLike | undefined;
  fetchImpl?: TransportOptions['fetchImpl'];
  now?: () => number;
  store?: SessionStore;
}
let defaultStore: SessionStore | undefined;
function storeOf(deps: PreviewDeps): SessionStore {
  if (deps.store) return deps.store;
  defaultStore ??= new SessionStore({ maxSessions: deps.config.maxSessions, ttlMs: deps.config.sessionTtlMs });
  return defaultStore;
}
const nowOf = (deps: PreviewDeps): number => (deps.now ?? (() => Date.now()))();

/** ERC-4337 EntryPoint v0.6 and v0.7 addresses (lowercase). */
const ENTRYPOINTS = new Set(['0x5ff137d4b0fdcd49dca30c7cf57e578a026d2789', '0x0000000071727de22e5e9d8baf0edac6f37da032']);
export function inputNotes(expected: Session['expected']): string[] {
  const notes: string[] = [];
  if (expected.tx.authorizationList !== undefined) notes.push('EIP-7702 authorization present: delegated code is not verified by this preview.');
  if (expected.tx.to && ENTRYPOINTS.has(expected.tx.to)) notes.push('ERC-4337 EntryPoint: UserOperation contents are not interpreted; only the outer transaction is simulated.');
  return notes;
}
type Attempt = { display: SafePreviewDisplay } | { fallback: FallbackKind };
async function attempt(deps: PreviewDeps, s: Pick<Session, 'wire' | 'expected'>, chainName: string): Promise<Attempt> {
  const opts: TransportOptions = { previewUrl: deps.config.previewUrl, deadlineMs: deps.config.deadlineMs, maxBytes: deps.config.maxResponseBytes };
  if (deps.fetchImpl) opts.fetchImpl = deps.fetchImpl;
  if (deps.now) opts.now = deps.now;
  const r = await requestPreview(s.wire, opts);
  if (r.kind === 'http' && r.status >= 400 && r.status < 500 && r.status !== 429) return { fallback: 'rejected' };
  if (r.kind !== 'ok') return { fallback: r.kind };
  const gate = verifyPreview(r.body, { expected: s.expected, now: nowOf(deps), maxFrames: deps.config.maxFrames });
  if (gate.status === 'invalid') {
    const c = gate.failures[0];
    const known: FallbackKind[] = ['SCHEMA_INCOMPATIBLE', 'SCHEMA_INVALID', 'INPUT_HASH_MISMATCH', 'CHAIN_MISMATCH', 'PREVIEW_EXPIRED'];
    return { fallback: c && (known as string[]).includes(c) ? (c as FallbackKind) : 'SCHEMA_INVALID' };
  }
  const display = toDisplay(gate, { chainCaip2: s.expected.chainId.caip2, chainName, authorizationListPresent: s.expected.tx.authorizationList !== undefined });
  if (!display) return { fallback: 'SCHEMA_INVALID' };
  display.inputNotes = inputNotes(s.expected);
  return { display };
}
/** Renders the session's current view; any out-of-range view falls back to the summary. */
export function renderView(s: Session, cfg: Task8Config): El {
  const fixture = cfg.local;
  const d = s.display;
  if (!d) return fallbackScreen('network', { retryable: true, fixture });
  const v: View = s.view;
  const f = 'index' in v ? d.frames[v.index] : undefined;
  switch (v.kind) {
    case 'tree':
      return treeScreen(d, v.page, cfg.pageSize, fixture);
    case 'why':
      return whyScreen(d, fixture);
    case 'evidence':
      return evidenceScreen(d, fixture);
    case 'frame':
      return f ? frameScreen(f, fixture) : summaryScreen(d, fixture);
    case 'source':
      return f ? sourceScreen(f, fixture) : summaryScreen(d, fixture);
    case 'proofs':
      return f ? proofsScreen(d, f, cfg.mockProofMetadata, cfg.proofLinkHosts, fixture) : summaryScreen(d, fixture);
    case 'claim':
      return f ? claimScreen(d, f, v.claim, cfg.mockProofMetadata, cfg.proofLinkHosts, fixture) : summaryScreen(d, fixture);
    default:
      return summaryScreen(d, fixture);
  }
}
/** onTransaction path. Returns {id} with an interactive interface, or {content} when snap is unavailable. */
export async function previewTransaction(request: { transaction?: unknown; chainId?: unknown }, deps: PreviewDeps): Promise<{ id: string } | { content: El }> {
  const cfg = deps.config;
  const fixture = cfg.local;
  try {
    const n = normalizeSnapTx(request.transaction, request.chainId, { local: cfg.local, snapVersion: cfg.snapVersion });
    if (!n.ok) return { content: fallbackScreen(n.code, { retryable: false, fixture }) };
    const result = await attempt(deps, n, n.chain.name);
    const store = storeOf(deps);
    const session = store.create({ display: 'display' in result ? result.display : null, wire: n.wire, expected: n.expected, now: nowOf(deps) });
    const ui = 'display' in result ? renderView(session, cfg) : fallbackScreen(result.fallback, { retryable: true, fixture });
    if (!deps.snap) {
      store.drop(session.sessionId);
      return { content: ui };
    }
    const id = (await deps.snap.request({ method: 'snap_createInterface', params: { ui, context: store.context(session) } })) as string;
    store.bind(session.sessionId, id);
    return { id };
  } catch {
    return { content: fallbackScreen('internal', { retryable: false, fixture }) };
  }
}
export function isPreviewEvent(event: unknown): boolean {
  return typeof event === 'object' && event !== null && (event as { type?: unknown }).type === 'ButtonClickEvent' && isPreviewEventName((event as { name?: unknown }).name);
}
/** onUserInput path for poa8:* buttons. Ignores anything it cannot validate (no update, no fetch). */
export async function handlePreviewInput(input: { id: string; event: { type?: string; name?: string }; context: unknown }, deps: PreviewDeps): Promise<void> {
  const cfg = deps.config;
  if (!deps.snap || !isPreviewEvent(input.event) || typeof input.id !== 'string') return;
  const store = storeOf(deps);
  const found = store.get(input.id, input.context, nowOf(deps));
  if (!found) return;
  if ('expired' in found) {
    await deps.snap.request({ method: 'snap_updateInterface', params: { id: input.id, ui: fallbackScreen('SESSION_EXPIRED', { retryable: false, fixture: cfg.local }), context: {} } });
    return;
  }
  const s = found.session;
  const action = nextAction(s, input.event.name as string, cfg.pageSize);
  if (action.kind === 'ignore') return;
  if (action.kind === 'retry') {
    // Old display is dropped before the new request: nothing old can be shown as current.
    store.reset(s, null, nowOf(deps));
    let ui: El;
    try {
      const chainName = s.wire.chainId === 'eip155:8453' ? 'Base' : s.wire.chainId === 'eip155:1' ? 'Ethereum' : 'Local development chain';
      const r = await attempt(deps, s, chainName);
      const current = store.get(input.id, store.context(s), nowOf(deps));
      if (!current || 'expired' in current) return;
      if ('display' in r) store.reset(s, r.display, nowOf(deps));
      ui = 'display' in r ? renderView(s, cfg) : fallbackScreen(r.fallback, { retryable: true, fixture: cfg.local });
    } catch {
      // The old screen must not stay visible after a failed retry (its buttons no longer match the rotated nonce).
      ui = fallbackScreen('internal', { retryable: false, fixture: cfg.local });
    }
    await deps.snap.request({ method: 'snap_updateInterface', params: { id: input.id, ui, context: store.context(s) } });
    return;
  }
  s.view = action.view;
  if (action.view.kind === 'tree') s.treePage = action.view.page;
  await deps.snap.request({ method: 'snap_updateInterface', params: { id: input.id, ui: renderView(s, cfg), context: store.context(s) } });
}
