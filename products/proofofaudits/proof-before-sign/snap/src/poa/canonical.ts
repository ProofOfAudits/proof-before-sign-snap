/**
 * Task 6 wire-contract hash algorithms, re-implemented client-side from Task 6
 * products/proofofaudits/backend/src/txPreview/input/canonicalHash.ts on branch codex/poa-task6-continuation,
 * commit 40e58a891f710dcb130bdb43fd32623c843c3d32,
 * sha256 059d47d60f1c3d62a992c9bcab12d105aeb63abf852cde201626b54ab5595f1a. Not Codex code: these are the
 * documented algorithms the client needs to check a response belongs to its own transaction.
 */
import { sha256 } from '@noble/hashes/sha2';
import { keccak_256 } from '@noble/hashes/sha3';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import type { PreviewRequestV1 } from './contracts/task6';

/** Sorted-key JSON without whitespace. Rejects undefined, functions, symbols, bigint and non-finite numbers. */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isFinite(value)) throw new TypeError('canonicalJson: non-finite number');
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
      const o = value as Record<string, unknown>;
      const keys = Object.keys(o).sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
    }
    default:
      throw new TypeError(`canonicalJson: unsupported ${typeof value}`);
  }
}
export function sha256Hex(input: string): string {
  return bytesToHex(sha256(utf8ToBytes(input)));
}
export function keccakHex(input: string): string {
  return bytesToHex(keccak_256(utf8ToBytes(input)));
}
/** '0x' + sha256(canonical({ chainId: caip2, tx, txFieldPresence sorted })). */
export function previewInputHash(request: Pick<PreviewRequestV1, 'chainId' | 'tx' | 'txFieldPresence'>): `0x${string}` {
  const presence = [...request.txFieldPresence].sort();
  return `0x${sha256Hex(canonicalJson({ chainId: request.chainId.caip2, tx: request.tx, txFieldPresence: presence }))}`;
}
/** sha256(previewId ':' traceAddress.join('.')). */
export function frameIdFor(previewId: string, traceAddress: readonly number[]): string {
  return sha256Hex(`${previewId}:${traceAddress.join('.')}`);
}
/** EIP-55 checksum check for a mixed-case 0x address (lowercase or uppercase bodies pass). */
export function validChecksum(address: string): boolean {
  const body = address.slice(2);
  if (body === body.toLowerCase() || body === body.toUpperCase()) return true;
  const h = keccakHex(body.toLowerCase());
  for (let i = 0; i < 40; i += 1) {
    const c = body.charAt(i);
    const nibble = parseInt(h.charAt(i), 16);
    if (/[a-f]/i.test(c) && (nibble >= 8 ? c !== c.toUpperCase() : c !== c.toLowerCase())) return false;
  }
  return true;
}
