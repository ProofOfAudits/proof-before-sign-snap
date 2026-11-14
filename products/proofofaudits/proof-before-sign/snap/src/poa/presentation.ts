/**
 * PresentationAdapter. Maps a gated Task 6 preview and its joined Task 7 result to display data.
 * - Joins Task 7 results to frames by exact frameId only (never selector, name, functionId or claimId).
 * - Maps Task 7 verdicts to fixed labels (research section 3). It can only weaken a label (D-11), never
 *   promote one. Findings stay separate from scope. No "safe" wording, no global audited flag.
 */
import type { ExecutionFrameV1, PreviewResponseV1 } from './contracts/task6';
import type { ClaimResult7, Finding7, Result7, Task7Response, Task7Summary, Task7Verdict } from './contracts/task7';
import type { GateCode, IntegrityResult } from './integrity';
import { isJsonData } from './contracts/schema';
import { clean, exact } from './text';

export type DisplayVerdict = Task7Verdict | 'unresolved_no_mapping' | 'not_evaluated' | 'no_code_observed';
export type FunctionKind = 'verified_abi' | 'proven_source_entry' | 'candidate_only' | 'receive_or_fallback' | 'unknown';
export type Aggregate = Task7Summary | 'not_evaluated' | 'evidence_unmatched';
export const VERDICT_LABEL: Record<DisplayVerdict, string> = {
  firm_attested_function: 'Firm-attested function scope',
  firm_attested_contract: 'Firm-attested contract scope',
  documented_function: 'Documented function review',
  documented_contract: 'Documented contract scope',
  changed: 'Reviewed version changed',
  excluded: 'Excluded from this review',
  revoked: 'Attestation revoked',
  unable_to_verify: 'Unable to verify',
  no_applicable_evidence: 'No applicable POA evidence found',
  not_applicable_non_solidity: 'No Solidity contract code in this frame',
  unresolved_no_mapping: 'Unable to verify',
  not_evaluated: 'Audit evidence not evaluated',
  no_code_observed: 'No contract code in this frame',
};
export const AGGREGATE_LABEL: Record<Aggregate, string> = {
  all_observed_frames_covered_at_stated_scope: 'Review evidence available at stated scope',
  some_frames_with_evidence_gaps: 'Coverage incomplete',
  cannot_determine: 'Unable to verify complete coverage',
  no_evidence_found: 'No applicable POA evidence',
  not_evaluated: 'Audit evidence not evaluated',
  evidence_unmatched: 'Audit evidence could not be matched to this preview',
};
const POSITIVE: ReadonlySet<DisplayVerdict> = new Set<DisplayVerdict>(['firm_attested_function', 'firm_attested_contract', 'documented_function', 'documented_contract']);
const FIRM_AUTHORITY = new Set(['firm_verified_eoa', 'firm_verified_erc1271']);
export const AUTHORITY_LABEL: Record<ClaimResult7['authority'], string> = {
  firm_verified_eoa: 'Firm-signed (EOA signature verified)',
  firm_verified_erc1271: 'Firm-signed (ERC-1271 signature verified)',
  original_document: 'Documented in original report (not firm-signed)',
  ai_candidate: 'Candidate only, no firm claim',
  unknown: 'Unknown authority, no firm claim',
};
export interface DisplayFrame {
  index: number;
  ordinal: string;
  frame: ExecutionFrameV1;
  functionLabel: string;
  /** Exact signature for a Copyable (bounded at 4096 chars). */
  functionExact?: string;
  functionKind: FunctionKind;
  argsInvalid: boolean;
  verdict: DisplayVerdict;
  coverageLabel: string;
  /** Counted as applicable evidence for this preview (only when positiveAllowed). */
  positive: boolean;
  /** A positive Task 7 verdict shown only as history (gate failed). */
  asOfOnly: boolean;
  displayReasons: string[];
  result?: Result7;
  claims: ClaimResult7[];
  findings: Finding7[];
}
export interface SafePreviewDisplay {
  previewId: string;
  previewInputHash: string;
  chainCaip2: string;
  chainName: string;
  anchorHash?: string;
  anchorNumber?: string;
  statePhase: string;
  simulatedAtIso: string;
  expiresAtIso: string;
  outcome: PreviewResponseV1['outcome'];
  completeness: PreviewResponseV1['completeness'];
  aggregate: Aggregate;
  aggregateLabel: string;
  frames: DisplayFrame[];
  observedCount: number;
  /**
   * Frame counts. They sum to observedCount. unresolved: unable_to_verify, unresolved_no_mapping and positive labels
   * kept only as history. withoutApplicableEvidence: changed, excluded, revoked, no_applicable_evidence.
   */
  counts: { withApplicableEvidence: number; unresolved: number; withoutApplicableEvidence: number; notEvaluated: number; nonSolidity: number };
  treeValid: boolean;
  positiveAllowed: boolean;
  failures: GateCode[];
  previewReasons: string[];
  /** Reasons that weakened the aggregate beyond the gate failures (for example EIP7702_DELEGATION_UNRESOLVED). */
  aggregateReasons: string[];
  openSerious: number;
  /** Notes about the wallet input itself (EIP-7702 authorization, ERC-4337 EntryPoint), set by the handler. */
  inputNotes: string[];
  task7?: { revision: string; checkedAtMs: number; policyVersion: string; watchFreshness: string; historyOnly: boolean; warnings: string[] };
  isSimulationOnly: true;
}
/** Exact frame ordinal "1.1.2": root is 1, each child index is 1-based. */
export function ordinalOf(traceAddress: readonly number[]): string {
  return ['1', ...traceAddress.map((n) => String(n + 1))].join('.');
}
function functionView(f: ExecutionFrameV1): { label: string; exactSig?: string; kind: FunctionKind; argsInvalid: boolean } {
  const fr = f.functionResolution;
  const argsInvalid = fr.decodedArgs !== undefined && !isJsonData(fr.decodedArgs);
  const sig = fr.canonicalSignature ? clean(fr.canonicalSignature, 120) : undefined;
  const exactSig = fr.canonicalSignature ? exact(fr.canonicalSignature) : undefined;
  const unknownSel = f.selector ? `Unknown selector ${f.selector}` : f.callType === 'CREATE' || f.callType === 'CREATE2' ? 'Contract creation' : 'No function selector';
  if (argsInvalid) return { label: 'Function identity unresolved (arguments invalid)', kind: 'unknown', argsInvalid };
  const withExact = (r: { label: string; kind: FunctionKind }) => (exactSig ? { ...r, exactSig, argsInvalid } : { ...r, argsInvalid });
  switch (fr.kind) {
    case 'exact_verified_abi_selector_match':
      return sig ? withExact({ label: sig, kind: 'verified_abi' }) : { label: 'Function identity unresolved', kind: 'unknown', argsInvalid };
    case 'source_entry_proven':
      return sig ? withExact({ label: `${sig} (source entry proven)`, kind: 'proven_source_entry' }) : { label: 'Function identity unresolved', kind: 'unknown', argsInvalid };
    case 'candidate_signature_only':
      return withExact({ label: sig ? `Candidate (unverified): ${sig}` : unknownSel, kind: 'candidate_only' });
    case 'verified_receive_or_fallback':
      return { label: 'receive / fallback (verified)', kind: 'receive_or_fallback', argsInvalid };
    default:
      return { label: unknownSel, kind: 'unknown', argsInvalid };
  }
}
function applicableAuthority(claims: ClaimResult7[]): 'firm' | 'document' | 'candidate' | 'none' {
  const applicable = claims.filter((c) => c.result === 'applicable_at_anchor');
  if (applicable.some((c) => FIRM_AUTHORITY.has(c.authority))) return 'firm';
  if (applicable.some((c) => c.authority === 'original_document')) return 'document';
  if (applicable.length > 0) return 'candidate';
  return 'none';
}
const isSerious = (f: Finding7): boolean => (f.severity === 'critical' || f.severity === 'high') && (f.state === 'open' || f.state === 'reportedly_fixed_not_rechecked');
export interface DisplayContext {
  chainCaip2: string;
  chainName: string;
  /** The wallet transaction carries an EIP-7702 authorizationList (an empty list counts as present). */
  authorizationListPresent?: boolean;
}
const EIP7702_MISSING = 'EIP7702_AUTH_CONTEXT_MISSING';
const unresolvedDelegate = (f: ExecutionFrameV1): boolean => f.codeOrigin === 'eip7702_delegate' && f.codeResolution !== 'exact_runtime';
const NO_EVIDENCE: ReadonlySet<DisplayVerdict> = new Set<DisplayVerdict>(['changed', 'excluded', 'revoked', 'no_applicable_evidence']);
export function toDisplay(gate: IntegrityResult, ctx: DisplayContext): SafePreviewDisplay | null {
  const p = gate.preview;
  if (!p || gate.status === 'invalid') return null;
  // EIP-7702: with an authorization list, complete coverage needs every delegated frame resolved to an exact runtime
  // and no missing-delegation report from Task 6. Otherwise the aggregate is capped (no borrowed earlier review).
  const eip7702Unresolved =
    ctx.authorizationListPresent === true &&
    (p.reasonCodes.includes(EIP7702_MISSING) || p.frames.some((f) => unresolvedDelegate(f) || f.reasonCodes.includes(EIP7702_MISSING)));
  const t7: Task7Response | undefined = gate.task7;
  const resultFor = new Map<string, Result7>();
  for (const r of t7?.results ?? []) for (const id of r.frameIds) resultFor.set(id, r);
  const anchorNo = p.anchor?.blockNumber;
  const frames: DisplayFrame[] = p.frames.map((frame, index) => {
    const fn = functionView(frame);
    const r = resultFor.get(frame.frameId);
    const claims = r?.claims ?? [];
    const displayReasons: string[] = [];
    let verdict: DisplayVerdict;
    if (!t7) verdict = frame.codeResolution === 'no_code' ? 'no_code_observed' : 'not_evaluated';
    else if (!r) verdict = 'unresolved_no_mapping';
    else verdict = r.verdict;
    let label = VERDICT_LABEL[verdict];
    if (POSITIVE.has(verdict)) {
      const auth = applicableAuthority(claims);
      const firmVerdict = verdict === 'firm_attested_function' || verdict === 'firm_attested_contract';
      if (auth === 'candidate' || auth === 'none') {
        displayReasons.push(auth === 'candidate' ? 'CANDIDATE_ONLY' : 'AUTHORITY_INCONSISTENT');
        verdict = 'unable_to_verify';
        label = auth === 'candidate' ? 'Candidate only, no firm claim' : 'Unable to verify';
      } else if (firmVerdict && auth !== 'firm') {
        displayReasons.push('AUTHORITY_INCONSISTENT');
        verdict = 'unable_to_verify';
        label = 'Unable to verify';
      }
    }
    if (POSITIVE.has(verdict) && eip7702Unresolved && unresolvedDelegate(frame)) {
      displayReasons.push('EIP7702_DELEGATION_UNRESOLVED');
      verdict = 'unable_to_verify';
      label = 'Unable to verify';
    }
    if (fn.argsInvalid) displayReasons.push('ARGS_INVALID');
    let positive = POSITIVE.has(verdict);
    let asOfOnly = false;
    if (positive && !gate.positiveAllowed) {
      positive = false;
      asOfOnly = true;
      label = `${label} (as of block ${anchorNo ?? 'unknown'}, not current)`;
    }
    const seen = new Set<string>();
    const findings: Finding7[] = [];
    for (const c of claims) {
      for (const f of c.findings) {
        if (seen.has(f.findingId)) continue;
        seen.add(f.findingId);
        findings.push(f);
      }
    }
    const out: DisplayFrame = {
      index,
      ordinal: ordinalOf(frame.traceAddress),
      frame,
      functionLabel: fn.label,
      functionKind: fn.kind,
      argsInvalid: fn.argsInvalid,
      verdict,
      coverageLabel: label,
      positive,
      asOfOnly,
      displayReasons,
      claims,
      findings,
    };
    if (fn.exactSig) out.functionExact = fn.exactSig;
    if (r) out.result = r;
    return out;
  });
  const withApplicableEvidence = frames.filter((f) => f.positive).length;
  const nonSolidity = frames.filter((f) => f.verdict === 'not_applicable_non_solidity' || f.verdict === 'no_code_observed').length;
  const withoutApplicableEvidence = frames.filter((f) => NO_EVIDENCE.has(f.verdict)).length;
  const notEvaluated = frames.filter((f) => f.verdict === 'not_evaluated').length;
  const unresolved = frames.length - withApplicableEvidence - nonSolidity - withoutApplicableEvidence - notEvaluated;
  const aggregateReasons: string[] = [];
  let aggregate: Aggregate;
  if (!t7) aggregate = gate.failures.includes('TASK7_NOT_JOINED') || gate.failures.includes('TASK7_INVALID') ? 'evidence_unmatched' : 'not_evaluated';
  else if (!gate.positiveAllowed || eip7702Unresolved) aggregate = 'cannot_determine';
  else {
    aggregate = t7.summary;
    // Weakening only: a frame without a usable mapping or with a downgraded label is a gap.
    const gap = frames.some((f) => !f.positive && f.verdict !== 'not_applicable_non_solidity');
    if (aggregate === 'all_observed_frames_covered_at_stated_scope' && gap) aggregate = 'some_frames_with_evidence_gaps';
  }
  if (eip7702Unresolved) aggregateReasons.push('EIP7702_DELEGATION_UNRESOLVED');
  const openSerious = new Set(frames.flatMap((f) => f.findings.filter(isSerious).map((x) => x.findingId))).size;
  const d: SafePreviewDisplay = {
    previewId: p.previewId,
    previewInputHash: p.previewInputHash,
    chainCaip2: ctx.chainCaip2,
    chainName: ctx.chainName,
    statePhase: p.anchor?.statePhase ?? 'unknown',
    simulatedAtIso: p.simulatedAtIso,
    expiresAtIso: p.expiresAtIso,
    outcome: p.outcome,
    completeness: p.completeness,
    aggregate,
    aggregateLabel: AGGREGATE_LABEL[aggregate],
    frames,
    observedCount: frames.length,
    counts: { withApplicableEvidence, unresolved, withoutApplicableEvidence, notEvaluated, nonSolidity },
    treeValid: gate.treeValid,
    positiveAllowed: gate.positiveAllowed,
    failures: gate.failures,
    previewReasons: p.reasonCodes,
    aggregateReasons,
    openSerious,
    inputNotes: [],
    isSimulationOnly: true,
  };
  if (p.anchor) {
    d.anchorHash = p.anchor.blockHash;
    d.anchorNumber = p.anchor.blockNumber;
  }
  if (t7) {
    d.task7 = {
      revision: t7.evidenceSnapshot.revision,
      checkedAtMs: t7.evidenceSnapshot.checkedAtMs,
      policyVersion: t7.evidenceSnapshot.policyVersion,
      watchFreshness: t7.evidenceSnapshot.watchFreshnessState,
      historyOnly: gate.task7HistoryOnly,
      warnings: t7.warnings,
    };
  }
  return d;
}
