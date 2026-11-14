/** Reason and gate codes translated to short prose for the "Why?" page. Unknown codes are shown as the code. */
import type { GateCode } from './integrity';

const GATE_TEXT: Record<GateCode, string> = {
  SCHEMA_INCOMPATIBLE: 'The preview service answered with a response version this Snap does not support.',
  SCHEMA_INVALID: 'The preview response did not match the expected format.',
  INPUT_HASH_MISMATCH: 'The preview belongs to a different transaction than this one.',
  CHAIN_MISMATCH: 'The preview was simulated on a different chain than this transaction.',
  PREVIEW_EXPIRED: 'The preview expired before it could be shown.',
  NO_ANCHOR: 'The simulation has no block anchor.',
  ANCHOR_REORGED: 'The simulated block was reorganized or not checked; coverage cannot be claimed as current.',
  STATE_PHASE_UNRELIABLE: 'The simulation state phase is unknown or uncalibrated.',
  SIMULATION_FAILED: 'The simulation did not complete.',
  FRAME_TREE_INVALID: 'The call tree failed structural checks (duplicate, orphan, cycle or wrong identifiers).',
  FRAME_COUNT_MISMATCH: 'The reported frame count differs from the frames received.',
  FRAME_LIMIT_EXCEEDED: 'The call tree is larger than this Snap can verify.',
  TRACE_PARTIAL: 'The call tree is incomplete.',
  NO_TRUSTED_TRACE: 'No trusted execution trace is available.',
  TASK7_ABSENT: 'Audit evidence was not evaluated for this preview.',
  TASK7_INVALID: 'The audit evidence result did not match the expected format.',
  TASK7_NOT_JOINED: 'The audit evidence result belongs to a different preview, block or frame set.',
  EVIDENCE_STALE: 'The audit evidence revision is stale or not atomic.',
  FRESHNESS_NOT_CURRENT: 'Change-monitor freshness is stale or unknown.',
  CHANGE_FENCE: 'A code or dependency change is pending review (change fence active).',
  REGISTRY_UNAVAILABLE: 'The audit evidence registry was unavailable.',
};
const REASON_TEXT: Record<string, string> = {
  AUTHORITY_INCONSISTENT: 'The verdict claims firm attestation, but no applicable claim has firm authority.',
  CANDIDATE_ONLY: 'Only an unverified candidate claim exists; no firm claim.',
  ARGS_INVALID: 'Decoded arguments from the service were invalid, so the function identity is not shown as exact.',
  EIP7702_AUTH_CONTEXT_MISSING: 'EIP-7702 delegation context is missing.',
  EIP7702_DELEGATION_UNRESOLVED: 'This transaction carries an EIP-7702 authorization and the delegated code was not resolved to an exact runtime, so complete coverage is not claimed.',
  FRAME_CREATED_CODE_UNRESOLVED: 'Code created in this transaction could not be identified.',
  FRAME_TIME_CODE_UNRESOLVED: 'The code running at this frame could not be identified.',
  PROXY_DISPATCH_UNCERTAIN: 'Proxy dispatch is uncertain.',
  RUNTIME_NOT_VERIFIED: 'Runtime bytecode is not verified.',
  ABI_NO_EXACT_MATCH: 'No exact verified ABI match.',
  SELECTOR_CANDIDATES_ONLY: 'Only selector candidates exist.',
  SOURCE_MAP_MISSING: 'Source map missing.',
  OPTIMIZER_INLINE_AMBIGUOUS: 'Optimizer inlining makes internal entries ambiguous.',
  INTERNAL_ENTRY_UNPROVEN: 'Internal function entry is not proven.',
  NOT_A_SOLIDITY_FUNCTION: 'Not a Solidity function.',
  TRACE_REVERT: 'The frame reverted.',
};
export function gateText(code: GateCode): string {
  return GATE_TEXT[code];
}
export function reasonText(code: string): string {
  return REASON_TEXT[code] ?? code;
}
