import Fastify from 'fastify'
import { describe, expect, it } from 'vitest'

import { RouteSchema } from '#core/openapi/route-schema'
import { ValidatorRules, z } from '#core/validator'

/**
 * The kernel compiler validates the Zod parts of a route and lets a JSON Schema
 * part through, and the swagger transform publishes a Zod part as JSON Schema.
 */
describe('RouteSchema', () => {
  async function post(
    schema: Record<string, unknown>,
    payload: Record<string, unknown>,
  ): Promise<{ status: number; body: unknown }> {
    const app = Fastify()
    app.setValidatorCompiler(RouteSchema.validatorCompiler)
    app.post('/', { schema }, async (request) => ({ body: request.body }))
    const response = await app.inject({ method: 'POST', url: '/', payload })
    await app.close()
    return { status: response.statusCode, body: response.json() }
  }

  it('validates a Zod body and hands the parsed value to the handler', async () => {
    const body = z.object({ name: z.string().trim() })

    expect(await post({ body }, { name: '  Ana  ' })).toEqual({
      status: 200,
      body: { body: { name: 'Ana' } },
    })
    expect((await post({ body }, {})).status).toBe(400)
  })

  // Without a body Fastify hands `null` to the compiler; a route whose body is
  // optional on the wire must read it as `{}` and apply the defaults.
  it('reads an absent optional body as {} with its defaults', async () => {
    const app = Fastify()
    app.setValidatorCompiler(RouteSchema.validatorCompiler)
    app.post(
      '/',
      {
        schema: {
          body: ValidatorRules.optionalBody(
            z.object({ all: z.boolean().default(false) }),
          ),
        },
      },
      async (request) => ({ body: request.body }),
    )
    const response = await app.inject({ method: 'POST', url: '/' })
    await app.close()

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ body: { all: false } })
  })

  it('lets a JSON Schema body through as it came', async () => {
    const body = { type: 'object', properties: { name: { type: 'string' } } }

    expect(await post({ body }, { name: 1 })).toEqual({
      status: 200,
      body: { body: { name: 1 } },
    })
  })

  it('publishes a Zod part as JSON Schema and keeps the rest', () => {
    const transformed = RouteSchema.swaggerTransform({
      schema: {
        body: z.object({ name: z.string() }),
        summary: 'Cria',
      },
      url: '/x',
      route: {
        method: 'POST',
        url: '/x',
        handler: (): null => null,
      },
      openapiObject: { openapi: '3.1.0' },
    })

    expect(transformed.schema).toMatchObject({
      summary: 'Cria',
      body: {
        type: 'object',
        properties: { name: { type: 'string' } },
        required: ['name'],
      },
    })
  })
})
