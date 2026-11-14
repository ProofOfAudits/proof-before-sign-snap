/**
 * Minimal strict structural validator (zod is not a Snap dependency). Every object is strict:
 * an unknown key fails validation. A validator returns null when valid, else the failing path.
 */
export type V = (value: unknown, path: string) => string | null;
type Field = V | { optional: V };
export const opt = (v: V): { optional: V } => ({ optional: v });
export const any: V = () => null;
export const str =
  (re?: RegExp, max = 4096, min = 0): V =>
  (v, p) =>
    typeof v === 'string' && v.length <= max && v.length >= min && (!re || re.test(v)) ? null : p;
export const lit =
  (x: string | boolean): V =>
  (v, p) =>
    v === x ? null : p;
export const oneOf =
  (xs: readonly string[]): V =>
  (v, p) =>
    typeof v === 'string' && xs.includes(v) ? null : p;
export const bool: V = (v, p) => (typeof v === 'boolean' ? null : p);
export const uintNum: V = (v, p) => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? null : p);
export const nonNegNum: V = (v, p) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? null : p);
export const nullable =
  (inner: V): V =>
  (v, p) =>
    v === null ? null : inner(v, p);
export const union =
  (...vs: V[]): V =>
  (v, p) =>
    vs.some((x) => x(v, p) === null) ? null : p;
export const arr =
  (item: V, max = 100_000, min = 0): V =>
  (v, p) => {
    if (!Array.isArray(v) || v.length > max || v.length < min) return p;
    for (let i = 0; i < v.length; i += 1) {
      const e = item(v[i], `${p}[${i}]`);
      if (e) return e;
    }
    return null;
  };
export const record =
  (key: V, value: V, max = 1024): V =>
  (v, p) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return p;
    const entries = Object.entries(v);
    if (entries.length > max) return p;
    for (const [k, x] of entries) {
      const e = key(k, `${p}.${k}`) ?? value(x, `${p}.${k}`);
      if (e) return e;
    }
    return null;
  };
export const obj =
  (shape: Record<string, Field>): V =>
  (v, p) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return p;
    const o = v as Record<string, unknown>;
    for (const k of Object.keys(o)) if (!Object.prototype.hasOwnProperty.call(shape, k)) return `${p}.${k}`;
    for (const [k, f] of Object.entries(shape)) {
      const present = Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined;
      if (typeof f === 'function') {
        if (!present) return `${p}.${k}`;
        const e = f(o[k], `${p}.${k}`);
        if (e) return e;
      } else if (present) {
        const e = f.optional(o[k], `${p}.${k}`);
        if (e) return e;
      }
    }
    return null;
  };
/** Plain JSON data check (no functions, symbols, non-finite numbers), bounded depth and size. */
export function isJsonData(value: unknown, depth = 0, budget = { n: 0 }): boolean {
  budget.n += 1;
  if (budget.n > 50_000 || depth > 64) return false;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((v) => isJsonData(v, depth + 1, budget));
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    // Plain object from any realm: its prototype is null or an Object.prototype (whose own prototype is null).
    if (proto !== null && Object.getPrototypeOf(proto) !== null) return false;
    return Object.values(value as Record<string, unknown>).every((v) => isJsonData(v, depth + 1, budget));
  }
  return false;
}
