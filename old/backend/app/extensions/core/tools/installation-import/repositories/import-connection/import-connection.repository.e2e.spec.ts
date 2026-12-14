import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import type { SourceCapabilities } from '#extensions/core/tools/installation-import/ir.types'
import { stores } from '#tests/stores-fixtures'

import { ImportConnectionMemoryRepository } from './import-connection.memory.repository'
import ImportConnectionMongoRepository from './import-connection.mongo.repository'
import type { ImportConnectionRepository } from './import-connection.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): ImportConnectionRepository =>
    getInstanceByToken<ImportConnectionRepository>(
      ImportConnectionMongoRepository,
    ),
  memory: (): ImportConnectionRepository =>
    new ImportConnectionMemoryRepository(),
} satisfies Record<string, () => ImportConnectionRepository>

const ALICE = new ObjectId().toHexString()
const BOB = new ObjectId().toHexString()

const CAPABILITIES: SourceCapabilities = {
  hasWorkspaces: false,
  hasSeparateDataDatabase: false,
  hasNewPermissions: true,
  hasRelationshipDefinitions: true,
  migrationMarkers: [],
}

describe.each(Object.entries(IMPLEMENTATIONS))(
  'ImportConnectionRepository (%s)',
  (_name, make) => {
    let connections: ImportConnectionRepository

    beforeEach(async () => {
      await stores.importConnections.collection().deleteMany({})
      connections = make()
    })

    function inPlane<T>(callback: () => Promise<T>): Promise<T> {
      return TenantScope.runInInstallationScope(callback)
    }

    function seed(
      owner: string,
      systemDatabase = 'lowcode',
    ): ReturnType<ImportConnectionRepository['create']> {
      return inPlane(() =>
        connections.create({
          name: 'Origem',
          url: 'enc:sealed',
          systemDatabase,
          dataDatabase: null,
          capabilities: CAPABILITIES,
          lastTestedAt: new Date('2026-10-01T00:00:00Z'),
          owner,
        }),
      )
    }

    it('reads without the url, and with it only when asked', async () => {
      const created = await seed(ALICE)
      const id = String(created._id)

      const summary = await inPlane(() => connections.findOwned(id, ALICE))
      const full = await inPlane(() => connections.findOwnedWithUrl(id, ALICE))

      expect(summary).toMatchObject({
        name: 'Origem',
        systemDatabase: 'lowcode',
      })
      expect(summary).not.toHaveProperty('url')
      expect(full).toMatchObject({ url: 'enc:sealed' })
      expect(await inPlane(() => connections.findOwned(id, BOB))).toBeNull()
      expect(
        await inPlane(() => connections.findOwnedWithUrl(id, BOB)),
      ).toBeNull()
    })

    it('lists the owner connections, and by system database with the url', async () => {
      await seed(ALICE, 'lowcode')
      await seed(ALICE, 'outro')
      await seed(BOB, 'lowcode')

      const owned = await inPlane(() => connections.listOwned(ALICE))
      const forDatabase = await inPlane(() =>
        connections.listOwnedForDatabase(ALICE, 'lowcode'),
      )

      expect(owned).toHaveLength(2)
      expect(forDatabase).toHaveLength(1)
      expect(forDatabase[0]).toMatchObject({ url: 'enc:sealed' })
    })

    it('refresh writes the new test of the connection', async () => {
      const created = await seed(ALICE)

      const refreshed = await inPlane(() =>
        connections.refresh(String(created._id), {
          name: 'Origem 2',
          url: 'enc:other',
          dataDatabase: 'dados',
          capabilities: CAPABILITIES,
          lastTestedAt: new Date('2026-10-02T00:00:00Z'),
        }),
      )

      expect(refreshed).toMatchObject({
        name: 'Origem 2',
        dataDatabase: 'dados',
      })
      expect(
        await inPlane(() =>
          connections.findOwnedWithUrl(String(created._id), ALICE),
        ),
      ).toMatchObject({ url: 'enc:other' })
    })
  },
)

/**
 * F7-09: the connection keeps the source credential, and it was global to the installation:
 * registered in one environment, it was reachable from any other. Now it is scoped
 * by the environment in which it was born, like the plan and the job that use it.
 */
describe('ImportConnectionRepository (mongo): environment scope', () => {
  beforeEach(async () => {
    await stores.importConnections.collection().deleteMany({})
  })

  it('the connection of one environment does not show up in another', async () => {
    const connections = IMPLEMENTATIONS.mongo()
    const planeA = {
      _id: new ObjectId().toHexString(),
      dataDatabase: 'dados-a',
      storagePrefix: 'a/',
    }
    const planeB = {
      _id: new ObjectId().toHexString(),
      dataDatabase: 'dados-b',
      storagePrefix: 'b/',
    }

    const created = await TenantScope.runWithWorkspaceScope(planeA, () =>
      connections.create({
        name: 'Origem',
        url: 'enc:sealed',
        systemDatabase: 'lowcode',
        dataDatabase: null,
        capabilities: CAPABILITIES,
        lastTestedAt: new Date('2026-10-01T00:00:00Z'),
        owner: ALICE,
      }),
    )
    const id = String(created._id)

    expect(
      await TenantScope.runWithWorkspaceScope(planeA, () =>
        connections.findOwnedWithUrl(id, ALICE),
      ),
    ).toMatchObject({ url: 'enc:sealed' })
    expect(
      await TenantScope.runWithWorkspaceScope(planeB, () =>
        connections.findOwnedWithUrl(id, ALICE),
      ),
    ).toBeNull()
    expect(
      await TenantScope.runWithWorkspaceScope(planeB, () =>
        connections.listOwned(ALICE),
      ),
    ).toEqual([])
    expect(
      await TenantScope.runInInstallationScope(() =>
        connections.findOwned(id, ALICE),
      ),
    ).toBeNull()
  })
})
