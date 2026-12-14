import type {
  Either,
  Field,
  RelationshipDefinition,
  RelationshipLink,
  RelationshipRequired,
  TableIdDenial,
  RelationshipOwner,
  Row,
  Table,
} from '@lowcodejs/shared'
import {
  left,
  right,
  RELATIONSHIP_SIDE,
  TABLE_PERMISSION,
  RELATIONSHIP_REFUSAL,
  RELATIONSHIP_STORAGE,
} from '@lowcodejs/shared'
import { RelationshipStorage } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { RelationshipLinkSide } from '#models/relationship-link'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { ObjectIds } from '#repositories/shared/object-id'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
import PermissionService from '#services/permission/permission.service'
import RelationshipService from '#services/relationship/relationship.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

/**
 * Why the FK link was refused. The service returns the fact; the error literal
 * (status, message, code) belongs to the use-case, which is what OpenAPI reads.
 */
export const RELATIONSHIP_FK_FAILURE = {
  SELF_LINK: 'SELF_LINK',
  RECORD_NOT_FOUND: 'RECORD_NOT_FOUND',
  OTHER_MISSING: 'OTHER_MISSING',
  TARGET_LIMIT: 'TARGET_LIMIT',
  /** The FK goes on someone else's row and the actor cannot update it. */
  OWN_ROW_ONLY: 'OWN_ROW_ONLY',
  LINK_NOT_FOUND: 'LINK_NOT_FOUND',
  /** The FK owner table denied the actor (`denied` says why). */
  DENIED: 'DENIED',
} as const

export type RelationshipFkLinkFailure = Exclude<
  (typeof RELATIONSHIP_FK_FAILURE)[keyof typeof RELATIONSHIP_FK_FAILURE],
  'LINK_NOT_FOUND' | 'DENIED'
>

export type RelationshipFkUnlinkFailure =
  typeof RELATIONSHIP_FK_FAILURE.LINK_NOT_FOUND

/**
 * The FK owner table denied the actor. It is another kind of refusal: the reason is that of
 * `PermissionService.accessToTableId`, and the caller translates it through
 * `tableIdDenialException`.
 */
export type RelationshipFkDenied = {
  readonly code: typeof RELATIONSHIP_FK_FAILURE.DENIED
  readonly denied: TableIdDenial
}

/** An FK link refusal; the union is discriminated by `code`. */
export type RelationshipFkRefusal<TCode> = { readonly code: TCode }

/**
 * A **1:1 / 1:N** relationship, where there is no link table: the link lives
 * in a foreign key inside the row itself, and the client sees the same link format
 * that N:N uses — hence "synthetic link".
 *
 * It left `RelationshipBuilder`, which had 826 lines and two halves with nothing
 * in common: the **row pipeline** (hydrate, extract, persist, filter) and
 * this **FK API**, called by the `relationship/` routes. The two only
 * shared the file — no helper is used by both sides.
 */
@Service()
export default class RelationshipFkService {
  constructor(
    private readonly tables: TableRepository,
    private readonly relationship: RelationshipService,
    private readonly permission: PermissionService,
    private readonly relationshipLinks: RelationshipLinkRepository,
    private readonly rows: RowRepository,
    private readonly date: DateContract,
    private readonly rowAccessGuard: RowAccessGuardService,
  ) {}

  async listFkLinks(
    definition: RelationshipDefinition,
    side: RelationshipLinkSide,
    recordId: string,
    page: number,
    perPage: number,
  ): Promise<{ data: RelationshipLink[]; total: number }> {
    const { sourceField, targetField } =
      await this.loadEndpointMultiples(definition)
    const owner = this.relationship.ownerOf(
      definition,
      sourceField,
      targetField,
    )
    if (!owner) return { data: [], total: 0 }

    const table = await this.ownerTable(owner)
    if (!table) return { data: [], total: 0 }

    const role = this.relationship.storageRoleOf(side, sourceField, targetField)

    // OWNS_FK: the row itself keeps the single FK, 0/1 related.
    if (role === RELATIONSHIP_STORAGE.OWNS_FK) {
      const row = await this.rows.findFieldsById(table, recordId, [
        owner.fieldSlug,
      ])
      const fk = ObjectIds.idOfOrNull(row?.[owner.fieldSlug])
      if (fk === null) return { data: [], total: 0 }
      const link = this.buildSyntheticLink(
        definition,
        side,
        recordId,
        fk,
        recordId,
        0,
      )
      return { data: [link], total: 1 }
    }

    // REVERSE: the children keep the FK == recordId (paginated).
    const total = await this.rows.countByValue(
      table,
      owner.fieldSlug,
      recordId,
      { includeTrashed: true },
    )
    const skip = (page - 1) * perPage
    const children = await this.rows.idsByValue(
      table,
      owner.fieldSlug,
      recordId,
      { skip, limit: perPage },
    )

    const data = children.map((childId, index): RelationshipLink => {
      return this.buildSyntheticLink(
        definition,
        side,
        recordId,
        childId,
        childId,
        skip + index,
      )
    })
    return { data, total }
  }

