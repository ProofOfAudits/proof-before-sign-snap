/**
 * Task 6 adapter contract (TYPES ONLY), copied for Task 8.
 *
 * Provenance: committed Codex branch codex/poa-task6-continuation
 *   commit 40e58a891f710dcb130bdb43fd32623c843c3d32
 *   products/proofofaudits/backend/src/txPreview/contracts/dto.ts
 *     sha256 cfa0d45f5a3b04db1512d53c19ff404d1622ab2d9c06fcdf08a8126a556113f6
 *   products/proofofaudits/backend/src/txPreview/contracts/reasonCodes.ts
 *     sha256 0a19d1fa3629ade5dd9a4c2be28f5d12342cb739c2bc213e186b595c24067b4e
 *   products/proofofaudits/backend/src/txPreview/contracts/schemas.ts
 *     sha256 2431dc53553313bbcbf18bab07c62041533b174ef8a416f4536c26005f7a3c9f
 *   (byte-identical to the earlier uncommitted Stage A snapshot on feat/poa-task6-tx-preview.)
 * Task 8 never edits Task 6 code. If Task 6 changes these files, re-copy and re-run test/poa-contracts.test.mjs.
 * Real Task 6 HTTP endpoint POST /v1/previews/transactions exists at 40e58a89 (http/routes.ts) but is not
 * reachable from a public Snap: it requires a bearer token and registers no CORS handler. Integration BLOCKED.
 */
export type Address = `0x${string}`;
export type Hex = `0x${string}`;
export type Hash32 = Hex;
/** Safe decimal string. Never a JS number for wei/gas. */
export type UInt = string;
export interface ChainIdV1 {
  caip2: `eip155:${string}`;
  numeric: UInt;
}
export interface AccessListEntryV1 {
  address: Address;
  storageKeys: Hash32[];
}
export interface PreviewTxV1 {
  from: Address;
  to?: Address | null;
  data: Hex;
  valueWei: UInt;
  gasLimit?: UInt;
  nonce?: UInt;
  maxFeePerGasWei?: UInt;
  maxPriorityFeePerGasWei?: UInt;
  gasPriceWei?: UInt;
  type?: UInt;
  accessList?: AccessListEntryV1[];
  authorizationList?: unknown[];
}
export type RequestedDepth = 'base' | 'source_regions';
export interface PreviewRequestV1 {
  schemaVersion: 'poa.tx-preview.request.v1';
  chainId: ChainIdV1;
  tx: PreviewTxV1;
  txFieldPresence: string[];
  client?: { snapVersion?: string; requestOrigin?: string };
  requestedDepth: RequestedDepth;
}
/** Inbound wire body (Task 6 D-5): CAIP-2 string and the wallet's raw fields. */
export interface InboundPreviewBodyV1 {
  schemaVersion: 'poa.tx-preview.request.v1';
  chainId: string;
  tx: Record<string, unknown>;
  requestedDepth?: RequestedDepth;
  client?: { snapVersion?: string; requestOrigin?: string };
}
export type StatePhase = 'post_block' | 'pre_block' | 'post_transaction' | 'frame_time' | 'unknown';
export interface SimulationAnchorV1 {
  chainId: UInt;
  blockNumber: UInt;
  blockHash: Hash32;
  parentHash: Hash32;
  statePhase: StatePhase;
  tracerStateSemantics: 'calibrated' | 'unverified';
  timestampUnix?: UInt;
  providerCapabilitiesId: string;
  chainForkId?: string;
  reorgCheck: 'stable_at_response' | 'reorged' | 'not_checked';
}
export const CALL_TYPES = ['CALL', 'STATICCALL', 'DELEGATECALL', 'CALLCODE', 'CREATE', 'CREATE2', 'SELFDESTRUCT', 'UNKNOWN'] as const;
export type CallType = (typeof CALL_TYPES)[number];
export type CodeOrigin = 'pinned_state' | 'frame_created' | 'frame_mutated' | 'eip7702_delegate' | 'unresolved';
export type CodeResolution = 'exact_runtime' | 'verified_transformed' | 'unverified_runtime' | 'no_code' | 'unresolved';
export type FunctionResolutionKind =
  | 'exact_verified_abi_selector_match'
  | 'source_entry_proven'
  | 'candidate_signature_only'
  | 'verified_receive_or_fallback'
  | 'none';
