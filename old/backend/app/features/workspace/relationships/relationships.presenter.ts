import type { RelationshipDefinition as RelationshipDefinitionRecord } from '@lowcodejs/shared'

import type { RelationshipDefinition } from '#domain/relationship-definition/relationship-definition.entity'

/** Relationship definition entity → the stored shape the services take. */
export class RelationshipDefinitionPresenter {
  static document(
    definition: RelationshipDefinition,
  ): RelationshipDefinitionRecord {
    const state = definition.snapshot()
    return {
      _id: state.id,
      name: state.name,
      source: state.source,
      target: state.target,
      onDelete: state.onDelete,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
      createdAt: state.createdAt,
      updatedAt: state.updatedAt,
    }
  }
}
