/** Cannot-verify panels. None of them shows any coverage, old or new. */
import { Box, Heading, Text } from '@metamask/snaps-sdk/jsx';
import { caption, disclaimer, navButton, type El } from './common';

export type FallbackKind =
  | 'timeout'
  | 'network'
  | 'http'
  | 'rejected'
  | 'too_large'
  | 'bad_json'
  | 'CHAIN_UNSUPPORTED'
  | 'TX_MALFORMED'
  | 'TX_FIELD_MISSING'
  | 'TX_UNSUPPORTED_TYPE'
  | 'ERC4337_USEROP_NOT_RAW_TX'
  | 'CONTRACT_CREATION_UNSUPPORTED'
  | 'SCHEMA_INCOMPATIBLE'
  | 'SCHEMA_INVALID'
  | 'INPUT_HASH_MISMATCH'
  | 'CHAIN_MISMATCH'
  | 'PREVIEW_EXPIRED'
  | 'SESSION_EXPIRED'
  | 'internal';
const COPY: Record<FallbackKind, { title: string; detail: string; retry: boolean; requestMade: boolean }> = {
  timeout: { title: 'Simulation unavailable: cannot verify this transaction', detail: 'The preview service did not answer within the time limit.', retry: true, requestMade: true },
  network: { title: 'Simulation unavailable: cannot verify this transaction', detail: 'The preview service could not be reached.', retry: true, requestMade: true },
  http: { title: 'Simulation unavailable: cannot verify this transaction', detail: 'The preview service returned an error.', retry: true, requestMade: true },
  rejected: { title: 'Preview service rejected this request', detail: 'The preview service did not accept this transaction. No audit coverage can be shown.', retry: false, requestMade: true },
  too_large: { title: 'Simulation unavailable: cannot verify this transaction', detail: 'The preview response was larger than this Snap accepts.', retry: true, requestMade: true },
  bad_json: { title: 'Simulation unavailable: cannot verify this transaction', detail: 'The preview response could not be read.', retry: true, requestMade: true },
  CHAIN_UNSUPPORTED: { title: 'Unsupported chain: cannot verify', detail: 'This preview supports Ethereum and Base only.', retry: false, requestMade: false },
  TX_MALFORMED: { title: 'Transaction input rejected: cannot verify', detail: 'A transaction field is malformed.', retry: false, requestMade: false },
  TX_FIELD_MISSING: { title: 'Transaction input rejected: cannot verify', detail: 'A required transaction field is missing.', retry: false, requestMade: false },
  TX_UNSUPPORTED_TYPE: { title: 'Transaction type not supported: cannot verify', detail: 'This transaction type is not supported by the preview.', retry: false, requestMade: false },
  ERC4337_USEROP_NOT_RAW_TX: { title: 'UserOperation, not a raw transaction', detail: 'ERC-4337 UserOperations are not simulated by this preview.', retry: false, requestMade: false },
  CONTRACT_CREATION_UNSUPPORTED: { title: 'Contract deployment: cannot verify', detail: 'Deployments are not simulated by this preview.', retry: false, requestMade: false },
  SCHEMA_INCOMPATIBLE: { title: 'Incompatible preview service', detail: 'The service answered with a response version this Snap does not support.', retry: true, requestMade: true },
  SCHEMA_INVALID: { title: 'Preview response invalid: cannot verify', detail: 'The preview response failed validation.', retry: true, requestMade: true },
  INPUT_HASH_MISMATCH: { title: 'Preview no longer matches this transaction', detail: 'The preview belongs to a different transaction.', retry: true, requestMade: true },
  CHAIN_MISMATCH: { title: 'Preview chain mismatch: cannot verify', detail: 'The preview was simulated on a different chain.', retry: true, requestMade: true },
  PREVIEW_EXPIRED: { title: 'Preview expired; inspect again', detail: 'The preview expired before it could be used.', retry: true, requestMade: true },
  SESSION_EXPIRED: { title: 'Preview expired; inspect again', detail: 'Earlier results are not shown as current.', retry: false, requestMade: true },
  internal: { title: 'Cannot verify this transaction', detail: 'An internal error occurred.', retry: false, requestMade: false },
};
export function fallbackScreen(kind: FallbackKind, opts: { retryable: boolean; fixture: boolean }): El {
  const c = COPY[kind];
  return (
    <Box>
      {caption(opts.fixture)}
      <Heading>{c.title}</Heading>
      <Text>{c.detail}</Text>
      <Text>No audit coverage is shown for this transaction.</Text>
      {c.requestMade ? null : <Text size="sm">No preview request was made.</Text>}
      {c.retry && opts.retryable ? navButton('poa8:retry', 'Retry preview') : null}
      {disclaimer()}
    </Box>
  );
}
