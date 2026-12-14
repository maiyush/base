import {
  left,
  right,
  FIELD_TYPE,
  type RelationshipSide,
  RELATIONSHIP_CARDINALITY,
  RELATIONSHIP_REFUSAL,
  RELATIONSHIP_STORAGE,
} from '@lowcodejs/shared'
import { RelationshipCardinality, RelationshipStorage } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  RelationshipDefinition,
  RelationshipLinkNotFound,
  RelationshipRequired,
  ValueOf,
} from '@lowcodejs/shared'
import type { RelationshipOwner } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { TableRepository } from '#repositories/table/table.repository'

/** One side of the relationship, as the body describes it. */
export type RelationshipEndpoint = {
  readonly table: { _id: string; slug: string }
  readonly field: { _id: string; slug: string }
}

/** The two fields of a definition, `null` the one that does not exist or is in the trash. */
export type RelationshipEndpointFields = {
  readonly sourceField: Field | null
  readonly targetField: Field | null
}

/**
 * What relationships decide outside a single definition: the two
 * fields of each one, the end rewritten by the database, the cardinality and the storage
 * role of each side, and the N:N links (`RelationshipLinkRepository`)
 * with the rules that depend on the other links of the definition. The definition
 * itself lives in `RelationshipDefinitionRepository`; what ties it to the route
 * table, in the `RelationshipDefinition` entity.
 *
 * Concrete and without a contract: it has no I/O of its own, only the repositories and the
 * services it injects (`domain.md` §5, `solid.md` §2).
 *
 * `relationship-deletion`, `-builder` and `-materialization` stay outside this
 * facade: the deletion injects `RowService` (cascade) and `row.service.ts`
 * injects the builder; aggregating would close Row -> Relationship -> Deletion -> Row, and
 * a constructor cycle becomes recursion or a silent `undefined` injection.
 */
@Service()
export default class RelationshipService {
  constructor(
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
    private readonly relationshipLinks: RelationshipLinkRepository,
  ) {}

  /**
   * The two fields of the definition, read by `FieldService` (active field
   * only). Basis of `isPivot`, of the deletion cardinality and of the fk
   * multiples; whoever only needs `multiple`/`required` reads them from the field.
   */
  async endpointFieldsOf(
    definition: RelationshipDefinition,
  ): Promise<RelationshipEndpointFields> {
    const sourceField = await this.fields.findActiveById(
      definition.source.field._id,
    )
    const targetField = await this.fields.findActiveById(
      definition.target.field._id,
    )
    return { sourceField, targetField }
  }

  /**
   * The relationship side rewritten with what the **current plan table**
   * says, or `null` when it (or the field) does not exist there.
   *
   * The body brings free `table.slug` and `field.slug`, and the validator only checks the
   * shape -- it never crosses the `slug` with the `_id` next to it. It is not harmless
   * metadata: the definition `slug` becomes a **collection name** in
   * `relationship-fk` and in `relationship-builder`, and a comparison string in
   * `belongsToTable`. `create` and `update` write both ends, and both
   * go through here.
   */
  async resolveEndpoint<T extends RelationshipEndpoint>(
    endpoint: T,
  ): Promise<T | null> {
    // Runs under the scope plugin: a table of another environment does not exist from here.
    // `fields` arrives populated by the store `hydrate()`; the document types the
    // ref as an id, and it is the JSON that carries the whole `Field`.
    const table = await this.tables.activeDetail(endpoint.table._id)
    if (!table) return null

    const field = table.fields.find(
      (item) =>
        String(item._id) === endpoint.field._id &&
        !item.trashed &&
        item.type === FIELD_TYPE.RELATIONSHIP,
    )
    if (!field) return null

    // The `_id` rules; the body `slug` is discarded and rewritten with the database one.
    return {
      ...endpoint,
      table: { _id: String(table._id), slug: table.slug },
      field: { _id: String(field._id), slug: field.slug },
    }
  }

  // Cardinality derived from the two `field.multiple` (not persisted, §5.2).
  cardinalityOf(
    sourceField: Pick<Field, 'multiple'>,
    targetField: Pick<Field, 'multiple'>,
  ): ValueOf<typeof RELATIONSHIP_CARDINALITY> {
    return RelationshipCardinality.of(sourceField, targetField)
  }

