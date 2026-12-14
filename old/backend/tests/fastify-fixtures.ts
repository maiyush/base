import Fastify from 'fastify'
import type {
  FastifyContextConfig,
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
} from 'fastify'

/** The request the spec sends: `routeUrl` is the matched route pattern. */
export type RequestShape = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  headers?: Record<string, string>
  url?: string
  routeUrl?: string
  /** `config` of the matched route (e.g. `PUBLIC_ROUTE`). */
  config?: FastifyContextConfig
}

/** What the reply sent; `null` when the exercised code let it through. */
export type Sent = { status: number | null; body: unknown }

/**
 * Runs `fn` in the `onRequest` of an ephemeral Fastify, with a **real** request and
 * reply (https://fastify.dev/docs/latest/Guides/Testing/, `inject`). Instead of
 * the partial double with `as`: the hook reads the whole object, and what it
 * answers goes out through the reply itself.
 *
 * `onRequest` and not a handler: it is before the body parse, like the kernel's
 * hooks, so `multipart` without a body does not stop at 415 before the measured code.
 * `setup` registers what the instance needs before the route (e.g. `@fastify/jwt`).
 */
export async function inRequest(
  shape: RequestShape,
  fn: (request: FastifyRequest, reply: FastifyReply) => Promise<void> | void,
  setup?: (app: FastifyInstance) => Promise<void>,
): Promise<{ passed: boolean; sent: Sent }> {
  // Without `url`, the route pattern's own (`*` and `:param` become a segment).
  const url =
    shape.url ??
    (shape.routeUrl ?? '/').replace(/\*/g, 'x').replace(/:\w+/g, 'x')
  const app = Fastify()
  if (setup) await setup(app)
  let passed = false

  app.route({
    method: shape.method ?? 'GET',
    url: shape.routeUrl ?? url.split('?')[0] ?? '/',
    config: shape.config ?? {},
    onRequest: async (request, reply) => {
      await fn(request, reply)
      passed = !reply.sent
      if (reply.sent) return reply
      return undefined
    },
    handler: async (_request, reply) => reply.status(204).send(),
  })

  try {
    const response = await app.inject({
      method: shape.method ?? 'GET',
      url,
      headers: shape.headers,
    })
    if (passed) return { passed, sent: { status: null, body: null } }
    let body: unknown = response.body
    if (response.body) body = response.json()
    return { passed, sent: { status: response.statusCode, body } }
  } finally {
    await app.close()
  }
}
