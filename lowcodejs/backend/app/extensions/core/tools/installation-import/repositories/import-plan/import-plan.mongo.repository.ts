import { Service } from 'fastify-decorators'
import type { Document } from 'mongodb'

import type { ImportPlan } from '#extensions/core/tools/installation-import/ir.types'
import { IMPORT_PLAN_MODEL } from '#extensions/core/tools/installation-import/models/import-plan'
import type {
  FieldSuggestion,
  MigrationPlanView,
  PlanTable,
} from '#extensions/core/tools/installation-import/plan.types'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'

import type {
  ImportPlanCreate,
  PlanPatch,
  StoredPlan,
} from './import-plan.repository'
import { ImportPlanRepository } from './import-plan.repository'

/**
 * The `import-plans` collection. Private to the repository: nothing outside
 * sees the collection (`backend-fastify.md` §4).
 */
class ImportPlanDocuments extends MongoDocuments<ImportPlan> {
  constructor() {
    super(Database.systemDb, IMPORT_PLAN_MODEL)
  }
}

@Service()
export default class ImportPlanMongoRepository extends ImportPlanRepository {
  private readonly documents = new ImportPlanDocuments()

  async create(data: ImportPlanCreate): Promise<MigrationPlanView> {
    const created = await this.documents.create({ ...data, mode: 'merge' })
    return this.toView(created)
  }

  async load(id: string, ownerId: string): Promise<StoredPlan | null> {
    const document = await this.find(id, ownerId)
    if (!document) return null

    return {
      _id: String(document._id),
      sourceConnectionId: String(document.sourceConnectionId),
      targetWorkspace: this.readWorkspace(document),
      mode: 'merge',
      errorThreshold: document.errorThreshold,
      tables: this.readTables(document),
    }
  }

  async view(id: string, ownerId: string): Promise<MigrationPlanView | null> {
    const document = await this.find(id, ownerId)
    if (!document) return null
    return this.toView(document)
  }

  async update(
    id: string,
    ownerId: string,
    patch: PlanPatch,
  ): Promise<MigrationPlanView | null> {
    const updated = await this.documents
      .collection()
      .findOneAndUpdate(
        this.ownedBy(id, ownerId),
        { $set: patch },
        { returnDocument: 'after' },
      )
    const document = await this.documents.toEntityOrNull(updated)
    if (!document) return null
    return this.toView(document)
  }

  /** The one filter every read and write goes through (see the contract). */
  private ownedBy(id: string, ownerId: string): Document {
    return {
      _id: id,
      owner: ownerId,
      trashed: false,
      targetWorkspace: this.targetPlane(),
    }
  }

  private async find(id: string, ownerId: string): Promise<ImportPlan | null> {
    return this.documents.read(this.ownedBy(id, ownerId))
  }

  /**
   * `tables` and `suggestions` are Mixed in the schema; the real shape is guaranteed at the
   * edge by the validator (Zod), so here we just return what was stored.
   */
  private readTables(document: ImportPlan): PlanTable[] {
    if (!Array.isArray(document.tables)) return []
    return document.tables
  }

  private readSuggestions(
    document: ImportPlan,
  ): Record<string, FieldSuggestion[]> {
    if (!document.suggestions) return {}
    return document.suggestions
  }

  private readWorkspace(document: ImportPlan): string | null {
    if (!document.targetWorkspace) return null
    return String(document.targetWorkspace)
  }

  private toView(document: ImportPlan): MigrationPlanView {
    return {
      _id: String(document._id),
      sourceConnectionId: String(document.sourceConnectionId),
      targetWorkspace: this.readWorkspace(document),
      mode: 'merge',
      errorThreshold: document.errorThreshold,
      tables: this.readTables(document),
      suggestions: this.readSuggestions(document),
      createdAt: document.createdAt.toISOString(),
      updatedAt: (document.updatedAt ?? document.createdAt).toISOString(),
    }
  }
}
