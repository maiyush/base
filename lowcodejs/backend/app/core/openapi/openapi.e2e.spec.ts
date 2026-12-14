import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'

/**
 * Safety net from `backend.md` §7: the served OpenAPI document covers every route,
 * every operation declares a response and no `operationId` repeats. The route list
 * is the one from `authz-baseline.json`, which `authz:check` generates from the
 * code; the spec checks that each one is registered in Fastify before looking for
 * it in the document.
 */
const BASELINE = join(process.cwd(), 'app/core/openapi/authz-baseline.json')

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

/**
 * Out of the document on purpose. `POST /mcp`: JSON-RPC written straight to the
 * socket by the SDK, not REST (`hide` in the controller).
 */
const HIDDEN = new Set(['POST /mcp'])

type Method = (typeof METHODS)[number]

type Operation = {
  readonly operationId?: string
  readonly responses?: Record<string, unknown>
}

type Route = { readonly method: Method; readonly path: string }

class OpenApiDocument {
  static routes(): Route[] {
    const parsed: unknown = JSON.parse(readFileSync(BASELINE, 'utf-8'))
    return Object.keys(Object(parsed)).flatMap((key) => {
      const [verb = '', path = ''] = key.split(' ')
      const method = METHODS.find((item) => item === verb)
      if (!method) return []
      return [{ method, path }]
    })
  }

  /** The document's operations, by `METHOD /path`. */
  static operations(): Map<string, Operation> {
    const document: unknown = kernel.swagger()
    const paths: unknown = Reflect.get(Object(document), 'paths')
    const operations = new Map<string, Operation>()
    for (const [path, item] of Object.entries(Object(paths))) {
      for (const method of METHODS) {
        const operation: unknown = Reflect.get(
          Object(item),
          method.toLowerCase(),
        )
        if (operation === undefined) continue
        operations.set(`${method} ${path}`, {
          operationId: Reflect.get(Object(operation), 'operationId'),
          responses: Reflect.get(Object(operation), 'responses'),
        })
      }
    }
    return operations
  }
}

describe('openapi document', () => {
  it('lists every registered route', async () => {
    await kernel.ready()
    const routes = OpenApiDocument.routes()
    const operations = OpenApiDocument.operations()

    const unregistered = routes.filter(
      (route) =>
        !kernel.hasRoute({
          method: route.method,
          url: route.path.replace(/\{(\w+)\}/g, ':$1'),
        }),
    )
    const undocumented = routes
      .map((route) => `${route.method} ${route.path}`)
      .filter((key) => !HIDDEN.has(key))
      .filter((key) => !operations.has(key))

    expect(routes.length).toBeGreaterThan(0)
    expect(unregistered).toEqual([])
    expect(undocumented).toEqual([])
  })

  it('documents GET /version at the path it answers', async () => {
    await kernel.ready()

    expect(OpenApiDocument.operations().has('GET /version')).toBe(true)
  })

  it('declares a response on every operation', async () => {
    await kernel.ready()

    const silent = [...OpenApiDocument.operations()]
      .filter(([, operation]) => !Object.keys(operation.responses ?? {}).length)
      .map(([key]) => key)

    expect(silent).toEqual([])
  })

  it('repeats no operationId', async () => {
    await kernel.ready()
    const seen = new Map<string, string[]>()
    for (const [key, operation] of OpenApiDocument.operations()) {
      if (!operation.operationId) continue
      seen.set(operation.operationId, [
        ...(seen.get(operation.operationId) ?? []),
        key,
      ])
    }

    const repeated = [...seen].filter(([, keys]) => keys.length > 1)

    expect(repeated).toEqual([])
  })
})
