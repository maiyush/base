import type { ErrorReply } from '#core/response'

export default class HTTPException extends Error {
  public readonly status: number
  public readonly code: string
  public errors?: Record<string, string>

  protected constructor(payload: ErrorReply) {
    // The sentence already comes translated by whoever refused: the use-case builds it
    // with the requester language's `t` (`backend-fastify.md` §12).
    super(payload.message)
    this.code = payload.code
    this.status = payload.status

    if (payload.errors) {
      this.errors = payload.errors
    }
  }

  /**
   * The factory of a status: `(message, code, errors?)`. Message and `code` are
   * required: the `code` is the contract the client compares, and the OpenAPI
   * generator only reads the literal written in the call; a default hidden here
   * sent the client a `code` nobody wrote. The factories are
   * static properties built here, and not 15 methods with the same body.
   * The message is the already translated sentence (`t('tables.not_found')`, or
   * `t({ key, params })` when the sentence has a variable); the `code` is never
   * translated.
   */
  private static of(
    status: number,
  ): (
    message: string,
    code: string,
    errors?: Record<string, string>,
  ) => HTTPException {
    return (message, code, errors) =>
      new HTTPException({ message, status, code, errors })
  }

  // One factory per status the code uses. The ones nothing in the repository
  // called (418, 508, 510 and the others) were removed; a new status takes one line.

  // 4xx Client Errors
  static readonly BadRequest = HTTPException.of(400)
  static readonly Unauthorized = HTTPException.of(401)
  static readonly Forbidden = HTTPException.of(403)
  static readonly NotFound = HTTPException.of(404)
  static readonly Conflict = HTTPException.of(409)
  static readonly Gone = HTTPException.of(410)
  static readonly PreconditionFailed = HTTPException.of(412)
  static readonly PayloadTooLarge = HTTPException.of(413)
  static readonly UnsupportedMediaType = HTTPException.of(415)
  static readonly UnprocessableEntity = HTTPException.of(422)
  static readonly TooManyRequests = HTTPException.of(429)

  // 5xx Server Errors
  static readonly InternalServerError = HTTPException.of(500)
  static readonly NotImplemented = HTTPException.of(501)
  static readonly BadGateway = HTTPException.of(502)
  static readonly ServiceUnavailable = HTTPException.of(503)
}

/** The readable text of a caught error. */
export class ErrorText {
  /**
   * The message of an unknown error: the `Error`'s, or the fallback. The fallback
   * changes per caller ('Unknown error', 'erro desconhecido', `String(err)`), so
   * the caller passes it explicitly.
   */
  static readonly errorMessage = (
    err: unknown,
    fallback = String(err),
  ): string => {
    if (err instanceof Error) return err.message
    return fallback
  }
}
