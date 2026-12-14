import { describe, expect, it } from 'vitest'

import { FIELD_TYPE } from '#/lib/entity'
import {
  buildPayloadFromRow,
  buildQuickFieldPayload,
  mergeColumnOrder,
  resolveKanbanListFieldSlugs,
} from '#/lib/kanban-helpers'
import { readIds, readLabel } from '#/lib/row-read'
import { makeField, makeRow, makeUser } from '#/lib/test-factories'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

// Test fixtures: the case writes only the properties the resolver reads, and
// the factory completes the field with neutral defaults.
const fieldsFrom = (
  data: Array<Partial<WorkspaceFieldShowResponse>>,
): Array<WorkspaceFieldShowResponse> => data.map((over) => makeField(over))

// Default Kanban template + fields that only show when opening the card.
const TEMPLATE = fieldsFrom([
  { slug: 'titulo', type: FIELD_TYPE.TEXT_SHORT },
  { slug: 'descricao', type: FIELD_TYPE.TEXT_LONG },
  { slug: 'membros', type: FIELD_TYPE.USER },
  { slug: 'data-de-inicio', type: FIELD_TYPE.DATE },
  { slug: 'data-de-vencimento', type: FIELD_TYPE.DATE },
  { slug: 'porcentagem-concluida', type: FIELD_TYPE.TEXT_SHORT },
  { slug: 'lista', type: FIELD_TYPE.DROPDOWN, dropdown: [] },
  { slug: 'anexos', type: FIELD_TYPE.FIELD_GROUP },
  { slug: 'tarefas', type: FIELD_TYPE.FIELD_GROUP },
  { slug: 'comentarios', type: FIELD_TYPE.FIELD_GROUP },
  { slug: 'ordem-kanban', type: FIELD_TYPE.TEXT_SHORT },
])

describe('resolveKanbanListFieldSlugs', () => {
  it('asks for the fields the card draws', () => {
    const slugs = resolveKanbanListFieldSlugs(TEMPLATE)

    expect(slugs).toEqual(
      expect.arrayContaining([
        'titulo',
        'membros',
        'data-de-inicio',
        'data-de-vencimento',
        'porcentagem-concluida',
        'lista',
        'anexos',
        'ordem-kanban',
      ]),
    )
  })

  it('leaves out what only shows when opening the card', () => {
    const slugs = resolveKanbanListFieldSlugs(TEMPLATE)

    expect(slugs).not.toContain('descricao')
    expect(slugs).not.toContain('tarefas')
    expect(slugs).not.toContain('comentarios')
  })

  it('always includes the order field, even without it in the table', () => {
    const slugs = resolveKanbanListFieldSlugs(
      fieldsFrom([{ slug: 'titulo', type: FIELD_TYPE.TEXT_SHORT }]),
    )

    expect(slugs).toContain('ordem-kanban')
  })

  it('includes the field used in the "Ordenar por" of a column', () => {
    const fields = fieldsFrom([
      { slug: 'titulo', type: FIELD_TYPE.TEXT_SHORT },
      { slug: 'prioridade', type: FIELD_TYPE.TEXT_SHORT },
      {
        slug: 'lista',
        type: FIELD_TYPE.DROPDOWN,
        dropdown: [
          { id: 'a', label: 'A', color: null, sortField: 'prioridade' },
          { id: 'b', label: 'B', color: null, sortField: null },
        ],
      },
    ])

    expect(resolveKanbanListFieldSlugs(fields)).toContain('prioridade')
  })

  it('ignores fields in the trash', () => {
    const fields = fieldsFrom([
      { slug: 'titulo', type: FIELD_TYPE.TEXT_SHORT, trashed: true },
      { slug: 'assunto', type: FIELD_TYPE.TEXT_SHORT },
    ])

    const slugs = resolveKanbanListFieldSlugs(fields)

    expect(slugs).not.toContain('titulo')
    // Without an active `titulo`, the resolver falls back to the first available TEXT_SHORT.
    expect(slugs).toContain('assunto')
  })

  it('does not repeat slugs when the field takes on several roles', () => {
    const fields = fieldsFrom([
      { slug: 'titulo', type: FIELD_TYPE.TEXT_SHORT },
      {
        slug: 'lista',
        type: FIELD_TYPE.DROPDOWN,
        dropdown: [{ id: 'a', label: 'A', color: null, sortField: 'titulo' }],
      },
    ])

    const slugs = resolveKanbanListFieldSlugs(fields)

    expect(slugs.filter((slug) => slug === 'titulo')).toHaveLength(1)
  })
})

