import type { ExtensionWorkspaceState as ExtensionWorkspaceStateRecord } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { ExtensionWorkspaceState } from '#domain/extension-workspace-state/extension-workspace-state.entity'
import { EXTENSION_WORKSPACE_STATE_MODEL } from '#models/extension-workspace-state'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import { ExtensionWorkspaceStateRepository } from './extension-workspace-state.repository'

/**
 * The `extension-workspace-states` collection, scoped to the workspace.
 * Private to the repository: nothing outside sees the collection
 * (`backend-fastify.md` §4).
 */
class ExtensionWorkspaceStateDocuments extends MongoDocuments<ExtensionWorkspaceStateRecord> {
  constructor() {
    super(Database.systemDb, EXTENSION_WORKSPACE_STATE_MODEL)
  }
}

@Service()
export default class ExtensionWorkspaceStateMongoRepository extends ExtensionWorkspaceStateRepository {
  private readonly documents = new ExtensionWorkspaceStateDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  /**
   * `$set` of the whole plane with `upsert`: the collection adds the
   * workspace stamp and the defaults to the document the first decision
   * creates.
   */
  async save(state: ExtensionWorkspaceState): Promise<void> {
    const { extension, enabled, tableScope, tableSettings } = state.snapshot()
    await this.collection().updateOne(
      { extension },
      { $set: { enabled, tableScope, tableSettings } },
      { upsert: true },
    )
  }

  /**
   * One update for every state of the workspace: the event that calls it is
   * published inside the request that removed the table, so only that
   * workspace (the only one that can hold the id) is touched.
   */
  async forgetTable(tableId: string): Promise<void> {
    await this.collection().updateMany(
      {
        $or: [
          { 'tableScope.tableIds': tableId },
          { [`tableSettings.${tableId}`]: { $exists: true } },
        ],
      },
      {
        $pull: { 'tableScope.tableIds': tableId },
        $unset: { [`tableSettings.${tableId}`]: '' },
      },
    )
  }

  protected async listLive(
    extensionIds: ReadonlyArray<string>,
  ): Promise<ExtensionWorkspaceStateRecord[]> {
    const docs = await this.collection()
      .find({ extension: { $in: [...extensionIds] }, trashed: false })
      .toArray()
    return this.documents.entities(docs)
  }

  protected async findStored(
    extensionId: string,
  ): Promise<ExtensionWorkspaceState | null> {
    const doc = await this.collection().findOne({ extension: extensionId })
    if (!doc) return null
    const stored = this.documents.entity(doc)
    return ExtensionWorkspaceState.of(String(stored.extension), stored)
  }
}
