/**
 * Task 7 adapter contract (TYPES ONLY), copied for Task 8.
 *
 * Provenance: committed Codex branch codex/poa-task7-evidence-matcher
 *   commit 157d4670e3baa71283b88a5d70636e58c70d50d1 (unchanged at tip 6f34209f)
 *   packages/coverage-policy/src/contracts.ts
 *     sha256 20267c67a138230f21cc993b65fa4b9fe33c57ac29c918a4068a2748a453f74d
 *   docs/task7/examples/response.json (example; its results[] carry an `identity` key that the
 *   strict responseSchema does not list: Task 8 decision D-12 tolerates and ignores that one key).
 * Task 8 never edits Task 7 code. Task 6 does not embed Task 7 yet (coverageEvaluation is never
 * 'resolved_by_task7' in Task 6 P0): integration PENDING.
 */
export const TASK7_SCHEMA = 'poa.coverage.evaluate.response.v1';
export const TASK7_POLICY_VERSION = 'poa.coverage.policy.v1';
export const TASK7_VERDICTS = [
  'firm_attested_function',
  'firm_attested_contract',
  'documented_function',
  'documented_contract',
  'no_applicable_evidence',
  'excluded',
  'changed',
  'revoked',
  'unable_to_verify',
  'not_applicable_non_solidity',
] as const;
export type Task7Verdict = (typeof TASK7_VERDICTS)[number];
export const TASK7_SUMMARIES = [
  'all_observed_frames_covered_at_stated_scope',
  'some_frames_with_evidence_gaps',
  'cannot_determine',
  'no_evidence_found',
] as const;
export type Task7Summary = (typeof TASK7_SUMMARIES)[number];
export type Authority = 'firm_verified_eoa' | 'firm_verified_erc1271' | 'original_document' | 'ai_candidate' | 'unknown';
export type StatePhase7 = 'pre_block' | 'post_block' | 'post_transaction' | 'frame_time' | 'unknown';
export interface Anchor7 {
  chainId: string;
  blockNumber: string;
  blockHash: string;
  statePhase: StatePhase7;
  reorgCheck: 'stable_at_response' | 'reorged' | 'not_checked';
}
export interface Finding7 {
  findingId: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  state: 'open' | 'reportedly_fixed_not_rechecked' | 'independently_rechecked' | 'withdrawn' | 'unknown';
  runtimeHash?: string;
  recheckProofRefs: string[];
}
export interface Original7 {
  available: boolean;
  hashVerified: boolean;
  reviewedSourceVerified: boolean;
  reportSha256: string;
  citation: string;
  sourceCommit: string;
  reportDate: string;
}
export interface Gate7 {
  gate: string;
  passed: boolean;
  reasonCodes: string[];
  evidenceRefs: string[];
}
export interface ClaimResult7 {
  claimId: string;
  auditReportId: string;
  firmId?: string;
  authority: Authority;
  scopeBasis: string;
  result: 'applicable_at_anchor' | 'inapplicable';
  reasonCodes: string[];
  gates: Gate7[];
  original: Original7;
  reviewed: { compilationId: string; runtimeVariantId: string; sourceCommit: string; reportDate: string };
  provenance: { scopeProofRefs: string[]; sourceProofRefs: string[]; signatureProofRefs: string[]; codeProofRefs: string[] };
  findings: Finding7[];
  exclusions: string[];
}
export type FunctionAttribution7 =
  | 'source_entry_proven'
  | 'exact_verified_abi_selector_match'
  | 'pc_source_attributed'
  | 'candidate_only'
  | 'unresolved'
  | 'not_applicable';
export interface Result7 {
  /** Present in the Task 7 example only; tolerated and never trusted (D-12). */
  identity?: unknown;
  evaluationKey: string;
  frameIds: string[];
  traceAddresses: number[][];
  parentFrameIds: (string | null)[];
  execution: 'returned' | 'reverted' | 'error' | 'unknown';
  effectsCommitted: 'yes' | 'no' | 'unknown';
  revertedAncestor: boolean;
  functionAttribution: FunctionAttribution7;
  codeLink: 'exact' | 'transformed' | 'mismatch' | 'unknown' | 'unresolved';
  verdict: Task7Verdict;
  applicability: string;
  reasonCodes: string[];
  claims: ClaimResult7[];
  evidenceRefs: string[];
  strongestApplicableClaimId?: string;
}
export interface Snapshot7 {
  revision: string;
  publicationPointerId: string;
  revocationGeneration: string;
  dependencyEpochs: Record<string, string>;
  watchFreshnessState: 'fresh' | 'stale' | 'unknown';
  checkedAtMs: number;
  validUntilMs: number;
  canonical: 'canonical' | 'reorged' | 'unknown';
  fences: string[];
  atomic: boolean;
  policyVersion: string;
}
export interface Task7Response {
  schemaVersion: 'poa.coverage.evaluate.response.v1';
  previewId: string;
  previewInputHash: string;
  observedAt: Anchor7;
  evidenceSnapshot: Snapshot7;
  summary: Task7Summary;
  frameCounts: {
    observed: number;
    firmAttestedFunctions: number;
    firmAttestedContracts: number;
    documentedFunctions: number;
    documentedContracts: number;
    missingOrExcluded: number;
    unknown: number;
    nonSolidity: number;
  };
  results: Result7[];
  warnings: string[];
  mayHaveChangedAfterPreview: true;
}
