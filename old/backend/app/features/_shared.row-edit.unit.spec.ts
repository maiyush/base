import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'
import { ROW_EDIT_FAILURE } from '#services/row-edit/row-edit.service'

import { rowCreateException, rowEditException } from './_shared.row-edit'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('rowCreateException', () => {
  it('answers a missing table with 404 TABLE_NOT_FOUND', () => {
    expect(
      rowCreateException(t, { code: ROW_EDIT_FAILURE.TABLE_NOT_FOUND }),
    ).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('answers a guard refusal with 403 and the guard reason', () => {
    expect(
      rowCreateException(t, {
        code: ROW_EDIT_FAILURE.WRITE_RESTRICTED,
        reason: 'Fora do horario',
      }),
    ).toMatchObject({
      status: 403,
      code: 'ROW_WRITE_RESTRICTED',
      message: 'Fora do horario',
    })
  })

  it('answers an invalid body with 422 and the field errors', () => {
    const errors = { nome: 'Campo obrigatório' }

    expect(
      rowCreateException(t, { code: ROW_EDIT_FAILURE.INVALID, errors }),
    ).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      errors,
    })
  })
})

describe('rowEditException', () => {
  it('answers a missing row with 404 ROW_NOT_FOUND', () => {
    expect(
      rowEditException(t, { code: ROW_EDIT_FAILURE.ROW_NOT_FOUND }),
    ).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })

  it('answers a guest editing a row of another owner with 403 OWN_ROW_ONLY', () => {
    expect(
      rowEditException(t, { code: ROW_EDIT_FAILURE.OWN_ROW_ONLY }),
    ).toMatchObject({ status: 403, code: 'OWN_ROW_ONLY' })
  })

  it('falls back to the create answers', () => {
    expect(
      rowEditException(t, { code: ROW_EDIT_FAILURE.TABLE_NOT_FOUND }),
    ).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })
})
