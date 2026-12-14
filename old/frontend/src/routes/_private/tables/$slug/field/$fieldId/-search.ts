import { text } from '#/lib/list-search'

export type FieldDetailSearch = {
  group?: string
}

export const validateFieldDetailSearch = (
  search: Partial<FieldDetailSearch>,
): FieldDetailSearch => ({
  group: text(search.group),
})
