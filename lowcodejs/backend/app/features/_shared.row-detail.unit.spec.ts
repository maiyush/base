import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'
import { ROW_SHOW_FAILURE } from '#services/row-detail/row-detail.service'

import { rowShowException } from './_shared.row-detail'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('rowShowException', () => {
  it('answers a missing table with 404 TABLE_NOT_FOUND', () => {
    expect(
      rowShowException(t, { code: ROW_SHOW_FAILURE.TABLE_NOT_FOUND }),
    ).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('answers a missing or unreadable row with 404 ROW_NOT_FOUND', () => {
    expect(
      rowShowException(t, { code: ROW_SHOW_FAILURE.ROW_NOT_FOUND }),
    ).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })
})
