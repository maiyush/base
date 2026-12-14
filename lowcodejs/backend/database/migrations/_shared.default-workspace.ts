/**
 * The default workspace of the 36+ family of migrations: the id 36 writes to the
 * installation Setting and the `workspace: null -> id` stamp each collection
 * gets. The return messages stay with each migration.
 */

import type { Db, Document, UpdateOptions } from 'mongodb'

import type { TaskLogger } from '../runners/task-logger'

/** Installation Setting field with the `_id` of the default workspace (written by 36). */
export const DEFAULT_WORKSPACE_ID_FIELD = 'MIGRATION_DEFAULT_WORKSPACE_ID'

export class DefaultWorkspace {
  /**
   * The installation Setting (`workspace: null`, read raw) and the default workspace
   * id. Without an id, a new installation: nothing to stamp.
   */
  static async readDefaultWorkspace(db: Db): Promise<{
    instance: Document | null
    workspaceId: Document[string]
  }> {
    const instance = await db
      .collection('settings')
      .findOne({ workspace: null })
    const workspaceId: unknown = instance?.[DEFAULT_WORKSPACE_ID_FIELD]
    return { instance, workspaceId }
  }

  /** Stamps the workspace on the documents without a workspace. Returns how many changed. */
  static async stampWorkspace(
    db: Db,
    collection: string,
    workspaceId: unknown,
    options?: UpdateOptions,
  ): Promise<number> {
    const result = await db
      .collection(collection)
      .updateMany(
        { workspace: null },
        { $set: { workspace: workspaceId } },
        options,
      )
    return result.modifiedCount
  }

  /**
   * Per-workspace extension config (50, 51): the collection only exists after the
   * first saved config, so it checks existence first (`dropIndex` on a
   * missing collection throws), stamps the default workspace and drops the legacy
   * unique index that had no `workspace`.
   */
  static async stampAndDropLegacyIndex(
    db: Db,
    logger: TaskLogger,
    options: {
      collection: string
      legacyIndex: string
      messages: { absent: string; dropped: string; alreadyGone: string }
    },
  ): Promise<string> {
    const { collection: name, legacyIndex, messages } = options

    const exists = await db.listCollections({ name }).hasNext()
    if (!exists) return messages.absent

    const collection = db.collection(name)
    const read = await DefaultWorkspace.readDefaultWorkspace(db)
    const workspaceId: unknown = read.workspaceId

    if (workspaceId) {
      const stamped = await DefaultWorkspace.stampWorkspace(
        db,
        name,
        workspaceId,
      )
      logger.item(`${name}: ${stamped} carimbada(s)`)
    }

    if (!workspaceId) {
      logger.item('sem ambiente padrão: instalação nova, nada a carimbar')
    }

    const hasLegacy = await collection.indexExists(legacyIndex)

    if (hasLegacy) {
      await collection.dropIndex(legacyIndex)
      logger.item(`índice ${legacyIndex} derrubado`)
      return messages.dropped
    }

    return messages.alreadyGone
  }
}
