import { type RelationshipSide } from '@lowcodejs/shared'
import type { RelationshipDefinition as RelationshipDefinitionRecord } from '@lowcodejs/shared'

import type { RelationshipDefinitionProps } from '#domain/relationship-definition/relationship-definition.entity'
import { RelationshipDefinition } from '#domain/relationship-definition/relationship-definition.entity'

import type { RelationshipDefinitionEnds } from './relationship-definition.repository'
import { RelationshipDefinitionRepository } from './relationship-definition.repository'

/**
 * `RelationshipDefinitionRepository` over a `Map`, for the use-case unit
 * specs (`domain.md` §5.3). Every write and read goes through
 * `structuredClone`, so a spec never changes the "database" by reference.
 */
export class RelationshipDefinitionMemoryRepository extends RelationshipDefinitionRepository {
  private readonly rows = new Map<string, RelationshipDefinitionProps>()
  private sequence = 0

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async findActiveById(id: string): Promise<RelationshipDefinition | null> {
    const row = this.active().find((item) => item.id === id)
    if (!row) return null
    return RelationshipDefinition.restore(structuredClone(row))
  }

  async findActiveDocument(
    id: string,
  ): Promise<RelationshipDefinitionRecord | null> {
    return this.view(this.active().find((item) => item.id === id))
  }

  async findActiveBySourceField(
    fieldId: string,
  ): Promise<RelationshipDefinitionRecord | null> {
    return this.view(
      this.active().find((item) => item.source.field._id === fieldId),
    )
  }

  async listActive(): Promise<RelationshipDefinitionRecord[]> {
    return this.views(this.active())
  }

  async listTouchingTable(
    tableId: string,
  ): Promise<RelationshipDefinitionRecord[]> {
    return this.views(this.touching(tableId))
  }

  async hasTouchingTable(tableId: string): Promise<boolean> {
    return this.touching(tableId).length > 0
  }

  async create(
    definition: RelationshipDefinition,
  ): Promise<RelationshipDefinitionRecord> {
    const row = structuredClone(definition.snapshot())
    this.rows.set(row.id, row)
    return this.toView(row)
  }

  async save(
    definition: RelationshipDefinition,
  ): Promise<RelationshipDefinitionRecord | null> {
    const current = this.rows.get(definition.id)
    if (!current) return null
    const state = structuredClone(definition.snapshot())
    const row = {
      ...current,
      name: state.name,
      source: state.source,
      target: state.target,
      onDelete: state.onDelete,
    }
    this.rows.set(row.id, row)
    return this.toView(row)
  }

  async configureEnds(
    id: string,
    ends: RelationshipDefinitionEnds,
  ): Promise<void> {
    const current = this.rows.get(id)
    if (!current) return
    this.rows.set(id, { ...current, ...structuredClone(ends) })
  }

  async repointTableSlug(
    side: RelationshipSide,
    tableId: string,
    slug: string,
  ): Promise<void> {
    for (const row of this.rows.values()) {
      if (row[side].table._id === tableId) row[side].table.slug = slug
    }
  }

  async trash(id: string, at: Date): Promise<void> {
    const current = this.rows.get(id)
    if (!current) return
    this.rows.set(id, { ...current, trashed: true, trashedAt: at })
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id)
  }

  private active(): RelationshipDefinitionProps[] {
    return [...this.rows.values()].filter((row) => !row.trashed)
  }

  private touching(tableId: string): RelationshipDefinitionProps[] {
    return this.active().filter(
      (row) =>
        row.source.table._id === tableId || row.target.table._id === tableId,
    )
  }

  private views(
    rows: ReadonlyArray<RelationshipDefinitionProps>,
  ): RelationshipDefinitionRecord[] {
    return rows.map((row) => this.toView(row))
  }

  private view(
    row: RelationshipDefinitionProps | undefined,
  ): RelationshipDefinitionRecord | null {
    if (!row) return null
    return this.toView(row)
  }

  private toView(
    row: RelationshipDefinitionProps,
  ): RelationshipDefinitionRecord {
    const state = structuredClone(row)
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
