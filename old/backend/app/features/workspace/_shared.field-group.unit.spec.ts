import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'

import { replaceGroupField } from './_shared.field-group'

describe('replaceGroupField', () => {
  it('swaps the field with the same id and keeps the order', () => {
    const first = FieldFactory.makeField({ name: 'Primeiro' })
    const second = FieldFactory.makeField({ name: 'Segundo' })
    const updated = FieldFactory.makeField({
      _id: first._id,
      name: 'Primeiro editado',
    })

    expect(replaceGroupField([first, second], updated)).toEqual([
      updated,
      second,
    ])
  })

  it('keeps the list when no field has the id', () => {
    const fields = [FieldFactory.makeField(), FieldFactory.makeField()]

    expect(replaceGroupField(fields, FieldFactory.makeField())).toEqual(fields)
  })
})
