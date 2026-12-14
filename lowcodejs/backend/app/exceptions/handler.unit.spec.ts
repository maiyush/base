import Fastify from 'fastify'
import { validatorCompiler } from 'fastify-type-provider-zod'
import { describe, expect, it } from 'vitest'

import { validationOptions, z } from '#core/validator'
import ExceptionHandler from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

/**
 * The global handler builds the error envelope from `core/response.ts`, with
 * no service injected: the body a client compares must stay the same.
 */
describe('ExceptionHandler', () => {
  async function respond(error: unknown): Promise<{
    status: number
    body: unknown
  }> {
    const handler = new ExceptionHandler()
    const app = Fastify()
    app.setErrorHandler((caught, request, reply) =>
      handler.handle(caught, request, reply, t),
    )
    app.get('/', async () => {
      throw error
    })
    const response = await app.inject({ method: 'GET', url: '/' })
    await app.close()
    return { status: response.statusCode, body: response.json() }
  }

  it('sends the HTTPException envelope with its field errors', async () => {
    const result = await respond(
      HTTPException.Conflict(t('table.already_exists'), 'SLUG_TAKEN', {
        slug: 'Slug já em uso',
      }),
    )

    expect(result).toEqual({
      status: 409,
      body: {
        message: 'Tabela já existe',
        status: 409,
        code: 'SLUG_TAKEN',
        errors: { slug: 'Slug já em uso' },
      },
    })
  })

  it('answers a rejected payload with 422 VALIDATION_ERROR and the field map', async () => {
    const rejected = z
      .object({ name: z.string() })
      .safeParse({}, validationOptions('pt-BR'))
    if (rejected.success) throw new Error('the payload had to be refused')

    const result = await respond(rejected.error)

    expect(result).toEqual({
      status: 422,
      body: {
        message: 'Requisição inválida',
        status: 422,
        code: 'VALIDATION_ERROR',
        errors: { name: 'Informe o nome' },
      },
    })
  })

  it('leaves errors out of the body when there are none', async () => {
    const result = await respond(
      HTTPException.NotFound(t('common.table_not_found'), 'TABLE_NOT_FOUND'),
    )

    expect(result).toEqual({
      status: 404,
      body: {
        message: 'Tabela não encontrada',
        status: 404,
        code: 'TABLE_NOT_FOUND',
      },
    })
  })

  // The route schema validates the request (fastify-type-provider-zod), with Zod's
  // default sentences; the handler parses that part again with the request locale, so
  // the client keeps the same 422 and the field map in its own language.
  it.each([
    { locale: 'pt-BR', name: 'Informe o nome' },
    { locale: 'en', name: 'Provide the name' },
  ] as const)(
    'answers a route schema refusal with the field map in $locale',
    async ({ locale, name }) => {
      const i18n = new I18nService()
      const handler = new ExceptionHandler()
      const app = Fastify()
      app.setValidatorCompiler(validatorCompiler)
      app.decorateRequest('locale', locale)
      app.setErrorHandler((caught, request, reply) =>
        handler.handle(caught, request, reply, i18n.translator(locale)),
      )
      app.post(
        '/',
        { schema: { body: z.object({ name: z.string() }) } },
        async () => ({ ok: true }),
      )

      const response = await app.inject({
        method: 'POST',
        url: '/',
        payload: {},
      })
      await app.close()

      expect(response.statusCode).toBe(422)
      expect(response.json()).toMatchObject({
        code: 'VALIDATION_ERROR',
        errors: { name },
      })
    },
  )
})
