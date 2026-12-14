import { DATA_DRIVER, type DataDriver } from '@lowcodejs/shared'
import type {
  Setting as SettingRecord,
  SettingPatch,
  SetupStep,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document } from 'mongodb'

import type { SetupProgress } from '#domain/setting/setting.entity'
import { Setting } from '#domain/setting/setting.entity'
import { SETTING_MODEL } from '#models/setting'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import { SettingRepository } from './setting.repository'

/**
 * The `settings` collection. Private to the repository: nothing outside sees
 * the collection (`backend-fastify.md` §4).
 */
class SettingDocuments extends MongoDocuments<SettingRecord> {
  constructor() {
    super(Database.systemDb, SETTING_MODEL)
  }
}

/** Fields a copy from the installation never carries. */
const NEVER_INHERITED: ReadonlySet<string> = new Set([
  '_id',
  'workspace',
  'createdAt',
  'updatedAt',
])

@Service()
export default class SettingMongoRepository extends SettingRepository {
  private readonly documents = new SettingDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  /** The stored document with the six secrets, as `includeHidden` read it. */
  private withSecrets(document: Document): SettingRecord {
    return this.documents.entityWithHidden(document)
  }

  private state(document: Document): Setting {
    return Setting.restore(this.documents.entity(document))
  }

  async findInstance(): Promise<SettingRecord | null> {
    const document = await this.collection().findOne(
      { workspace: null },
      { includeHidden: true },
    )
    if (!document) return null
    return this.withSecrets(document)
  }

  async findForWorkspace(workspaceId: string): Promise<SettingRecord | null> {
    const document = await this.collection().findOne(
      { workspace: workspaceId },
      { includeHidden: true },
    )
    if (!document) return null
    return this.withSecrets(document)
  }

  async ensureFor(workspace: string | null): Promise<SettingRecord> {
    const document = await this.collection().findOneAndUpdate(
      { workspace },
      { $setOnInsert: { workspace } },
      { upsert: true, includeHidden: true },
    )
    if (!document) throw new Error('Setting: upsert sem leitura')
    return this.withSecrets(document)
  }

  async updateFor(
    workspace: string | null,
    patch: SettingPatch,
  ): Promise<SettingRecord> {
    const document = await this.collection().findOneAndUpdate(
      { workspace },
      { $set: patch, $setOnInsert: { workspace } },
      { upsert: true, includeHidden: true },
    )
    if (!document) throw new Error('Setting: upsert sem leitura')
    return this.withSecrets(document)
  }

  async findInstanceState(): Promise<Setting | null> {
    const document = await this.collection().findOne({ workspace: null })
    if (!document) return null
    return this.state(document)
  }

  async isSetupCompleted(): Promise<boolean> {
    const document = await this.collection().findOne({ workspace: null })
    return this.documents.entityOrNull(document)?.SETUP_COMPLETED ?? false
  }

  async storedDataDriver(): Promise<DataDriver | null> {
    const document = await this.collection().findOne(
      { workspace: null },
      { projection: { DATA_DRIVER: 1 } },
    )
    return this.documents.entityOrNull(document)?.DATA_DRIVER ?? null
  }

  async ensureInstance(): Promise<void> {
    await this.collection().updateOne(
      { workspace: null },
      { $setOnInsert: {} },
      { upsert: true },
    )
  }

  async saveSetupProgress(progress: SetupProgress): Promise<Setting> {
    const document = await this.collection().findOneAndUpdate(
      { workspace: null },
      { $set: { ...progress } },
      { upsert: true },
    )
    if (!document) throw new Error('Setting: upsert sem leitura')
    return this.state(document)
  }

  async claimAdminStep(next: SetupStep | null): Promise<Setting | null> {
    await this.ensureInstance()

    const claimed = await this.collection().findOneAndUpdate(
      {
        workspace: null,
        SETUP_COMPLETED: { $ne: true },
        // `null` also matches the old document without the step stored,
        // which the definition reads as `admin`.
        $or: [{ SETUP_CURRENT_STEP: 'admin' }, { SETUP_CURRENT_STEP: null }],
      },
      { $set: { SETUP_CURRENT_STEP: next } },
      { returnDocument: 'after' },
    )
    if (!claimed) return null
    return this.state(claimed)
  }

  async claimDataDriver(driver: DataDriver): Promise<Setting | null> {
    const document = await this.collection().findOneAndUpdate(
      { workspace: null, DATA_DRIVER: null },
      { $set: { DATA_DRIVER: driver } },
      { upsert: false },
    )
    if (!document) return null
    return this.state(document)
  }

  async recordDataDriver(driver: DataDriver): Promise<void> {
    const document = await this.collection().findOneAndUpdate(
      { workspace: null },
      { $set: { DATA_DRIVER: driver } },
      { upsert: true },
    )
    if (!document) throw new Error('Setting: upsert sem leitura')
  }

  async inheritInstanceInto(workspaceId: string): Promise<void> {
    // Sequentially, not `Promise.all`: inside a transaction the session does not
    // accept parallel operations (_doc-lib/mongodb.md#crud/transactions).
    const instance = await this.collection().findOne(
      { workspace: null },
      { includeHidden: true },
    )
    const current = await this.collection().findOne(
      { workspace: workspaceId },
      { includeHidden: true },
    )
    if (!instance) return

    // The stored value, sealed secrets included: the AAD of a Setting secret
    // is only the key name, so the copied ciphertext opens on the workspace
    // document exactly as it did on the installation one.
    const patch: Document = {}
    for (const [key, value] of Object.entries<unknown>(instance)) {
      if (NEVER_INHERITED.has(key)) continue
      if (Setting.isInstanceOnly(key) || Setting.isInstallationTheme(key))
        continue
      if (value === null || value === undefined) continue
      if (current?.[key] !== null && current?.[key] !== undefined) continue
      patch[key] = value
    }
    if (Object.keys(patch).length === 0) return

    await this.collection().updateOne(
      { workspace: workspaceId },
      { $set: patch, $setOnInsert: { workspace: workspaceId } },
      { upsert: true },
    )
  }

  async completeExistingInstallation(): Promise<void> {
    await this.collection().findOneAndUpdate(
      { workspace: null },
      {
        $set: { SETUP_COMPLETED: true, SETUP_CURRENT_STEP: null },
        $setOnInsert: { DATA_DRIVER: DATA_DRIVER.MONGO },
      },
      { upsert: true, returnDocument: 'after' },
    )
  }

  async deleteForWorkspace(workspaceId: string): Promise<void> {
    // Both forms: a document written before the cast may hold the id as text.
    await this.collection().deleteMany({
      workspace: { $in: [workspaceId, new ObjectId(workspaceId)] },
    })
  }
}
