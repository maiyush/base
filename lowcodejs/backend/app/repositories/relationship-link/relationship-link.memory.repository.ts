import { RELATIONSHIP_SIDE, type RelationshipSide } from '@lowcodejs/shared'
import type { RelationshipLink as RelationshipLinkRecord } from '@lowcodejs/shared'

import type { RelationshipLink } from '#domain/relationship-link/relationship-link.entity'

import type {
  RelationshipLinkCountQuery,
  RelationshipLinkPage,
} from './relationship-link.repository'
import { RelationshipLinkRepository } from './relationship-link.repository'

/**
 * `RelationshipLinkRepository` over a `Map`, for the use-case unit specs
 * (`domain.md` §5.3). Every write and read goes through `structuredClone`,
 * so a spec never changes the "database" by reference. The clock is a
 * counter: the insertion order breaks the ties of `order`, as in Postgres.
 */
export class RelationshipLinkMemoryRepository extends RelationshipLinkRepository {
  private readonly rows = new Map<string, RelationshipLinkRecord>()
  private sequence = 0

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async count(query: RelationshipLinkCountQuery): Promise<number> {
    return this.of(query.relationshipId).filter(
      (link) =>
        (!query.sourceId || link.sourceId === query.sourceId) &&
        (!query.targetId || link.targetId === query.targetId),
    ).length
  }

  async countByRecord(
    relationshipId: string,
    recordId: string,
  ): Promise<number> {
    return this.touching(relationshipId, recordId).length
  }

  async findById(
    relationshipId: string,
    linkId: string,
  ): Promise<RelationshipLinkRecord | null> {
    const link = this.of(relationshipId).find((item) => item._id === linkId)
    if (!link) return null
    return structuredClone(link)
  }

  async findBySide(
    relationshipId: string,
    side: RelationshipSide,
    recordIds: ReadonlyArray<string>,
    page?: RelationshipLinkPage,
  ): Promise<RelationshipLinkRecord[]> {
    const skip = page?.skip ?? 0
    const found = this.of(relationshipId)
      .filter((link) => recordIds.includes(this.idOn(link, side)))
      .sort((a, b) => a.order - b.order)
    let end = found.length
    if (page?.limit !== undefined) end = skip + page.limit
    return structuredClone(found.slice(skip, end))
  }

  async linkedIds(
    relationshipId: string,
    side: RelationshipSide,
  ): Promise<string[]> {
    return this.of(relationshipId).map((link) => this.idOn(link, side))
  }

  async create(link: RelationshipLink): Promise<RelationshipLinkRecord> {
    const state = link.snapshot()
    const stored: RelationshipLinkRecord = {
      _id: state.id,
      relationshipId: state.relationshipId,
      sourceId: state.sourceId,
      targetId: state.targetId,
      order: state.order,
      metadata: structuredClone(state.metadata),
      createdAt: new Date(this.sequence),
      updatedAt: null,
    }
    this.rows.set(stored._id, stored)
    return structuredClone(stored)
  }

  async setOrder(
    relationshipId: string,
    linkId: string,
    order: number,
  ): Promise<void> {
    const link = this.of(relationshipId).find((item) => item._id === linkId)
    if (link) link.order = order
  }

  async deleteById(relationshipId: string, linkId: string): Promise<void> {
    const link = this.of(relationshipId).find((item) => item._id === linkId)
    if (link) this.rows.delete(link._id)
  }

  async deleteByRecord(
    relationshipId: string,
    recordId: string,
  ): Promise<void> {
    for (const link of this.touching(relationshipId, recordId))
      this.rows.delete(link._id)
  }

  async deleteByRelationship(relationshipId: string): Promise<void> {
    for (const link of this.of(relationshipId)) this.rows.delete(link._id)
  }

  /** In insertion order: the `Map` keeps it. */
  private of(relationshipId: string): RelationshipLinkRecord[] {
    return [...this.rows.values()].filter(
      (link) => link.relationshipId === relationshipId,
    )
  }

  private touching(
    relationshipId: string,
    recordId: string,
  ): RelationshipLinkRecord[] {
    return this.of(relationshipId).filter(
      (link) => link.sourceId === recordId || link.targetId === recordId,
    )
  }

  private idOn(link: RelationshipLinkRecord, side: RelationshipSide): string {
    if (side === RELATIONSHIP_SIDE.SOURCE) return link.sourceId
    return link.targetId
  }
}
