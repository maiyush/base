import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  GroupConfiguration,
  Table,
} from '@lowcodejs/shared'

import type { TableLookupError } from '#domain/table/table.errors'

/**
 * The fields of a group with `updated` in place of the one with the same `_id`. Editing and
 * trashing a group field rewrite the group's list through
 * `Table.groupFieldsRewrite`, and both swap the field the same way.
 */
export function replaceGroupField(fields: Field[], updated: Field): Field[] {
  return fields.map((field) => {
    if (field._id === updated._id) return updated
    return field
  })
}

/**
 * The active table the route read (`activeDetailBySlug`) and the configuration of the
 * `groupSlug` group inside it, or the refusal (`TABLE_NOT_FOUND`, `GROUP_NOT_FOUND`).
 * The group field routes edit this `GroupConfiguration`; the group row routes look for
 * the FIELD_GROUP **field** instead (`RowGroupUseCase.resolveGroup`).
 */
export function groupLookup(
  table: Table | null,
  groupSlug: string,
): Either<TableLookupError, { table: Table; group: GroupConfiguration }> {
  if (!table) return left({ code: 'TABLE_NOT_FOUND' })
  const group = table.groups?.find((candidate) => candidate.slug === groupSlug)
  if (!group) return left({ code: 'GROUP_NOT_FOUND' })
  return right({ table, group })
}
