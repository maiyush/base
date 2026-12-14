import { RELATIONSHIP_REFUSAL } from '@lowcodejs/shared'
import type { Merge, RelationshipLinkRefusal } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import { validationFieldErrors, validationOptions, z } from '#core/validator'
import type {
  InvalidBulkFilter,
  InvalidRawDocumentKey,
  WriteRefusal,
} from '#core/write-refusal'
import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'

import HTTPException from './http.exception'

/**
 * The kernel's error envelope (`architecture.md` §2, `exceptions/` layer):
 * the global handler and the translation of the errors born in `core` and in the framework
 * -- Zod validation, `BSONError`, duplicate key, Fastify client error
 * and the driver's write refusal (`WriteRefusalError`). A domain or service fact
 * is not translated here (DECISIONS #58): the use-case translates
 * in the resource's `_shared.<resource>-refusal.ts`, the middleware in the table next to
 * it, the extension in its own `_shared`, and the worker publishes the job fact.
 */

/** A caught error translated into the `HTTPException` the route answers, when it is a known fact. */
export class ErrorTranslation {
  /**
   * The write refusal of the row driver and of the `repositories/` base as a response: the
   * same status, `code`, message and `errors` the client compares. The reason
   * is born in `core` (`WriteRefusalError`); the literal lives here, for the row,
   * field, table and link routes, the extensions that write rows and the import
   * workers. It lives in `exceptions/`, and not in a `_shared` of `features/`,
   * because extension and service do not depend on a feature.
   */
  static readonly writeRefusalException = (
    t: Translate,
    refusal: WriteRefusal,
  ): HTTPException => {
    switch (refusal.kind) {
      case WRITE_REFUSAL.UNIQUE_VIOLATION:
        return HTTPException.Conflict(
          t('http.row_unique_violation'),
          'ROW_UNIQUE_VIOLATION',
        )
      case WRITE_REFUSAL.RELATIONSHIP_RESTRICT:
        return HTTPException.Conflict(
          t('common.relationship_restrict'),
          'RELATIONSHIP_RESTRICT',
        )
      case WRITE_REFUSAL.VALUE_REQUIRED:
        return HTTPException.BadRequest(
          t('http.row_value_required'),
          'ROW_VALUE_REQUIRED',
        )
      case WRITE_REFUSAL.VALUE_TYPE_MISMATCH:
        return HTTPException.BadRequest(
          t('http.row_value_type_mismatch'),
          'ROW_VALUE_TYPE_MISMATCH',
        )
      case WRITE_REFUSAL.INVALID_PARAMETERS:
        return HTTPException.BadRequest(
          t('http.invalid_page_limit'),
          'INVALID_PARAMETERS',
        )
      case WRITE_REFUSAL.UNSUPPORTED_OPERATOR:
        return HTTPException.NotImplemented(
          t({
            key: 'http.pg_unsupported_operator',
            params: { what: refusal.what },
          }),
          'PG_UNSUPPORTED_OPERATOR',
        )
      case WRITE_REFUSAL.UNSUPPORTED_PATH:
        return HTTPException.NotImplemented(
          t({
            key: 'http.pg_unsupported_path',
            params: { what: refusal.what },
          }),
          'PG_UNSUPPORTED_PATH',
        )
      case WRITE_REFUSAL.FIELD_TYPE_INCOMPATIBLE:
        return HTTPException.Conflict(
          t({
            key: 'http.field_type_change_incompatible',
            params: { column: refusal.column },
          }),
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          {
            [refusal.column]: t('http.field_error_incompatible_values'),
          },
        )
      case WRITE_REFUSAL.MODEL_VALIDATION:
      case WRITE_REFUSAL.INVALID_ID:
        return ErrorTranslation.modelRefusalException(t, refusal)
      case WRITE_REFUSAL.RELATIONSHIP_LINK:
        return ErrorTranslation.relationshipLinkException(t, refusal.refusal)
    }
  }

  private static readonly modelRefusalException = (
    t: Translate,
    refusal: ModelRefusal,
  ): HTTPException => {
    switch (refusal.kind) {
      case WRITE_REFUSAL.MODEL_VALIDATION:
        return HTTPException.UnprocessableEntity(
          t(refusal.message),
          'MODEL_VALIDATION',
          refusal.errors,
        )
      case WRITE_REFUSAL.INVALID_ID:
        return HTTPException.BadRequest(
          t({ key: 'http.invalid_id', params: { value: refusal.value } }),
          'INVALID_ID',
        )
    }
  }

