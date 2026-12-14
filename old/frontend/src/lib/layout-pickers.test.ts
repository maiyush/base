import { describe, expect, it } from 'vitest'

import type {
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import {
  headerSorterNativesLast,
  resolveFieldOrder,
  sortFieldsFor,
} from './layout-pickers'
import { makeField } from './test-factories'

/**
 * Field order per context.
 *
 * It was born from a bug reported as "the order in details is not saving": it
 * **was saving** (`PUT /tables/:slug` stores the four `fieldOrder*` keys),
 * but four screens built the list straight from `table.fields` without sorting
 * once, or sorted by the wrong tab. Dragging in "Gerenciar campos"
 * changed nothing, and the screen stayed in field creation order.
 *
 * No type catches this: a sorted `Array<Field>` and a raw `Array<Field>` are the
 * same type.
 */

function field(id: string): WorkspaceFieldShowResponse {
  // The test only looks at `_id`; the rest of `Field` does not take part in sorting.
  return makeField({ _id: id, name: id, slug: id })
}

type Ordens = Pick<
  WorkspaceTableShowResponse,
  'fieldOrderList' | 'fieldOrderForm' | 'fieldOrderFilter' | 'fieldOrderDetail'
>

function table(ordens: Partial<Ordens>): Ordens {
  return {
    fieldOrderList: [],
    fieldOrderForm: [],
    fieldOrderFilter: [],
    fieldOrderDetail: [],
    ...ordens,
  }
}

describe('layout-pickers > resolveFieldOrder', () => {
  it('reads its own context key', () => {
    const t = table({
      fieldOrderList: ['a'],
      fieldOrderForm: ['b'],
      fieldOrderFilter: ['c'],
      fieldOrderDetail: ['d'],
    })

    expect(resolveFieldOrder(t, 'list')).toEqual(['a'])
    expect(resolveFieldOrder(t, 'form')).toEqual(['b'])
    expect(resolveFieldOrder(t, 'filter')).toEqual(['c'])
    expect(resolveFieldOrder(t, 'detail')).toEqual(['d'])
  })

  it('detail without its own order inherits the form one', () => {
    const t = table({ fieldOrderForm: ['b', 'a'], fieldOrderDetail: [] })

    expect(resolveFieldOrder(t, 'detail')).toEqual(['b', 'a'])
  })

  it('detail with its own order ignores the form one', () => {
    const t = table({ fieldOrderForm: ['b', 'a'], fieldOrderDetail: ['a'] })

    expect(resolveFieldOrder(t, 'detail')).toEqual(['a'])
  })

  it('the other three inherit from nobody', () => {
    const t = table({ fieldOrderForm: ['b', 'a'] })

    expect(resolveFieldOrder(t, 'list')).toEqual([])
    expect(resolveFieldOrder(t, 'filter')).toEqual([])
  })
})

describe('layout-pickers > sortFieldsFor', () => {
  it('sorts by the requested context', () => {
    const t = table({ fieldOrderDetail: ['c', 'a', 'b'] })
    const fields = [field('a'), field('b'), field('c')]

    expect(sortFieldsFor(t, 'detail', fields).map((f) => f._id)).toEqual([
      'c',
      'a',
      'b',
    ])
  })

  it('a field outside the order goes to the end, in the relative order it had', () => {
    const t = table({ fieldOrderDetail: ['c'] })
    const fieldsValue = [field('a'), field('b'), field('c')]

    expect(sortFieldsFor(t, 'detail', fieldsValue).map((f) => f._id)).toEqual([
      'c',
      'a',
      'b',
    ])
  })

  /**
   * The incoming list is usually filtered `table.fields`, and the TanStack Query
   * cache array is shared: `sort()` is in place, so sorting without
   * copying would scramble the cache for every other screen.
   */
  it('does not sort the received array in place', () => {
    const t = table({ fieldOrderDetail: ['c', 'b', 'a'] })
    const fieldsItem = [field('a'), field('b'), field('c')]

    sortFieldsFor(t, 'detail', fieldsItem)

    expect(fieldsItem.map((f) => f._id)).toEqual(['a', 'b', 'c'])
  })

  it('without a configured order returns what it received', () => {
    const t = table({})
    const fieldsEntry = [field('b'), field('a')]

    expect(sortFieldsFor(t, 'list', fieldsEntry).map((f) => f._id)).toEqual([
      'b',
      'a',
    ])
  })
})

describe('layout-pickers > headerSorterNativesLast', () => {
  function nativeValue(id: string): WorkspaceFieldShowResponse {
    return makeField({ _id: id, name: id, slug: id, native: true })
  }

  it('without a configured order, the native ones go to the end', () => {
    const fieldsRef = [
      nativeValue('id'),
      nativeValue('criado-em'),
      field('nome'),
      field('email'),
    ]
    expect(
      [...fieldsRef].sort(headerSorterNativesLast([])).map((f) => f._id),
    ).toEqual(['nome', 'email', 'id', 'criado-em'])
  })

  it('a native field in the configured order keeps its position', () => {
    const campos = [nativeValue('id'), field('nome')]
    expect(
      [...campos]
        .sort(headerSorterNativesLast(['id', 'nome']))
        .map((f) => f._id),
    ).toEqual(['id', 'nome'])
  })
})
