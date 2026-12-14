import type { RelationshipLinkRefusal } from '@lowcodejs/shared'

import type { Message } from './i18n'

/**
 * Why the database, or the model's shape, refused a write. A fact, and not an
 * HTTP response: whoever detects it is the row driver and the `repositories/` base, too
 * deep to return an `Either` — the throw is what aborts the transaction and the
 * serialized DDL. It travels inside `WriteRefusalError` (`#core/write-refusal`) and the
 * use-case translates it (`#exceptions/handler`).
 */
export const WRITE_REFUSAL = {
  /** Unique index violated (the relationship's 1:1, or the race of two writes). */
  UNIQUE_VIOLATION: 'UNIQUE_VIOLATION',
  /** Foreign key: a record linked under `RESTRICT`, or a non-existent target. */
  RELATIONSHIP_RESTRICT: 'RELATIONSHIP_RESTRICT',
  VALUE_REQUIRED: 'VALUE_REQUIRED',
  VALUE_TYPE_MISMATCH: 'VALUE_TYPE_MISMATCH',
  /** `LIMIT` negativo. */
  INVALID_PARAMETERS: 'INVALID_PARAMETERS',
  /** An operator outside the Postgres translator grammar. */
  UNSUPPORTED_OPERATOR: 'UNSUPPORTED_OPERATOR',
  /** Path the Postgres table does not have, in `sort` or `distinct`. */
  UNSUPPORTED_PATH: 'UNSUPPORTED_PATH',
  /** The type ALTER refused the values already stored in the column. */
  FIELD_TYPE_INCOMPATIBLE: 'FIELD_TYPE_INCOMPATIBLE',
  /** `required`, `enum` or `validate` of the model definition. */
  MODEL_VALIDATION: 'MODEL_VALIDATION',
  /** Text that is not an ObjectId where the model expects one. */
  INVALID_ID: 'INVALID_ID',
  /** Cardinality or duplication of the N:N link, when writing the row. */
  RELATIONSHIP_LINK: 'RELATIONSHIP_LINK',
} as const

/**
 * `RowService.updateMany` refused the filter: a top-level key that opens an operator
 * (`$where`, `$expr`, `$or`...). A decision, not a throw: the guard runs before
 * touching the collection, outside a transaction. Translation in `#exceptions/handler`.
 */
export type InvalidBulkFilter = { readonly operator: string }

/**
 * `RowBulkStorageService.insertRaw` refused the raw document: a key with `.` or
 * `$`. A decision, like `InvalidBulkFilter`; translation in `#exceptions/handler`.
 */
export type InvalidRawDocumentKey = { readonly key: string }

export type WriteRefusal =
  | {
      readonly kind:
        | typeof WRITE_REFUSAL.UNIQUE_VIOLATION
        | typeof WRITE_REFUSAL.RELATIONSHIP_RESTRICT
        | typeof WRITE_REFUSAL.VALUE_REQUIRED
        | typeof WRITE_REFUSAL.VALUE_TYPE_MISMATCH
        | typeof WRITE_REFUSAL.INVALID_PARAMETERS
    }
  | {
      readonly kind:
        | typeof WRITE_REFUSAL.UNSUPPORTED_OPERATOR
        | typeof WRITE_REFUSAL.UNSUPPORTED_PATH
      /** The refused operator or path, as the client sent it. */
      readonly what: string
    }
  | {
      readonly kind: typeof WRITE_REFUSAL.FIELD_TYPE_INCOMPATIBLE
      readonly column: string
    }
  | {
      readonly kind: typeof WRITE_REFUSAL.MODEL_VALIDATION
      /** The message by key from `resources/lang/` (`#core/i18n`). */
      readonly message: Message
      readonly errors: Record<string, string>
    }
  | {
      readonly kind: typeof WRITE_REFUSAL.INVALID_ID
      readonly value: string
    }
  | {
      readonly kind: typeof WRITE_REFUSAL.RELATIONSHIP_LINK
      readonly refusal: RelationshipLinkRefusal
    }

/**
 * The write refusal thrown, not returned. The row driver and the
 * `repositories/` base run inside `transaction.run` and the serialized DDL, and it is the
 * throw that aborts them (ROLLBACK); an `Either` there would require each layer in
 * between to pass it on. The same arrangement as `JobFailure` in the workers.
 *
 * It is not an `HTTPException`: `core` does not depend on `app/exceptions`, and whoever
 * writes this deep does not know which route is answering. The use-case catches it
 * in the `catch` and translates it through `knownException` (`#exceptions/handler`).
 */
export class WriteRefusalError extends Error {
  constructor(readonly refusal: WriteRefusal) {
    super(WriteRefusalError.describe(refusal))
    this.name = 'WriteRefusalError'
  }

  /** `E11000` do Mongo: indice unico violado. */
  static isDuplicateKey(error: unknown): error is { code: number } {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    )
  }

  /**
   * The `Error` message, for log and stack: the model validation key
   * (and its variables), or the reason. The response sentence comes out translated by
   * `knownException`, in the requester's language.
   */
  private static describe(refusal: WriteRefusal): string {
    if (!('message' in refusal)) return `Escrita recusada: ${refusal.kind}`
    const { message } = refusal
    if (typeof message === 'string') return message
    return [message.key, ...Object.values(message.params)].join(' ')
  }
}
