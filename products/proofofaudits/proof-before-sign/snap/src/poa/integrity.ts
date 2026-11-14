/**
 * PreviewIntegrityGate. Validates one Task 6 response for one expected request and decides whether a
 * positive coverage statement may be shown at all. It never computes a verdict (Task 7 does).
 * status:
 *  - invalid:  the response cannot be used for this transaction (schema, input hash, chain, expiry).
 *  - degraded: usable as an observed-execution display, but positive coverage is not allowed.
 *  - valid:    every gate passed; positiveAllowed is true.
 */
import type { ExecutionFrameV1, PreviewRequestV1, PreviewResponseV1 } from './contracts/task6';
import type { Task7Response } from './contracts/task7';
import { validate6 } from './contracts/validate6';
import { validate7 } from './contracts/validate7';
import { frameIdFor, previewInputHash } from './canonical';

export const GATE_CODES = [
  'SCHEMA_INCOMPATIBLE',
  'SCHEMA_INVALID',
  'INPUT_HASH_MISMATCH',
  'CHAIN_MISMATCH',
  'PREVIEW_EXPIRED',
  'NO_ANCHOR',
  'ANCHOR_REORGED',
  'STATE_PHASE_UNRELIABLE',
  'SIMULATION_FAILED',
  'FRAME_TREE_INVALID',
  'FRAME_COUNT_MISMATCH',
  'FRAME_LIMIT_EXCEEDED',
  'TRACE_PARTIAL',
  'NO_TRUSTED_TRACE',
  'TASK7_ABSENT',
  'TASK7_INVALID',
  'TASK7_NOT_JOINED',
  'EVIDENCE_STALE',
  'FRESHNESS_NOT_CURRENT',
  'CHANGE_FENCE',
  'REGISTRY_UNAVAILABLE',
] as const;
export type GateCode = (typeof GATE_CODES)[number];
const INVALIDATING: ReadonlySet<GateCode> = new Set<GateCode>(['SCHEMA_INCOMPATIBLE', 'SCHEMA_INVALID', 'INPUT_HASH_MISMATCH', 'CHAIN_MISMATCH', 'PREVIEW_EXPIRED']);

