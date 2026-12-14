import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import WorkspaceMongoRepository from '#repositories/workspace/workspace.mongo.repository'
import type { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser, cleanDatabase } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Workspace Set Default Controller', () => {
  beforeEach(() => cleanDatabase())

  describe('PATCH /workspaces/:_id/default', () => {
    it('404 WORKSPACE_NOT_FOUND for a non-existent environment', async () => {
      const master = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/workspaces/507f1f77bcf86cd799439011/default')
        .set('Cookie', master.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).patch(
        '/workspaces/507f1f77bcf86cd799439011/default',
      )

      expect(response.statusCode).toBe(401)
    })

    it('422 VALIDATION_ERROR for a malformed id', async () => {
      const master = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/workspaces/nao-e-id/default')
        .set('Cookie', master.cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('an archived environment does not become the default: 404 WORKSPACE_NOT_FOUND', async () => {
      const master = await createAuthenticatedUser()
      const created = await supertest(kernel.server)
        .post('/workspaces')
        .set('Cookie', master.cookies)
        .send({ name: 'Arquivado', slug: 'padrao-arquivado' })
      await supertest(kernel.server)
        .patch(`/workspaces/${created.body._id}/archive`)
        .set('Cookie', master.cookies)
        .expect(204)

      const response = await supertest(kernel.server)
        .patch(`/workspaces/${created.body._id}/default`)
        .set('Cookie', master.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
    })

    it('the new default keeps database and prefix, refuses deletion and marking again is idempotent', async () => {
      const master = await createAuthenticatedUser()
      const created = await supertest(kernel.server)
        .post('/workspaces')
        .set('Cookie', master.cookies)
        .send({ name: 'Novo padrao', slug: 'novo-padrao' })
      const mark = (): supertest.Test =>
        supertest(kernel.server)
          .patch(`/workspaces/${created.body._id}/default`)
          .set('Cookie', master.cookies)

      const first = await mark()
      const again = await mark()

      expect(first.statusCode).toBe(200)
      expect(again.statusCode).toBe(200)
      const stored = await stores.workspaces
        .collection()
        .findOne({ slug: 'novo-padrao' })
      expect(stored?.dataDatabase).toBe(created.body.dataDatabase)
      expect(stored?.storagePrefix).toBe(created.body.storagePrefix)
      expect(
        await stores.workspaces
          .collection()
          .countDocuments({ isDefault: true }),
      ).toBe(1)
      const removal = await supertest(kernel.server)
        .patch(`/workspaces/${created.body._id}/archive`)
        .set('Cookie', master.cookies)
      expect(removal.statusCode).toBe(409)
      expect(removal.body.code).toBe('WORKSPACE_IS_DEFAULT')
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('changing the default moves the mark and never leaves the installation without one', async () => {
    const { alpha } = await makeIsolationPair()
    const master = await createAuthenticatedUser()

    // The suite environment starts as the default; alpha is the target of the change.
    await stores.workspaces
      .collection()
      .updateOne({ _id: master.workspace._id }, { $set: { isDefault: true } })

    const response = await supertest(kernel.server)
      .patch(`/workspaces/${alpha.workspace._id}/default`)
      .set('Cookie', master.cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body.isDefault).toBe(true)

    const defaults = await stores.workspaces
      .collection()
      .find({ isDefault: true })
      .toArray()
    expect(defaults).toHaveLength(1)
    expect(defaults[0]?._id.toString()).toBe(alpha.workspace._id)
  })

  it('gives the default back to the previous workspace when marking the new one fails', async () => {
    const { alpha } = await makeIsolationPair()
    const master = await createAuthenticatedUser()

    await stores.workspaces
      .collection()
      .updateOne({ _id: master.workspace._id }, { $set: { isDefault: true } })

    // The first `save` unmarks the previous default; the second, marking
    // alpha, fails.
    const workspaces = getInstanceByToken<WorkspaceRepository>(
      WorkspaceMongoRepository,
    )
    const save = workspaces.save.bind(workspaces)
    const failing = vi
      .spyOn(workspaces, 'save')
      .mockImplementationOnce(save)
      .mockRejectedValueOnce(new Error('save failed on purpose'))
    const response = await supertest(kernel.server)
      .patch(`/workspaces/${alpha.workspace._id}/default`)
      .set('Cookie', master.cookies)
    failing.mockRestore()

    expect(response.statusCode).toBe(500)
    expect(response.body.code).toBe('ADMINISTRATOR_WORKSPACE_SET_DEFAULT_ERROR')

    const defaults = await stores.workspaces
      .collection()
      .find({ isDefault: true })
      .toArray()
    expect(defaults).toHaveLength(1)
    expect(defaults[0]?._id.toString()).toBe(master.workspace._id)
  })

  it('the environment admin does not change the default, that is instance authority', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/default`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(403)
  })
})
