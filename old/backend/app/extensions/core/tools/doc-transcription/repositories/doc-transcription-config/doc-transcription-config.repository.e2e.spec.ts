import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { stores } from '#tests/stores-fixtures'

import { DocTranscriptionConfigMemoryRepository } from './doc-transcription-config.memory.repository'
import DocTranscriptionConfigMongoRepository from './doc-transcription-config.mongo.repository'
import type { DocTranscriptionConfigRepository } from './doc-transcription-config.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): DocTranscriptionConfigRepository =>
    getInstanceByToken<DocTranscriptionConfigRepository>(
      DocTranscriptionConfigMongoRepository,
    ),
  memory: (): DocTranscriptionConfigRepository =>
    new DocTranscriptionConfigMemoryRepository(),
} satisfies Record<string, () => DocTranscriptionConfigRepository>

const ALPHA = { _id: new ObjectId().toHexString(), dataDatabase: 'alpha' }
const BETA = { _id: new ObjectId().toHexString(), dataDatabase: 'beta' }

const DOCUMENT_TYPE = {
  id: 'cnh',
  name: 'CNH',
  description: null,
  responseFields: [{ key: 'numero', label: 'Número', type: 'string' as const }],
}

describe.each(Object.entries(IMPLEMENTATIONS))(
  'DocTranscriptionConfigRepository (%s)',
  (_name, make) => {
    let configs: DocTranscriptionConfigRepository

    beforeEach(async () => {
      await stores.docTranscriptionConfigs.collection().deleteMany({})
      configs = make()
    })

    it('answers null before the plane has a config', async () => {
      expect(
        await TenantScope.runInInstallationScope(() => configs.findCurrent()),
      ).toBe(null)
    })

    it('createCurrent makes the empty config, read back the same', async () => {
      const created = await TenantScope.runInInstallationScope(() =>
        configs.createCurrent(),
      )
      const found = await TenantScope.runInInstallationScope(() =>
        configs.findCurrent(),
      )

      const empty = {
        apiUrl: null,
        apiKey: null,
        model: null,
        documentTypes: [],
      }
      expect(created).toMatchObject(empty)
      expect(found).toMatchObject(empty)
    })

    it('saveCurrent creates the config when missing and merges later', async () => {
      await TenantScope.runInInstallationScope(() =>
        configs.saveCurrent({ apiUrl: 'https://a.example', apiKey: 'enc:x' }),
      )
      const saved = await TenantScope.runInInstallationScope(() =>
        configs.saveCurrent({ documentTypes: [DOCUMENT_TYPE] }),
      )

      expect(saved).toMatchObject({
        apiUrl: 'https://a.example',
        apiKey: 'enc:x',
        documentTypes: [DOCUMENT_TYPE],
      })
      expect(
        await TenantScope.runInInstallationScope(() => configs.findCurrent()),
      ).toMatchObject({ apiUrl: 'https://a.example', apiKey: 'enc:x' })
    })

    it('keeps one config per plane', async () => {
      await TenantScope.runWithWorkspaceScope(ALPHA, () =>
        configs.saveCurrent({ apiUrl: 'https://alpha.example' }),
      )
      await TenantScope.runWithWorkspaceScope(BETA, () =>
        configs.saveCurrent({ apiUrl: 'https://beta.example' }),
      )

      expect(
        await TenantScope.runWithWorkspaceScope(ALPHA, () =>
          configs.findCurrent(),
        ),
      ).toMatchObject({ apiUrl: 'https://alpha.example' })
      expect(
        await TenantScope.runWithWorkspaceScope(BETA, () =>
          configs.findCurrent(),
        ),
      ).toMatchObject({ apiUrl: 'https://beta.example' })
      expect(
        await TenantScope.runInInstallationScope(() => configs.findCurrent()),
      ).toBe(null)
    })
  },
)
