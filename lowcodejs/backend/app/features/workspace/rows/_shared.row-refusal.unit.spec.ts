import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'

import {
  rowDeleteException,
  rowRestoreException,
  rowTrashException,
} from './_shared.row-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('row refusals', () => {
  it('each trash question answers 409 with the code the client compares', () => {
    const answers = [
      rowTrashException(t, { code: 'ROW_ALREADY_TRASHED' }),
      rowRestoreException(t, { code: 'ROW_NOT_TRASHED' }),
      rowDeleteException(t, { code: 'ROW_NOT_TRASHED' }),
    ].map((exception) => [exception.status, exception.code])

    expect(answers).toEqual([
      [409, 'ROW_ALREADY_ARCHIVED'],
      [409, 'ROW_NOT_ARCHIVED'],
      [409, 'ROW_NOT_ARCHIVED'],
    ])
  })

  it('restore and delete tell the two cases apart in the message', () => {
    const restore = rowRestoreException(t, { code: 'ROW_NOT_TRASHED' })
    const remove = rowDeleteException(t, { code: 'ROW_NOT_TRASHED' })

    expect(restore.message).not.toBe(remove.message)
  })
})
