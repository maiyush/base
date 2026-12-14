import { describe, expect, it } from 'vitest'

import { ResponseEnvelope } from '#core/response'
import { inRequest } from '#tests/fastify-fixtures'

/**
 * The use-case translates the message in the language of who asked
 * (`backend-fastify.md` §12); the envelope sends it as it came, with the
 * status and the `code` that never change with the language.
 */
describe('sendError', () => {
  it('sends the message as given, with the status and the code', async () => {
    const { sent } = await inRequest({}, (_request, reply) => {
      ResponseEnvelope.sendError(
        reply,
        404,
        'Ruta no encontrada',
        'ROUTE_NOT_FOUND',
      )
    })

    expect(sent).toEqual({
      status: 404,
      body: {
        message: 'Ruta no encontrada',
        status: 404,
        code: 'ROUTE_NOT_FOUND',
      },
    })
  })
})
