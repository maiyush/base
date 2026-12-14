import { TableSchemas } from '@lowcodejs/shared'
import type {
  Field,
  GroupConfiguration,
  Table,
  FieldConfigurationRelationship,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { FieldRepository } from '#repositories/field/field.repository'
import { Found } from '#repositories/shared/or-fail'
import { TableRepository } from '#repositories/table/table.repository'

/** The new target of a copied RELATIONSHIP field: table, field and order. */
export type RelationshipRetarget = Pick<
  FieldConfigurationRelationship,
  'table' | 'field' | 'order'
>

/**
 * Rebinds the RELATIONSHIP fields of tables copied in batch (clone-table and
 * tables-import-export): when the related pair is copied along, the copy field
 * still points to the source table and needs to point to the new one.
 *
 * Only the part common to both flows lives here. What diverges between them stays
 * in a parameter (`wholeWhenUnset`) or in the caller (how each one finds the target, the
 * remapping of row values).
 */
@Service()
export default class RelationshipRemapService {
  constructor(
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
  ) {}

  /**
   * Swaps only the field target (`relationship.table/field/order`): a `$set` of the
   * whole object erased `side`, `mirror`, `onDelete` and `storage`, and it is from them
   * that Postgres derives the FK.
   *
   * `wholeWhenUnset`: reads the field first and, if `relationship` is null, writes
   * the whole object — a `$set` on a subpath of `null` is PathNotViable.
   * The import turns it on; the clone copies a field that already has `relationship` and does not read.
   */
  async retargetField(
    fieldId: string,
    target: RelationshipRetarget,
    options: { readonly wholeWhenUnset: boolean },
  ): Promise<Field> {
    let whole = false
    if (options.wholeWhenUnset) {
      whole = !(await this.fields.hasRelationship(fieldId))
    }

    return Found.orFail(
      this.fields.retargetRelationship(fieldId, target, whole),
    )
  }

  /** The group with these fields and the `_schema` recompiled from them. */
  withGroupFields(
    group: GroupConfiguration,
    fields: Field[],
  ): GroupConfiguration {
    return { ...group, fields, _schema: TableSchemas.of(fields) }
  }

  /**
   * Recompiles the table `_schema` from the fields and groups and writes the
   * two (`_schema`, `groups`). Returns the table after the write.
   */
  async saveSchema(
    tableId: string,
    fields: Field[],
    groups: GroupConfiguration[],
  ): Promise<Table> {
    const _schema = TableSchemas.of(fields, groups)

    return Found.orFail(
      this.tables.writeFieldLayout(tableId, { schema: _schema, groups }),
    )
  }
}