  /**
   * The refusal of `RowService.updateMany`. Its own function, and not a case of
   * `writeRefusalException`: only whoever calls `updateMany` documents it.
   */
  static readonly bulkFilterException = (
    t: Translate,
    refusal: InvalidBulkFilter,
  ): HTTPException => {
    return HTTPException.BadRequest(
      t('http.invalid_bulk_filter'),
      'INVALID_BULK_FILTER',
      {
        filter: t({
          key: 'http.field_error_filter_key_not_field',
          params: { key: refusal.operator },
        }),
      },
    )
  }

  /** The refusal of `RowBulkStorageService.insertRaw`, only for whoever calls it. */
  static readonly rawDocumentKeyException = (
    t: Translate,
    refusal: InvalidRawDocumentKey,
  ): HTTPException => {
    return HTTPException.UnprocessableEntity(
      t('http.invalid_raw_document_key'),
      'INVALID_RAW_DOCUMENT_KEY',
      { [refusal.key]: t('http.field_error_key_reserved_chars') },
    )
  }

  /**
   * The `catch` error that is already a response: the `HTTPException` as it came, the
   * translated write refusal, or `null` for the rest (which goes on as 500). A
   * single point, so the use-case does not repeat the two `instanceof`.
   */
  static readonly knownException = (
    t: Translate,
    error: unknown,
  ): HTTPException | null => {
    if (error instanceof HTTPException) return error
    if (error instanceof WriteRefusalError) {
      return ErrorTranslation.writeRefusalException(t, error.refusal)
    }
    return null
  }

  /**
   * The `knownException` of whoever does not write rows: the `HTTPException` as it came and
   * the refusals of the `repositories/` base (invalid document, malformed `_id`), which every
   * system store may throw and which already came out 422/400 before the typed refusal.
   * It stays separate so the route documents only those two, and not the row ones.
   */
  static readonly systemException = (
    t: Translate,
    error: unknown,
  ): HTTPException | null => {
    if (error instanceof HTTPException) return error
    if (
      error instanceof WriteRefusalError &&
      (error.refusal.kind === WRITE_REFUSAL.MODEL_VALIDATION ||
        error.refusal.kind === WRITE_REFUSAL.INVALID_ID)
    ) {
      return ErrorTranslation.modelRefusalException(t, error.refusal)
    }
    return null
  }

  /**
   * The refusals to link and unlink records as an HTTP response. The
   * `RelationshipService` returns only the reason; the literal lives here, for the
   * `relationship/` routes and for the row write pipeline, which throws the
   * link violation through the driver (`writeRefusalException` delegates here).
   * It lives in `exceptions/`, and not in a `_shared` of `features/`, because
   * `RelationshipBuilderService` throws the refusal and a service does not depend on a
   * feature. `openapi:generate` descends down to the function each use-case calls.
   */
  static readonly relationshipLinkException = (
    t: Translate,
    refusal: RelationshipLinkRefusal,
  ): HTTPException => {
    const BY_REFUSAL = {
      [RELATIONSHIP_REFUSAL.SELF_LINK]: (): HTTPException =>
        HTTPException.BadRequest(
          t('http.relationship_self_link'),
          'RELATIONSHIP_SELF_LINK',
        ),
      [RELATIONSHIP_REFUSAL.LINK_DUPLICATE]: (): HTTPException =>
        HTTPException.Conflict(
          t('http.relationship_link_duplicate'),
          'RELATIONSHIP_LINK_DUPLICATE',
        ),
      [RELATIONSHIP_REFUSAL.SOURCE_LIMIT]: (): HTTPException =>
        HTTPException.Conflict(
          t('http.relationship_side_single'),
          'RELATIONSHIP_SOURCE_LIMIT',
        ),
      [RELATIONSHIP_REFUSAL.TARGET_LIMIT]: (): HTTPException =>
        HTTPException.Conflict(
          t('http.relationship_side_single'),
          'RELATIONSHIP_TARGET_LIMIT',
        ),
      [RELATIONSHIP_REFUSAL.SOURCE_MAX]: (): HTTPException =>
        HTTPException.Conflict(
          t('http.relationship_side_max'),
          'RELATIONSHIP_SOURCE_MAX',
        ),
      [RELATIONSHIP_REFUSAL.TARGET_MAX]: (): HTTPException =>
        HTTPException.Conflict(
          t('http.relationship_side_max'),
          'RELATIONSHIP_TARGET_MAX',
        ),
    } satisfies Record<RelationshipLinkRefusal, () => HTTPException>

    return BY_REFUSAL[refusal]()
  }
}

