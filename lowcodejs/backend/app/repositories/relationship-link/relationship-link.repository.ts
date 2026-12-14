import {
  left,
  right,
  RelationshipStorage,
  type RelationshipSide,
} from '@lowcodejs/shared'
import type {
  Either,
  JsonObject,
  RelationshipLink as RelationshipLinkRecord,
  RelationshipLinkRefusal,
} from '@lowcodejs/shared'

import type {
  RelationshipLinkCreateInput,
  RelationshipLinkEnd,
  RelationshipLinkUsage,
} from '#domain/relationship-link/relationship-link.entity'
import { RelationshipLink } from '#domain/relationship-link/relationship-link.entity'

/** A link as a service asks for it: the id comes from the repository. */
export type RelationshipLinkInput = Omit<RelationshipLinkCreateInput, 'id'>

/** How many links match the pair, or one of the sides, of a definition. */
export type RelationshipLinkCountQuery = {
  readonly relationshipId: string
  readonly sourceId?: string
  readonly targetId?: string
}

/** A new link between two records, with the two sides its rules read. */
export type RelationshipLinkParams = {
  readonly relationshipId: string
  readonly sourceId: string
  readonly targetId: string
  readonly source: RelationshipLinkEnd
  readonly target: RelationshipLinkEnd
  readonly metadata?: JsonObject | null
}

/**
 * The links of one record (on `side`) reconciled to `desiredIds`: the new ids
 * are linked (through `RelationshipLink.allows`), the missing ones unlinked.
 */
export type RelationshipLinkReplaceParams = {
  readonly relationshipId: string
  readonly recordId: string
  readonly side: RelationshipSide
  readonly desiredIds: string[]
  readonly source: RelationshipLinkEnd
  readonly target: RelationshipLinkEnd
}

export type RelationshipLinkPage = {
  readonly skip?: number
  readonly limit?: number
}

/**
 * The N:N links of a definition: the pivot (`domain.md` §5). Only N:N has
 * one; 1:1 and 1:N live in the FK of the owning row.
 *
 * The pivot lives where the data tables live, by the `DATA_DRIVER` the
 * installation chose (decision #7): the `relationship-links` collection of
 * the system database in Mongo, one table per definition (`_rel_<id>`, with
 * an FK to each table) in the workspace schema in Postgres. Both answer the
 * same: ids as text, every read sorted by `order`, and a definition with no
 * pivot (not N:N) reads as "no link".
 *
 * Every method takes the definition: a `linkId` that comes from the URL is
 * looked up inside its relationship, so a link of another one does not
 * exist from here.
 */
export abstract class RelationshipLinkRepository {
  /** A fresh id for `RelationshipLink.create`. */
  abstract nextId(): string

  abstract count(query: RelationshipLinkCountQuery): Promise<number>

  /** Links the record is in, on either side. */
  abstract countByRecord(
    relationshipId: string,
    recordId: string,
  ): Promise<number>

  abstract findById(
    relationshipId: string,
    linkId: string,
  ): Promise<RelationshipLinkRecord | null>

  /**
   * The links whose `side` is in `recordIds`, by `order`. One trip for the
   * whole page: what keeps the N:N hydration free of N+1.
   */
  abstract findBySide(
    relationshipId: string,
    side: RelationshipSide,
    recordIds: ReadonlyArray<string>,
    page?: RelationshipLinkPage,
  ): Promise<RelationshipLinkRecord[]>

  /**
   * Every id already linked on one side. Only the ids: the result feeds an
   * exclusion `Set`.
   */
  abstract linkedIds(
    relationshipId: string,
    side: RelationshipSide,
  ): Promise<string[]>

  /** Inserts the link and answers it as stored. */
  abstract create(link: RelationshipLink): Promise<RelationshipLinkRecord>

  /** A new position for a link of the relationship. */
  abstract setOrder(
    relationshipId: string,
    linkId: string,
    order: number,
  ): Promise<void>

  abstract deleteById(relationshipId: string, linkId: string): Promise<void>

