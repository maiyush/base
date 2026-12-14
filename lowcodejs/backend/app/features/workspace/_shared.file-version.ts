import { FIELD_TYPE, RowValues } from '@lowcodejs/shared'
import type { Field, Table } from '@lowcodejs/shared'

/**
 * What the three file version routes (list, send, restore) share, without
 * I/O: the FILE field of the route and the ids of its value.
 */
export class FileVersionField {
  /** The FILE field `fieldId` of the table, or `null` when it is not one. */
  static of(table: Table, fieldId: string): Field | null {
    const field = (table.fields ?? []).find(
      (candidate) => candidate._id === fieldId && !candidate.trashed,
    )
    if (!field || field.type !== FIELD_TYPE.FILE) return null
    return field
  }

  /** The ids of a FILE value, read populated (documents) or raw (ids). */
  static storageIds(value: unknown): string[] {
    const ids: string[] = []
    for (const item of RowValues.listOrEmpty(value)) {
      const id = RowValues.refIdOf(item)
      if (id) ids.push(id)
    }
    return ids
  }
}