/** The refusals of the `repositories/` base, which any system store may throw. */
type ModelRefusal = Extract<
  WriteRefusal,
  {
    readonly kind:
      typeof WRITE_REFUSAL.MODEL_VALIDATION | typeof WRITE_REFUSAL.INVALID_ID
  }
>

/**
 * An error from Fastify itself, raised **before** the handler runs: an empty JSON body
 * with `content-type: application/json` (400), an unregistered content-type
 * (415), a body above the limit (413). They all already carry a client
 * `statusCode`, and letting them fall into the fallback down below became 500 -- the client
 * got "server error" for a payload it built wrong itself, and the
 * console filled up with stacks because of it.
 */
type FastifyClientError = Merge<Error, { statusCode: number; code: string }>

/**
 * The Fastify status becomes the matching factory, so the error response
 * keeps coming out of a single place (`HTTPException` -> `sendError`). A partial
 * map on purpose: whatever is not here answers 400.
 *
 * The client gets the factory's stable code and a pt-BR message, never the
 * plugin's English text nor Fastify's internal `FST_ERR_*` code, which can
 * change between versions (`backend-fastify.md` §6).
 */
const CLIENT_ERROR_BY_STATUS: Readonly<
  Record<number, (t: Translate) => HTTPException>
> = {
  400: (t) =>
    HTTPException.BadRequest(t('common.invalid_request'), 'INVALID_PARAMETERS'),
  404: (t) =>
    HTTPException.NotFound(t('http.resource_not_found'), 'RESOURCE_NOT_FOUND'),
  413: (t) =>
    HTTPException.PayloadTooLarge(
      t('http.payload_too_large'),
      'PAYLOAD_TOO_LARGE',
    ),
  415: (t) =>
    HTTPException.UnsupportedMediaType(
      t('http.unsupported_media_type'),
      'UNSUPPORTED_MEDIA_TYPE',
    ),
}

/**
 * The `@fastify/multipart` limits set in the kernel (`files`, `fields`,
 * `parts`). They are 413 already; the map only swaps the plugin's English
 * message and `FST_*` code for the ones the client reads.
 */
const MULTIPART_LIMIT_BY_CODE: Readonly<
  Partial<Record<string, (t: Translate) => HTTPException>>
> = {
  FST_FILES_LIMIT: (t) =>
    HTTPException.PayloadTooLarge(
      t('http.multipart_files_limit'),
      'MULTIPART_FILES_LIMIT',
    ),
  FST_FIELDS_LIMIT: (t) =>
    HTTPException.PayloadTooLarge(
      t('http.multipart_fields_limit'),
      'MULTIPART_FIELDS_LIMIT',
    ),
  FST_PARTS_LIMIT: (t) =>
    HTTPException.PayloadTooLarge(
      t('http.multipart_parts_limit'),
      'MULTIPART_PARTS_LIMIT',
    ),
}

/**
 * Where each validation context of Fastify reads its value and its schema: the
 * route schema of the part that failed is parsed again in the request language.
 */
const ROUTE_SCHEMA_PARTS: Readonly<
  Record<
    string,
    Readonly<{
      schema: 'body' | 'querystring' | 'params' | 'headers'
      value: (request: FastifyRequest) => unknown
    }>
  >
> = {
  body: { schema: 'body', value: (request) => request.body },
  querystring: { schema: 'querystring', value: (request) => request.query },
  params: { schema: 'params', value: (request) => request.params },
  headers: { schema: 'headers', value: (request) => request.headers },
}

