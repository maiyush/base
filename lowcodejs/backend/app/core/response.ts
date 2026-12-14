import type { PaginationMeta } from '@lowcodejs/shared'
import type { FastifyReply } from 'fastify'

/**
 * The API response envelope (`backend.md` §4.5): the body of every error and the
 * shape of every paginated listing.
 *
 * `code` is the stable identifier the client compares; `message` is UI text
 * in the request language (`i18n.md` §3) and is never compared; `errors` is
 * `field -> message`, with the `root` key for the whole form.
 */
export type ErrorResponse = {
  readonly message: string
  readonly status: number
  readonly code: string
  readonly errors?: Record<string, string>
}

/**
 * The refusal before it becomes a body, with the sentence already translated by
 * whoever refused. `HTTPException` has this shape.
 */
export type ErrorReply = {
  readonly message: string
  readonly status: number
  readonly code: string
  readonly errors?: Record<string, string>
}

// The page envelope is the API contract: it lives in `shared/src/responses/`
// (`architecture.md` §10), and the backend speaks it from there.
export type { PaginationMeta, Paginated } from '@lowcodejs/shared'

/** The response envelope: pagination meta and the error body. */
export class ResponseEnvelope {
  /**
   * The `meta` block of a paginated listing, derived from `PaginationMeta` and next to it.
   *
   * It lived in `HttpResponseContract`, a facade typed over
   * `FastifyReply`: eleven use-cases injected the whole HTTP response to
   * compute five numbers, and so they came to know HTTP — the opposite of
   * what the layer declares.
   *
   * `lastPage` is never zero: an empty list returns `1`, otherwise the response would have
   * `page: 1` greater than `lastPage: 0` (the front already compensated for that by hand in
   * `pagination.tsx`). `firstPage` stays `0` when there is no result.
   */
  static readonly buildMeta = (
    total: number,
    payload: { readonly page: number; readonly perPage: number },
  ): PaginationMeta => {
    return {
      total,
      perPage: payload.perPage,
      page: payload.page,
      lastPage: Math.max(1, Math.ceil(total / payload.perPage)),
      firstPage: Number(total > 0),
    }
  }

  /**
   * The `ErrorResponse` error envelope sent straight on the reply. It is the single
   * source of the error body: the controllers' `HttpResponseService`, the global
   * `ExceptionHandler`, the global hooks and the kernel handler (route 404,
   * write origin, file name, docs guard) go through here.
   *
   * `errors` only enters the body when it exists; the response schemas that do not
   * declare the field drop it on serialization.
   *
   * Returns the reply (Fastify thenable): the caller decides whether to return it.
   */
  static readonly sendError = (
    reply: FastifyReply,
    status: number,
    message: string,
    code: string,
    errors?: Record<string, string>,
  ): FastifyReply => {
    return reply
      .status(status)
      .send({ message, status, code, ...(errors && { errors }) })
  }
}
