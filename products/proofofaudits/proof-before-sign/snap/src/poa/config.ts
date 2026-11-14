/**
 * Task 8 configuration. Pure modules receive a Task8Config object; only readBuildConfig() reads the
 * esbuild defines (set in scripts/build.mjs), each behind a typeof guard so bundles without the defines
 * (existing handler-test harnesses) still load. Nothing here runs at module scope.
 */
import type { Task3ProofMetadataV1 } from './contracts/task3';
import { parseTask3Metadata } from './contracts/task3';

export interface ChainInfo {
  caip2: string;
  numeric: string;
  name: string;
  maxGas: bigint;
}
export interface Task8Config {
  enabled: boolean;
  /** HTTPS origin, or http://localhost / 127.0.0.1 in a local build. No path, no userinfo. */
  previewUrl: string;
  /** Lowercase hostnames whose HTTPS original-report links may be rendered. Default empty. */
  proofLinkHosts: readonly string[];
  /** Local http development build: enables chain 31337, the fixture label and MOCK proof metadata. */
  local: boolean;
  snapVersion: string;
  deadlineMs: number;
  maxResponseBytes: number;
  maxFrames: number;
  pageSize: number;
  sessionTtlMs: number;
  maxSessions: number;
  /** MOCK Task 3 metadata (local builds only). Empty in release builds. */
  mockProofMetadata: readonly Task3ProofMetadataV1[];
}
/** Decision D-7 bounds and D-15 page size. */
export const DEFAULTS = {
  deadlineMs: 5000,
  maxResponseBytes: 2_097_152,
  maxFrames: 5000,
  pageSize: 10,
  sessionTtlMs: 120_000,
  maxSessions: 16,
} as const;
export function chainInfo(caip2: string, local: boolean): ChainInfo | null {
  if (caip2 === 'eip155:1') return { caip2, numeric: '1', name: 'Ethereum', maxGas: 30_000_000n };
  if (caip2 === 'eip155:8453') return { caip2, numeric: '8453', name: 'Base', maxGas: 240_000_000n };
  if (local && caip2 === 'eip155:31337') return { caip2, numeric: '31337', name: 'Local development chain', maxGas: 30_000_000n };
  return null;
}
declare const POA_TASK8_PREVIEW: boolean | undefined;
declare const POA_PREVIEW_URL: string | undefined;
declare const POA_PROOF_LINK_HOSTS: string[] | undefined;
declare const POA_TASK8_LOCAL: boolean | undefined;
declare const POA_TASK8_MOCK_PROOF_METADATA: unknown[] | undefined;
declare const POA_VERSION: string | undefined;
export function readBuildConfig(): Task8Config {
  const local = typeof POA_TASK8_LOCAL !== 'undefined' && POA_TASK8_LOCAL === true;
  const mock = local && typeof POA_TASK8_MOCK_PROOF_METADATA !== 'undefined' && Array.isArray(POA_TASK8_MOCK_PROOF_METADATA) ? POA_TASK8_MOCK_PROOF_METADATA : [];
  return {
    enabled: typeof POA_TASK8_PREVIEW !== 'undefined' && POA_TASK8_PREVIEW === true,
    previewUrl: typeof POA_PREVIEW_URL !== 'undefined' ? POA_PREVIEW_URL : '',
    proofLinkHosts: typeof POA_PROOF_LINK_HOSTS !== 'undefined' && Array.isArray(POA_PROOF_LINK_HOSTS) ? POA_PROOF_LINK_HOSTS : [],
    local,
    snapVersion: typeof POA_VERSION !== 'undefined' ? POA_VERSION : '',
    ...DEFAULTS,
    mockProofMetadata: mock.map(parseTask3Metadata).filter((m): m is Task3ProofMetadataV1 => m !== null),
  };
}
