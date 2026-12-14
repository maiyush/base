import { describe, expect, it } from 'vitest'

import type HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'

import {
  invalidTableSlugException,
  tableAccessException,
  tableNotFoundException,
  tablePurgeException,
  tableRenameException,
  tableRestoreException,
  tableSlugTakenException,
  tableTrashException,
} from './_shared.table-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

/** The status and code a client reads: the contract that cannot drift. */
function answer(exception: HTTPException): [number, string] {
  return [exception.status, exception.code]
}

describe('table refusals', () => {
  it('an unknown table answers 404 TABLE_NOT_FOUND', () => {
    expect(answer(tableNotFoundException(t))).toEqual([404, 'TABLE_NOT_FOUND'])
  })

  it('a slug that names no table answers 422 with the sentence on `name`', () => {
    const exception = invalidTableSlugException(t, 'Este nome é reservado')

    expect(answer(exception)).toEqual([422, 'INVALID_TABLE_SLUG'])
    expect(exception.errors).toEqual({ name: 'Este nome é reservado' })
  })

  it('a held slug answers 409 TABLE_ALREADY_EXISTS, on create and rename', () => {
    expect(answer(tableSlugTakenException(t))).toEqual([
      409,
      'TABLE_ALREADY_EXISTS',
    ])
    expect(
      answer(tableRenameException(t, { code: 'TABLE_SLUG_TAKEN' })),
    ).toEqual([409, 'TABLE_ALREADY_EXISTS'])
  })

  it('an owner change by who cannot assign answers 403', () => {
    expect(
      answer(tableAccessException(t, { code: 'TABLE_OWNER_CHANGE_FORBIDDEN' })),
    ).toEqual([403, 'OWNER_CHANGE_FORBIDDEN'])
  })

  it('the trash transitions answer 409 with their own code', () => {
    expect(
      answer(tableTrashException(t, { code: 'TABLE_ALREADY_TRASHED' })),
    ).toEqual([409, 'TABLE_ALREADY_ARCHIVED'])
    expect(
      answer(tableRestoreException(t, { code: 'TABLE_NOT_TRASHED' })),
    ).toEqual([409, 'TABLE_NOT_ARCHIVED'])
    expect(
      answer(tableRestoreException(t, { code: 'TABLE_SLUG_ACTIVE' })),
    ).toEqual([409, 'SLUG_ALREADY_ACTIVE'])
    expect(
      answer(tablePurgeException(t, { code: 'TABLE_NOT_IN_TRASH' })),
    ).toEqual([409, 'TABLE_NOT_ARCHIVED'])
  })
})
