import type {
  Either,
  Table,
  TableIdDenial,
  RelationshipDefinition,
  Row,
} from '@lowcodejs/shared'
import {
  left,
  right,
  RELATIONSHIP_ON_DELETE,
  RELATIONSHIP_SIDE,
  TABLE_PERMISSION,
  RELATIONSHIP_CARDINALITY,
  RELATIONSHIP_STORAGE,
  RelationshipStorage,
  RowValues,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { RelationshipLinkSide } from '#models/relationship-link'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { Found } from '#repositories/shared/or-fail'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
import PermissionService from '#services/permission/permission.service'
import RelationshipService from '#services/relationship/relationship.service'
import RowService from '#services/row/row.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'

type CardinalityMeta = {
  cardinality: ReturnType<RelationshipService['cardinalityOf']>
  sourceMultiple: boolean
  targetMultiple: boolean
}

/**
 * Why the removal was blocked: a RESTRICT link, or the cascade child table
 * denied REMOVE_ROW to the actor. A fact, not an HTTP response: the use-case
 * translates it (`#features/workspace/_shared.relationship-delete`).
 */
export const RELATIONSHIP_DELETE_REFUSAL = {
  RESTRICT: 'RESTRICT',
} as const

export type RelationshipDeleteRefusal =
  | typeof RELATIONSHIP_DELETE_REFUSAL.RESTRICT
  | { readonly denied: TableIdDenial }

@Service()
export default class RelationshipDeletionService {
  constructor(
    private readonly tables: TableRepository,
    private readonly relationship: RelationshipService,
    private readonly rowService: RowService,
    private readonly rows: RowRepository,
    private readonly fields: FieldRepository,
    private readonly relationshipLinks: RelationshipLinkRepository,
    private readonly definitions: RelationshipDefinitionRepository,
    private readonly tableLifecycle: TableLifecycleService,
    private readonly permission: PermissionService,
    private readonly date: DateContract,
  ) {}

  async applyOnDelete(
    table: Table,
    recordId: string,
    actorUserId?: string,
  ): Promise<Either<RelationshipDeleteRefusal, true>> {
    return this.cascade(table, recordId, new Set<string>(), actorUserId)
  }

  async applyOnDeleteMany(
    table: Table,
    recordIds: string[],
    actorUserId?: string,
  ): Promise<Either<RelationshipDeleteRefusal, true>> {
    if (recordIds.length === 0) return right(true)

    const definitions = await this.definitions.listTouchingTable(table._id)
    if (definitions.length === 0) return right(true)

    // Pass 1 over the whole batch before any removal: a RESTRICT on the
    // last id cannot find the previous ones already cascaded.
    for (const recordId of recordIds) {
      const blocked = await this.restricted(definitions, table, recordId)
      if (blocked) return left(blocked)
    }

    // A shared `visited`: two rows of the batch that cascade to the same
    // child do not process it twice.
    const visited = new Set<string>()

    for (const recordId of recordIds) {
      const applied = await this.cascade(table, recordId, visited, actorUserId)
      if (applied.isLeft()) return applied
    }

    return right(true)
  }

  async hasDefinitions(tableId: string): Promise<boolean> {
    return this.definitions.hasTouchingTable(tableId)
  }

  async cleanupTable(tableId: string): Promise<void> {
    const definitions = await this.definitions.listTouchingTable(tableId)

    for (const definition of definitions) {
      // Self-relationship (§4.5): source and target are the same table, so
      // both fields (original + mirror) already leave in the deleteMany of the table
      // deletion. There is no mirror in another table to clean, only the
      // links/definition.
      if (
        definition.source.table._id === tableId &&
        definition.target.table._id === tableId
      ) {
        await this.trashDefinition(definition)
        continue
      }

      let mirrorFieldId: string | null = null
      let mirrorTableId: string | null = null

      if (
        definition.source.table._id === tableId &&
        definition.target.table._id !== tableId
      ) {
        mirrorFieldId = definition.target.field._id
        mirrorTableId = definition.target.table._id
      }
      if (
        definition.target.table._id === tableId &&
        definition.source.table._id !== tableId
      ) {
        mirrorFieldId = definition.source.field._id
        mirrorTableId = definition.source.table._id
      }

      if (mirrorFieldId !== null && mirrorTableId !== null) {
        const mirrorField = await this.fields.findActiveById(mirrorFieldId)
        const mirrorTable = await this.tables.activeDetail(mirrorTableId)

        if (mirrorField !== null && mirrorTable !== null) {
          // The FK points to a record of a table that ceases to exist: on Mongo
          // the raw id remained in the read row, and Postgres already lost it with the
          // column.
          await this.rows.clearField(mirrorTable, mirrorField.slug)
          await this.fields.markTrashed(mirrorField._id, this.date.now())

          // The mirror leaves `fields`, the `_schema` and the four orders.
          await Found.orFail(
            this.tables.detachField(mirrorTable._id, {
              id: mirrorField._id,
              slug: mirrorField.slug,
            }),
          )
        }
      }

      await this.trashDefinition(definition)
    }
  }

  // ── interno ───────────────────────────────────────────────

  /** Links and pivot out, and the definition to the trash. */
  private async trashDefinition(
    definition: RelationshipDefinition,
  ): Promise<void> {
    await this.relationshipLinks.deleteByRelationship(definition._id)
    await this.tableLifecycle.dropPivot(definition)
    await this.definitions.trash(definition._id, this.date.now())
  }

  private async cascade(
    table: Table,
    recordId: string,
    visited: Set<string>,
    actorUserId?: string,
  ): Promise<Either<RelationshipDeleteRefusal, true>> {
    const key = `${table._id}:${recordId}`
    if (visited.has(key)) return right(true)
    visited.add(key)

    const definitions = await this.definitions.listTouchingTable(table._id)

    // Pass 1: RESTRICT blocks before any removal.
    const blocked = await this.restricted(definitions, table, recordId)
    if (blocked) return left(blocked)

    // Pass 2: aplica SET_NULL / CASCADE.
    for (const definition of definitions) {
      if (definition.onDelete === RELATIONSHIP_ON_DELETE.SET_NULL) {
        await this.applySetNull(definition, table, recordId)
        continue
      }
      if (definition.onDelete === RELATIONSHIP_ON_DELETE.CASCADE) {
        const applied = await this.applyCascade(
          definition,
          table,
          recordId,
          visited,
          actorUserId,
        )
        if (applied.isLeft()) return applied
      }
    }

    return right(true)
  }

  /** The RESTRICT refusal, or `null` when nothing prevents the removal. */
  private async restricted(
    definitions: RelationshipDefinition[],
    table: Table,
    recordId: string,
  ): Promise<RelationshipDeleteRefusal | null> {
    for (const definition of definitions) {
      if (definition.onDelete !== RELATIONSHIP_ON_DELETE.RESTRICT) continue
      if (!(await this.hasRelations(definition, table, recordId))) continue

      return RELATIONSHIP_DELETE_REFUSAL.RESTRICT
    }

    return null
  }

  // Is there a link that prevents the removal? N:N looks at the links; 1:1/1:N looks at the FK:
  // the REVERSE side (parent) has children pointing; the OWNS_FK side (child) has the FK set.
  private async hasRelations(
    definition: RelationshipDefinition,
    table: Table,
    recordId: string,
  ): Promise<boolean> {
    const meta = await this.loadCardinality(definition)

    if (meta.cardinality === RELATIONSHIP_CARDINALITY.MANY_TO_MANY) {
      const count = await this.relationshipLinks.countByRecord(
        definition._id,
        recordId,
      )
      return count > 0
    }

    for (const side of this.sidesOf(definition, table._id)) {
      const role = this.relationship.storageRoleOf(
        side,
        { multiple: meta.sourceMultiple },
        { multiple: meta.targetMultiple },
      )

      if (role === RELATIONSHIP_STORAGE.REVERSE) {
        const other = RelationshipStorage.endpointOf(
          definition,
          RelationshipStorage.opposite(side),
        )
        const childTable = await this.tables.activeDetail(other.table._id)
        if (!childTable) continue
        // A child in the trash also counts: it is restorable, and would come back pointing
        // to a parent that no longer exists. `count` reads only one of the two
        // sets at a time.
        const filter = { [other.field.slug]: recordId }
        const active = await this.rowService.count(childTable, filter)
        if (active > 0) return true
        const trashed = await this.rowService.count(childTable, {
          ...filter,
          trashed: 'true',
        })
        if (trashed > 0) return true
      }

      if (role === RELATIONSHIP_STORAGE.OWNS_FK) {
        const self = RelationshipStorage.endpointOf(definition, side)
        const row = await this.rowService.findOne({
          table,
          query: { _id: recordId },
          populate: false,
          // The target row may already be in the trash when the deletion is permanent.
          includeTrashed: true,
        })
        if (this.fkIsSet(row, self.field.slug)) return true
      }
    }

    return false
  }

  // SET_NULL: N:N deletes the links; 1:1/1:N orphans (null) the children FK on the
  // REVERSE side (removed parent). The OWNS_FK side vanishes with the row itself; nothing to do.
  private async applySetNull(
    definition: RelationshipDefinition,
    table: Table,
    recordId: string,
  ): Promise<void> {
    const meta = await this.loadCardinality(definition)

    if (meta.cardinality === RELATIONSHIP_CARDINALITY.MANY_TO_MANY) {
      await this.relationshipLinks.deleteByRecord(definition._id, recordId)
      return
    }

    for (const other of this.reverseChildren(definition, table, meta)) {
      const childTable = await this.tables.activeDetail(other.table._id)
      if (!childTable) continue
      await this.rows.clearFieldValue(childTable, other.field.slug, recordId)
    }
  }

  private async applyCascade(
    definition: RelationshipDefinition,
    table: Table,
    recordId: string,
    visited: Set<string>,
    actorUserId?: string,
  ): Promise<Either<RelationshipDeleteRefusal, true>> {
    const meta = await this.loadCardinality(definition)

    // N:N: no parent/child, only removes the record links.
    if (meta.cardinality === RELATIONSHIP_CARDINALITY.MANY_TO_MANY) {
      await this.relationshipLinks.deleteByRecord(definition._id, recordId)
      return right(true)
    }

    // Only the REVERSE side (parent) cascades: deletes the children (FK == myId) in the owner
    // collection. The OWNS_FK side (child) vanishes with the row itself, without going up.
    for (const other of this.reverseChildren(definition, table, meta)) {
      const childTable = await this.tables.activeDetail(other.table._id)
      if (!childTable) continue

      const children = await this.rowService.findMany({
        table: childTable,
        rawFilters: { [other.field.slug]: recordId },
        skip: 0,
        limit: 0,
      })

      // Deleting the child is removing a row from its table: the actor needs
      // REMOVE_ROW there, not only on the route table.
      // ponytail: checks per child table, without the contributor OWN cut.
      if (children.length > 0 && actorUserId && childTable._id !== table._id) {
        const access = await this.permission.accessToTableId({
          tableId: childTable._id,
          requiredPermission: TABLE_PERMISSION.REMOVE_ROW,
          userId: actorUserId,
          httpMethod: 'DELETE',
        })
        if (access.isLeft()) return left({ denied: access.value })
      }

      for (const child of children) {
        const childKey = `${childTable._id}:${child._id}`
        if (visited.has(childKey)) continue

        const cascaded = await this.cascade(
          childTable,
          child._id,
          visited,
          actorUserId,
        )
        if (cascaded.isLeft()) return cascaded
        await this.rowService.deleteOne(childTable, child._id)
      }
    }

    return right(true)
  }

  // ── helpers ───────────────────────────────────────────────

  private async loadCardinality(
    definition: RelationshipDefinition,
  ): Promise<CardinalityMeta> {
    const { sourceField, targetField } =
      await this.relationship.endpointFieldsOf(definition)
    const sourceMultiple = Boolean(sourceField?.multiple)
    const targetMultiple = Boolean(targetField?.multiple)
    return {
      cardinality: this.relationship.cardinalityOf(
        { multiple: sourceMultiple },
        { multiple: targetMultiple },
      ),
      sourceMultiple,
      targetMultiple,
    }
  }

  // Sides the record occupies (both in a self-relationship, §4.5).
  private sidesOf(
    definition: RelationshipDefinition,
    tableId: string,
  ): RelationshipLinkSide[] {
    const sides: RelationshipLinkSide[] = []
    if (definition.source.table._id === tableId)
      sides.push(RELATIONSHIP_SIDE.SOURCE)
    if (definition.target.table._id === tableId)
      sides.push(RELATIONSHIP_SIDE.TARGET)
    return sides
  }

  /**
   * The child ends of the REVERSE sides the table occupies: where the FK points
   * to the removed record. Only SET_NULL and CASCADE filter this way; RESTRICT
   * (`hasRelations`) also looks at the OWNS_FK side.
   */
  private reverseChildren(
    definition: RelationshipDefinition,
    table: Table,
    meta: CardinalityMeta,
  ): Array<RelationshipDefinition['source']> {
    const children: Array<RelationshipDefinition['source']> = []
    for (const side of this.sidesOf(definition, table._id)) {
      const role = this.relationship.storageRoleOf(
        side,
        { multiple: meta.sourceMultiple },
        { multiple: meta.targetMultiple },
      )
      if (role !== RELATIONSHIP_STORAGE.REVERSE) continue
      children.push(
        RelationshipStorage.endpointOf(
          definition,
          RelationshipStorage.opposite(side),
        ),
      )
    }
    return children
  }

  private fkIsSet(row: Row | null, slug: string): boolean {
    if (!row) return false
    const value = Reflect.get(row, slug)
    if (value === null || value === undefined) return false
    const list = RowValues.listOrNull(value)
    if (list) return list.length > 0
    return true
  }
}