export type FrameClassification = 'contract' | 'eoa' | 'precompile' | 'eip7702_delegated_eoa' | 'created_in_tx' | 'unknown';
export interface FunctionResolutionV1 {
  kind: FunctionResolutionKind;
  compilationId?: string;
  functionId?: string;
  canonicalSignature?: string;
  selector?: Hex;
  decodedArgs?: unknown[];
  confidenceReasons: string[];
  proofRefs: string[];
}
export type SourceAttributionKind = 'pc_source_attributed' | 'internal_entry_observed' | 'static_reachable_only' | 'unresolved';
export interface SourceAttributionV1 {
  kind: SourceAttributionKind;
  functionId?: string;
  sourceRef?: string;
  pcRanges?: Array<{ fromPc: number; toPc: number }>;
  proofRefs: string[];
}
export interface ProxyHintV1 {
  kind: 'erc1967_impl' | 'erc1967_beacon' | 'erc1167_clone' | 'erc2535_facet' | 'eip7702_designator';
  hintedTarget?: Address;
  agreesWithTrace: boolean | 'n/a';
}
export interface FrameLogV1 {
  address: Address;
  topic0?: Hash32;
  dataHash: Hash32;
  committed: 'yes' | 'no' | 'unknown';
}
export interface RevertDecodedV1 {
  kind: 'Error' | 'Panic' | 'custom';
  signature?: string;
  args?: unknown[];
}
export interface ExecutionFrameV1 {
  frameId: string;
  parentFrameId?: string;
  traceAddress: number[];
  depth: number;
  callType: CallType;
  from: Address;
  to?: Address;
  logicalRootAddress?: Address;
  codeAddress?: Address;
  storageContextAddress?: Address;
  codeOrigin: CodeOrigin;
  runtimeHash?: Hash32;
  codeProofRef?: string;
  inputHash?: Hash32;
  inputPreview?: Hex;
  selector?: Hex;
  valueWei?: UInt;
  gasProvided?: UInt;
  gasUsed?: UInt;
  execution: 'returned' | 'reverted' | 'error' | 'unknown';
  revertedAncestor: boolean;
  effectsCommitted: 'yes' | 'no' | 'unknown';
  error?: string;
  rawRevertDataHash?: Hash32;
  codeResolution: CodeResolution;
  functionResolution: FunctionResolutionV1;
  sourceAttributions: SourceAttributionV1[];
  reasonCodes: string[];
  classification?: FrameClassification;
  proxyHints?: ProxyHintV1[];
  logs?: FrameLogV1[];
  revertDecoded?: RevertDecodedV1;
}
export type PreviewOutcome = 'success' | 'revert' | 'simulation_failed' | 'unsupported';
export type PreviewCompleteness = 'full_evm_frames' | 'partial_frames' | 'no_trusted_trace';
export type CoverageEvaluation = 'not_evaluated' | 'resolved_by_task7' | 'blocked_by_change_fence' | 'registry_unavailable';
export interface PreviewCountsV1 {
  observedEvmFrames: number;
  externallyAbiResolvedFrames: number;
  pcSourceRegions: number;
  provenInternalEntries: number;
  unresolvedFrameCode: number;
}
export interface PreviewResponseV1 {
  schemaVersion: 'poa.tx-preview.response.v1';
  previewId: string;
  previewInputHash: Hash32;
  anchor?: SimulationAnchorV1;
  simulatedAtIso: string;
  outcome: PreviewOutcome;
  completeness: PreviewCompleteness;
  assumptions: string[];
  frames: ExecutionFrameV1[];
  counts: PreviewCountsV1;
  evidenceQueryKeys: string[];
  coverageEvaluation: CoverageEvaluation;
  coverageResult?: unknown;
  providerInfo: { capabilityVersion: string; tracer: string; traceHash?: Hash32 };
  errors: string[];
  expiresAtIso: string;
  reasonCodes: string[];
}
/** Task 6 reasonCodes.ts, SPEC_REASON_CODES + TASK6_EXTRA_REASON_CODES, verbatim. */
export const REASON_CODES = [
  'CHAIN_UNSUPPORTED',
  'TX_MALFORMED',
  'TX_FIELD_MISSING',
  'TX_UNSUPPORTED_TYPE',
  'TX_GAS_CONTEXT_ASSUMED',
  'RPC_UNAVAILABLE',
  'RPC_METHOD_UNSUPPORTED',
  'RPC_TIMEOUT',
  'TRACE_TRUNCATED',
  'TRACE_STRUCTURAL_INVALID',
  'TRACE_REVERT',
  'STATE_PHASE_UNCALIBRATED',
  'BLOCK_REORGED',
  'FRAME_TIME_CODE_UNRESOLVED',
  'FRAME_CREATED_CODE_UNRESOLVED',
  'PROXY_DISPATCH_UNCERTAIN',
  'EIP7702_AUTH_CONTEXT_MISSING',
  'ERC4337_USEROP_NOT_RAW_TX',
  'RUNTIME_NOT_VERIFIED',
  'ABI_NO_EXACT_MATCH',
  'SELECTOR_CANDIDATES_ONLY',
  'SOURCE_MAP_MISSING',
  'OPTIMIZER_INLINE_AMBIGUOUS',
  'INTERNAL_ENTRY_UNPROVEN',
  'TASK4_UNAVAILABLE',
  'TASK5_FENCE_ACTIVE',
  'TASK7_NOT_AVAILABLE',
  'EVIDENCE_POINTER_STALE',
  'CALL_TREE_INCOMPLETE',
  'INPUT_CHANGED_AFTER_PREVIEW',
  'NOT_A_SOLIDITY_FUNCTION',
  'PROXY_HINT_STALE',
  'TASK3_REGISTRY_UNAVAILABLE',
  'CONTRACT_CREATION_UNSUPPORTED',
  'RPC_RESPONSE_TOO_LARGE',
  'PREVIEW_EXPIRED',
  'PREVIEW_NOT_FOUND',
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];
export const REQUEST_SCHEMA = 'poa.tx-preview.request.v1';
export const RESPONSE_SCHEMA = 'poa.tx-preview.response.v1';
/** Task 6 normalizeRequest.ts MAX_CALLDATA_BYTES. */
export const MAX_CALLDATA_BYTES = 131_072;
