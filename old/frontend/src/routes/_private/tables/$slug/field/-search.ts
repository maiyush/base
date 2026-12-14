import { FIELD_TYPES } from '#/lib/entity'
import type { FieldType } from '#/lib/entity'
import { choice, text } from '#/lib/list-search'

export type FieldCreateSearch = {
  'field-type'?: FieldType
  group?: string
}

export const validateFieldCreateSearch = (
  search: Partial<FieldCreateSearch>,
): FieldCreateSearch => ({
  'field-type': choice(search['field-type'], FIELD_TYPES),
  group: text(search.group),
})
