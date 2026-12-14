/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'

import { ErrorTranslation } from '#exceptions/handler'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

/**
 * `updateMany` is the only method of the row facade that accepts a predicate
 * built by the caller, and it went straight to `model.updateMany`. `$where` from
 * there runs JavaScript on the server; `$expr` and `$function` reach the
 * same place.
 */

describe('row > bulk update filter', () => {
  it.each(['$where', '$expr', '$function', '$or', '$and'])(
    'refuses the top-level key %s',
    (operator) => {
      expect(
        RowService.fieldPathFilterRefusal({ [operator]: 'qualquer' }),
      ).toEqual({ operator })
    },
  )

  it('accepts the per-field predicate of the visibility backfill', () => {
    expect(
      RowService.fieldPathFilterRefusal({
        visibility: { $exists: false },
      }),
    ).toBeNull()
  })

  it('accepts an empty filter', () => {
    expect(RowService.fieldPathFilterRefusal({})).toBeNull()
  })
})

describe('row > response of the two refusals', () => {
  it('keeps the status, the code and the errors from when the guard threw', () => {
    expect(
      ErrorTranslation.bulkFilterException(t, { operator: '$where' }),
    ).toMatchObject({
      status: 400,
      code: 'INVALID_BULK_FILTER',
      errors: { filter: 'A chave "$where" não é um campo' },
    })
    expect(
      ErrorTranslation.rawDocumentKeyException(t, { key: 'a.b' }),
    ).toMatchObject({
      status: 422,
      code: 'INVALID_RAW_DOCUMENT_KEY',
      errors: { 'a.b': 'A chave não pode conter "." nem "$"' },
    })
  })
})
