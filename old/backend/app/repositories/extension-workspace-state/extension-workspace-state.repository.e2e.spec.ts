import { EXTENSION_TYPE } from '@lowcodejs/shared'
import type { Extension as ExtensionRecord } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { Extension } from '#domain/extension/extension.entity'
import { ExtensionMemoryRepository } from '#repositories/extension/extension.memory.repository'
import { stores } from '#tests/stores-fixtures'

import { ExtensionWorkspaceStateMemoryRepository } from './extension-workspace-state.memory.repository'
import ExtensionWorkspaceStateMongoRepository from './extension-workspace-state.mongo.repository'
import type { ExtensionWorkspaceStateRepository } from './extension-workspace-state.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): ExtensionWorkspaceStateRepository =>
    getInstanceByToken<ExtensionWorkspaceStateRepository>(
      ExtensionWorkspaceStateMongoRepository,
    ),
  memory: (): ExtensionWorkspaceStateRepository =>
    new ExtensionWorkspaceStateMemoryRepository(),
} satisfies Record<string, () => ExtensionWorkspaceStateRepository>

/** A catalog entry (never stored: the state only needs its id and default). */
function catalog(pkg: string): Extension {
  return Extension.register({
    id: new ObjectId().toHexString(),
    pkg,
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
    manifestSnapshot: {},
    requires: {},
    permissions: { view: [] },
  })
}

/** The catalog entries as the listings answer them. */
async function readModels(
  extensions: ReadonlyArray<Extension>,
): Promise<ExtensionRecord[]> {
  const catalogs = new ExtensionMemoryRepository()
  for (const extension of extensions) await catalogs.create(extension)
  return catalogs.listCatalog({})
}

describe.each(Object.entries(IMPLEMENTATIONS))(
  'ExtensionWorkspaceStateRepository (%s)',
  (_name, make) => {
    let states: ExtensionWorkspaceStateRepository

    beforeEach(async () => {
      await stores.extensionWorkspaceStates.collection().deleteMany({})
      states = make()
    })

    it('without a decision, the state is the factory default', async () => {
      const core = catalog('core')
      const app = catalog('apps')

      expect((await states.findFor(core)).snapshot()).toEqual({
        extension: core.id,
        enabled: true,
        tableScope: { mode: 'none', tableIds: [] },
        tableSettings: {},
      })
      const planes = await states.planesOf(await readModels([core, app]))
      expect(planes.get(core.id)?.enabled).toBe(true)
      expect(planes.get(app.id)?.enabled).toBe(false)
    })

    it('save upserts the decision, and the next save replaces it', async () => {
      const app = catalog('apps')
      const state = await states.findFor(app)
      state.switchTo(true, { available: true, plugin: true })
      state.scopeTo(
        { mode: 'specific', tableIds: ['t1', 't2'] },
        { supportsScopeAll: false },
      )
      state.configureTable('t1', { a: 1 })
      await states.save(state)

      const again = await states.findFor(app)
      again.bindTables(['t3'])
      await states.save(again)

      expect((await states.findFor(app)).snapshot()).toEqual({
        extension: app.id,
        enabled: true,
        tableScope: { mode: 'specific', tableIds: ['t1', 't2', 't3'] },
        tableSettings: { t1: { a: 1 } },
      })
      const planes = await states.planesOf(await readModels([app]))
      expect(planes.get(app.id)).toEqual({
        enabled: true,
        tableScope: { mode: 'specific', tableIds: ['t1', 't2', 't3'] },
        tableSettings: { t1: { a: 1 } },
      })
    })

    it('forgetTable takes the table out of every state', async () => {
      const a = catalog('apps')
      const b = catalog('more')
      for (const extension of [a, b]) {
        const state = await states.findFor(extension)
        state.scopeTo(
          { mode: 'specific', tableIds: ['t1', 't2'] },
          { supportsScopeAll: false },
        )
        state.configureTable('t1', {})
        state.configureTable('t2', {})
        await states.save(state)
      }

      await states.forgetTable('t1')

      for (const extension of [a, b]) {
        const { tableScope, tableSettings } = (
          await states.findFor(extension)
        ).snapshot()
        expect(tableScope).toEqual({ mode: 'specific', tableIds: ['t2'] })
        expect(tableSettings).toEqual({ t2: {} })
      }
    })
  },
)
