import { isRecord } from './payload-guard'

/**
 * The `String()` of a cell value, which arrives loose (`RowLooseValue`, filter
 * value, list item). Scalars, lists and dates come out as `String()` already
 * wrote them (including `Date` and `URL`); a plain object comes out empty, instead of the `[object Object]` that
 * `String()` showed on screen (typescript-eslint.io/rules/no-base-to-string).
 * The label of a row value (name, label, email) is something else:
 * `readLabel` from `lib/row-read.ts`.
 */
export function textOf(value: unknown): string {
  if (!isRecord(value)) return String(value)
  // Only a plain object prints `[object Object]`; `Date`, `URL` and the other
  // classes keep their own `toString()`.
  const prototype: unknown = Object.getPrototypeOf(value)
  if (prototype === Object.prototype || prototype === null) return ''
  // eslint-disable-next-line @typescript-eslint/no-base-to-string -- the plain object left above; only a class with its own toString() gets here
  return String(value)
}
