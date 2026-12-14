import { Queue } from 'bullmq'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import type { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import MailQueueService from '#services/mail-queue/mail-queue.service'
import SettingService from '#services/setting/setting.service'
import { kernel } from '#start/kernel'
import { createIsolatedWorkspace } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserWithPassword } from '#tests/user-seed-fixtures'

describe('E2E Request Code Controller', () => {
  beforeEach(() => resetSuite(stores.validationTokens))

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('POST /authentication/recovery/request-code', () => {
    it('must request the recovery code successfully', async () => {
      await seedUserWithPassword()

      const response = await supertest(kernel.server)
        .post('/authentication/recovery/request-code')
        .send({
          email: 'test@example.com',
        })

      expect(response.statusCode).toBe(204)
    })

    it('stores the code as HMAC, and the e-mail code still validates (S1)', async () => {
      // The code was in clear text: whoever reads the database (backup, replica) got into
      // any account with a pending recovery. A digits-only code, without a key, would fall
      // to offline brute force, so the hash is an HMAC with a server key.
      const { user } = await seedUserWithPassword()
      const queue = getInstanceByToken<MailQueueContract>(MailQueueService)
      const enqueue = vi.spyOn(queue, 'enqueueAccountEmail')

      await supertest(kernel.server)
        .post('/authentication/recovery/request-code')
        .send({ email: user.email })

      const sent = enqueue.mock.calls[0]?.[0]?.data
      let code = ''
      if (sent && typeof sent.code === 'string') code = sent.code
      const stored = await stores.validationTokens
        .collection()
        .findOne({ user: user._id })

      expect(code).toMatch(/^\d+$/)
      expect(stored?.code).toMatch(/^[0-9a-f]{64}$/)
      expect(stored?.code).not.toBe(code)

      const validated = await supertest(kernel.server)
        .post('/authentication/recovery/validate-code')
        .send({ email: user.email, code })

      expect(validated.statusCode).toBe(200)
    })

    it('answers the same for an e-mail that does not exist, without storing a token', async () => {
      const response = await supertest(kernel.server)
        .post('/authentication/recovery/request-code')
        .send({ email: 'ninguem@example.com' })

      // The 404 from before turned the route into a registration checker.
      expect(response.statusCode).toBe(204)
      expect(
        await stores.validationTokens.collection().countDocuments({}),
      ).toBe(0)
    })

    it('must answer 429 on the sixth call for the same ip+email', async () => {
      // A new e-mail on each run: the quota lives in Redis, which is not recreated
      // between suite runs.
      const email = `spam-${Date.now()}@example.com`

      const attempt = async (): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post('/authentication/recovery/request-code')
          .send({ email })

      for (let index = 0; index < 5; index++) {
        expect((await attempt()).statusCode).toBe(204)
      }

      const blocked = await attempt()

      expect(blocked.statusCode).toBe(429)
      expect(blocked.body.code).toBe('TOO_MANY_REQUESTS')
      expect(blocked.headers['retry-after']).toBeDefined()
    })
  })

  describe('SMTP plane of account e-mails', () => {
    const INSTALLATION_HOST = 'smtp.installation.invalid'
    const WORKSPACE_HOST = 'smtp.workspace-admin.invalid'
    const DEFAULT_HOST = 'smtp.default-workspace.invalid'

    afterEach(async () => {
      // The default workspace and the installation SMTP are shared by the run.
      await stores.workspaces
        .collection()
        .updateMany({}, { $set: { isDefault: false } })
      const setting = getInstanceByToken<SettingService>(SettingService)
      await TenantScope.runInInstallationScope(() =>
        setting.updateCurrent({ EMAIL_PROVIDER_HOST: null }),
      )
    })

    /**
     * Workspace W with its own SMTP, set by whoever holds MANAGE_SETTINGS in
     * W, and an installation SMTP that is different from it.
     */
    async function workspaceWithOwnSmtp(): Promise<{
      _id: string
      slug: string
      dataDatabase: string
    }> {
      const { workspace } = await createIsolatedWorkspace({
        slug: `smtp-${Date.now()}`,
        permissionSlugs: [],
      })
      const setting = getInstanceByToken<SettingService>(SettingService)
      await TenantScope.runInInstallationScope(() =>
        setting.updateCurrent({ EMAIL_PROVIDER_HOST: INSTALLATION_HOST }),
      )
      await TenantScope.runWithWorkspaceScope(workspace, () =>
        setting.updateCurrent({ EMAIL_PROVIDER_HOST: WORKSPACE_HOST }),
      )
      return workspace
    }

    /** The SMTP host the email worker would use for a queued job. */
    async function smtpHostOf(call: unknown[] | undefined): Promise<unknown> {
      const data: unknown = call?.[1]
      const workspace = Reflect.get(Object(data), 'workspace')
      const setting = getInstanceByToken<SettingService>(SettingService)
      const current = await TenantScope.runInPlane(workspace, () =>
        setting.current(),
      )
      return current.EMAIL_PROVIDER_HOST
    }

    it('anonymous request-code with x-workspace sends through the installation SMTP when it has one', async () => {
      // A workspace admin pointed W's SMTP at their own server; the code of an
      // installation-global account went out through it and the account,
      // MASTER included, was taken over.
      const workspace = await workspaceWithOwnSmtp()
      const { user } = await seedUserWithPassword()
      const add = vi.spyOn(Queue.prototype, 'add')

      const response = await supertest(kernel.server)
        .post('/authentication/recovery/request-code')
        .set('x-workspace', workspace.slug)
        .send({ email: user.email })

      expect(response.statusCode).toBe(204)
      expect(add).toHaveBeenCalledTimes(1)
      expect(add.mock.calls[0]?.[1]).toEqual(
        expect.objectContaining({ template: 'recovery-code', workspace: null }),
      )
      expect(await smtpHostOf(add.mock.calls[0])).toBe(INSTALLATION_HOST)
    })

    it('without installation SMTP it falls back to the default workspace, never the requested one', async () => {
      // Installations that skipped SMTP in setup configure it in the default
      // workspace (/settings runs there); their recovery keeps working.
      const attacker = await workspaceWithOwnSmtp()
      const { workspace: fallback } = await createIsolatedWorkspace({
        slug: `padrao-${Date.now()}`,
        permissionSlugs: [],
      })
      const setting = getInstanceByToken<SettingService>(SettingService)
      await TenantScope.runInInstallationScope(() =>
        setting.updateCurrent({ EMAIL_PROVIDER_HOST: null }),
      )
      await TenantScope.runWithWorkspaceScope(fallback, () =>
        setting.updateCurrent({ EMAIL_PROVIDER_HOST: DEFAULT_HOST }),
      )
      await stores.workspaces
        .collection()
        .updateMany({}, { $set: { isDefault: false } })
      await stores.workspaces
        .collection()
        .updateOne({ _id: fallback._id }, { $set: { isDefault: true } })
      const { user } = await seedUserWithPassword()
      const add = vi.spyOn(Queue.prototype, 'add')

      const response = await supertest(kernel.server)
        .post('/authentication/recovery/request-code')
        .set('x-workspace', attacker.slug)
        .send({ email: user.email })

      expect(response.statusCode).toBe(204)
      expect(add.mock.calls[0]?.[1]).toEqual(
        expect.objectContaining({
          template: 'recovery-code',
          workspace: expect.objectContaining({ _id: fallback._id }),
        }),
      )
      expect(await smtpHostOf(add.mock.calls[0])).toBe(DEFAULT_HOST)
    })

    it('workspace notification e-mails still use the workspace SMTP', async () => {
      const workspace = await workspaceWithOwnSmtp()
      const queue = getInstanceByToken<MailQueueContract>(MailQueueService)
      const add = vi.spyOn(Queue.prototype, 'add')

      await TenantScope.runWithWorkspaceScope(workspace, () =>
        queue.enqueue({
          template: 'notification',
          data: {},
          to: ['member@example.com'],
          subject: 'Notification',
          locale: 'pt-BR',
        }),
      )

      expect(await smtpHostOf(add.mock.calls[0])).toBe(WORKSPACE_HOST)
    })
  })
})

describe('E2E Request Code refusals', () => {
  beforeEach(() => resetSuite(stores.validationTokens))

  it('answers 422 VALIDATION_ERROR for a malformed e-mail and writes no token', async () => {
    const before = await stores.validationTokens.collection().countDocuments({})

    const response = await supertest(kernel.server)
      .post('/authentication/recovery/request-code')
      .send({ email: 'nao-e-email' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('email')
    expect(await stores.validationTokens.collection().countDocuments({})).toBe(
      before,
    )
  })
})
