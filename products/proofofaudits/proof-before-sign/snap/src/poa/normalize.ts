/**
 * SnapTxNormalizer. Maps the MetaMask onTransaction input to
 *  - `wire`: the Task 6 inbound body (CAIP-2 string, the wallet's own field values, Task 6 D-5), and
 *  - `expected`: the PreviewRequestV1 that Task 6 normalizeRequest.ts derives from that body, so the
 *    client can recompute previewInputHash itself (decision D-5).
 * Quantities stay strings / BigInt; nothing is coerced to a JS number. Never logs. Never sends the
 * transaction origin (origin privacy, T8-008).
 * Mirrors products/proofofaudits/backend/src/txPreview/input/normalizeRequest.ts (sha256
 * a9a5eebd5a527136ac7857219503ace1a370755f3d7cf6595b978a4a2bd3bbd1), input/quantities.ts (sha256
 * 36331cad52da655ec105030fcd3383b8bb314d97c4d929a273a25b34e5c5c296) and input/caip2.ts (sha256
 * 25d59f75b96c90c53bdaa422a47d202e78ab66b58aa8d1a77b6f7b85e7c2fc59) on branch codex/poa-task6-continuation,
 * commit 40e58a891f710dcb130bdb43fd32623c843c3d32. Rules only; no code copied.
 */
import type { AccessListEntryV1, InboundPreviewBodyV1, PreviewRequestV1, PreviewTxV1 } from './contracts/task6';
import { MAX_CALLDATA_BYTES } from './contracts/task6';
import { isJsonData } from './contracts/schema';
import { validChecksum } from './canonical';
import { chainInfo, type ChainInfo } from './config';

export type NormalizeCode =
  | 'CHAIN_UNSUPPORTED'
  | 'TX_MALFORMED'
  | 'TX_FIELD_MISSING'
  | 'TX_UNSUPPORTED_TYPE'
  | 'ERC4337_USEROP_NOT_RAW_TX'
  | 'CONTRACT_CREATION_UNSUPPORTED';
export type NormalizeResult =
  | { ok: true; wire: InboundPreviewBodyV1; expected: PreviewRequestV1; chain: ChainInfo }
  | { ok: false; code: NormalizeCode; detail: string };

export const SNAP_TX_FIELDS = [
  'from',
  'to',
  'data',
  'input',
  'value',
  'gas',
  'gasLimit',
  'nonce',
  'maxFeePerGas',
  'maxPriorityFeePerGas',
  'gasPrice',
  'type',
  'accessList',
  'authorizationList',
] as const;
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const HEX_RE = /^0x(?:[0-9a-fA-F]{2})*$/;
const HASH32_RE = /^0x[0-9a-fA-F]{64}$/;
const HEX_QTY_RE = /^0x[0-9a-fA-F]{1,64}$/;
const DEC_QTY_RE = /^(?:0|[1-9][0-9]{0,77})$/;
const CAIP2_RE = /^eip155:([1-9][0-9]{0,15})$/;

class Reject extends Error {
  constructor(
    readonly code: NormalizeCode,
    readonly detail: string,
  ) {
    super(code);
  }
}
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
function quantity(value: unknown, field: string): bigint {
  if (typeof value !== 'string' || value.length > 80) throw new Reject('TX_MALFORMED', `${field}_not_string_quantity`);
  if (!HEX_QTY_RE.test(value) && !DEC_QTY_RE.test(value)) throw new Reject('TX_MALFORMED', `${field}_not_integer_quantity`);
  const n = BigInt(value);
  if (n > (1n << 256n) - 1n) throw new Reject('TX_MALFORMED', `${field}_overflow`);
  return n;
}
function address(value: unknown, field: string): `0x${string}` {
  if (typeof value !== 'string' || !ADDRESS_RE.test(value)) throw new Reject('TX_MALFORMED', `${field}_bad_address`);
  if (!validChecksum(value)) throw new Reject('TX_MALFORMED', `${field}_bad_checksum`);
  return `0x${value.slice(2).toLowerCase()}`;
}
function calldata(value: unknown, field: string): `0x${string}` {
  if (typeof value !== 'string' || !HEX_RE.test(value)) throw new Reject('TX_MALFORMED', `${field}_not_even_hex`);
  if ((value.length - 2) / 2 > MAX_CALLDATA_BYTES) throw new Reject('TX_MALFORMED', `${field}_too_large`);
  return value.toLowerCase() as `0x${string}`;
}
function accessList(value: unknown): AccessListEntryV1[] {
  if (!Array.isArray(value) || value.length > 256) throw new Reject('TX_MALFORMED', 'accessList_shape');
  return value.map((e, i) => {
    if (!isRecord(e) || Object.keys(e).some((k) => k !== 'address' && k !== 'storageKeys') || !Array.isArray(e.storageKeys) || e.storageKeys.length > 1024) {
      throw new Reject('TX_MALFORMED', `accessList_${i}_shape`);
    }
    return {
      address: address(e.address, `accessList_${i}`),
      storageKeys: e.storageKeys.map((k) => {
        if (typeof k !== 'string' || !HASH32_RE.test(k)) throw new Reject('TX_MALFORMED', `accessList_${i}_bad_storage_key`);
        return k.toLowerCase() as `0x${string}`;
      }),
    };
  });
}
// Task 6 40e58a89 rule: `sender` and `callData` alone mark a UserOperation (no `entryPoint` needed). Checked before
// field filtering, so those keys are never silently dropped and the outer fields previewed as a raw transaction.
const looksLikeUserOp = (v: unknown): boolean => isRecord(v) && 'sender' in v && 'callData' in v;

