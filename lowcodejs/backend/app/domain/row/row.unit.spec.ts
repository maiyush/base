import { ROW_STATUS } from '@lowcodejs/shared'
import type { Row as RowRecord } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'

import { Row } from './row.entity'

const AT = new Date('2026-10-24T12:00:00Z')

function stored(overrides: Partial<RowRecord> = {}): RowRecord {
  return {
    _id: 'row-1',
    createdAt: AT,
    updatedAt: null,
    trashedAt: null,
    ...overrides,
  }
}

function item(id: string, trashedAt: Date | null = null): RowRecord {
  return stored({ _id: id, trashedAt })
}

describe('Row.sendToTrash', () => {
  it('puts a live row in the trash at the given instant', () => {
    const trashed = Row.restore(stored()).sendToTrash(AT)

    if (trashed.isLeft()) throw new Error(trashed.value.code)
    expect(trashed.value.trashedAt).toEqual(AT)
  })

  it('refuses a row already in the trash', () => {
    const trashed = Row.restore(stored({ trashedAt: AT })).sendToTrash(AT)

    expect(trashed.value).toEqual({ code: 'ROW_ALREADY_TRASHED' })
  })
})

describe('Row.restoreFromTrash', () => {
  it('takes the row out of the trash', () => {
    const restored = Row.restore(stored({ trashedAt: AT })).restoreFromTrash()

    if (restored.isLeft()) throw new Error(restored.value.code)
    expect(restored.value.trashedAt).toBeNull()
  })

  it('refuses a live row', () => {
    expect(Row.restore(stored()).restoreFromTrash().value).toEqual({
      code: 'ROW_NOT_TRASHED',
    })
  })
})

describe('Row.ensureDeletable', () => {
  it('deletes from the trash', () => {
    expect(
      Row.restore(stored({ trashedAt: AT }))
        .ensureDeletable()
        .isRight(),
    ).toBe(true)
  })

  it('deletes a draft without the trash', () => {
    expect(
      Row.restore(stored({ status: ROW_STATUS.DRAFT }))
        .ensureDeletable()
        .isRight(),
    ).toBe(true)
  })

  it('refuses a live row that is not a draft', () => {
    expect(Row.restore(stored()).ensureDeletable().value).toEqual({
      code: 'ROW_NOT_TRASHED',
    })
  })
})

describe('Row group items', () => {
  const row = Row.restore(
    stored({ itens: [item('a'), item('b', AT), item('c')], nome: 'x' }),
  )

  it('lists the items of a group, the trashed ones only on request', () => {
    expect(row.groupItems('itens').map((entry) => entry._id)).toEqual([
      'a',
      'b',
      'c',
    ])
    expect(
      row.groupItems('itens', { live: true }).map((entry) => entry._id),
    ).toEqual(['a', 'c'])
  })

  it('answers no items for a field that is not a list of rows', () => {
    expect(row.groupItems('nome')).toEqual([])
    expect(row.lastGroupItem('nome')).toBeUndefined()
  })

  it('finds an item by id, and the last one', () => {
    expect(row.findGroupItem('itens', 'b')?._id).toBe('b')
    expect(row.findGroupItem('itens', 'z')).toBeUndefined()
    expect(row.lastGroupItem('itens')?._id).toBe('c')
  })
})

describe('Row.filledFields', () => {
  it('keeps the live, non-native fields the payload fills', () => {
    const name = FieldFactory.makeTextShortField({ slug: 'nome' })
    const vazio = FieldFactory.makeTextShortField({ slug: 'vazio' })
    const list = FieldFactory.makeFieldGroupField('lista')
    const nativeValue = FieldFactory.makeTextShortField({
      slug: 'nativo',
      native: true,
    })
    const lixo = FieldFactory.makeTextShortField({
      slug: 'lixo',
      trashed: true,
    })
    const ausente = FieldFactory.makeTextShortField({ slug: 'ausente' })

    const filled = Row.filledFields(
      [name, vazio, list, nativeValue, lixo, ausente],
      { nome: 'Ana', vazio: '  ', lista: [], nativo: 'x', lixo: 'x' },
    )

    expect(filled).toEqual([name])
  })
})

describe('Row.restore', () => {
  it('does not share the stored row by reference', () => {
    const record = stored()
    const row = Row.restore(record)

    row.sendToTrash(AT)

    expect(record.trashedAt).toBeNull()
    expect(row.id).toBe('row-1')
    expect(row.snapshot().trashedAt).toEqual(AT)
  })
})
