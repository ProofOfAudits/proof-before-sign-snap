/**
 * FrameInspector model. Rows of label/value pairs for one observed frame. Executed code, storage context,
 * original target and root are always separate labelled rows. Copy values hold the full identity.
 */
import type { SourceAttributionV1 } from './contracts/task6';
import type { ClaimResult7 } from './contracts/task7';
import type { DisplayFrame } from './presentation';
import { AUTHORITY_LABEL } from './presentation';
import { reasonText } from './reasons';
import { boundedArgs, clean } from './text';

export interface DetailRow {
  label: string;
  value: string;
  /** Full value for a Copyable, never truncated. */
  copy?: string;
}
export const SOURCE_KIND_LABEL: Record<SourceAttributionV1['kind'], string> = {
  pc_source_attributed: 'Source region (entry not proven)',
  internal_entry_observed: 'Internal entry proven',
  static_reachable_only: 'Static reachable only, NOT observed',
  unresolved: 'Source attribution unresolved',
};
const CODE_ORIGIN: Record<string, string> = {
  pinned_state: 'Code from the simulated block state',
  frame_created: 'Code created in this transaction',
  frame_mutated: 'Code changed earlier in this transaction',
  eip7702_delegate: 'EIP-7702 delegated code',
  unresolved: 'Code origin unresolved',
};
const CODE_RESOLUTION: Record<string, string> = {
  exact_runtime: 'Exact verified runtime',
  verified_transformed: 'Verified (transformed runtime)',
  unverified_runtime: 'Runtime not verified',
  no_code: 'No contract code',
  unresolved: 'Code identity unresolved',
};
const EXECUTION: Record<string, string> = { returned: 'Returned', reverted: 'Reverted', error: 'Error', unknown: 'Unknown' };
const EFFECTS: Record<string, string> = { yes: 'yes', no: 'no', unknown: 'unknown' };
const addr = (label: string, v: string | undefined): DetailRow => (v ? { label, value: v, copy: v } : { label, value: 'not reported' });
const AUTHORITY_RANK: Record<ClaimResult7['authority'], number> = { firm_verified_eoa: 4, firm_verified_erc1271: 4, original_document: 3, ai_candidate: 2, unknown: 1 };
/** Task 7 strongestApplicableClaimId when it names an applicable claim, else the applicable claim with the highest authority. */
export function strongestClaim(f: DisplayFrame): ClaimResult7 | undefined {
  const applicable = f.claims.filter((c) => c.result === 'applicable_at_anchor');
  const id = f.result?.strongestApplicableClaimId;
  const named = id === undefined ? undefined : applicable.find((c) => c.claimId === id);
  if (named) return named;
  let best: ClaimResult7 | undefined;
  for (const c of applicable) if (!best || AUTHORITY_RANK[c.authority] > AUTHORITY_RANK[best.authority]) best = c;
  return best;
}
export function frameDetail(f: DisplayFrame): DetailRow[] {
  const fr = f.frame;
  const rows: DetailRow[] = [
    { label: 'Frame', value: `${f.ordinal} (${f.index + 1} in trace order)` },
    { label: 'Frame ID', value: fr.frameId, copy: fr.frameId },
    { label: 'Call type', value: fr.callType },
    addr('Executed code', fr.codeAddress),
    addr('Storage context', fr.storageContextAddress),
    addr('Original target', fr.to),
    addr('Root context', fr.logicalRootAddress),
    { label: 'Code origin', value: CODE_ORIGIN[fr.codeOrigin] ?? fr.codeOrigin },
    { label: 'Code identity', value: CODE_RESOLUTION[fr.codeResolution] ?? fr.codeResolution },
    fr.runtimeHash ? { label: 'Runtime hash', value: fr.runtimeHash, copy: fr.runtimeHash } : { label: 'Runtime hash', value: 'unknown' },
  ];
  if (fr.callType === 'DELEGATECALL' && fr.codeAddress && fr.storageContextAddress && fr.codeAddress !== fr.storageContextAddress) {
    rows.push({ label: 'Proxy context', value: 'Code runs from the executed-code address against the storage of the storage-context address.' });
  }
  if (fr.codeOrigin === 'frame_created' && !fr.runtimeHash) rows.push({ label: 'Created code', value: 'Frame-time code identity unknown' });
  if (fr.codeOrigin === 'eip7702_delegate' && fr.codeResolution !== 'exact_runtime') rows.push({ label: 'EIP-7702', value: 'Delegated code not resolved; no earlier review is borrowed.' });
  const fnRow: DetailRow = { label: 'Function', value: f.functionLabel };
  if (f.functionExact) fnRow.copy = f.functionExact;
  rows.push(fnRow);
  const args = fr.functionResolution.decodedArgs;
  if (args !== undefined) {
    const b = f.argsInvalid ? null : boundedArgs(args);
    rows.push(b ? { label: 'Arguments', value: b.truncated ? `(shortened) ${b.text}` : b.text } : { label: 'Arguments', value: 'Arguments could not be displayed' });
  }
  rows.push({ label: 'Execution', value: EXECUTION[fr.execution] ?? fr.execution });
  rows.push({ label: 'Reverted ancestor', value: fr.revertedAncestor ? 'yes' : 'no' });
  rows.push({ label: 'Effects committed', value: fr.revertedAncestor && fr.effectsCommitted === 'yes' ? 'no' : (EFFECTS[fr.effectsCommitted] ?? 'unknown') });
  if (fr.error) rows.push({ label: 'Error', value: clean(fr.error, 120) });
  rows.push({ label: 'Audit scope', value: f.coverageLabel });
  const strongest = strongestClaim(f);
  if (strongest) rows.push({ label: 'Claim authority', value: AUTHORITY_LABEL[strongest.authority] });
  for (const code of [...f.displayReasons, ...(f.result?.reasonCodes ?? []), ...fr.reasonCodes]) rows.push({ label: 'Reason', value: clean(reasonText(code), 160) });
  return rows;
}
export interface SourceRow {
  label: string;
  functionId: string;
  proofRefs: number;
}
/** Internal source analysis, separate from the EVM tree. None of these are counted as executed frames. */
export function sourceRegions(f: DisplayFrame): SourceRow[] {
  return f.frame.sourceAttributions.slice(0, 50).map((s) => ({
    label: SOURCE_KIND_LABEL[s.kind],
    functionId: clean(s.functionId ?? s.sourceRef ?? 'unnamed region', 120),
    proofRefs: s.proofRefs.length,
  }));
}
