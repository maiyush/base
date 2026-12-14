import { ROW_STATUS, RowValues } from '@lowcodejs/shared'
import type {
  Field,
  Row as RowRecord,
  RowFieldValue,
  RowPayload,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type {
  RowDeleteError,
  RowRestoreError,
  RowTrashError,
} from './row.errors'

/**
 * A row of a data table. The schema is dynamic (each table declares its
 * fields), so the entity guards only what every row has: its place in the
 * trash and the items of its FIELD_GROUP fields. Reading, writing and the
 * per-field validation are the row engine's (`RowService`); the
 * stored row comes in by `restore` and the change goes out by `snapshot`.
 */
export class Row {
  private constructor(private readonly props: RowRecord) {}

  /** Rehydration from the row as the engine read it. */
  static restore(record: RowRecord): Row {
    return new Row({ ...record })
  }

  /**
   * The fields of `payload` that carry a value: live, not native, present
   * and not blank (an empty text or list counts as not filled).
   */
  static filledFields(
    fields: ReadonlyArray<Field>,
    payload: Readonly<RowPayload>,
  ): Field[] {
    return fields.filter(
      (field) =>
        !field.native &&
        !field.trashed &&
        field.slug in payload &&
        RowValues.isFilled(payload[field.slug]),
    )
  }

  sendToTrash(at: Date): Either<RowTrashError, Row> {
    if (this.props.trashedAt) return left({ code: 'ROW_ALREADY_TRASHED' })
    this.props.trashedAt = at
    return right(this)
  }

  restoreFromTrash(): Either<RowRestoreError, Row> {
    if (!this.props.trashedAt) return left({ code: 'ROW_NOT_TRASHED' })
    this.props.trashedAt = null
    return right(this)
  }

  /**
   * Deleting for good goes through the trash, like the bulk delete and the
   * empty-trash. The auto-save draft is the exception: discarding it never
   * passes through the trash.
   */
  ensureDeletable(): Either<RowDeleteError, Row> {
    if (this.props.trashedAt) return right(this)
    if (this.props.status === ROW_STATUS.DRAFT) return right(this)
    return left({ code: 'ROW_NOT_TRASHED' })
  }

  /** The items of the group `slug`; `live` leaves the trashed ones out. */
  groupItems(slug: string, options?: { live?: boolean }): RowRecord[] {
    const raw: RowFieldValue = this.props[slug]
    const items: RowRecord[] = []
    for (const item of RowValues.items(raw)) {
      if (!RowValues.isRowDocument(item)) continue
      if (options?.live && item.trashedAt != null) continue
      items.push(item)
    }
    return items
  }

  /**
   * The item `itemId` of the group. `_id` of a row is already text; the
   * `String()` covers the read without populate, where the driver answers
   * the raw ObjectId.
   */
  findGroupItem(slug: string, itemId: string): RowRecord | undefined {
    return this.groupItems(slug).find((item) => String(item._id) === itemId)
  }

  /** The last item of the group, the one an append just wrote. */
  lastGroupItem(slug: string): RowRecord | undefined {
    const raw: RowFieldValue = this.props[slug]
    const candidate = RowValues.items(raw).at(-1)
    if (candidate !== undefined && RowValues.isRowDocument(candidate))
      return candidate
    return undefined
  }

  get id(): string {
    return this.props._id
  }

  get trashedAt(): Date | null {
    return this.props.trashedAt
  }

  snapshot(): Readonly<RowRecord> {
    return { ...this.props }
  }
}
