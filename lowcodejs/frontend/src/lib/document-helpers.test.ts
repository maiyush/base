import { describe, expect, it } from 'vitest'

import {
  buildCategoryOrderMap,
  buildDepthMap,
  buildDescendantsMap,
  buildDocBlocks,
  buildLabelMap,
  getRowLeafId,
  getStr,
  headerSorter,
  rowHeadingLevelFromLeaf,
  rowIndentPxFromLeaf,
  rowLeafLabel,
  rowMatchesCategory,
  toCategoryTree,
} from './document-helpers'
import type { CatNode } from './document-helpers'
import { FIELD_TYPE } from './entity'
import { makeField, makeRow } from './test-factories'

const TREE: Array<CatNode> = [
  {
    id: 'a',
    label: 'Alimentos',
    children: [
      {
        id: 'a1',
        label: 'Frutas',
        children: [{ id: 'a11', label: 'Citricas' }],
      },
    ],
  },
  { id: 'b', label: 'Bebidas' },
]

describe('category tree maps', () => {
  it('depth, label and pre-order position by id', () => {
    expect([...buildDepthMap(TREE)]).toEqual([
      ['a', 0],
      ['a1', 1],
      ['a11', 2],
      ['b', 0],
    ])
    expect(buildLabelMap(TREE).get('a11')).toBe('Citricas')
    expect([...buildCategoryOrderMap(TREE).keys()]).toEqual([
      'a',
      'a1',
      'a11',
      'b',
    ])
  })

  it('collects every descendant of each node', () => {
    const map = buildDescendantsMap(TREE)
    expect([...(map.get('a') ?? [])]).toEqual(['a1', 'a11'])
    expect(map.get('b')?.size).toBe(0)
  })

  it('toCategoryTree gives every node a children array', () => {
    expect(toCategoryTree([{ id: 'x', label: 'X' }])).toEqual([
      { id: 'x', label: 'X', selectable: undefined, children: [] },
    ])
  })
})

describe('row category', () => {
  const descendants = buildDescendantsMap(TREE)
  const inLeaf = makeRow({ categoria: ['a', 'a1', 'a11'] })
  const asString = makeRow({ categoria: 'b' })

  it('the leaf is the last id of the path, or the string itself', () => {
    expect(getRowLeafId(inLeaf, 'categoria')).toBe('a11')
    expect(getRowLeafId(asString, 'categoria')).toBe('b')
    expect(getRowLeafId(makeRow({ categoria: [] }), 'categoria')).toBeNull()
  })

  it('a row matches the selected category or any descendant of it', () => {
    expect(rowMatchesCategory(inLeaf, 'categoria', 'a', descendants)).toBe(true)
    expect(rowMatchesCategory(inLeaf, 'categoria', 'b', descendants)).toBe(
      false,
    )
    expect(rowMatchesCategory(asString, 'categoria', null)).toBe(true)
    expect(
      rowMatchesCategory(makeRow({ categoria: null }), 'categoria', 'b'),
    ).toBe(false)
  })

  it('indent, heading level and label follow the leaf depth', () => {
    const depth = buildDepthMap(TREE)
    expect(rowIndentPxFromLeaf(inLeaf, 'categoria', depth)).toBe(32)
    expect(rowHeadingLevelFromLeaf(inLeaf, 'categoria', depth)).toBe(4)
    expect(rowHeadingLevelFromLeaf(asString, 'categoria', depth)).toBe(2)
    expect(rowLeafLabel(inLeaf, 'categoria', buildLabelMap(TREE))).toBe(
      'Citricas',
    )
    expect(rowLeafLabel(makeRow({}), 'categoria', buildLabelMap(TREE))).toBe(
      null,
    )
  })
})

describe('headers and blocks', () => {
  const title = makeField({
    _id: 't',
    slug: 'titulo',
    type: FIELD_TYPE.TEXT_SHORT,
  })
  const body = makeField({
    _id: 'b',
    slug: 'corpo',
    type: FIELD_TYPE.TEXT_LONG,
  })
  const other = makeField({ _id: 'o', slug: 'outro', type: FIELD_TYPE.DATE })

  it('headerSorter follows the order and sends unknown ids to the end', () => {
    expect(
      [other, body, title].sort(headerSorter(['t', 'b'])).map((f) => f._id),
    ).toEqual(['t', 'b', 'o'])
  })

  it('buildDocBlocks picks the first short text as title and long text as body', () => {
    expect(buildDocBlocks([other, title, body])).toEqual([
      { id: 'block-titulo', titleField: title, bodyField: body },
    ])
  })

  it('a table without short text has a block without title', () => {
    expect(buildDocBlocks([other])[0]?.id).toBe('block-sem-titulo')
  })

  it('getStr only passes strings through', () => {
    expect(getStr('x')).toBe('x')
    expect(getStr(null)).toBe('')
  })
})
