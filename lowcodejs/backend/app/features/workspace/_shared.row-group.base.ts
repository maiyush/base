import { left, right, FIELD_TYPE } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  GroupConfiguration,
  Table,
} from '@lowcodejs/shared'

import type { TableLookupError } from '#domain/table/table.errors'
import type { TableRepository } from '#repositories/table/table.repository'
import type FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import type { FieldVisibilityContext } from '#services/field-visibility/field-visibility.service'

export type ResolvedTableGroup = {
  readonly table: Table
  /** The table `FIELD_GROUP` field that points to the requested group. */
  readonly groupField: Field
  /**
   * The group configuration in `table.groups`, or `undefined` when the field
   * points to a group that is not there. Whoever writes an item requires the group; the
   * read goes on with empty `groupFields`.
   */
  readonly group: GroupConfiguration | undefined
  /** The group fields (`group.fields`), empty without configuration. */
  readonly groupFields: Field[]
}

/**
 * Requester signals for the group field visibility cut.
 *
 * Not optional on purpose: the group used to be resolved only by
 * `field.group.slug`, so `GET /rows/:rowId/groups/:groupSlug` read item by
 * item a FIELD_GROUP that `row/rows` removes whole from the JSON. Without a required
 * parameter, a new use-case inherits the hole silently.
 */
export type TableGroupActor = {
  /** `list` in list reads, `detail` in the item, `form` in writes. */
  readonly context: FieldVisibilityContext
  readonly actorUserId?: string
  readonly isOwner?: boolean
  readonly isAdministrator?: boolean
}

/**
 * Base of the eight group row actions: each opens resolving table + group field
 * from the route slugs, with the same two refusals (`TABLE_NOT_FOUND`,
 * `GROUP_NOT_FOUND`) and the same visibility cut of the group field.
 *
 * The subclasses declare `tables` and `fieldVisibility` in the constructor and call
 * `super()`: `fastify-decorators` resolves through `design:paramtypes`, which is only
 * emitted on the decorated class.
 */
export abstract class RowGroupUseCase {
  protected abstract readonly tables: TableRepository
  protected abstract readonly fieldVisibility: FieldVisibilityService

  protected async resolveGroup(
    tableSlug: string,
    groupSlug: string,
    actor: TableGroupActor,
  ): Promise<Either<TableLookupError, ResolvedTableGroup>> {
    const table = await this.tables.activeDetailBySlug(tableSlug)

    if (!table) return left({ code: 'TABLE_NOT_FOUND' })

    const groupField = table.fields?.find(
      (field) =>
        field.type === FIELD_TYPE.FIELD_GROUP &&
        field.group?.slug === groupSlug,
    )

    if (!groupField) return left({ code: 'GROUP_NOT_FOUND' })

    // Same predicate `row/rows` applies to the group field before building
    // the row JSON. Without it the group item route was the side door: the
    // FIELD_GROUP the listing erases came out item by item through here. 404 (not
    // 403) so as not to tell that the group exists.
    const hidden = await this.fieldVisibility.hiddenSlugs({
      fields: [groupField],
      context: actor.context,
      userId: actor.actorUserId,
      isOwner: actor.isOwner,
      isAdministrator: actor.isAdministrator,
    })

    if (hidden.has(groupField.slug)) return left({ code: 'GROUP_NOT_FOUND' })

    const group = table.groups?.find((g) => g.slug === groupSlug)
    return right({
      table,
      groupField,
      group,
      groupFields: group?.fields ?? [],
    })
  }
}
