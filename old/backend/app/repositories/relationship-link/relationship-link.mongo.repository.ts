import {
  DATA_DRIVER,
  RELATIONSHIP_SIDE,
  type DataDriver,
  type RelationshipSide,
} from '@lowcodejs/shared'
import type {
  RelationshipLink as RelationshipLinkRecord,
  JsonObject,
  QueryFilter,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId } from 'mongodb'

import { DataDriverChoice } from '#core/data-driver-choice'
import { TenantScope } from '#core/tenant-scope'
import type { Queryable } from '#core/transaction-context'
import type { RelationshipLink } from '#domain/relationship-link/relationship-link.entity'
import {
  RELATIONSHIP_LINK_MODEL,
  RelationshipLinkFilter,
} from '#models/relationship-link'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { TransactionScope } from '#repositories/shared/data-transaction'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import { PostgresSql } from '#repositories/shared/postgres'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import type {
  RelationshipLinkCountQuery,
  RelationshipLinkPage,
} from './relationship-link.repository'
import { RelationshipLinkRepository } from './relationship-link.repository'

/**
 * The `relationship-links` collection of the system database, scoped by
 * workspace. Private to the repository (`backend-fastify.md` §4).
 */
class RelationshipLinkDocuments extends MongoDocuments<RelationshipLinkRecord> {
  constructor() {
    super(Database.systemDb, RELATIONSHIP_LINK_MODEL)
  }
}

/** The pivot in Mongo: one collection for every definition. */
class MongoPivotLinks extends RelationshipLinkRepository {
  private readonly documents = new RelationshipLinkDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async count(query: RelationshipLinkCountQuery): Promise<number> {
    const filter: QueryFilter = { relationshipId: query.relationshipId }
    if (query.sourceId) filter.sourceId = query.sourceId
    if (query.targetId) filter.targetId = query.targetId
    return this.collection().countDocuments(filter)
  }

  async countByRecord(
    relationshipId: string,
    recordId: string,
  ): Promise<number> {
    return this.collection().countDocuments({
      relationshipId,
      $or: [{ sourceId: recordId }, { targetId: recordId }],
    })
  }

  async findById(
    relationshipId: string,
    linkId: string,
  ): Promise<RelationshipLinkRecord | null> {
    const doc = await this.collection().findOne({ _id: linkId, relationshipId })
    return this.documents.entityOrNull(doc)
  }

  async findBySide(
    relationshipId: string,
    side: RelationshipSide,
    recordIds: ReadonlyArray<string>,
    page?: RelationshipLinkPage,
  ): Promise<RelationshipLinkRecord[]> {
    if (recordIds.length === 0) return []
    const docs = await this.collection()
      .find(
        RelationshipLinkFilter.linkSideFilter(relationshipId, side, [
          ...recordIds,
        ]),
        {
          sort: { order: 'asc' },
          ...(page?.skip !== undefined && { skip: page.skip }),
          ...(page?.limit !== undefined && { limit: page.limit }),
        },
      )
      .toArray()
    return this.documents.entities(docs)
  }

  async linkedIds(
    relationshipId: string,
    side: RelationshipSide,
  ): Promise<string[]> {
    let field: 'sourceId' | 'targetId' = 'targetId'
    if (side === RELATIONSHIP_SIDE.SOURCE) field = 'sourceId'

    const links = await this.collection()
      .find({ relationshipId }, { projection: { [field]: 1, _id: 0 } })
      .toArray()

    const ids: string[] = []
    for (const link of links) {
      const id = ObjectIds.idOfOrNull(link[field])
      if (id) ids.push(id)
    }
    return ids
  }

  async create(link: RelationshipLink): Promise<RelationshipLinkRecord> {
    const state = link.snapshot()
    return this.documents.create({
      _id: ObjectIds.toObjectId(state.id),
      relationshipId: state.relationshipId,
      sourceId: state.sourceId,
      targetId: state.targetId,
      order: state.order,
      metadata: state.metadata,
    })
  }

  async setOrder(
    relationshipId: string,
    linkId: string,
    order: number,
  ): Promise<void> {
    await this.collection().updateOne(
      { _id: linkId, relationshipId },
      { $set: { order } },
    )
  }

  async deleteById(relationshipId: string, linkId: string): Promise<void> {
    await this.collection().deleteOne({ _id: linkId, relationshipId })
  }

  async deleteByRecord(
    relationshipId: string,
    recordId: string,
  ): Promise<void> {
    await this.collection().deleteMany({
      relationshipId,
      $or: [{ sourceId: recordId }, { targetId: recordId }],
    })
  }

  async deleteByRelationship(relationshipId: string): Promise<void> {
    await this.collection().deleteMany({ relationshipId })
  }
}

/** A pivot row, as `pg` answers it. */
type PivotRow = {
  _id: string
  sourceId: string
  targetId: string
  order: number
  metadata: JsonObject | null
  createdAt: Date
  updatedAt: Date | null
}