  /** Every link the record is in, on both sides. */
  abstract deleteByRecord(
    relationshipId: string,
    recordId: string,
  ): Promise<void>

  abstract deleteByRelationship(relationshipId: string): Promise<void>

  /** Creates the link a service composes, with a fresh id. */
  async add(input: RelationshipLinkInput): Promise<RelationshipLinkRecord> {
    return this.create(RelationshipLink.create({ ...input, id: this.nextId() }))
  }

  /** What the other links of the definition say about the pair. */
  async usage(
    relationshipId: string,
    sourceId: string,
    targetId: string,
  ): Promise<RelationshipLinkUsage> {
    const duplicate = await this.count({ relationshipId, sourceId, targetId })
    const sourceUsed = await this.count({ relationshipId, sourceId })
    const targetUsed = await this.count({ relationshipId, targetId })
    return { duplicate: duplicate > 0, sourceUsed, targetUsed }
  }

  /**
   * Links the pair when `RelationshipLink.allows` it, appended to the end of
   * the source's list.
   */
  async link(
    params: RelationshipLinkParams,
  ): Promise<Either<RelationshipLinkRefusal, RelationshipLinkRecord>> {
    const { relationshipId, sourceId, targetId } = params
    const usage = await this.usage(relationshipId, sourceId, targetId)
    const allowed = RelationshipLink.allows(params, usage)
    if (allowed.isLeft()) return left(allowed.value)

    return right(
      await this.add({
        relationshipId,
        sourceId,
        targetId,
        order: usage.sourceUsed,
        metadata: params.metadata ?? null,
      }),
    )
  }

  /** Reconciles the record's links to `desiredIds` (see the params type). */
  async replaceLinks(
    params: RelationshipLinkReplaceParams,
  ): Promise<Either<RelationshipLinkRefusal, true>> {
    const { relationshipId, recordId, side } = params

    // The desired set without repeats, in the given order.
    const desired: string[] = []
    for (const id of params.desiredIds) {
      if (id && !desired.includes(id)) desired.push(id)
    }

    const links = await this.findBySide(relationshipId, side, [recordId])
    const existing = new Set(
      links.map((link) => RelationshipStorage.otherIdOf(link, side)),
    )
    const wanted = new Set(desired)

    for (const link of links) {
      if (!wanted.has(RelationshipStorage.otherIdOf(link, side)))
        await this.deleteById(relationshipId, link._id)
    }

    for (const otherId of desired) {
      if (existing.has(otherId)) continue
      const linked = await this.link({
        relationshipId,
        source: params.source,
        target: params.target,
        ...RelationshipStorage.pair(side, recordId, otherId),
      })
      if (linked.isLeft()) return left(linked.value)
    }

    return right(true)
  }

  /**
   * The ids linked to each record of `recordIds` (read on `side`), in one
   * trip: the base of the N:N hydration of a page, without N+1.
   */
  async linkedIdsByRecord(
    relationshipId: string,
    side: RelationshipSide,
    recordIds: string[],
  ): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>()
    if (recordIds.length === 0) return result

    const links = await this.findBySide(relationshipId, side, recordIds)
    const opposite = RelationshipStorage.opposite(side)
    for (const link of links) {
      const recordId = RelationshipStorage.otherIdOf(link, opposite)
      const current = result.get(recordId) ?? []
      current.push(RelationshipStorage.otherIdOf(link, side))
      result.set(recordId, current)
    }
    return result
  }

  /**
   * The ids on `side` whose links touch any of `otherIds` (on the opposite
   * side): the N:N filter (`{ _id: { $in } }`).
   */
  async owningIds(
    relationshipId: string,
    side: RelationshipSide,
    otherIds: string[],
  ): Promise<string[]> {
    if (otherIds.length === 0) return []
    const opposite = RelationshipStorage.opposite(side)
    const links = await this.findBySide(relationshipId, opposite, otherIds)
    const ids: string[] = []
    for (const link of links) {
      const myId = RelationshipStorage.otherIdOf(link, opposite)
      if (!ids.includes(myId)) ids.push(myId)
    }
    return ids
  }
}