/** Normalize one onTransaction input. `local` enables the local development chain only. */
export function normalizeSnapTx(transaction: unknown, chainId: unknown, opts: { local: boolean; snapVersion?: string }): NormalizeResult {
  try {
    if (typeof chainId !== 'string' || !CAIP2_RE.test(chainId)) throw new Reject('CHAIN_UNSUPPORTED', 'caip2_not_eip155');
    const chain = chainInfo(chainId, opts.local);
    if (!chain) throw new Reject('CHAIN_UNSUPPORTED', 'chain_not_allowlisted');
    if (looksLikeUserOp(transaction)) throw new Reject('ERC4337_USEROP_NOT_RAW_TX', 'userop_shape');
    if (!isRecord(transaction)) throw new Reject('TX_MALFORMED', 'transaction_not_object');
    const raw: Record<string, unknown> = {};
    for (const k of SNAP_TX_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(transaction, k) && transaction[k] !== undefined) raw[k] = transaction[k];
    }
    if (raw.from === undefined) throw new Reject('TX_FIELD_MISSING', 'from');
    if (raw.to === undefined || raw.to === null) throw new Reject('CONTRACT_CREATION_UNSUPPORTED', 'no_to');
    for (const k of ['from', 'to'] as const) if (typeof raw[k] !== 'string' || (raw[k] as string).length > 64) throw new Reject('TX_MALFORMED', `${k}_bad_address`);
    const from = address(raw.from, 'from');
    const to = address(raw.to, 'to');
    const dataN = raw.data === undefined ? undefined : calldata(raw.data, 'data');
    const inputN = raw.input === undefined ? undefined : calldata(raw.input, 'input');
    if (dataN !== undefined && inputN !== undefined && dataN !== inputN) throw new Reject('TX_MALFORMED', 'data_input_mismatch');
    const gasN = raw.gas === undefined ? undefined : quantity(raw.gas, 'gas');
    const gasLimitN = raw.gasLimit === undefined ? undefined : quantity(raw.gasLimit, 'gasLimit');
    if (gasN !== undefined && gasLimitN !== undefined && gasN !== gasLimitN) throw new Reject('TX_MALFORMED', 'gas_gaslimit_mismatch');
    const gas = gasN ?? gasLimitN;
    if (gas !== undefined && gas > chain.maxGas) throw new Reject('TX_MALFORMED', 'gas_exceeds_chain_max');
    let type: string | undefined;
    if (raw.type !== undefined) {
      let t: bigint;
      try {
        t = quantity(raw.type, 'type');
      } catch {
        throw new Reject('TX_UNSUPPORTED_TYPE', 'type_not_quantity');
      }
      if (![0n, 1n, 2n, 4n].includes(t)) throw new Reject('TX_UNSUPPORTED_TYPE', 'type_not_supported');
      type = t.toString(10);
    }
    const tx: PreviewTxV1 = { from, to, data: dataN ?? inputN ?? '0x', valueWei: raw.value === undefined ? '0' : quantity(raw.value, 'value').toString(10) };
    if (gas !== undefined) tx.gasLimit = gas.toString(10);
    if (raw.nonce !== undefined) tx.nonce = quantity(raw.nonce, 'nonce').toString(10);
    if (raw.maxFeePerGas !== undefined) tx.maxFeePerGasWei = quantity(raw.maxFeePerGas, 'maxFeePerGas').toString(10);
    if (raw.maxPriorityFeePerGas !== undefined) tx.maxPriorityFeePerGasWei = quantity(raw.maxPriorityFeePerGas, 'maxPriorityFeePerGas').toString(10);
    if (raw.gasPrice !== undefined) tx.gasPriceWei = quantity(raw.gasPrice, 'gasPrice').toString(10);
    if (type !== undefined) tx.type = type;
    if (raw.accessList !== undefined) tx.accessList = accessList(raw.accessList);
    if (raw.authorizationList !== undefined) {
      // Preserved exactly (absent and [] stay distinct); never silently stripped (T8-007).
      if (!Array.isArray(raw.authorizationList) || raw.authorizationList.length > 64 || !isJsonData(raw.authorizationList)) {
        throw new Reject('TX_MALFORMED', 'authorizationList_shape');
      }
      tx.authorizationList = JSON.parse(JSON.stringify(raw.authorizationList)) as unknown[];
    }
    const txFieldPresence = Object.keys(raw).sort();
    const wireTx = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
    const wire: InboundPreviewBodyV1 = { schemaVersion: 'poa.tx-preview.request.v1', chainId, tx: wireTx, requestedDepth: 'base' };
    if (opts.snapVersion) wire.client = { snapVersion: opts.snapVersion.slice(0, 64) };
    const expected: PreviewRequestV1 = {
      schemaVersion: 'poa.tx-preview.request.v1',
      chainId: { caip2: chainId as `eip155:${string}`, numeric: chain.numeric },
      tx,
      txFieldPresence,
      requestedDepth: 'base',
    };
    if (wire.client) expected.client = { ...wire.client };
    return { ok: true, wire, expected, chain };
  } catch (error) {
    if (error instanceof Reject) return { ok: false, code: error.code, detail: error.detail };
    return { ok: false, code: 'TX_MALFORMED', detail: 'unreadable_transaction' };
  }
}