/**
 * The pivot in Postgres: one table per definition (`_rel_<id>`), in the
 * workspace schema, with a cascading FK to each table. `RowDriver.ensurePivot`
 * creates it when the definition is materialized; it goes through the pool
 * of `repositories/shared/database.ts` and runs inside the current transaction when there is
 * one (`queryableOf`), which commits row and links together.
 */
class PostgresPivotLinks extends RelationshipLinkRepository {
  private static readonly SIDE_COLUMN = {
    [RELATIONSHIP_SIDE.SOURCE]: '"sourceId"',
    [RELATIONSHIP_SIDE.TARGET]: '"targetId"',
  } as const satisfies Record<RelationshipSide, string>

  nextId(): string {
    return new ObjectId().toHexString()
  }

  private table(relationshipId: string): string {
    return PostgresSql.qualified(
      PostgresSql.currentDataSchema(),
      PostgresSql.pivotTableName(relationshipId),
    )
  }

  private executor(): Queryable {
    return TransactionScope.queryableOf(Database.requirePostgres())
  }

  /**
   * Only N:N has a pivot, but who reads and deletes links does not know the
   * cardinality: the builder and the deletion ask for any definition. A
   * missing pivot is "no link", what Mongo answers for a 1:N definition.
   * `create` is the exception: a link on a definition with no pivot is a
   * defect, and throws.
   */
  private rows<R extends PivotRow | { total: number } | { id: string }>(
    sql: string,
    values: unknown[],
    missingTable: 'empty' | 'throw' = 'empty',
  ): Promise<R[]> {
    return PostgresSql.pgRows<R>(this.executor(), sql, values, { missingTable })
  }

  private toRecord(
    relationshipId: string,
    row: PivotRow,
  ): RelationshipLinkRecord {
    return {
      _id: row._id,
      relationshipId,
      sourceId: row.sourceId,
      targetId: row.targetId,
      order: row.order,
      metadata: row.metadata ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt ?? null,
      // The pivot has no column (the schema already is the workspace's), but
      // the link read in Mongo carries `workspace`: the same shape on both.
      workspace: TenantScope.currentWorkspaceId(),
    }
  }

  async count(query: RelationshipLinkCountQuery): Promise<number> {
    const clauses: string[] = ['TRUE']
    const values: unknown[] = []
    if (query.sourceId) {
      values.push(query.sourceId)
      clauses.push(`"sourceId" = $${values.length}`)
    }
    if (query.targetId) {
      values.push(query.targetId)
      clauses.push(`"targetId" = $${values.length}`)
    }
    const [row] = await this.rows<{ total: number }>(
      `SELECT count(*)::int AS total FROM ${this.table(query.relationshipId)} WHERE ${clauses.join(' AND ')}`,
      values,
    )
    return row?.total ?? 0
  }

  async countByRecord(
    relationshipId: string,
    recordId: string,
  ): Promise<number> {
    const [row] = await this.rows<{ total: number }>(
      `SELECT count(*)::int AS total FROM ${this.table(relationshipId)} ` +
        `WHERE "sourceId" = $1 OR "targetId" = $1`,
      [recordId],
    )
    return row?.total ?? 0
  }

  async findById(
    relationshipId: string,
    linkId: string,
  ): Promise<RelationshipLinkRecord | null> {
    const [row] = await this.rows<PivotRow>(
      `SELECT * FROM ${this.table(relationshipId)} WHERE "_id" = $1`,
      [linkId],
    )
    if (!row) return null
    return this.toRecord(relationshipId, row)
  }

  async findBySide(
    relationshipId: string,
    side: RelationshipSide,
    recordIds: ReadonlyArray<string>,
    page?: RelationshipLinkPage,
  ): Promise<RelationshipLinkRecord[]> {
    if (recordIds.length === 0) return []
    const values: unknown[] = [[...recordIds]]
    let paging = ''
    if (page?.limit !== undefined) {
      values.push(page.limit)
      paging += ` LIMIT $${values.length}`
    }
    if (page?.skip) {
      values.push(page.skip)
      paging += ` OFFSET $${values.length}`
    }
    const rows = await this.rows<PivotRow>(
      `SELECT * FROM ${this.table(relationshipId)} ` +
        `WHERE ${PostgresPivotLinks.SIDE_COLUMN[side]} = ANY($1::text[]) ORDER BY "order" ASC, "createdAt" ASC${paging}`,
      values,
    )
    return rows.map((row) => this.toRecord(relationshipId, row))
  }

  async linkedIds(
    relationshipId: string,
    side: RelationshipSide,
  ): Promise<string[]> {
    const rows = await this.rows<{ id: string }>(
      `SELECT ${PostgresPivotLinks.SIDE_COLUMN[side]} AS id FROM ${this.table(relationshipId)}`,
      [],
    )
    return rows.map((row) => row.id)
  }

