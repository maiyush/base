import type { JsonObject } from '@lowcodejs/shared'

/**
 * Narrows a loose value to a JSON object. There were seven copies of this across `src/`,
 * and two variants: one that checks `Array.isArray` and one that does not; that one let
 * a list pass as an object, and the next read read `[]['some-field']`.
 *
 * It lives here, with the other guards of data that arrives from outside
 * (`typescript.md` §2.1): the type check of a loose value happens at the boundary.
 */
export function isRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Synchronous guard for a payload that arrives from outside untyped: a socket event and
 * a response body read field by field.
 *
 * Synchronous on purpose, and not a Zod `parseAsync`: it returns a promise,
 * and socket events resolved out of order would swap progress for the
 * outcome (a `progress` validated after `completed` sent the bar back). The
 * guard checks the shape in the same tick the event arrives.
 *
 * The format of each field comes from the type itself (`Shape<T>`): a new field in the type
 * without an entry here does not compile, and an entry with the wrong type does not either.
 */

type BaseKind<TValue> = [TValue] extends [string]
  ? 'string'
  : [TValue] extends [number]
    ? 'number'
    : [TValue] extends [boolean]
      ? 'boolean'
      : [TValue] extends [ReadonlyArray<unknown>]
        ? 'array'
        : 'object'

/** `?` for optional (`undefined`), `|null` for nullable. */
type Kind<TValue> = undefined extends TValue
  ? `${BaseKind<NonNullable<TValue>>}?`
  : null extends TValue
    ? `${BaseKind<NonNullable<TValue>>}|null`
    : BaseKind<TValue>

export type Shape<T> = { readonly [K in keyof T]-?: Kind<T[K]> }

const BASE_CHECK: Record<string, (value: unknown) => boolean> = {
  string: (value) => typeof value === 'string',
  number: (value) => typeof value === 'number' && Number.isFinite(value),
  boolean: (value) => typeof value === 'boolean',
  array: (value) => Array.isArray(value),
  object: (value) => isRecord(value),
}

function matches(value: unknown, kind: string): boolean {
  if (kind.endsWith('?')) {
    if (value === undefined || value === null) return true
    return matches(value, kind.slice(0, -1))
  }
  if (kind.endsWith('|null')) {
    if (value === null) return true
    return matches(value, kind.slice(0, -'|null'.length))
  }
  const check = BASE_CHECK[kind]
  return Boolean(check?.(value))
}

type ScalarKind = 'string' | 'number' | 'boolean'

/** A list whose every item passes `guard` (a stored list, a socket batch). */
export function isListOf<T>(
  value: unknown,
  guard: (item: unknown) => item is T,
): value is Array<T> {
  return Array.isArray(value) && value.every(guard)
}

/** The text at `key` of an object read from outside; another shape is `undefined`. */
export function recordText(
  record: JsonObject,
  key: string,
): string | undefined {
  const value = record[key]
  if (typeof value === 'string') return value
  return undefined
}

/** A loose value as text for a preview: the text itself, the rest as JSON. */
export function jsonText(value: unknown): string {
  if (typeof value === 'string') return value
  return String(JSON.stringify(value))
}

/** Any list, its items still unread (they go through `textItems` or a guard). */
export function isUnknownList(value: unknown): value is ReadonlyArray<unknown> {
  return Array.isArray(value)
}

/** The text items of a list read from outside; the rest falls out. */
export function textItems(values: ReadonlyArray<unknown>): Array<string> {
  return values.filter((value): value is string => typeof value === 'string')
}

/** A JSON object whose every value is of the scalar `kind` (`{ col: true }`). */
export function isRecordOf(value: unknown, kind: ScalarKind): boolean {
  if (!isRecord(value)) return false
  return Object.values(value).every((entry) => matches(entry, kind))
}

/** A list whose every item is of the scalar `kind` (`['a', 'b']`). */
export function isScalarList(value: unknown, kind: ScalarKind): boolean {
  return Array.isArray(value) && value.every((entry) => matches(entry, kind))
}

/**
 * The guard of `T` from the format of each field. Checks the primitive type
 * of each declared key; whatever goes beyond (literal union, list item) belongs to
 * the reader.
 */
export function shapeGuard<T>(shape: Shape<T>): (value: unknown) => value is T {
  return (value: unknown): value is T => {
    if (!isRecord(value)) return false
    return Object.entries(shape).every(([key, kind]) =>
      matches(value[key], String(kind)),
    )
  }
}
