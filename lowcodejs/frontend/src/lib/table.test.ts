import { describe, expect, it } from 'vitest'

import type { FieldConfigurationRelationship } from '@lowcodejs/shared'

import { FIELD_TYPE } from './entity'
import { normalizeDefaultValue, optionId } from './row-form-value'
import { readItems } from './row-read'
import {
  allRequiredFilled,
  hasFillableFields,
  isManagedRelationship,
  isManyToManyRelationship,
  pickLabelField,
  resolveFieldLabel,
  rowConfirmName,
  rowTitle,
} from './table'
import { makeField, makeRow, makeTable } from './test-factories'

/**
 * The shared helpers of `table.ts` that the themed suites
 * (`table-category-path`, `table-mount-row-value`...) do not cover.
 */

const RELATIONSHIP: FieldConfigurationRelationship = {
  table: { _id: 't2', slug: 'other' },
  field: { _id: 'f2', slug: 'name' },
  order: 'asc',
}

describe('resolveFieldLabel', () => {
  it('prefers the label of the context and falls back to the name', () => {
    const field = makeField({
      name: 'Nome',
      label: { list: 'Cliente', filter: '  ', form: null, detail: null },
    })

    expect(resolveFieldLabel(field)).toBe('Cliente')
    expect(resolveFieldLabel(field, 'filter')).toBe('Nome')
    expect(resolveFieldLabel(field, 'form')).toBe('Nome')
  })
})

describe('relationship cardinality', () => {
  it('is many-to-many only when both sides are multiple', () => {
    const both = makeField({
      type: FIELD_TYPE.RELATIONSHIP,
      multiple: true,
      relationship: {
        ...RELATIONSHIP,
        mirror: { multiple: true, visible: true },
      },
    })
    const oneSide = makeField({
      type: FIELD_TYPE.RELATIONSHIP,
      multiple: true,
      relationship: {
        ...RELATIONSHIP,
        mirror: { multiple: false, visible: true },
      },
    })

    expect(isManyToManyRelationship(both)).toBe(true)
    expect(isManyToManyRelationship(oneSide)).toBe(false)
    expect(isManyToManyRelationship(makeField({ multiple: true }))).toBe(false)
  })

  it('manages links only for a many-to-many in manage mode', () => {
    const relationship = {
      ...RELATIONSHIP,
      mirror: { multiple: true, visible: true },
    }
    const field = makeField({
      type: FIELD_TYPE.RELATIONSHIP,
      multiple: true,
      relationship: { ...relationship, formMode: 'manage' },
    })
    const select = makeField({
      type: FIELD_TYPE.RELATIONSHIP,
      multiple: true,
      relationship: { ...relationship, formMode: 'select' },
    })

    expect(isManagedRelationship(field)).toBe(true)
    expect(isManagedRelationship(select)).toBe(false)
  })
})

describe('row value items', () => {
  it('turns a read value into a list of items', () => {
    expect(readItems(['a', 'b'])).toEqual(['a', 'b'])
    expect(readItems('a')).toEqual(['a'])
    expect(readItems(null)).toEqual([])
    expect(readItems(true)).toEqual([])
  })

  it('reads the id of a combobox option in each of its shapes', () => {
    expect(optionId('raw-id')).toBe('raw-id')
    expect(optionId({ value: 'v1', label: 'One' })).toBe('v1')
    expect(optionId({ _id: 'doc-1' })).toBe('doc-1')
    expect(optionId({ id: 'opt-1' }, 'id')).toBe('opt-1')
    expect(optionId({ id: 'opt-1' })).toBe('')
  })
})

describe('row label', () => {
  const title = makeField({ _id: 'f-title', slug: 'title' })
  const notes = makeField({
    _id: 'f-notes',
    slug: 'notes',
    type: FIELD_TYPE.TEXT_LONG,
  })

  it('uses the configured title field first', () => {
    const table = makeTable({
      fields: [title, notes],
      layoutFields: { ...makeTable().layoutFields, title: 'f-notes' },
    })

    expect(pickLabelField(table)).toEqual({ id: 'f-notes', slug: 'notes' })
  })

  it('falls back to the first short text, then to any field', () => {
    expect(pickLabelField(makeTable({ fields: [notes, title] }))).toEqual({
      id: 'f-title',
      slug: 'title',
    })
    expect(pickLabelField(makeTable({ fields: [notes] }))).toEqual({
      id: 'f-notes',
      slug: 'notes',
    })
    expect(pickLabelField(makeTable())).toEqual({ id: '', slug: 'nome' })
  })

  it('names the row by its trimmed title, or generically', () => {
    const table = makeTable({ fields: [title] })

    expect(rowTitle(table, makeRow({ title: '  Task 1 ' }))).toBe('Task 1')
    expect(rowTitle(table, makeRow({ title: '   ' }))).toBeNull()
    expect(rowConfirmName(table, makeRow({ title: 'Task 1' }))).toBe('"Task 1"')
    expect(rowConfirmName(undefined, makeRow({ title: 'Task 1' }))).toBe(
      'o registro',
    )
  })
})

describe('form helpers', () => {
  it('has fillable fields only with a non-native field', () => {
    expect(hasFillableFields(undefined)).toBe(false)
    expect(
      hasFillableFields(makeTable({ fields: [makeField({ native: true })] })),
    ).toBe(false)
    expect(hasFillableFields(makeTable({ fields: [makeField()] }))).toBe(true)
  })

  it('normalizes the default value to the shape of the field type', () => {
    expect(normalizeDefaultValue(FIELD_TYPE.DROPDOWN, 'a')).toEqual(['a'])
    expect(normalizeDefaultValue(FIELD_TYPE.DROPDOWN, [])).toBeNull()
    expect(normalizeDefaultValue(FIELD_TYPE.TEXT_SHORT, ['a', 'b'])).toBe('a')
    expect(normalizeDefaultValue(FIELD_TYPE.TEXT_SHORT, '')).toBeNull()
  })

  it('treats null, empty text and empty list as a missing required value', () => {
    const required = makeField({ slug: 'name', required: true })
    const optional = makeField({ slug: 'notes' })

    expect(allRequiredFilled({ name: 'x' }, [required, optional])).toBe(true)
    expect(allRequiredFilled({ name: '' }, [required])).toBe(false)
    expect(allRequiredFilled({ name: [] }, [required])).toBe(false)
    expect(allRequiredFilled({}, [required])).toBe(false)
  })
})
