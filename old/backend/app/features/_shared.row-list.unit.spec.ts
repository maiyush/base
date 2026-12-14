import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'
import { ROW_LIST_FAILURE } from '#services/row-list/row-list.service'

import { rowListException } from './_shared.row-list'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('rowListException', () => {
  it('answers a missing table with 404 TABLE_NOT_FOUND', () => {
    expect(
      rowListException(t, { code: ROW_LIST_FAILURE.TABLE_NOT_FOUND }),
    ).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('points the overflowing filter at its field', () => {
    const exception = rowListException(t, {
      code: ROW_LIST_FAILURE.FILTER_OVERFLOW,
      overflow: { max: 100, slug: 'cliente' },
    })

    expect(exception).toMatchObject({
      status: 400,
      code: 'FILTER_TOO_MANY_VALUES',
      errors: { cliente: 'Informe no máximo 100 valores' },
    })
    expect(exception.message).toContain('"cliente"')
  })

  it('answers an overflow without a field with no field errors', () => {
    const exception = rowListException(t, {
      code: ROW_LIST_FAILURE.FILTER_OVERFLOW,
      overflow: { max: 100 },
    })

    expect(exception).toMatchObject({
      status: 400,
      code: 'FILTER_TOO_MANY_VALUES',
    })
    expect(exception.errors).toBeUndefined()
  })
})