  /**
   * `actorUserId` is not optional: in the REVERSE role the write falls on the row of the table
   * on the **other** side (`ownerRowId = otherId`), which is not the `:slug` table and
   * therefore never went through `TableAccessMiddleware`. The guard lives in the
   * implementation, where the owner side was already resolved -- outside it one would need to
   * repeat `ownerOf`/`storageRoleOf` in each caller.
   */
  async linkFk(
    definition: RelationshipDefinition,
    side: RelationshipLinkSide,
    recordId: string,
    otherId: string,
    actorUserId: string,
  ): Promise<
    Either<
      RelationshipFkRefusal<RelationshipFkLinkFailure> | RelationshipFkDenied,
      RelationshipLink
    >
  > {
    // The pivot path guards (`canLink`) apply here too. Without them the
    // FK accepted self-linking, pointed to a missing record and went
    // over the 1:1.
    if (recordId === otherId) {
      return left({ code: RELATIONSHIP_FK_FAILURE.SELF_LINK })
    }

    const { sourceField, targetField } =
      await this.loadEndpointMultiples(definition)
    const owner = this.relationship.ownerOf(
      definition,
      sourceField,
      targetField,
    )
    const role = this.relationship.storageRoleOf(side, sourceField, targetField)

    // OWNS_FK: the row itself points to otherId. REVERSE: the child (otherId)
    // starts pointing to recordId (steals, because single FK = 1 parent).
    let ownerRowId = recordId
    let fkValue = otherId
    if (role === RELATIONSHIP_STORAGE.REVERSE) {
      ownerRowId = otherId
      fkValue = recordId
    }

    if (owner) {
      // The route requires `CREATE_ROW` on the `:slug` table; the FK owner table
      // may be the **other** one, and in the REVERSE role it always is. Requiring from it the same
      // as the route required from its own is the missing symmetry: without this,
      // `CREATE_ROW` on one table became a write on someone else's row.
      const access = await this.permission.accessToTableId({
        tableId: owner.tableId,
        requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        userId: actorUserId,
        httpMethod: 'POST',
      })
      if (access.isLeft())
        return left({
          code: RELATIONSHIP_FK_FAILURE.DENIED,
          denied: access.value,
        })

      // The route record and the one on the other side must exist and be readable
      // by the actor: a hidden row answers like a missing one (§4.6). A missing
      // other side is the same 409 the Postgres FK returns.
      const recordTableId = RelationshipStorage.endpointOf(definition, side)
        .table._id
      const otherTableId = RelationshipStorage.endpointOf(
        definition,
        RelationshipStorage.opposite(side),
      ).table._id
      if (!(await this.readableRow(recordTableId, recordId, actorUserId))) {
        return left({ code: RELATIONSHIP_FK_FAILURE.RECORD_NOT_FOUND })
      }
      if (!(await this.readableRow(otherTableId, otherId, actorUserId))) {
        return left({ code: RELATIONSHIP_FK_FAILURE.OTHER_MISSING })
      }

      const table = await this.ownerTable(owner)
      if (!table) {
        return left({ code: RELATIONSHIP_FK_FAILURE.RECORD_NOT_FOUND })
      }

      // Writing the FK changes a row that already exists. On the actor's own
      // row CREATE_ROW stays enough (the form links what it just created);
      // on someone else's row it is an edit, and it needs UPDATE_ROW beyond
      // own-only, as the row edit does. Without this a CREATE_ROW-only user,
      // or a contributor, reassigned other users' records.
      const ownerRow = await this.rows.findFieldsById(table, ownerRowId, [
        'creator',
      ])
      if (ObjectIds.refId(ownerRow?.creator) !== actorUserId) {
        const update = await this.permission.accessToTableId({
          tableId: owner.tableId,
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
          userId: actorUserId,
          httpMethod: 'PATCH',
        })
        if (update.isLeft())
          return left({
            code: RELATIONSHIP_FK_FAILURE.DENIED,
            denied: update.value,
          })
        const ownOnly = await this.permission.ownOnlyFor(
          update.value,
          actorUserId,
          TABLE_PERMISSION.UPDATE_ROW,
        )
        if (ownOnly.isLeft() || ownOnly.value)
          return left({ code: RELATIONSHIP_FK_FAILURE.OWN_ROW_ONLY })
      }

      // 1:1: the side that does not keep the FK is also single, so the FK value
      // can only be in one owner row.
      let otherSideMultiple = sourceField.multiple
      if (owner.side === RELATIONSHIP_SIDE.SOURCE)
        otherSideMultiple = targetField.multiple
      if (!otherSideMultiple) {
        const taken = await this.rows.countByValue(
          table,
          owner.fieldSlug,
          fkValue,
          { excludeId: ownerRowId, includeTrashed: true },
        )
        if (taken > 0) {
          return left({ code: RELATIONSHIP_FK_FAILURE.TARGET_LIMIT })
        }
      }

      await this.rows.setFieldValue(table, ownerRowId, owner.fieldSlug, fkValue)
    }

    return right(
      this.buildSyntheticLink(
        definition,
        side,
        recordId,
        otherId,
        ownerRowId,
        0,
      ),
    )
  }

