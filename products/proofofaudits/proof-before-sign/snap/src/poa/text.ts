/**
 * Untrusted-text helpers. Every server or dapp string reaches the UI only as a plain string child of an SDK
 * JSX component (never parsed as markup). These helpers strip control and bidi-override characters and bound
 * length. They never log.
 */
import { isJsonData } from './contracts/schema';

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g;
/** Display text: control/bidi characters removed, at most `max` characters (with an ellipsis). */
export function clean(value: unknown, max = 240): string {
  const s = String(value ?? '').replace(CONTROL, '');
  return s.length > max ? `${s.slice(0, Math.max(0, max - 1))}…` : s;
}
/** Exact text for a Copyable value: control/bidi removed, never shortened below `max` (default 4096). */
export function exact(value: unknown, max = 4096): string {
  return String(value ?? '').replace(CONTROL, '').slice(0, max);
}
/** 0x1234…abcd for display; the full value goes to a Copyable. */
export function shortHex(value: string | undefined, keep = 6): string {
  if (!value) return 'unknown';
  return value.length <= 2 + keep * 2 + 1 ? value : `${value.slice(0, 2 + keep)}…${value.slice(-keep)}`;
}
export const ARG_LIMITS = { depth: 3, items: 8, chars: 64, total: 600 } as const;
/**
 * Bounded rendering of decoded arguments (T8-068): depth <= 3, 8 items per level, 64 chars per string,
 * 600 chars in total. Non-JSON values give null (caller shows "Arguments could not be displayed").
 */
export function boundedArgs(args: unknown): { text: string; truncated: boolean } | null {
  if (!Array.isArray(args) || !isJsonData(args)) return null;
  let truncated = false;
  const render = (v: unknown, depth: number): string => {
    if (v === null) return 'null';
    if (typeof v === 'string') {
      if (v.length > ARG_LIMITS.chars) truncated = true;
      return JSON.stringify(clean(v, ARG_LIMITS.chars));
    }
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (depth >= ARG_LIMITS.depth) {
      truncated = true;
      return Array.isArray(v) ? '[…]' : '{…}';
    }
    if (Array.isArray(v)) {
      if (v.length > ARG_LIMITS.items) truncated = true;
      const parts = v.slice(0, ARG_LIMITS.items).map((x) => render(x, depth + 1));
      return `[${parts.join(', ')}${v.length > ARG_LIMITS.items ? `, …+${v.length - ARG_LIMITS.items}` : ''}]`;
    }
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length > ARG_LIMITS.items) truncated = true;
    const parts = entries.slice(0, ARG_LIMITS.items).map(([k, x]) => `${clean(k, 32)}: ${render(x, depth + 1)}`);
    return `{${parts.join(', ')}${entries.length > ARG_LIMITS.items ? ', …' : ''}}`;
  };
  let text = render(args, 0);
  if (text.length > ARG_LIMITS.total) {
    truncated = true;
    text = `${text.slice(0, ARG_LIMITS.total - 1)}…`;
  }
  return { text, truncated };
}
