/**
 * ExecutionTree model. One row per observed Task 6 EVM frame, in trace (pre-order) order, repeats kept.
 * Source regions (pc_source_attributed / internal_entry_observed / static_reachable_only) are never rows
 * and never counted as executed frames; they appear only in the FrameInspector.
 */
import type { DisplayFrame, SafePreviewDisplay } from './presentation';
import { shortHex } from './text';

export const MAX_INDENT = 6;
export interface TreeRow {
  index: number;
  ordinal: string;
  indent: number;
  text: string;
  scope: string;
}
export interface TreePage {
  rows: TreeRow[];
  page: number;
  pages: number;
  total: number;
  first: number;
  last: number;
}
export function rowOf(f: DisplayFrame): TreeRow {
  const fr = f.frame;
  const ctx = fr.callType === 'DELEGATECALL' ? ` · code ${shortHex(fr.codeAddress, 4)} · storage ${shortHex(fr.storageContextAddress, 4)}` : '';
  return {
    index: f.index,
    ordinal: f.ordinal,
    indent: Math.min(fr.traceAddress.length, MAX_INDENT),
    text: `${f.ordinal} ${fr.callType} ${f.functionLabel}${ctx}`,
    scope: f.coverageLabel,
  };
}
export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}
/** Page n (0-based, clamped) of `size` rows. Every frame is on exactly one page. */
export function treePage(d: SafePreviewDisplay, n: number, size: number): TreePage {
  const total = d.frames.length;
  const pages = pageCount(total, size);
  const page = Math.min(Math.max(0, Math.trunc(n)), pages - 1);
  const slice = d.frames.slice(page * size, page * size + size);
  return { rows: slice.map(rowOf), page, pages, total, first: total ? page * size + 1 : 0, last: page * size + slice.length };
}
