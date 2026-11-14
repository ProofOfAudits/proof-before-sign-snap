/**
 * Strict Task 7 CoverageEvaluationResponseV1 validator. Hand-written mirror of the Task 7 responseSchema
 * (packages/coverage-policy/src/contracts.ts, sha256 20267c67..., see task7.ts). Unknown keys fail, except the
 * `identity` key on results[] that the real Task 7 example carries (decision D-12): accepted, never trusted.
 */
import type { Task7Response } from './task7';
import { TASK7_SUMMARIES, TASK7_VERDICTS } from './task7';
import { any, arr, bool, lit, nonNegNum, nullable, obj, oneOf, opt, record, str, uintNum } from './schema';

const id = str(/^[A-Za-z0-9_.:/-]+$/, 256, 1);
const hash = str(/^0x[0-9a-f]{64}$/);
const uint = str(/^(0|[1-9][0-9]{0,77})$/);
const refs = arr(id, 64);
const statePhase = oneOf(['pre_block', 'post_block', 'post_transaction', 'frame_time', 'unknown']);
const exec = oneOf(['returned', 'reverted', 'error', 'unknown']);
const effects = oneOf(['yes', 'no', 'unknown']);
const finding = obj({
  findingId: id,
  severity: oneOf(['critical', 'high', 'medium', 'low', 'info']),
  state: oneOf(['open', 'reportedly_fixed_not_rechecked', 'independently_rechecked', 'withdrawn', 'unknown']),
  runtimeHash: opt(hash),
  recheckProofRefs: refs,
});
const original = obj({
  available: bool,
  hashVerified: bool,
  reviewedSourceVerified: bool,
  reportSha256: str(/^[0-9a-f]{64}$/),
  citation: id,
  sourceCommit: str(/^[0-9a-f]{40}$/),
  reportDate: str(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/),
});
const gate = obj({ gate: id, passed: bool, reasonCodes: arr(id), evidenceRefs: arr(id) });
const claimResult = obj({
  claimId: id,
  auditReportId: id,
  firmId: opt(id),
  authority: oneOf(['firm_verified_eoa', 'firm_verified_erc1271', 'original_document', 'ai_candidate', 'unknown']),
  scopeBasis: str(undefined, 256),
  result: oneOf(['applicable_at_anchor', 'inapplicable']),
  reasonCodes: arr(id),
  gates: arr(gate, 64),
  original,
  reviewed: obj({ compilationId: id, runtimeVariantId: id, sourceCommit: str(undefined, 256), reportDate: str(undefined, 64) }),
  provenance: obj({ scopeProofRefs: refs, sourceProofRefs: refs, signatureProofRefs: refs, codeProofRefs: refs }),
  findings: arr(finding, 128),
  exclusions: arr(id, 128),
});
const result = obj({
  identity: opt(any),
  evaluationKey: hash,
  frameIds: arr(id, 128),
  traceAddresses: arr(arr(uintNum, 1100), 128),
  parentFrameIds: arr(nullable(id), 128),
  execution: exec,
  effectsCommitted: effects,
  revertedAncestor: bool,
  functionAttribution: oneOf([
    'source_entry_proven',
    'exact_verified_abi_selector_match',
    'pc_source_attributed',
    'candidate_only',
    'unresolved',
    'not_applicable',
  ]),
  codeLink: oneOf(['exact', 'transformed', 'mismatch', 'unknown', 'unresolved']),
  verdict: oneOf(TASK7_VERDICTS),
  applicability: str(undefined, 256),
  reasonCodes: arr(id),
  claims: arr(claimResult, 64),
  evidenceRefs: arr(id),
  strongestApplicableClaimId: opt(id),
});
const response = obj({
  schemaVersion: lit('poa.coverage.evaluate.response.v1'),
  previewId: id,
  previewInputHash: hash,
  observedAt: obj({
    chainId: uint,
    blockNumber: uint,
    blockHash: hash,
    statePhase,
    reorgCheck: oneOf(['stable_at_response', 'reorged', 'not_checked']),
  }),
  evidenceSnapshot: obj({
    revision: id,
    publicationPointerId: id,
    revocationGeneration: uint,
    dependencyEpochs: record(id, uint),
    watchFreshnessState: oneOf(['fresh', 'stale', 'unknown']),
    checkedAtMs: nonNegNum,
    validUntilMs: nonNegNum,
    canonical: oneOf(['canonical', 'reorged', 'unknown']),
    fences: arr(id, 128),
    atomic: bool,
    policyVersion: lit('poa.coverage.policy.v1'),
  }),
  summary: oneOf(TASK7_SUMMARIES),
  frameCounts: obj({
    observed: uintNum,
    firmAttestedFunctions: uintNum,
    firmAttestedContracts: uintNum,
    documentedFunctions: uintNum,
    documentedContracts: uintNum,
    missingOrExcluded: uintNum,
    unknown: uintNum,
    nonSolidity: uintNum,
  }),
  results: arr(result, 5000),
  warnings: arr(id),
  mayHaveChangedAfterPreview: lit(true),
});
export type Validate7Result = { ok: true; value: Task7Response } | { ok: false; path: string };
export function validate7(body: unknown): Validate7Result {
  const e = response(body, '$');
  if (e) return { ok: false, path: e };
  const value = body as Task7Response;
  // Mirror of the Task 7 identity crosswalk rule: per-result frame arrays must line up.
  for (const [i, r] of value.results.entries()) {
    if (r.frameIds.length === 0 || r.frameIds.length !== r.traceAddresses.length || r.frameIds.length !== r.parentFrameIds.length) {
      return { ok: false, path: `$.results[${i}].frameIds` };
    }
  }
  return { ok: true, value };
}
