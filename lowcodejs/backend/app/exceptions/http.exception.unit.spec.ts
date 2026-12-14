import { describe, expect, it } from 'vitest'

import HTTPException from '#exceptions/http.exception'

/**
 * The `code` is the contract the client compares, and the OpenAPI generator
 * only reads the literal written at the call. A factory therefore takes both
 * the message and the code: there is no hidden default to fall back on.
 */
describe('HTTPException factories', () => {
  it('carry the status of the factory and the message and code given', () => {
    const error = HTTPException.NotFound(
      'Tabela não encontrada',
      'TABLE_NOT_FOUND',
    )

    expect({
      status: error.status,
      message: error.message,
      code: error.code,
      errors: error.errors,
    }).toEqual({
      status: 404,
      message: 'Tabela não encontrada',
      code: 'TABLE_NOT_FOUND',
      errors: undefined,
    })
  })

  it('keep the field errors when given', () => {
    const error = HTTPException.UnprocessableEntity(
      'Slug de campo inválido',
      'INVALID_FIELD_SLUG',
      { slug: 'Informe o slug do campo' },
    )

    expect(error.errors).toEqual({ slug: 'Informe o slug do campo' })
  })

  it('refuse a call without code at compile time', () => {
    // @ts-expect-error the code is required
    const error = HTTPException.BadRequest('Requisição inválida')

    expect(error.status).toBe(400)
  })
})
