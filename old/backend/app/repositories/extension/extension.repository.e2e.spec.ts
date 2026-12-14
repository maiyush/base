import { EXTENSION_TYPE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import type { ExtensionManifest } from '#domain/extension/extension.entity'
import { stores } from '#tests/stores-fixtures'

import { ExtensionMemoryRepository } from './extension.memory.repository'
import ExtensionMongoRepository from './extension.mongo.repository'
import type { ExtensionRepository } from './extension.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): ExtensionRepository =>
    getInstanceByToken<ExtensionRepository>(ExtensionMongoRepository),
  memory: (): ExtensionRepository => new ExtensionMemoryRepository(),
} satisfies Record<string, () => ExtensionRepository>

function manifest(
  overrides: Partial<ExtensionManifest> = {},
): ExtensionManifest {
  return {
    pkg: 'apps',
    type: EXTENSION_TYPE.PLUGIN,
    extensionId: 'hello',
    name: 'Hello',
    description: null,
    version: '1.0.0',
    author: null,
    icon: null,
    image: null,
    slots: [],
    route: null,
    configRoute: null,
    submenu: null,
    manifestSnapshot: { id: 'hello' },
    requires: {},
    permissions: { view: [] },
    ...overrides,
  }
}

describe.each(Object.entries(IMPLEMENTATIONS))(
  'ExtensionRepository (%s)',
  (_name, make) => {
    let extensions: ExtensionRepository

    beforeEach(async () => {
      await stores.extensions.collection().deleteMany({})
      extensions = make()
    })

    it('register creates a disabled extension; core is born enabled', async () => {
      await extensions.register(manifest())
      await extensions.register(manifest({ pkg: 'core' }))

      const app = await extensions.findByKey(manifest())
      const core = await extensions.findByKey(manifest({ pkg: 'core' }))

      expect(app?.snapshot()).toMatchObject({
        name: 'Hello',
        enabled: false,
        available: true,
        tableScope: { mode: 'none', tableIds: [] },
        tableSettings: {},
        trashed: false,
      })
      expect(core?.snapshot().enabled).toBe(true)
    })

    it('register again refreshes the manifest and keeps the operator fields', async () => {
      await extensions.register(manifest({ pkg: 'core' }))
      await extensions.markUnavailableExcept([])

      await extensions.register(
        manifest({ pkg: 'core', name: 'Hello 2', version: '2.0.0' }),
      )

      const found = await extensions.findByKey(manifest({ pkg: 'core' }))
      expect(found?.snapshot()).toMatchObject({
        name: 'Hello 2',
        version: '2.0.0',
        available: true,
        enabled: true,
      })
      expect(
        await extensions.listCatalog({ availableOnly: false }),
      ).toHaveLength(1)
    })

    it('findLiveById and findLiveByKey find what was registered', async () => {
      await extensions.register(manifest())
      const registered = await extensions.findByKey(manifest())
      const id = registered?.id ?? ''

      expect((await extensions.findLiveById(id))?.snapshot()).toMatchObject({
        pkg: 'apps',
        extensionId: 'hello',
      })
      expect(await extensions.findLiveByKey(manifest())).toMatchObject({
        _id: id,
        manifestSnapshot: { id: 'hello' },
      })
      expect(await extensions.findLiveById(extensions.nextId())).toBeNull()
    })

    it('markUnavailableExcept turns the missing ones unavailable and counts them', async () => {
      await extensions.register(manifest({ extensionId: 'a' }))
      await extensions.register(manifest({ extensionId: 'b' }))
      await extensions.register(manifest({ extensionId: 'c' }))

      const changed = await extensions.markUnavailableExcept([
        manifest({ extensionId: 'b' }),
      ])

      expect(changed).toBe(2)
      const available = await extensions.listCatalog({ availableOnly: true })
      expect(available.map((extension) => extension.extensionId)).toEqual(['b'])
      expect(await extensions.markUnavailableExcept([])).toBe(1)
    })

    it('listCatalog sorts by package, type and name', async () => {
      await extensions.register(manifest({ pkg: 'b', name: 'Z' }))
      await extensions.register(
        manifest({ pkg: 'a', extensionId: 'y', name: 'Y' }),
      )
      await extensions.register(
        manifest({ pkg: 'a', extensionId: 'x', name: 'X' }),
      )

      const listed = await extensions.listCatalog({ liveOnly: true })

      expect(listed.map((extension) => extension.name)).toEqual(['X', 'Y', 'Z'])
    })
  },
)