// The kanban modal saves field by field when leaving the field, without a Save button:
// if this payload comes out wrong, the record gets silently corrupted.
describe('buildQuickFieldPayload', () => {
  const members = makeField({ slug: 'membros', type: FIELD_TYPE.USER })
  const startDate = makeField({
    slug: 'data-de-inicio',
    type: FIELD_TYPE.DATE,
  })
  const list = makeField({ slug: 'lista', type: FIELD_TYPE.DROPDOWN })

  it('USER extracts ids from string, { value } and { _id }', () => {
    expect(
      buildQuickFieldPayload(members, ['u1', { value: 'u2' }, { _id: 'u3' }]),
    ).toEqual(['u1', 'u2', 'u3'])
  })

  it('USER discards an option without a recognizable id', () => {
    expect(
      buildQuickFieldPayload(members, ['u1', { label: 'sem id' }]),
    ).toEqual(['u1'])
  })

  it('empty USER becomes an empty list, not null', () => {
    expect(buildQuickFieldPayload(members, [])).toEqual([])
  })

  // The quickForm stores a single dropdown as a raw string; wrapping it in an array here
  // is what prevents buildRowPayload's `Array.from` from turning it into ['a','b','c'].
  it('single DROPDOWN accepts the raw quickForm string', () => {
    expect(buildQuickFieldPayload(list, 'fazendo')).toEqual(['fazendo'])
  })

  it('multiple DROPDOWN extracts ids from string, { value } and { id }', () => {
    expect(
      buildQuickFieldPayload(list, ['a', { value: 'b' }, { id: 'c' }]),
    ).toEqual(['a', 'b', 'c'])
  })

  it('a filled DATE passes the ISO string along', () => {
    expect(buildQuickFieldPayload(startDate, '2026-08-17T00:00:00.000Z')).toBe(
      '2026-08-17T00:00:00.000Z',
    )
  })

  it('an empty DATE becomes null', () => {
    expect(buildQuickFieldPayload(startDate, '')).toBeNull()
  })
})

describe('mergeColumnOrder', () => {
  it('returns the same array when nothing changes (otherwise the effect loops)', () => {
    const empty: Array<string> = []
    expect(mergeColumnOrder(empty, [])).toBe(empty)

    const order = ['b', 'a']
    expect(mergeColumnOrder(order, [{ id: 'a' }, { id: 'b' }])).toBe(order)
  })

  it('keeps the dragged order, removes whoever left and appends whoever came in', () => {
    expect(
      mergeColumnOrder(
        ['c', 'a', 'b'],
        [{ id: 'a' }, { id: 'b' }, { id: 'd' }],
      ),
    ).toEqual(['a', 'b', 'd'])
  })

  it('without a previous order uses the catalog one', () => {
    expect(mergeColumnOrder([], [{ id: 'x' }, { id: 'y' }])).toEqual(['x', 'y'])
  })
})

describe('readLabel / readIds', () => {
  it('a populated object becomes the label, and never "[object Object]"', () => {
    expect(readLabel(makeUser({ _id: 'u1', name: 'Ana' }))).toBe('Ana')
    expect(
      readLabel([
        makeRow({ _id: 'a', label: 'Aberto' }),
        makeRow({ _id: 'x' }),
      ]),
    ).toBe('Aberto, x')
    expect(readLabel(makeRow({ _id: 'sem-rotulo' }))).toBe('sem-rotulo')
  })

  it('a list of populated items becomes the list of ids', () => {
    expect(readIds([makeRow({ _id: 'a' }), makeRow({ _id: 'b' })])).toEqual([
      'a',
      'b',
    ])
    expect(readIds(null)).toEqual([])
  })
})

describe('buildPayloadFromRow', () => {
  it('duplicates the group items without the original _id', () => {
    const row = makeRow({
      _id: 'r1',
      tarefas: [makeRow({ _id: 't1', titulo: 'Fazer' })],
    })
    const fields = fieldsFrom([
      { slug: 'tarefas', type: FIELD_TYPE.FIELD_GROUP },
    ])

    // The factory item comes with the row natives; what the case checks is the
    // copied content and the `_id` left out.
    const payload = buildPayloadFromRow(row, fields)
    // `expect.anything()` is typed `any`; the matcher only needs to sit there.
    const anything: unknown = expect.anything()
    expect(payload).toEqual({
      tarefas: [expect.objectContaining({ titulo: 'Fazer' })],
    })
    expect(payload.tarefas).toEqual([
      expect.not.objectContaining({ _id: anything }),
    ])
  })
})
