import { FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'

import { FileVersionField } from './_shared.file-version'

const FILE = FieldFactory.makeField({
  _id: 'f-arquivo',
  slug: 'arquivo',
  type: FIELD_TYPE.FILE,
})
const NAME = FieldFactory.makeTextShortField({ _id: 'f-nome', slug: 'nome' })
const TRASHED = FieldFactory.makeField({
  _id: 'f-velho',
  slug: 'velho',
  type: FIELD_TYPE.FILE,
  trashed: true,
})
const TABLE = TableFactory.makeTable({ fields: [FILE, NAME, TRASHED] })

describe('FileVersionField', () => {
  it('takes only a live FILE field of the table', () => {
    expect(FileVersionField.of(TABLE, 'f-arquivo')?.slug).toBe('arquivo')
    expect(FileVersionField.of(TABLE, 'f-nome')).toBeNull()
    expect(FileVersionField.of(TABLE, 'f-velho')).toBeNull()
    expect(FileVersionField.of(TABLE, 'nada')).toBeNull()
  })

  it('reads the ids of a raw or populated value', () => {
    expect(FileVersionField.storageIds(['a', { _id: 'b' }, 7, null])).toEqual([
      'a',
      'b',
    ])
    expect(FileVersionField.storageIds(null)).toEqual([])
  })
})