@Service()
export default class ExceptionHandler {
  /**
   * `t` is the request language's one, which the kernel builds in `I18nService`: this
   * layer translates the error, but does not depend on `services/` (`backend-fastify.md`
   * §12).
   */
  handle(
    error: unknown,
    request: FastifyRequest,
    response: FastifyReply,
    t: Translate,
  ): FastifyReply {
    // The route schema refused the request (fastify-type-provider-zod in the kernel).
    // Its compiler has no request, so its sentences are Zod's defaults: the part is
    // parsed again here with the request language, and the answer is the same 422
    // the handlers gave when they parsed by hand (`backend-fastify.md` §2).
    if (hasZodFastifySchemaValidationErrors(error)) {
      return this.send(
        response,
        HTTPException.UnprocessableEntity(
          t('common.invalid_request'),
          'VALIDATION_ERROR',
          this.routeSchemaErrors(error, request),
        ),
      )
    }

    // The write refusal that escaped without a use-case `catch` (hook, route without
    // `knownException`) answers the same status and `code` the use-case would give.
    if (error instanceof WriteRefusalError) {
      return this.send(
        response,
        ErrorTranslation.writeRefusalException(t, error.refusal),
      )
    }

    if (error instanceof HTTPException) {
      return this.send(response, error)
    }

    if (error instanceof z.ZodError) {
      // 422, and not 400: the payload arrived readable and with the right shape, what
      // failed was the content of a field. The row use-cases return the
      // same 422 `VALIDATION_ERROR` for the validation of the fields configured
      // in the low-code -- for whoever fills the form it is the same failure, and a
      // single code lets the screen handle both the same way.
      return this.send(
        response,
        HTTPException.UnprocessableEntity(
          t('common.invalid_request'),
          'VALIDATION_ERROR',
          validationFieldErrors(error),
        ),
      )
    }

    // The driver arrives here without `statusCode`, so it would fall into the 500 at the end: a
    // malformed ObjectId in the URL became "internal server error" when it is an
    // invalid request, and the duplicate key became 500 when it is a conflict.
    if (this.isInvalidObjectId(error)) {
      return this.send(
        response,
        HTTPException.BadRequest(
          t('http.invalid_identifier'),
          'INVALID_PARAMETERS',
        ),
      )
    }

    if (WriteRefusalError.isDuplicateKey(error)) {
      return this.send(
        response,
        HTTPException.Conflict(
          t('http.conflict_in_request'),
          'CONFLICT_IN_REQUEST',
        ),
      )
    }

    if (this.isFastifyClientError(error)) {
      const multipartLimit = MULTIPART_LIMIT_BY_CODE[error.code]
      if (multipartLimit) return this.send(response, multipartLimit(t))

      const build = CLIENT_ERROR_BY_STATUS[error.statusCode]
      if (build) return this.send(response, build(t))

      return this.send(
        response,
        HTTPException.BadRequest(
          t('common.invalid_request'),
          'INVALID_PARAMETERS',
        ),
      )
    }

    logger.error({ err: error }, '[exceptions > handler][error]')

    // Goes through HTTPException instead of building the body by hand: the error
    // response format has a single source.
    return this.send(
      response,
      HTTPException.InternalServerError(
        t('common.server_error'),
        'SERVER_ERROR',
      ),
    )
  }

  /**
   * The error envelope comes from `core/response.ts`, not from a service: the
   * exceptions layer translates errors and does not depend on `services/`.
   */
  /** The field map of a route schema refusal, in the request language. */
  private routeSchemaErrors(
    error: Readonly<{
      validationContext?: string
      validation: ReadonlyArray<
        Readonly<{ instancePath: string; message?: string }>
      >
    }>,
    request: FastifyRequest,
  ): Record<string, string> {
    const part = ROUTE_SCHEMA_PARTS[error.validationContext ?? '']
    const schema = part && request.routeOptions.schema?.[part.schema]
    if (part && schema instanceof z.ZodType) {
      const parsed = schema.safeParse(
        part.value(request),
        validationOptions(request.locale),
      )
      if (!parsed.success) return validationFieldErrors(parsed.error)
    }
    // No Zod schema to parse again: the compiler's own sentences, by path.
    const errors: Record<string, string> = {}
    for (const issue of error.validation) {
      const field =
        issue.instancePath.replace(/^\//, '').replaceAll('/', '.') || 'root'
      errors[field] ??= issue.message ?? ''
    }
    return errors
  }

  private send(response: FastifyReply, error: HTTPException): FastifyReply {
    return ResponseEnvelope.sendError(
      response,
      error.status,
      error.message,
      error.code,
      error.errors,
    )
  }

  private isFastifyClientError(error: unknown): error is FastifyClientError {
    if (!(error instanceof Error)) return false
    if (!('statusCode' in error) || !('code' in error)) return false

    return (
      typeof error.statusCode === 'number' &&
      typeof error.code === 'string' &&
      error.statusCode >= 400 &&
      error.statusCode < 500
    )
  }

  /**
   * Driver `BSONError`: a malformed `ObjectId` where an id is required.
   * The Mongoose `CastError` left with the ODM; nothing raises it anymore.
   */
  private isInvalidObjectId(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      error.name === 'BSONError'
    )
  }
}
