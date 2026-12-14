import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'

import {
  tableLookupException,
  tableNotFoundException,
} from './_shared.table-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('table refusal', () => {
  it('keeps the table answer when the lookup misses the table', () => {
    expect(tableNotFoundException(t)).toMatchObject({
      status: 404,
      code: 'TABLE_NOT_FOUND',
    })
  })

  it('answers a missing group with 404 GROUP_NOT_FOUND', () => {
    expect(tableLookupException(t, { code: 'GROUP_NOT_FOUND' })).toMatchObject({
      status: 404,
      code: 'GROUP_NOT_FOUND',
    })
  })
})
