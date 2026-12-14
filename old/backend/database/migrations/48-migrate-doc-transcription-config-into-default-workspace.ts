/**
 * Migration: moves the document transcriber config into the default workspace.
 *
 * `doc-transcription-config.model.ts` was left without the `ScopedCollection` scope, and the
 * config holds `apiUrl`, `apiKey` and the document types: a single credential
 * for every customer of the installation.
 *
 * The plugin alone was not enough. The `_id` was the literal `singleton`, and with the
 * collection scoped two workspaces would collide on the same primary key. The `_id`
 * became the **plane**: the workspace id, or `singleton` in the installation. That is
 * why there is no `updateMany` here — the old document must **change its `_id`**,
 * and `_id` is immutable in Mongo, so it is reinserted with the new key and the
 * old one is removed.
 *
 * Idempotent: without the `singleton` document (new installation, or migration already
 * applied) it is a no-op. Marker in the instance Setting:
 *   - MIGRATION_DOC_TRANSCRIPTION_DEFAULT_WORKSPACE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/48-migrate-doc-transcription-config-into-default-workspace.ts
 *   Prod: node database/migrations/48-migrate-doc-transcription-config-into-default-workspace.js
 */

import { DefaultWorkspace } from './_shared.default-workspace'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Ambiente padrão: config da transcrição de documentos'

const COLLECTION = 'doc_transcription_config'

const LEGACY_ID = 'singleton'

/**
 * The driver assumes `_id: ObjectId` when the collection is untyped, and here it
 * is text. The `index signature` lets the rest of the document through without
 * redeclaring the config schema just to move it.
 */
type ConfigDocument = { _id: string; [key: string]: unknown }

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_DOC_TRANSCRIPTION_DEFAULT_WORKSPACE_AT',
  async run({ db, logger }): Promise<string> {
    const { workspaceId } = await DefaultWorkspace.readDefaultWorkspace(db)

    if (!workspaceId) {
      return 'sem ambiente padrão: instalação nova, nada a mover'
    }

    const collection = db.collection<ConfigDocument>(COLLECTION)
    const legacy = await collection.findOne({ _id: LEGACY_ID })

    if (!legacy) {
      return 'sem configuração da instalação: nada a mover'
    }

    const targetId = String(workspaceId)
    const existing = await collection.findOne({ _id: targetId })

    // A config already written inside the default workspace: the installation plane's one is the
    // old one, and overwriting would lose the newer one. The legacy document goes away.
    if (existing) {
      await collection.deleteOne({ _id: LEGACY_ID })
      logger.item('ambiente padrão já tinha config; documento legado removido')
      return 'config do ambiente padrão preservada'
    }

    const { _id: _legacyId, ...rest } = legacy

    await collection.insertOne({
      ...rest,
      _id: targetId,
      workspace: workspaceId,
    })
    await collection.deleteOne({ _id: LEGACY_ID })

    logger.item(`config movida para o ambiente ${targetId}`)

    return 'config da transcrição movida para o ambiente padrão'
  },
})