  // True only in N:N (PIVOT). The `/links` endpoints (link/unlink/list/reorder) are
  // N:N-only; 1:1/1:N manage the FK through row create/update, not through links.
  async isPivot(definition: RelationshipDefinition): Promise<boolean> {
    const { sourceField, targetField } = await this.endpointFieldsOf(definition)
    const cardinality = RelationshipCardinality.of(
      { multiple: Boolean(sourceField?.multiple) },
      { multiple: Boolean(targetField?.multiple) },
    )
    return cardinality === RELATIONSHIP_CARDINALITY.MANY_TO_MANY
  }

  // Storage role of the `side` side (OWNS_FK / REVERSE / PIVOT).
  storageRoleOf(
    side: RelationshipSide,
    sourceField: Pick<Field, 'multiple'>,
    targetField: Pick<Field, 'multiple'>,
  ): ValueOf<typeof RELATIONSHIP_STORAGE> {
    return RelationshipStorage.storageRoleOf(side, sourceField, targetField)
  }

  // Role derived from a RELATIONSHIP field (through `field.relationship`); null on
  // legacy data without side/mirror.
  roleOfField(
    field: Pick<Field, 'multiple' | 'relationship'>,
  ): ValueOf<typeof RELATIONSHIP_STORAGE> | null {
    return RelationshipStorage.roleOfField(field)
  }

  // The FK owner endpoint; null in N:N (pivot, no single owner).
  ownerOf(
    definition: RelationshipDefinition,
    sourceField: Pick<Field, 'multiple'>,
    targetField: Pick<Field, 'multiple'>,
  ): RelationshipOwner | null {
    return RelationshipStorage.ownerOf(definition, sourceField, targetField)
  }

  /**
   * Removes a link, **inside** the relationship it belongs to.
   *
   * The `relationshipId` is not a convenience: the `linkId` arrives through the URL, and without the
   * pair in the filter any link of the environment could be deleted by whoever had
   * access to any relationship.
   */
  async unlink(
    relationshipId: string,
    linkId: string,
  ): Promise<Either<RelationshipLinkNotFound, true>> {
    // The pair, not only the `_id`. The `linkId` comes from the URL and was not checked against
    // the route relationship: with access to **one** relationship one could
    // delete the link of any other in the environment, just by swapping the id in the URL.
    // A link of another relationship now does not exist from here, and the answer is
    // the same as a missing link.
    const link = await this.relationshipLinks.findById(relationshipId, linkId)
    if (!link) {
      return left(RELATIONSHIP_REFUSAL.LINK_NOT_FOUND)
    }

    await this.relationshipLinks.deleteById(relationshipId, linkId)
    return right(true)
  }

  // Blocks the unlink (N:N/PIVOT) when it would leave a `required` side without any
  // link (RELATIONSHIP_REQUIRED, §5.6). Non-required sides go straight through.
  async ensureUnlinkKeepsRequired(
    definition: RelationshipDefinition,
    linkId: string,
  ): Promise<Either<RelationshipRequired, true>> {
    const { sourceField, targetField } = await this.endpointFieldsOf(definition)
    const sourceRequired = Boolean(sourceField?.required)
    const targetRequired = Boolean(targetField?.required)
    if (!sourceRequired && !targetRequired) return right(true)

    // Same pair as `unlink`: the link queried here decides whether the removal
    // passes, and a link of another relationship has nothing to say about
    // this one.
    const link = await this.relationshipLinks.findById(definition._id, linkId)
    if (!link) return right(true)

    if (sourceRequired) {
      const used = await this.relationshipLinks.count({
        relationshipId: definition._id,
        sourceId: link.sourceId,
      })
      if (used <= 1) return left(RELATIONSHIP_REFUSAL.REQUIRED)
    }

    if (targetRequired) {
      const used = await this.relationshipLinks.count({
        relationshipId: definition._id,
        targetId: link.targetId,
      })
      if (used <= 1) return left(RELATIONSHIP_REFUSAL.REQUIRED)
    }

    return right(true)
  }
}
