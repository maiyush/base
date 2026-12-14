import { FIELD_TYPE } from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import RelationshipRemapService from '#services/relationship-remap/relationship-remap.service'

import type { CloneContext } from './clone-table.types'

/**
 * Redoes the relationships inside the cloned set.
 *
 * It was ~115 lines inside `CloneTableUseCase` (830 in total): when two
 * related tables are cloned together, each `RELATIONSHIP` field of the copy
 * still points to the **original** table, and so does the `RelationshipDefinition`.
 * This phase rewrites both sides to the new pair.
 */
@Service()
export default class CloneRelationshipRemapperService {
  constructor(private readonly relationshipRemap: RelationshipRemapService) {}

  /** Returns the contexts with table and fields already updated. */
  async remap(contexts: CloneContext[]): Promise<CloneContext[]> {
    if (contexts.length === 0) return contexts

    const tableIdMap = new Map(
      contexts.map((context) => [context.baseTable._id, context.table]),
    )

    const fieldIdMap = contexts.reduce<Record<string, string>>(
      (acc, context) => ({ ...acc, ...context.fieldIdMap }),
      {},
    )

    const refreshedContexts: CloneContext[] = []

    for (const context of contexts) {
      const fieldsToRefresh = new Map<string, Field>()
      for (const field of context.fields) fieldsToRefresh.set(field._id, field)
      for (const group of context.groups) {
        for (const field of group.fields ?? []) {
          fieldsToRefresh.set(field._id, field)
        }
      }

      const refreshedFieldsById = new Map<string, Field>()
      let changed = false

      for (const field of fieldsToRefresh.values()) {
        if (
          field.type !== FIELD_TYPE.RELATIONSHIP ||
          !field.relationship?.table?._id
        ) {
          refreshedFieldsById.set(field._id, field)
          continue
        }

        const clonedTargetTable = tableIdMap.get(field.relationship.table._id)
        if (!clonedTargetTable) {
          refreshedFieldsById.set(field._id, field)
          continue
        }

        const mappedTargetFieldId =
          fieldIdMap[field.relationship.field._id] ??
          field.relationship.field._id

        // The cloned field already has `relationship`: there is nothing to read first.
        const updatedField = await this.relationshipRemap.retargetField(
          field._id,
          {
            table: { _id: clonedTargetTable._id, slug: clonedTargetTable.slug },
            field: {
              _id: mappedTargetFieldId,
              slug: field.relationship.field.slug,
            },
            order: field.relationship.order,
          },
          { wholeWhenUnset: false },
        )

        refreshedFieldsById.set(updatedField._id, updatedField)
        changed = true
      }

      if (!changed) {
        refreshedContexts.push(context)
        continue
      }

      const refreshedFields = context.fields.map(
        (field) => refreshedFieldsById.get(field._id) ?? field,
      )

      const refreshedGroups = context.groups.map((group) =>
        this.relationshipRemap.withGroupFields(
          group,
          group.fields.map(
            (field) => refreshedFieldsById.get(field._id) ?? field,
          ),
        ),
      )

      const updatedTable = await this.relationshipRemap.saveSchema(
        context.table._id,
        refreshedFields,
        refreshedGroups,
      )

      refreshedContexts.push({
        ...context,
        table: updatedTable,
        fields: refreshedFields,
        groups: refreshedGroups,
      })
    }

    return refreshedContexts
  }
}
