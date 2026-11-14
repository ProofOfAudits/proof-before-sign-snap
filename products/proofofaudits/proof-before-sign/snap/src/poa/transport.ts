/**
 * Task6PreviewClient. One bounded HTTPS POST to `${previewUrl}/v1/previews/transactions`.
 * - Global fetch only (no axios, no XMLHttpRequest). `credentials: 'omit'`; no Authorization, cookie or key
 *   header (decision D-6). The Snap sandbox sends `Origin: null`; the backend must answer CORS for it, and
 *   that header is never authentication.
 * - Hard deadline (AbortController + timer race), body read inside the deadline, size cap before JSON.parse.
 * - No automatic retry: Retry is a user button.
 * Never logs the request or the response.
 * Route checked against products/proofofaudits/backend/src/txPreview/http/routes.ts on branch
 * codex/poa-task6-continuation, commit 40e58a891f710dcb130bdb43fd32623c843c3d32
 * (sha256 4ba99ddc2b06491d052aa562ffc56ec84e258d9049200f321f392ef90a710bac): same path and body. That route
 * requires `Authorization: Bearer` (http/auth.ts) and has no CORS handler, so a deployment of it answers this
 * client with 401 or a CORS failure. Non-2xx bodies (`{error:{code}}`) are never read.
 */
import type { InboundPreviewBodyV1 } from './contracts/task6';

export const PREVIEW_PATH = '/v1/previews/transactions';
export type TransportResult =
  | { kind: 'ok'; body: unknown; elapsedMs: number }
  | { kind: 'timeout' | 'network' | 'too_large' | 'bad_json'; elapsedMs: number }
  | { kind: 'http'; status: number; elapsedMs: number };
type FetchLike = (url: string, init: Record<string, unknown>) => Promise<{
  ok: boolean;
  status: number;
  headers?: { get(name: string): string | null } | undefined;
  text(): Promise<string>;
}>;
export interface TransportOptions {
  previewUrl: string;
  deadlineMs: number;
  maxBytes: number;
  fetchImpl?: FetchLike;
  now?: () => number;
}
export function requestPreview(wire: InboundPreviewBodyV1, opts: TransportOptions): Promise<TransportResult> {
  const now = opts.now ?? (() => Date.now());
  const started = now();
  const elapsed = (): number => Math.max(0, now() - started);
  return new Promise<TransportResult>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const finish = (r: TransportResult): void => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      resolve(r);
    };
    try {
      timer = setTimeout(() => {
        try {
          controller?.abort();
        } catch {
          /* best effort */
        }
        finish({ kind: 'timeout', elapsedMs: elapsed() });
      }, opts.deadlineMs);
    } catch {
      finish({ kind: 'network', elapsedMs: elapsed() });
      return;
    }
    let body: string;
    try {
      body = JSON.stringify(wire);
    } catch {
      finish({ kind: 'network', elapsedMs: elapsed() });
      return;
    }
    const init: Record<string, unknown> = {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      credentials: 'omit',
      body,
    };
    if (controller) init.signal = controller.signal;
    let pending: ReturnType<FetchLike>;
    try {
      const f: FetchLike = opts.fetchImpl ?? (fetch as unknown as FetchLike);
      pending = f(opts.previewUrl + PREVIEW_PATH, init);
    } catch {
      finish({ kind: 'network', elapsedMs: elapsed() });
      return;
    }
    Promise.resolve(pending).then(
      async (response) => {
        if (!response || typeof response.status !== 'number') return finish({ kind: 'network', elapsedMs: elapsed() });
        if (!response.ok) return finish({ kind: 'http', status: response.status, elapsedMs: elapsed() });
        const declared = Number(response.headers?.get?.('content-length') ?? NaN);
        if (Number.isFinite(declared) && declared > opts.maxBytes) return finish({ kind: 'too_large', elapsedMs: elapsed() });
        let text: string;
        try {
          text = await response.text();
        } catch {
          return finish({ kind: 'network', elapsedMs: elapsed() });
        }
        if (typeof text !== 'string' || text.length > opts.maxBytes) return finish({ kind: 'too_large', elapsedMs: elapsed() });
        try {
          finish({ kind: 'ok', body: JSON.parse(text) as unknown, elapsedMs: elapsed() });
        } catch {
          finish({ kind: 'bad_json', elapsedMs: elapsed() });
        }
      },
      () => finish({ kind: 'network', elapsedMs: elapsed() }),
    );
  });
}
