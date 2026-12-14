import { describe, expect, it } from 'vitest'

import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { FIELD_TYPE } from './entity'
import type { FieldOfType } from './row-read'
import { readField } from './row-read'
import { makeField, rowFromApiJson } from './test-factories'

/**
 * `readField` is the only point that narrows `row[slug]` by the field type, and
 * what it promises is `RowFieldValueMap`. The case that motivated the reader: an old
 * row stores a group as `null`, and the consumer that did `Array.isArray`
 * by hand treated that as "still loading".
 */

// Fixture through the factory, as in `kanban-helpers.test.ts`: the case writes only
// what the reader reads, and the literal `type` overrides the factory one.
function field<T extends WorkspaceFieldShowResponse['type']>(
  type: T,
  slug: string,
): FieldOfType<T> {
  return { ...makeField({ slug }), type }
}

// `creator: null` is what the API returns for a deleted creator, even though
// `RowNative` still declares it required. The row is purposely out of
// contract (null creator, numeric list item): it is the crooked data the reader
// has to withstand, and it arrives through the same `JSON.parse` as the API response.
const row = rowFromApiJson({
  _id: 'r1',
  creator: null,
  comentarios: null,
  tarefas: [{ _id: 't1', titulo: 'a' }, 'lixo'],
  titulo: 'x',
  tags: ['a', 1],
})

describe('readField', () => {
  it('a null group becomes an empty list, not "did not load"', () => {
    expect(
      readField(row, field(FIELD_TYPE.FIELD_GROUP, 'comentarios')),
    ).toEqual([])
  })

  it('a group list keeps only subdocuments', () => {
    expect(readField(row, field(FIELD_TYPE.FIELD_GROUP, 'tarefas'))).toEqual([
      { _id: 't1', titulo: 'a' },
    ])
  })

  it('text is a string or null', () => {
    expect(readField(row, field(FIELD_TYPE.TEXT_SHORT, 'titulo'))).toBe('x')
    expect(
      readField(row, field(FIELD_TYPE.TEXT_SHORT, 'nao-existe')),
    ).toBeNull()
  })

  it('an id list discards what is not a string', () => {
    expect(readField(row, field(FIELD_TYPE.DROPDOWN, 'tags'))).toEqual(['a'])
  })

  it('a missing creator is null, not a ghost user', () => {
    expect(readField(row, field(FIELD_TYPE.CREATOR, 'creator'))).toBeNull()
  })
})
