/**
 * Strict PreviewResponseV1 validator. Hand-written mirror of Task 6
 * products/proofofaudits/backend/src/txPreview/contracts/schemas.ts previewResponseSchema on branch
 * codex/poa-task6-continuation, commit 40e58a891f710dcb130bdb43fd32623c843c3d32,
 * sha256 2431dc53553313bbcbf18bab07c62041533b174ef8a416f4536c26005f7a3c9f. Unknown keys fail at every level,
 * so an `audited` flag is rejected. Only deliberate differences: string, traceAddress and frame-count caps are
 * tighter here (bounded CPU); a value over a cap fails closed.
 */
import type { PreviewResponseV1 } from './task6';
import { CALL_TYPES, REASON_CODES } from './task6';
import { arr, bool, lit, obj, oneOf, opt, str, uintNum, any, union, type V } from './schema';

const lowerAddress = str(/^0x[0-9a-f]{40}$/);
const hash32 = str(/^0x[0-9a-f]{64}$/);
const uintDec = str(/^(?:0|[1-9][0-9]*)$/, 78);
const reasonCode = oneOf(REASON_CODES);
const isoDate = str(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,9})?Z$/, 40);
const statePhase = oneOf(['post_block', 'pre_block', 'post_transaction', 'frame_time', 'unknown']);
const anyStr = str(undefined, 4096);

const anchor = obj({
  chainId: uintDec,
  blockNumber: uintDec,
  blockHash: hash32,
  parentHash: hash32,
  statePhase,
  tracerStateSemantics: oneOf(['calibrated', 'unverified']),
  timestampUnix: opt(uintDec),
  providerCapabilitiesId: str(undefined, 4096, 1),
  chainForkId: opt(anyStr),
  reorgCheck: oneOf(['stable_at_response', 'reorged', 'not_checked']),
});
const functionResolution = obj({
  kind: oneOf(['exact_verified_abi_selector_match', 'source_entry_proven', 'candidate_signature_only', 'verified_receive_or_fallback', 'none']),
  compilationId: opt(anyStr),
  functionId: opt(anyStr),
  canonicalSignature: opt(anyStr),
  selector: opt(str(/^0x[0-9a-f]{8}$/)),
  decodedArgs: opt(arr(any)),
  confidenceReasons: arr(anyStr),
  proofRefs: arr(anyStr),
});
const pcRange = obj({ fromPc: uintNum, toPc: uintNum });
const sourceAttribution = obj({
  kind: oneOf(['pc_source_attributed', 'internal_entry_observed', 'static_reachable_only', 'unresolved']),
  functionId: opt(anyStr),
  sourceRef: opt(anyStr),
  pcRanges: opt(arr(pcRange)),
  proofRefs: arr(anyStr),
});
const frame = obj({
  frameId: str(/^[0-9a-f]{64}$/),
  parentFrameId: opt(str(/^[0-9a-f]{64}$/)),
  traceAddress: arr(uintNum, 1100),
  depth: uintNum,
  callType: oneOf(CALL_TYPES),
  from: lowerAddress,
  to: opt(lowerAddress),
  logicalRootAddress: opt(lowerAddress),
  codeAddress: opt(lowerAddress),
  storageContextAddress: opt(lowerAddress),
  codeOrigin: oneOf(['pinned_state', 'frame_created', 'frame_mutated', 'eip7702_delegate', 'unresolved']),
  runtimeHash: opt(hash32),
  codeProofRef: opt(anyStr),
  inputHash: opt(hash32),
  inputPreview: opt(str(/^0x(?:[0-9a-f]{2}){0,4}$/)),
  selector: opt(str(/^0x[0-9a-f]{8}$/)),
  valueWei: opt(uintDec),
  gasProvided: opt(uintDec),
  gasUsed: opt(uintDec),
  execution: oneOf(['returned', 'reverted', 'error', 'unknown']),
  revertedAncestor: bool,
  effectsCommitted: oneOf(['yes', 'no', 'unknown']),
  error: opt(str(undefined, 256)),
  rawRevertDataHash: opt(hash32),
  codeResolution: oneOf(['exact_runtime', 'verified_transformed', 'unverified_runtime', 'no_code', 'unresolved']),
  functionResolution,
  sourceAttributions: arr(sourceAttribution),
  reasonCodes: arr(reasonCode),
  classification: opt(oneOf(['contract', 'eoa', 'precompile', 'eip7702_delegated_eoa', 'created_in_tx', 'unknown'])),
  proxyHints: opt(
    arr(
      obj({
        kind: oneOf(['erc1967_impl', 'erc1967_beacon', 'erc1167_clone', 'erc2535_facet', 'eip7702_designator']),
        hintedTarget: opt(lowerAddress),
        agreesWithTrace: union(bool, lit('n/a')),
      }),
    ),
  ),
  logs: opt(arr(obj({ address: lowerAddress, topic0: opt(hash32), dataHash: hash32, committed: oneOf(['yes', 'no', 'unknown']) }))),
  revertDecoded: opt(obj({ kind: oneOf(['Error', 'Panic', 'custom']), signature: opt(anyStr), args: opt(arr(any)) })),
});
/** Frames above this are not schema-walked (bounded CPU); the gate then reports FRAME_LIMIT_EXCEEDED. */
export const MAX_SCHEMA_FRAMES = 20_000;
const response: V = obj({
  schemaVersion: lit('poa.tx-preview.response.v1'),
  previewId: str(/^pv_[0-9a-f]{64}$/),
  previewInputHash: hash32,
  anchor: opt(anchor),
  simulatedAtIso: isoDate,
  outcome: oneOf(['success', 'revert', 'simulation_failed', 'unsupported']),
  completeness: oneOf(['full_evm_frames', 'partial_frames', 'no_trusted_trace']),
  assumptions: arr(anyStr),
  frames: arr(frame, MAX_SCHEMA_FRAMES),
  counts: obj({
    observedEvmFrames: uintNum,
    externallyAbiResolvedFrames: uintNum,
    pcSourceRegions: uintNum,
    provenInternalEntries: uintNum,
    unresolvedFrameCode: uintNum,
  }),
  evidenceQueryKeys: arr(anyStr),
  coverageEvaluation: oneOf(['not_evaluated', 'resolved_by_task7', 'blocked_by_change_fence', 'registry_unavailable']),
  coverageResult: opt(any),
  providerInfo: obj({ capabilityVersion: anyStr, tracer: anyStr, traceHash: opt(hash32) }),
  errors: arr(anyStr),
  expiresAtIso: isoDate,
  reasonCodes: arr(reasonCode),
});
export type Validate6Result = { ok: true; value: PreviewResponseV1 } | { ok: false; path: string; incompatible: boolean };
export function validate6(body: unknown): Validate6Result {
  const schemaVersion = typeof body === 'object' && body !== null ? (body as Record<string, unknown>).schemaVersion : undefined;
  if (schemaVersion !== 'poa.tx-preview.response.v1') return { ok: false, path: '$.schemaVersion', incompatible: true };
  const e = response(body, '$');
  return e ? { ok: false, path: e, incompatible: false } : { ok: true, value: body as PreviewResponseV1 };
}
