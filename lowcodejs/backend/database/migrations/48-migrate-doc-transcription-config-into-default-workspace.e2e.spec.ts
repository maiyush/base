import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'

/**
 * The transcription config was a singleton (`_id: 'singleton'`); it now belongs to
 * the default workspace (`_id` = workspace id), and the singleton goes away.
 */
describe('migration 48: transcription config into the default workspace', () => {
  it('moves the singleton into the workspace', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const workspace = new ObjectId()
    await MigrationScriptHelper.installationSetting({
      workspace: null,
      [DEFAULT_WORKSPACE_ID_FIELD]: workspace,
    })
    const configs = system.collection<{ _id: string; model?: string }>(
      'doc_transcription_config',
    )
    await configs.insertOne({ _id: 'singleton', model: 'm1' })

    const result = await MigrationScriptHelper.runMigrationScript(
      '48-migrate-doc-transcription-config-into-default-workspace',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(await configs.findOne({ _id: 'singleton' })).toBeNull()
    expect(await configs.findOne({ _id: String(workspace) })).toEqual({
      _id: String(workspace),
      model: 'm1',
      workspace,
    })
  })
})