  async create(link: RelationshipLink): Promise<RelationshipLinkRecord> {
    const state = link.snapshot()
    let metadata: string | null = null
    if (state.metadata) metadata = JSON.stringify(state.metadata)
    const [row] = await this.rows<PivotRow>(
      `INSERT INTO ${this.table(state.relationshipId)} ` +
        `("_id", "sourceId", "targetId", "order", "metadata") ` +
        `VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING *`,
      [state.id, state.sourceId, state.targetId, state.order, metadata],
      'throw',
    )
    if (!row) throw new Error('INSERT do link sem a linha do RETURNING')
    return this.toRecord(state.relationshipId, row)
  }

  async setOrder(
    relationshipId: string,
    linkId: string,
    order: number,
  ): Promise<void> {
    await this.rows(
      `UPDATE ${this.table(relationshipId)} SET "order" = $2, "updatedAt" = now() WHERE "_id" = $1`,
      [linkId, order],
    )
  }

  async deleteById(relationshipId: string, linkId: string): Promise<void> {
    await this.rows(
      `DELETE FROM ${this.table(relationshipId)} WHERE "_id" = $1`,
      [linkId],
    )
  }

  async deleteByRecord(
    relationshipId: string,
    recordId: string,
  ): Promise<void> {
    await this.rows(
      `DELETE FROM ${this.table(relationshipId)} WHERE "sourceId" = $1 OR "targetId" = $1`,
      [recordId],
    )
  }

  /** `RowDriver.dropPivot` drops the whole pivot; here only its content. */
  async deleteByRelationship(relationshipId: string): Promise<void> {
    await this.rows(`DELETE FROM ${this.table(relationshipId)}`, [])
  }
}

/**
 * The registered `RelationshipLinkRepository`: the pivot of the database the
 * installation chose (`DATA_DRIVER`, decision #7). The registry pairs the
 * contract with this file only, so the choice of implementation is made
 * here, as a resolver over the two (`domain.md` §11.1, Strategy with I/O):
 * a TOTAL map over `DATA_DRIVER`, so a new driver breaks the compilation
 * instead of falling into Mongo. The driver is the one the row driver uses
 * (`DataDriverChoice`, the same memory).
 */
@Service()
export default class RelationshipLinkMongoRepository extends RelationshipLinkRepository {
  private readonly mongo = new MongoPivotLinks()
  private readonly postgres = new PostgresPivotLinks()

  constructor(private readonly settings: SettingRepository) {
    super()
  }

  private async pivot(): Promise<RelationshipLinkRepository> {
    const BY_DRIVER = {
      [DATA_DRIVER.MONGO]: this.mongo,
      [DATA_DRIVER.POSTGRES]: this.postgres,
    } as const satisfies Record<DataDriver, RelationshipLinkRepository>

    const driver = await DataDriverChoice.resolve(() =>
      this.settings.storedDataDriver(),
    )
    return BY_DRIVER[driver]
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async count(query: RelationshipLinkCountQuery): Promise<number> {
    return (await this.pivot()).count(query)
  }

  async countByRecord(
    relationshipId: string,
    recordId: string,
  ): Promise<number> {
    return (await this.pivot()).countByRecord(relationshipId, recordId)
  }

  async findById(
    relationshipId: string,
    linkId: string,
  ): Promise<RelationshipLinkRecord | null> {
    return (await this.pivot()).findById(relationshipId, linkId)
  }

  async findBySide(
    relationshipId: string,
    side: RelationshipSide,
    recordIds: ReadonlyArray<string>,
    page?: RelationshipLinkPage,
  ): Promise<RelationshipLinkRecord[]> {
    return (await this.pivot()).findBySide(
      relationshipId,
      side,
      recordIds,
      page,
    )
  }

  async linkedIds(
    relationshipId: string,
    side: RelationshipSide,
  ): Promise<string[]> {
    return (await this.pivot()).linkedIds(relationshipId, side)
  }

  async create(link: RelationshipLink): Promise<RelationshipLinkRecord> {
    return (await this.pivot()).create(link)
  }

  async setOrder(
    relationshipId: string,
    linkId: string,
    order: number,
  ): Promise<void> {
    return (await this.pivot()).setOrder(relationshipId, linkId, order)
  }

  async deleteById(relationshipId: string, linkId: string): Promise<void> {
    return (await this.pivot()).deleteById(relationshipId, linkId)
  }

  async deleteByRecord(
    relationshipId: string,
    recordId: string,
  ): Promise<void> {
    return (await this.pivot()).deleteByRecord(relationshipId, recordId)
  }

  async deleteByRelationship(relationshipId: string): Promise<void> {
    return (await this.pivot()).deleteByRelationship(relationshipId)
  }
}
