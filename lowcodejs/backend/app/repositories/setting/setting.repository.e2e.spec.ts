import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { stores } from '#tests/stores-fixtures'

import { SettingMemoryRepository } from './setting.memory.repository'
import SettingMongoRepository from './setting.mongo.repository'
import type { SettingRepository } from './setting.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): SettingRepository =>
    getInstanceByToken<SettingRepository>(SettingMongoRepository),
  memory: (): SettingRepository => new SettingMemoryRepository(),
} satisfies Record<string, () => SettingRepository>

describe.each(Object.entries(IMPLEMENTATIONS))(
  'SettingRepository (%s)',
  (_name, make) => {
    let settings: SettingRepository
    const workspace = new ObjectId().toHexString()

    beforeEach(async () => {
      await stores.settings.collection().deleteMany({})
      settings = make()
    })

    it('reads nothing before there is a document', async () => {
      expect(await settings.findInstance()).toBeNull()
      expect(await settings.findInstanceState()).toBeNull()
      expect(await settings.isSetupCompleted()).toBe(false)
      expect(await settings.storedDataDriver()).toBeNull()
    })

    it('ensureFor creates the plane document with the defaults', async () => {
      const created = await settings.ensureFor(workspace)

      expect(created).toMatchObject({
        workspace,
        STORAGE_DRIVER: 'local',
        PAGINATION_PER_PAGE: 20,
      })
      expect(await settings.findForWorkspace(workspace)).toMatchObject({
        workspace,
      })
      expect(await settings.findInstance()).toBeNull()
    })

    it('updateFor writes on the plane and keeps the secrets as given', async () => {
      await settings.updateFor(null, {
        SYSTEM_NAME: 'Acme',
        EMAIL_PROVIDER_PASSWORD: 'enc:v2:x',
      })

      const stored = await settings.findInstance()
      expect(stored).toMatchObject({
        SYSTEM_NAME: 'Acme',
        EMAIL_PROVIDER_PASSWORD: 'enc:v2:x',
      })
      expect(await settings.findForWorkspace(workspace)).toBeNull()
    })

    it('the wizard state reads the defaults of an old document', async () => {
      await settings.ensureInstance()

      const state = await settings.findInstanceState()

      expect(state?.setupStep).toBe('admin')
      expect(state?.setupCompleted).toBe(false)
    })

    it('saveSetupProgress writes the next step and the end', async () => {
      await settings.saveSetupProgress({ SETUP_CURRENT_STEP: 'name' })
      expect((await settings.findInstanceState())?.setupStep).toBe('name')

      const done = await settings.saveSetupProgress({
        SETUP_CURRENT_STEP: null,
        SETUP_COMPLETED: true,
      })
      expect(done.setupCompleted).toBe(true)
      expect(await settings.isSetupCompleted()).toBe(true)
    })

    it('claimAdminStep lets only one claim pass', async () => {
      const first = await settings.claimAdminStep('name')
      const second = await settings.claimAdminStep('name')

      expect(first?.setupStep).toBe('name')
      expect(second).toBeNull()
    })

    it('claimDataDriver writes only where there is no choice', async () => {
      await settings.ensureInstance()

      expect((await settings.claimDataDriver('mongo'))?.dataDriver).toBe(
        'mongo',
      )
      expect(await settings.claimDataDriver('postgres')).toBeNull()
      expect(await settings.storedDataDriver()).toBe('mongo')
    })

    it('claimDataDriver without a document claims nothing', async () => {
      expect(await settings.claimDataDriver('mongo')).toBeNull()

      await settings.recordDataDriver('mongo')
      expect(await settings.storedDataDriver()).toBe('mongo')
    })

    it('inheritInstanceInto copies the installation, never its state', async () => {
      await settings.updateFor(null, {
        SYSTEM_NAME: 'Acme',
        EMAIL_PROVIDER_PASSWORD: 'enc:v2:x',
        SETUP_COMPLETED: true,
        DATA_DRIVER: 'mongo',
      })

      await settings.inheritInstanceInto(workspace)

      expect(await settings.findForWorkspace(workspace)).toMatchObject({
        SYSTEM_NAME: 'Acme',
        EMAIL_PROVIDER_PASSWORD: 'enc:v2:x',
        SETUP_COMPLETED: false,
        DATA_DRIVER: null,
      })
    })

    it('inheritInstanceInto keeps what the workspace already stores', async () => {
      // A document born by upsert stores the definition defaults too.
      await settings.updateFor(workspace, { LOCALE: 'en-us' })
      await settings.updateFor(null, {
        SYSTEM_NAME: 'Acme',
        LOCALE: 'pt-br',
        EMAIL_PROVIDER_HOST: 'smtp.exemplo.com',
      })

      await settings.inheritInstanceInto(workspace)

      expect(await settings.findForWorkspace(workspace)).toMatchObject({
        LOCALE: 'en-us',
        SYSTEM_NAME: 'LowCodeJs',
        // A stored `null` is a gap, and it is filled.
        EMAIL_PROVIDER_HOST: 'smtp.exemplo.com',
      })
    })

    it('completeExistingInstallation stamps Mongo only on a new document', async () => {
      await settings.recordDataDriver('postgres')

      await settings.completeExistingInstallation()

      expect(await settings.isSetupCompleted()).toBe(true)
      expect(await settings.storedDataDriver()).toBe('postgres')
    })

    it('completeExistingInstallation on a fresh installation is Mongo', async () => {
      await settings.completeExistingInstallation()

      expect(await settings.storedDataDriver()).toBe('mongo')
      expect((await settings.findInstanceState())?.setupStep).toBeNull()
    })

    it('deleteForWorkspace removes only that plane', async () => {
      await settings.ensureFor(workspace)
      await settings.ensureInstance()

      await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        settings.deleteForWorkspace(workspace),
      )

      expect(await settings.findForWorkspace(workspace)).toBeNull()
      expect(await settings.findInstanceState()).not.toBeNull()
    })
  },
)
