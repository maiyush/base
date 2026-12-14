import type { FastifyRequest } from 'fastify'

/**
 * The boundary of request headers (`typescript.md` §2.1): Node
 * delivers `string | string[] | undefined`, and it is here, once, that a
 * single-valued header becomes text.
 */
export class RequestHeaders {
  /** The single-valued header; repeated (list) or missing, `undefined`. */
  static text(request: FastifyRequest, name: string): string | undefined {
    const header = request.headers[name]
    if (typeof header === 'string') return header
    return undefined
  }
}