export interface IntegrityResult {
  status: 'valid' | 'degraded' | 'invalid';
  preview?: PreviewResponseV1;
  /** Joined Task 7 response (exact previewId/inputHash/anchor/frameId match). */
  task7?: Task7Response;
  /** True when task7 is present only as historical "as of" data. */
  task7HistoryOnly: boolean;
  /** Frame tree passed every structural check, so ordinals and counts are trustworthy. */
  treeValid: boolean;
  failures: GateCode[];
  positiveAllowed: boolean;
}
export interface GateContext {
  expected: PreviewRequestV1;
  now: number;
  maxFrames: number;
}
function sameAddress(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}
function lexLess(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    const x = a[i] as number;
    const y = b[i] as number;
    if (x !== y) return x < y;
  }
  return a.length < b.length;
}
/** Structural frame-tree checks (decision D-9). Returns the failure codes found. */
export function checkFrameTree(p: PreviewResponseV1, maxFrames: number): GateCode[] {
  const out = new Set<GateCode>();
  const frames = p.frames;
  if (frames.length > maxFrames) out.add('FRAME_LIMIT_EXCEEDED');
  if (p.counts.observedEvmFrames !== frames.length) out.add('FRAME_COUNT_MISMATCH');
  if (frames.length === 0) return [...out];
  const ids = new Map<string, ExecutionFrameV1>();
  let roots = 0;
  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i] as ExecutionFrameV1;
    if (ids.has(f.frameId)) out.add('FRAME_TREE_INVALID');
    ids.set(f.frameId, f);
    if (f.frameId !== frameIdFor(p.previewId, f.traceAddress)) out.add('FRAME_TREE_INVALID');
    if (f.depth !== f.traceAddress.length) out.add('FRAME_TREE_INVALID');
    if (f.traceAddress.length === 0) {
      roots += 1;
      if (i !== 0 || f.parentFrameId !== undefined) out.add('FRAME_TREE_INVALID');
    } else if (f.parentFrameId !== frameIdFor(p.previewId, f.traceAddress.slice(0, -1))) {
      out.add('FRAME_TREE_INVALID');
    }
    if (i > 0 && !lexLess((frames[i - 1] as ExecutionFrameV1).traceAddress, f.traceAddress)) out.add('FRAME_TREE_INVALID');
  }
  if (roots !== 1) out.add('FRAME_TREE_INVALID');
  // Explicit walk: every parent exists and no chain revisits a frame (cycle).
  for (const f of frames) {
    const seen = new Set<string>();
    let cur: ExecutionFrameV1 | undefined = f;
    while (cur && cur.parentFrameId !== undefined) {
      if (seen.has(cur.frameId)) {
        out.add('FRAME_TREE_INVALID');
        break;
      }
      seen.add(cur.frameId);
      const parent: ExecutionFrameV1 | undefined = ids.get(cur.parentFrameId);
      if (!parent) {
        out.add('FRAME_TREE_INVALID');
        break;
      }
      cur = parent;
    }
    if (seen.size > 1100) break;
  }
  return [...out];
}
function joinTask7(p: PreviewResponseV1, raw: unknown, now: number): { task7?: Task7Response; codes: GateCode[] } {
  const v = validate7(raw);
  if (!v.ok) return { codes: ['TASK7_INVALID'] };
  const t = v.value;
  const a = p.anchor;
  if (
    !a ||
    t.previewId !== p.previewId ||
    t.previewInputHash !== p.previewInputHash ||
    t.observedAt.chainId !== a.chainId ||
    t.observedAt.blockHash !== a.blockHash ||
    t.observedAt.blockNumber !== a.blockNumber ||
    t.observedAt.statePhase !== a.statePhase ||
    t.observedAt.reorgCheck !== a.reorgCheck
  ) {
    return { codes: ['TASK7_NOT_JOINED'] };
  }
  if (t.frameCounts.observed !== p.frames.length) return { codes: ['TASK7_NOT_JOINED'] };
  const byId = new Map(p.frames.map((f) => [f.frameId, f] as const));
  const used = new Set<string>();
  for (const r of t.results) {
    for (let i = 0; i < r.frameIds.length; i += 1) {
      const fid = r.frameIds[i] as string;
      const f = byId.get(fid);
      if (!f || used.has(fid) || !sameAddress(f.traceAddress, r.traceAddresses[i] ?? [-1])) return { codes: ['TASK7_NOT_JOINED'] };
      // Task 7 parent must be the Task 6 parent (null for the root); a missing entry is a mismatch.
      if (r.parentFrameIds[i] !== (f.parentFrameId ?? null)) return { codes: ['TASK7_NOT_JOINED'] };
      used.add(fid);
    }
  }
  const codes: GateCode[] = [];
  const s = t.evidenceSnapshot;
  if (!s.atomic || s.canonical !== 'canonical' || !(s.validUntilMs > now) || p.reasonCodes.includes('EVIDENCE_POINTER_STALE')) codes.push('EVIDENCE_STALE');
  if (s.watchFreshnessState !== 'fresh') codes.push('FRESHNESS_NOT_CURRENT');
  if (s.fences.length > 0) codes.push('CHANGE_FENCE');
  return { task7: t, codes };
}
export function verifyPreview(body: unknown, ctx: GateContext): IntegrityResult {
  const invalid = (codes: GateCode[]): IntegrityResult => ({ status: 'invalid', failures: codes, positiveAllowed: false, treeValid: false, task7HistoryOnly: false });
  const v = validate6(body);
  if (!v.ok) return invalid([v.incompatible ? 'SCHEMA_INCOMPATIBLE' : 'SCHEMA_INVALID']);
  const p = v.value;
  if (p.previewInputHash !== previewInputHash(ctx.expected)) return invalid(['INPUT_HASH_MISMATCH']);
  if (p.anchor && p.anchor.chainId !== ctx.expected.chainId.numeric) return invalid(['CHAIN_MISMATCH']);
  const expires = Date.parse(p.expiresAtIso);
  if (!Number.isFinite(expires) || expires <= ctx.now) return invalid(['PREVIEW_EXPIRED']);
  const failures = new Set<GateCode>();
  if (!p.anchor) failures.add('NO_ANCHOR');
  else {
    if (p.anchor.reorgCheck !== 'stable_at_response' || p.reasonCodes.includes('BLOCK_REORGED')) failures.add('ANCHOR_REORGED');
    if (p.anchor.statePhase === 'unknown' || p.anchor.tracerStateSemantics !== 'calibrated' || p.reasonCodes.includes('STATE_PHASE_UNCALIBRATED')) {
      failures.add('STATE_PHASE_UNRELIABLE');
    }
  }
  if (p.outcome === 'simulation_failed' || p.outcome === 'unsupported') failures.add('SIMULATION_FAILED');
  const tree = checkFrameTree(p, ctx.maxFrames);
  for (const c of tree) failures.add(c);
  if (p.completeness === 'partial_frames' || p.reasonCodes.includes('CALL_TREE_INCOMPLETE') || p.reasonCodes.includes('TRACE_TRUNCATED')) failures.add('TRACE_PARTIAL');
  if (p.completeness === 'no_trusted_trace' || p.frames.length === 0) failures.add('NO_TRUSTED_TRACE');
  if (p.reasonCodes.includes('TASK5_FENCE_ACTIVE')) failures.add('CHANGE_FENCE');
  if (p.reasonCodes.includes('EVIDENCE_POINTER_STALE')) failures.add('EVIDENCE_STALE');
  let task7: Task7Response | undefined;
  switch (p.coverageEvaluation) {
    case 'resolved_by_task7': {
      const j = joinTask7(p, p.coverageResult, ctx.now);
      for (const c of j.codes) failures.add(c);
      task7 = j.task7;
      break;
    }
    case 'blocked_by_change_fence':
      failures.add('CHANGE_FENCE');
      break;
    case 'registry_unavailable':
      failures.add('REGISTRY_UNAVAILABLE');
      break;
    default:
      failures.add('TASK7_ABSENT');
  }
  const list = [...failures];
  // A joined Task 7 response under any failed gate (stale, fence, reorg, partial trace, tree) is kept only as
  // labelled "as of" history and is never current coverage.
  const historyOnly = task7 !== undefined && list.length > 0;
  const out: IntegrityResult = {
    status: list.length === 0 ? 'valid' : 'degraded',
    preview: p,
    task7HistoryOnly: historyOnly,
    treeValid: !tree.includes('FRAME_TREE_INVALID'),
    failures: list,
    positiveAllowed: list.length === 0 && task7 !== undefined,
  };
  if (task7) out.task7 = task7;
  return out;
}
export const isInvalidating = (c: GateCode): boolean => INVALIDATING.has(c);