  /** `actorUserId`: see `linkFk`. The `$set: null` falls on the same owner-side row. */
  async unlinkFk(
    definition: RelationshipDefinition,
    linkId: string,
    actorUserId: string,
  ): Promise<
    Either<
      RelationshipFkRefusal<RelationshipFkUnlinkFailure> | RelationshipFkDenied,
      true
    >
  > {
    const { sourceField, targetField } =
      await this.loadEndpointMultiples(definition)
    const owner = this.relationship.ownerOf(
      definition,
      sourceField,
      targetField,
    )
    if (!owner) return right(true)

    // Same symmetry as `linkFk`, with the permission the unlink route requires.
    const access = await this.permission.accessToTableId({
      tableId: owner.tableId,
      requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
      userId: actorUserId,
      httpMethod: 'DELETE',
    })
    if (access.isLeft())
      return left({
        code: RELATIONSHIP_FK_FAILURE.DENIED,
        denied: access.value,
      })

    const table = await this.ownerTable(owner)
    if (!table) return right(true)

    // The synthetic link `_id` is the id of the FK owner row. A missing row,
    // one the actor cannot read (§4.6) or an already empty FK is a link that
    // does not exist: it answered 204.
    if (!(await this.readableRow(owner.tableId, linkId, actorUserId))) {
      return left({ code: RELATIONSHIP_FK_FAILURE.LINK_NOT_FOUND })
    }
    const ownerDoc = await this.rows.findFieldsById(table, linkId, [
      owner.fieldSlug,
    ])
    const current: unknown = ownerDoc?.[owner.fieldSlug]
    if (current === null || current === undefined) {
      return left({ code: RELATIONSHIP_FK_FAILURE.LINK_NOT_FOUND })
    }

    await this.rows.setFieldValue(table, linkId, owner.fieldSlug, null)
    return right(true)
  }

  /**
   * Refuses the unlink that would leave a required field without a value. Same name as the
   * `RelationshipService` method, on purpose: they are the two halves of the same
   * question, one for pivot and the other for FK, and the caller picks by the
   * definition `storageRole`.
   */
  async ensureUnlinkKeepsRequired(
    definition: RelationshipDefinition,
    linkId: string,
  ): Promise<Either<RelationshipRequired, true>> {
    const { sourceField, targetField } =
      await this.relationship.endpointFieldsOf(definition)
    const sourceRequired = Boolean(sourceField?.required)
    const targetRequired = Boolean(targetField?.required)
    if (!sourceRequired && !targetRequired) return right(true)

    const owner = this.relationship.ownerOf(
      definition,
      { multiple: Boolean(sourceField?.multiple) },
      { multiple: Boolean(targetField?.multiple) },
    )
    if (!owner) return right(true)

    // The FK owner (linkId) loses its only link and goes to 0; if required, it blocks.
    let ownerRequired = sourceRequired
    let reverseRequired = targetRequired
    if (owner.side === RELATIONSHIP_SIDE.TARGET) {
      ownerRequired = targetRequired
      reverseRequired = sourceRequired
    }
    if (ownerRequired) return left(RELATIONSHIP_REFUSAL.REQUIRED)
    if (!reverseRequired) return right(true)

    // Required reverse side: is there any other child left pointing to it?
    const table = await this.ownerTable(owner)
    if (!table) return right(true)
    const ownerDoc = await this.rows.findFieldsById(table, linkId, [
      owner.fieldSlug,
    ])
    const fkValue = ObjectIds.idOfOrNull(ownerDoc?.[owner.fieldSlug])
    if (!fkValue) return right(true)
    const siblings = await this.rows.countByValue(
      table,
      owner.fieldSlug,
      fkValue,
      { includeTrashed: true },
    )
    if (siblings <= 1) return left(RELATIONSHIP_REFUSAL.REQUIRED)
    return right(true)
  }

