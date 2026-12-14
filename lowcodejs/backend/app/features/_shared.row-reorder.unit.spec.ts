import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'
import { ROW_REORDER_FAILURE } from '#services/row-reorder/row-reorder.service'

import { rowReorderException } from './_shared.row-reorder'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('rowReorderException', () => {
  it.each([
    [ROW_REORDER_FAILURE.TABLE_NOT_FOUND, 404, 'TABLE_NOT_FOUND'],
    [ROW_REORDER_FAILURE.FIELD_NOT_FOUND, 404, 'FIELD_NOT_FOUND'],
    [ROW_REORDER_FAILURE.FIELD_NOT_REORDERABLE, 403, 'FIELD_NOT_REORDERABLE'],
  ] as const)('answers %s with %i %s', (code, status, errorCode) => {
    expect(rowReorderException(t, { code })).toMatchObject({
      status,
      code: errorCode,
    })
  })
})
