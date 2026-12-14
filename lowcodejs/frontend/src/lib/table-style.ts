import type {
  ValueOf,
  WorkspaceFieldShowResponse,
  WorkspaceTableGroupResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { FIELD_TYPE, TABLE_STYLE } from './entity'
import type { FieldType } from './entity'

const BASIC_STYLES: Array<ValueOf<typeof TABLE_STYLE>> = [
  TABLE_STYLE.LIST,
  TABLE_STYLE.GALLERY,
  TABLE_STYLE.DOCUMENT,
]

function getGroupBySlug(
  table: WorkspaceTableShowResponse,
  slug: string,
): WorkspaceTableGroupResponse | undefined {
  return table.groups.find((group) => group.slug === slug)
}

function getGroupFieldSlugs(group?: WorkspaceTableGroupResponse): Set<string> {
  return new Set((group?.fields ?? []).map((field) => field.slug))
}

/** Is there an active field of the type (and, when given, of the slug)? */
function hasField(
  fields: Array<WorkspaceFieldShowResponse>,
  type: FieldType,
  slug?: string,
): boolean {
  return fields.some(
    (field) =>
      !field.trashed &&
      field.type === type &&
      (slug === undefined || field.slug === slug),
  )
}

/** The fields the native calendar template creates. */
const CALENDAR_TEMPLATE_FIELDS: Array<[FieldType, string]> = [
  [FIELD_TYPE.TEXT_SHORT, 'titulo'],
  [FIELD_TYPE.TEXT_LONG, 'descricao'],
  [FIELD_TYPE.DATE, 'data-inicio'],
  [FIELD_TYPE.DATE, 'data-termino'],
  [FIELD_TYPE.DROPDOWN, 'cor'],
]

export function isForumTemplate(
  table?: WorkspaceTableShowResponse | null,
): boolean {
  if (!table) return false
  const fields = table.fields
  const messagesGroup = getGroupBySlug(table, 'mensagens')
  const groupFieldSlugs = getGroupFieldSlugs(messagesGroup)
  const requiredGroupFields = ['mensagem-id', 'texto', 'autor', 'data']
  const hasRequiredFields = requiredGroupFields.every((slug) =>
    groupFieldSlugs.has(slug),
  )
  const hasMessagesField = fields.some(
    (field) =>
      field.type === FIELD_TYPE.FIELD_GROUP && field.slug === 'mensagens',
  )

  return Boolean(messagesGroup && hasRequiredFields && hasMessagesField)
}

export function isKanbanTemplate(
  table?: WorkspaceTableShowResponse | null,
): boolean {
  if (!table) return false
  const fields = table.fields
  const tasksGroup = getGroupBySlug(table, 'tarefas')
  const commentsGroup = getGroupBySlug(table, 'comentarios')
  const taskGroupSlugs = getGroupFieldSlugs(tasksGroup)
  const hasTaskFields = ['titulo', 'realizado'].every((slug) =>
    taskGroupSlugs.has(slug),
  )
  const hasListField = fields.some(
    (field) => field.type === FIELD_TYPE.DROPDOWN && field.slug === 'lista',
  )
  const hasTaskGroupField = fields.some(
    (field) =>
      field.type === FIELD_TYPE.FIELD_GROUP && field.slug === 'tarefas',
  )

  return Boolean(
    hasListField &&
    tasksGroup &&
    commentsGroup &&
    hasTaskFields &&
    hasTaskGroupField,
  )
}

export function isCalendarTemplate(
  table?: WorkspaceTableShowResponse | null,
): boolean {
  if (!table) return false
  const fields = table.fields
  return CALENDAR_TEMPLATE_FIELDS.every(([type, slug]) =>
    hasField(fields, type, slug),
  )
}

export function getAllowedTableStyles(
  table?: WorkspaceTableShowResponse | null,
): Array<ValueOf<typeof TABLE_STYLE>> {
  if (!table) return BASIC_STYLES
  const fields = table.fields

  const existFieldTextLong = hasField(fields, FIELD_TYPE.TEXT_LONG)
  const canShowDocument =
    hasField(fields, FIELD_TYPE.CATEGORY) && existFieldTextLong
  // Card and mosaic ask for the same trio: file, short text and long text.
  const canShowCardOrMosaic =
    hasField(fields, FIELD_TYPE.FILE) &&
    existFieldTextLong &&
    hasField(fields, FIELD_TYPE.TEXT_SHORT)

  const styles: Array<ValueOf<typeof TABLE_STYLE>> = [
    TABLE_STYLE.LIST,
    TABLE_STYLE.GALLERY,
  ]

  if (canShowDocument) styles.push(TABLE_STYLE.DOCUMENT)
  // Documents: each item's file and the folders (the category tree).
  if (
    hasField(fields, FIELD_TYPE.FILE) &&
    hasField(fields, FIELD_TYPE.CATEGORY)
  )
    styles.push(TABLE_STYLE.FILES)
  if (canShowCardOrMosaic) {
    styles.push(TABLE_STYLE.CARD)
    styles.push(TABLE_STYLE.MOSAIC)
  }

  if (isKanbanTemplate(table)) {
    styles.push(TABLE_STYLE.KANBAN)
    styles.push(TABLE_STYLE.GANTT)
  }
  if (isForumTemplate(table)) styles.push(TABLE_STYLE.FORUM)
  if (isCalendarTemplate(table)) styles.push(TABLE_STYLE.CALENDAR)

  return styles
}