  /** Ids already taken on the other side, so the selector does not offer a duplicate. */
  async findOccupiedIds(
    definition: RelationshipDefinition,
    queriedSide: RelationshipLinkSide,
    excludeForRecordId?: string,
  ): Promise<string[]> {
    const { sourceField, targetField } =
      await this.loadEndpointMultiples(definition)
    const role = this.relationship.storageRoleOf(
      queriedSide,
      sourceField,
      targetField,
    )

    // PIVOT (N:N): uses the links repository.
    if (role === RELATIONSHIP_STORAGE.PIVOT) {
      const allLinked = await this.relationshipLinks.linkedIds(
        definition._id,
        queriedSide,
      )
      if (!excludeForRecordId || allLinked.length === 0) return allLinked

      // Removes from the result the IDs already linked to excludeForRecordId
      // (the current selection of the record being edited must stay visible).
      const oppSide = RelationshipStorage.opposite(queriedSide)

      const myLinks = await this.relationshipLinks.findBySide(
        definition._id,
        oppSide,
        [excludeForRecordId],
      )
      const myIds = new Set(
        myLinks.map((l) => RelationshipStorage.otherIdOf(l, oppSide)),
      )
      return allLinked.filter((id) => !myIds.has(id))
    }

    // Inline FK (OWNS_FK/REVERSE): the FK lives in the owner collection.
    const owner = this.relationship.ownerOf(
      definition,
      sourceField,
      targetField,
    )
    if (!owner) return []

    const table = await this.ownerTable(owner)
    if (!table) return []

    const filled = await this.rows.filledValues(
      table,
      owner.fieldSlug,
      excludeForRecordId,
    )

    // For OWNS_FK with queriedSide='source': the taken IDs are the rows themselves
    // of the owner collection (they already have an FK). For queriedSide='target': they are the
    // FK values (the already linked targets).
    let isSideOwner: boolean
    if (role === RELATIONSHIP_STORAGE.OWNS_FK) {
      isSideOwner = queriedSide === RELATIONSHIP_SIDE.SOURCE
    } else {
      isSideOwner = queriedSide === RELATIONSHIP_SIDE.TARGET
    }

    // OWNS_FK of the queriedSide: the taken IDs are the rows that ALREADY have an FK.
    if (isSideOwner) return filled.map((row) => row.id)

    // The queriedSide keeps the FK targets, so it collects the FK values.
    const ids: string[] = []
    for (const row of filled) {
      const fk = ObjectIds.idOfOrNull(row.value)
      if (fk) ids.push(fk)
    }
    return ids
  }

  // Builds the synthetic link: `_id` = id of the FK owner row (for the unlink);
  // recordId on the field side, otherId on the opposite (for the front to derive otherId).
  private buildSyntheticLink(
    definition: RelationshipDefinition,
    side: RelationshipLinkSide,
    recordId: string,
    otherId: string,
    ownerRowId: string,
    order: number,
  ): RelationshipLink {
    return {
      _id: ownerRowId,
      relationshipId: definition._id,
      ...RelationshipStorage.pair(side, recordId, otherId),
      order,
      metadata: null,
      createdAt: this.date.now(),
      updatedAt: null,
    }
  }

  // Multiples of both definition endpoints (lookup in the field repo), in
  // source/target order; feeds `ownerOf`/`storageRoleOf` in FK management.
  private async loadEndpointMultiples(
    definition: RelationshipDefinition,
  ): Promise<{
    sourceField: Pick<Field, 'multiple'>
    targetField: Pick<Field, 'multiple'>
  }> {
    const { sourceField, targetField } =
      await this.relationship.endpointFieldsOf(definition)
    return {
      sourceField: { multiple: Boolean(sourceField?.multiple) },
      targetField: { multiple: Boolean(targetField?.multiple) },
    }
  }

  // ── helpers ───────────────────────────────────────────────

  /**
   * The owner side table, resolved by the **current plan table**.
   *
   * The name came from `owner.tableSlug`, which is the `slug` stored in the definition — a
   * text that arrived through the body of `POST /tables/:slug/relationships` and went
   * straight to `db.collection(...)`. The name comes from the `Table` document, never
   * from the stored text. The query runs under the scope plugin, so a table of
   * another environment does not resolve.
   */
  private async ownerTable(owner: RelationshipOwner): Promise<Table | null> {
    return this.tables.activeDetail(owner.tableId)
  }

  /**
   * The row released for reading by the actor, or `null`: missing and hidden
   * (read guard, forum private channel) are the same answer, so the refusal
   * does not leak the row existence (`backend.md` §4.6). Trash included, as
   * the FK write reaches trashed rows too.
   */
  private async readableRow(
    tableId: string,
    rowId: string,
    actorUserId: string,
  ): Promise<Row | null> {
    const table = await this.tables.activeDetail(tableId)
    if (!table) return null
    const row = await this.rows.findOne(table, {
      filter: { _id: rowId },
      includeTrashed: true,
      populate: false,
    })
    const readable = await this.rowAccessGuard.readableParentRow({
      table,
      row,
      actorUserId,
    })
    if (readable.isLeft()) return null
    return readable.value
  }
}
