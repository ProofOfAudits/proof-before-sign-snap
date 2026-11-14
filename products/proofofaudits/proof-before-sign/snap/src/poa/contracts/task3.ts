/**
 * Task 3 original-proof metadata: Task-8-owned MOCK adapter type.
 *
 * The real Task 3 port (GET /v1/evidence/proof/:ref in the uncommitted Codex worktree
 * /home/vamshi/.codex/worktrees/poa-task3-registry/veersec/services/evidence-registry/src/api.ts) needs an
 * authenticated principal, and a public Snap bundle may not carry a credential (decision D-13). The Snap
 * therefore never calls Task 3. This shape exists only so that MOCK fixtures (local builds) and a future
 * public Task 3 metadata source can supply an original-report URL. Integration: PENDING / BLOCKED-on-contract.
 */
export const TASK3_MOCK_SCHEMA = 'poa.task8.mock.proof-metadata.v1';
export interface Task3ProofMetadataV1 {
  schemaVersion: typeof TASK3_MOCK_SCHEMA;
  /** Lowercase hex sha256 of the original report, joined to Task 7 claim.original.reportSha256. */
  reportSha256: string;
  /** Untrusted. Rendered as a link only after safeProofLink() accepts it. */
  originalUrl?: string;
  page?: string;
  section?: string;
  /** Always true: this adapter has no real source yet. */
  mock: true;
}
const HEX64 = /^[0-9a-f]{64}$/;
/** Strict validation of one metadata object; unknown keys reject it. */
export function parseTask3Metadata(value: unknown): Task3ProofMetadataV1 | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const allowed = new Set(['schemaVersion', 'reportSha256', 'originalUrl', 'page', 'section', 'mock']);
  if (Object.keys(v).some((k) => !allowed.has(k))) return null;
  if (v.schemaVersion !== TASK3_MOCK_SCHEMA || v.mock !== true) return null;
  if (typeof v.reportSha256 !== 'string' || !HEX64.test(v.reportSha256)) return null;
  for (const k of ['originalUrl', 'page', 'section'] as const) {
    if (v[k] !== undefined && (typeof v[k] !== 'string' || (v[k] as string).length > 2048)) return null;
  }
  const out: Task3ProofMetadataV1 = { schemaVersion: TASK3_MOCK_SCHEMA, reportSha256: v.reportSha256, mock: true };
  if (typeof v.originalUrl === 'string') out.originalUrl = v.originalUrl;
  if (typeof v.page === 'string') out.page = v.page;
  if (typeof v.section === 'string') out.section = v.section;
  return out;
}
