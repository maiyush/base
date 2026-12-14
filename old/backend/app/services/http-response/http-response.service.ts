import type { FastifyReply } from 'fastify'
import { Service } from 'fastify-decorators'

import type { ErrorReply } from '#core/response'
import { ResponseEnvelope } from '#core/response'

@Service()
export default class HttpResponseService {
  /**
   * Single error envelope of the controllers: `status`, message, `code` and
   * `errors` come from the refusal the use-case returned (`HTTPException` has that
   * shape; the service only knows the `core/response` envelope). `errors` only
   * goes in when it exists; the response schemas that do not declare the field
   * discard it on serialization.
   *
   * **Returns the reply, not `void`, on purpose.** The Fastify reply is a
   * thenable: `return this.http.sendError(...)` makes the `async` handler promise
   * only resolve with the response already closed. Since this application has two
   * **asynchronous** global hooks (`preSerialization` and `onSend`, in
   * `start/kernel.ts`), `send` finishes in a microtask; returning `void` the
   * handler resolved with `undefined` before that and the Fastify `wrap-thenable`
   * resent the response, blowing up `ERR_HTTP_HEADERS_SENT` on the second
   * `onSendEnd` — an exception outside a request, which brought the process down.
   */
  sendError(response: FastifyReply, error: ErrorReply): FastifyReply {
    return ResponseEnvelope.sendError(
      response,
      error.status,
      error.message,
      error.code,
      error.errors,
    )
  }

  /**
   * CSV download response: `Content-Type`, `Content-Disposition` and
   * `Cache-Control` in a single place, not repeated per export controller.
   */
  sendCsv(
    response: FastifyReply,
    filename: string,
    body: unknown,
  ): FastifyReply {
    return response
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .header('Cache-Control', 'no-store')
      .send(body)
  }

  /** ZIP download response, in the same format as `sendCsv`. */
  sendZip(
    response: FastifyReply,
    filename: string,
    body: unknown,
    headers: Readonly<Record<string, string>> = {},
  ): FastifyReply {
    return response
      .headers(headers)
      .header('Content-Type', 'application/zip')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .header('Cache-Control', 'no-store')
      .send(body)
  }
}
