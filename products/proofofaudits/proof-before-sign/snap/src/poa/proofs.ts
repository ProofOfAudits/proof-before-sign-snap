/**
 * ProofExplorer model. Lists every Task 7 claim for a frame (applicable and inapplicable), so exclusions and
 * disagreeing firms are visible next to each other. Original links come only from validated metadata and
 * pass a parsed-hostname allowlist; they render as SDK Links, which open only on an explicit user click.
 */
import type { Task3ProofMetadataV1 } from './contracts/task3';
import type { ClaimResult7, Finding7 } from './contracts/task7';
import type { DisplayFrame, SafePreviewDisplay } from './presentation';
import { AUTHORITY_LABEL } from './presentation';
import { clean } from './text';

/** Returns the normalized URL only if it is https, has no userinfo or port, and its parsed host is allowlisted. */
export function safeProofLink(raw: unknown, allowHosts: readonly string[]): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username !== '' || u.password !== '' || u.port !== '') return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!allowHosts.map((h) => h.toLowerCase()).includes(host)) return null;
  return u.href;
}
export const FINDING_STATE: Record<Finding7['state'], string> = {
  open: 'Open',
  reportedly_fixed_not_rechecked: 'Reported fixed, not independently rechecked',
  independently_rechecked: 'Independently rechecked',
  withdrawn: 'Withdrawn',
  unknown: 'State unknown',
};
export interface ClaimView {
  title: string;
  lines: Array<{ label: string; value: string; copy?: string }>;
  findings: string[];
  link: string | null;
  originalLabel: string;
}
export function claimView(c: ClaimResult7, meta: readonly Task3ProofMetadataV1[], allowHosts: readonly string[]): ClaimView {
  const m = meta.find((x) => x.reportSha256 === c.original.reportSha256);
  const link = m ? safeProofLink(m.originalUrl, allowHosts) : null;
  const firm = c.firmId ? clean(c.firmId, 64) : 'Firm not identified';
  const lines: ClaimView['lines'] = [
    { label: 'Result', value: c.result === 'applicable_at_anchor' ? 'Applies to this frame at the simulated block' : 'Does not apply to this frame' },
    { label: 'Authority', value: AUTHORITY_LABEL[c.authority] },
    { label: 'Scope basis', value: clean(c.scopeBasis, 80) },
    { label: 'Report', value: clean(c.auditReportId, 80) },
    { label: 'Report date', value: clean(c.original.reportDate, 20) },
    { label: 'Reviewed commit', value: c.reviewed.sourceCommit ? clean(c.reviewed.sourceCommit, 64) : 'unknown', copy: clean(c.reviewed.sourceCommit, 64) },
    { label: 'Reviewed compilation', value: clean(c.reviewed.compilationId, 120) },
    { label: 'Reviewed runtime variant', value: clean(c.reviewed.runtimeVariantId, 120) },
    { label: 'Report sha256', value: c.original.reportSha256, copy: c.original.reportSha256 },
    { label: 'Citation', value: clean(m?.page || m?.section ? [m.page && `page ${m.page}`, m.section && `section ${m.section}`].filter(Boolean).join(', ') : c.original.citation, 120) },
    { label: 'Original hash verified', value: c.original.hashVerified ? 'yes' : 'no' },
    { label: 'Reviewed source verified', value: c.original.reviewedSourceVerified ? 'yes' : 'no' },
    { label: 'Signature proof refs', value: String(c.provenance.signatureProofRefs.length) },
    { label: 'Scope proof refs', value: String(c.provenance.scopeProofRefs.length) },
  ];
  if (c.exclusions.length) lines.push({ label: 'Excluded in this report', value: clean(c.exclusions.join(', '), 200) });
  for (const r of c.reasonCodes.slice(0, 8)) lines.push({ label: 'Reason', value: clean(r, 80) });
  const failed = c.gates.filter((g) => !g.passed).map((g) => g.gate);
  if (failed.length) lines.push({ label: 'Gates not passed', value: clean(failed.join(', '), 200) });
  return {
    title: `${firm} · ${c.result === 'applicable_at_anchor' ? 'applies' : 'does not apply'}`,
    lines,
    findings: c.findings.slice(0, 32).map((f) => `${f.severity.toUpperCase()} ${clean(f.findingId, 64)}: ${FINDING_STATE[f.state]}`),
    link,
    originalLabel: c.original.available ? (link ? 'Original report available (opens only when you select the link)' : 'Original report recorded; no verified link in this build') : 'Original proof unavailable',
  };
}
/** True when independent reports disagree for this frame (one applies, another excludes or does not apply). */
export function reportsDisagree(f: DisplayFrame): boolean {
  const applies = f.claims.some((c) => c.result === 'applicable_at_anchor');
  const other = f.claims.some((c) => c.result === 'inapplicable' || c.exclusions.length > 0);
  return applies && other && new Set(f.claims.map((c) => c.auditReportId)).size > 1;
}
export function asOfLabel(d: SafePreviewDisplay): string {
  if (!d.task7) return 'No evidence revision';
  const when = Number.isFinite(d.task7.checkedAtMs) ? new Date(d.task7.checkedAtMs).toISOString() : 'unknown time';
  return `As of evidence revision ${clean(d.task7.revision, 64)}, checked ${when}${d.task7.historyOnly ? ' (not current)' : ''}`;
}
