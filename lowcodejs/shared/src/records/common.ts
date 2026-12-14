import type { Merge } from '../merge.js'

/**
 * Vocabulary that belongs to no entity: type helpers, JSON, pagination and sorting.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

/**
 * `T` with the `K` keys optional: `Optional<Post, 'name' | 'email'>`.
 */
export type Optional<T, K extends keyof T> = Merge<
  Pick<Partial<T>, K>,
  Omit<T, K>
>

export type ValueOf<T> = T[keyof T]

export type Base = {
  _id: string
  createdAt: Date
  updatedAt: Date | null
  trashedAt: Date | null
  trashed: boolean
}
/**
 * State of a background job session (table import, file
 * batch): `PENDING` until the commit, `PARTIAL` when part of the units failed.
 */
export const JOB_STATUS = {
  PENDING: 'PENDING',
  RUNNING: 'RUNNING',
  COMPLETED: 'COMPLETED',
  PARTIAL: 'PARTIAL',
  FAILED: 'FAILED',
} as const

/** The progress of a job session, as the worker writes it. */
export type JobCounters = {
  processed: number
  total: number
  errors: number
}

// A CSV line: column -> already formatted text. The CSV carries nothing
// else; whoever formats is `FieldService.format`.
export type CsvRow = Record<string, string>

// ── Query and JSON document ───────────────────────────────────────────

/**
 * The value of any JSON document: extension configuration, migration patch,
 * body of an external API, legacy installation document. Describes
 * what JSON can carry, instead of `unknown`.
 */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  // `undefined` porque em TS a chave ausente de um objeto opcional e isso, e
  // nao a ausencia da chave -- serializar continua produzindo JSON valido.
  | undefined
  | Array<JsonValue>
  | { [key: string]: JsonValue }

export type JsonObject = { [key: string]: JsonValue }

const UNSAFE_JSON_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
])

/** The entry door of what arrives untyped into the JSON vocabulary. */
export class Json {
  /**
   * Parsed YAML, Zod `loose` body, `JSON.parse`: copies what fits and
   * drops the rest -- it is the only place where `unknown` is the right type,
   * because this is where it dies.
   */
  static from(
    value: unknown,
    // The path up to here: an object that shows up again inside itself (the
    // body the audit logger gets on the upload routes has a
    // circular reference) becomes `null`, instead of blowing the stack.
    ancestors: WeakSet<object> = new WeakSet(),
  ): JsonValue {
    if (value === null || value === undefined) return null
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      return value
    }
    if (typeof value !== 'object') return null
    if (ancestors.has(value)) return null
    ancestors.add(value)
    try {
      if (Array.isArray(value))
        return value.map((item) => Json.from(item, ancestors))
      const out: JsonObject = {}
      for (const [key, item] of Object.entries(value)) {
        // `JSON.parse('{"__proto__": ...}')` creates the key as an own
        // property; assigning `out['__proto__']` swaps the output object's
        // prototype (prototype pollution). Those keys are not data.
        if (UNSAFE_JSON_KEYS.has(key)) continue
        out[key] = Json.from(item, ancestors)
      }
      return out
    } finally {
      ancestors.delete(value)
    }
  }

  /**
   * `true` when the parsed document (YAML aliases expanded) has more than
   * `limit` nodes. Each use of a shared node counts, as in the copy; the walk
   * stops at the limit, so it costs at most `limit` steps.
   */
  static exceedsNodes(value: unknown, limit: number): boolean {
    const pending: unknown[] = [value]
    let nodes = 0
    while (pending.length > 0) {
      const node = pending.pop()
      nodes++
      if (nodes > limit) return true
      if (typeof node !== 'object' || node === null) continue
      const children: unknown[] = Object.values(node)
      pending.push(...children)
    }
    return false
  }

  /** Same, when only an object will do; `null` for any other shape. */
  static objectFrom(value: unknown): JsonObject | null {
    const json = Json.from(value)
    if (json === null || typeof json !== 'object' || Array.isArray(json)) {
      return null
    }
    return json
  }
}

/**
 * The `?order-*` of a listing payload.
 *
 * The map that translates each one to the document path is declared
 * `satisfies Record<OrderParam<Payload>, string>` in the slice: a new parameter in the
 * validator breaks the compilation in the map, instead of the screen asking for a sort
 * the use-case silently ignores.
 */
export type OrderParam<Payload> = Extract<keyof Payload, `order-${string}`>

/** The `?order-*` of a listing payload, as a Mongo `sort`. */
export class OrderParams {
  /**
   * In the order the map declares the parameters (a compound sort respects
   * the key order).
   *
   * Both signatures open up to `Record<string, …>` on purpose: the
   * totality is guaranteed by the `satisfies` of whoever builds the map, and not in
   * here.
   */
  static toSort(
    payload: Readonly<Record<string, unknown>>,
    paths: Readonly<Record<string, string>>,
  ): Record<string, 'asc' | 'desc'> {
    const sort: Record<string, 'asc' | 'desc'> = {}

    for (const [param, path] of Object.entries(paths)) {
      const direction = payload[param]
      if (direction === 'asc' || direction === 'desc') sort[path] = direction
    }

    return sort
  }
}
