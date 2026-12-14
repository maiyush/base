import { describe, expect, it } from 'vitest'

import type {
  WorkspaceFieldShowResponse,
  WorkspaceTableGroupResponse,
} from '@lowcodejs/shared'

import { FIELD_TYPE, TABLE_STYLE } from './entity'
import type { FieldType } from './entity'
import {
  getAllowedTableStyles,
  isCalendarTemplate,
  isForumTemplate,
  isKanbanTemplate,
} from './table-style'
import { makeField, makeGroupConfiguration, makeTable } from './test-factories'

function field(type: FieldType, slug: string): WorkspaceFieldShowResponse {
  return makeField({ _id: slug, slug, type })
}

function group(
  slug: string,
  slugs: Array<string>,
): WorkspaceTableGroupResponse {
  return makeGroupConfiguration({
    slug,
    fields: slugs.map((item) => field(FIELD_TYPE.TEXT_SHORT, item)),
  })
}

const kanban = makeTable({
  fields: [
    field(FIELD_TYPE.DROPDOWN, 'lista'),
    field(FIELD_TYPE.FIELD_GROUP, 'tarefas'),
  ],
  groups: [group('tarefas', ['titulo', 'realizado']), group('comentarios', [])],
})

const forum = makeTable({
  fields: [field(FIELD_TYPE.FIELD_GROUP, 'mensagens')],
  groups: [group('mensagens', ['mensagem-id', 'texto', 'autor', 'data'])],
})

const calendar = makeTable({
  fields: [
    field(FIELD_TYPE.TEXT_SHORT, 'titulo'),
    field(FIELD_TYPE.TEXT_LONG, 'descricao'),
    field(FIELD_TYPE.DATE, 'data-inicio'),
    field(FIELD_TYPE.DATE, 'data-termino'),
    field(FIELD_TYPE.DROPDOWN, 'cor'),
  ],
})

describe('template detection', () => {
  it('recognises each native template by its fields and groups', () => {
    expect(isKanbanTemplate(kanban)).toBe(true)
    expect(isForumTemplate(forum)).toBe(true)
    expect(isCalendarTemplate(calendar)).toBe(true)
    expect(isKanbanTemplate(forum)).toBe(false)
    expect(isForumTemplate(null)).toBe(false)
  })

  it('a trashed calendar field breaks the calendar template', () => {
    const fields = calendar.fields.map((item) => {
      if (item.slug === 'cor') return { ...item, trashed: true }
      return item
    })
    expect(isCalendarTemplate({ ...calendar, fields })).toBe(false)
  })
})

describe('getAllowedTableStyles', () => {
  it('without a table offers the three basic styles', () => {
    expect(getAllowedTableStyles(null)).toEqual([
      TABLE_STYLE.LIST,
      TABLE_STYLE.GALLERY,
      TABLE_STYLE.DOCUMENT,
    ])
  })

  it('document needs category and long text; documents need file and category; card and mosaic need file, short and long text', () => {
    const table = makeTable({
      fields: [
        field(FIELD_TYPE.CATEGORY, 'cat'),
        field(FIELD_TYPE.TEXT_LONG, 'corpo'),
        field(FIELD_TYPE.TEXT_SHORT, 'nome'),
        field(FIELD_TYPE.FILE, 'foto'),
      ],
    })
    expect(getAllowedTableStyles(table)).toEqual([
      TABLE_STYLE.LIST,
      TABLE_STYLE.GALLERY,
      TABLE_STYLE.DOCUMENT,
      TABLE_STYLE.FILES,
      TABLE_STYLE.CARD,
      TABLE_STYLE.MOSAIC,
    ])
  })

  it('the templates add kanban + gantt, forum and calendar', () => {
    expect(getAllowedTableStyles(kanban)).toContain(TABLE_STYLE.GANTT)
    expect(getAllowedTableStyles(forum)).toContain(TABLE_STYLE.FORUM)
    expect(getAllowedTableStyles(calendar)).toContain(TABLE_STYLE.CALENDAR)
    expect(getAllowedTableStyles(makeTable({ fields: [] }))).toEqual([
      TABLE_STYLE.LIST,
      TABLE_STYLE.GALLERY,
    ])
  })
})
