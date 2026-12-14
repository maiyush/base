import { LOGGER_ACTION_TYPE, ROLE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createOutsider,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedAuditLog } from '#tests/logger-seed-fixtures'
import { stores, orFail } from '#tests/stores-fixtures'
import { resetIsolationSuite } from '#tests/workspace-isolation-fixtures'

describe('E2E Logger Paginated Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.loggers)
  })

  describe('GET /logs/paginated', () => {
    it('pages the audit records with the user populated', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedAuditLog(user._id)
      await seedAuditLog(user._id, {
        action: LOGGER_ACTION_TYPE.UPDATE,
        object_id: 'row-2',
      })

      const response = await supertest(kernel.server)
        .get('/logs/paginated?page=1&perPage=10')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.meta.total).toBe(2)
      expect(response.body.data[0].user.email).toBe(user.email)
      expect(response.body.data[0].user).not.toHaveProperty('password')
    })

    it('filtra pelas acoes pedidas', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedAuditLog(user._id)
      await seedAuditLog(user._id, { action: LOGGER_ACTION_TYPE.UPDATE })

      const response = await supertest(kernel.server)
        .get(
          `/logs/paginated?page=1&perPage=10&actions=${LOGGER_ACTION_TYPE.UPDATE}`,
        )
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.meta.total).toBe(1)
      expect(response.body.data[0].action).toBe(LOGGER_ACTION_TYPE.UPDATE)
    })

    it('403 for whoever is neither MASTER nor ADMINISTRATOR', async () => {
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/logs/paginated')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get('/logs/paginated')

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('MASTER with a scoped group loses the instance authority', async () => {
    const { cookies, user, workspace } = await createAuthenticatedUser()

    const before = await supertest(kernel.server)
      .get('/logs/paginated')
      .set('Cookie', cookies)

    expect(before.statusCode).toBe(200)

    // Reproduces the legacy shape: `user.group` pointing to the MASTER's copy
    // inside the environment instead of the installation group. It is this document that
    // the repair migration looks for.
    const scoped = await TenantScope.runWithWorkspaceScope(workspace, () =>
      orFail(stores.userGroups.collection().findOne({ slug: ROLE.MASTER })),
    )

    await stores.users
      .collection()
      .updateOne({ _id: user._id }, { $set: { group: scoped._id, groups: [] } })

    const after = await supertest(kernel.server)
      .get('/logs/paginated')
      .set('Cookie', cookies)

    expect(after.statusCode).toBe(403)
  })
})

/**
 * The audit listing in the API suite (LOG-01): combined filters,
 * sorting by date and by action, the trash, the invalid query and who reads.
 */
describe('E2E Logger Paginated filters', () => {
  beforeEach(async () => {
    await resetSuite(stores.loggers)
  })

  it('combined filters, sortings, trash, invalid query and who reads', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const admin = await createAuthenticatedUserInGroup({
      groupSlug: ROLE.ADMINISTRATOR,
      groupName: 'Administrador',
      permissionSlugs: [],
      email: 'admin-logs@lowcodejs.test',
    })
    for (const [action, object] of [
      ['CREATE', 'ROW'],
      ['DELETE', 'FIELD'],
      ['UPDATE', 'ROW'],
      ['CREATE', 'TABLE'],
    ]) {
      await seedAuditLog(user._id, { action, object, createdAt: new Date() })
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    const list = (
      query: Record<string, string | number>,
      who = cookies,
    ): supertest.Test =>
      supertest(kernel.server)
        .get('/logs/paginated')
        .query(query)
        .set('Cookie', who)

    const combined = await list({
      actions: 'CREATE,DELETE',
      objects: 'ROW,FIELD',
      'date-from': '2020-01-01',
      'date-to': '2099-01-01',
      'order-created-at': 'asc',
    })
    const byAction = await list({ 'order-action': 'desc', perPage: 20 })
    const trashed = await list({ trashed: 'true', perPage: 5 })
    const invalid = [
      await list({ page: 0 }),
      await list({ perPage: 101 }),
      await list({ 'order-action': 'x' }),
      await list({ trashed: 'talvez' }),
    ]
    const byAdmin = await list({ perPage: 1 }, admin.cookies)
    const pairs = combined.body.data.map(
      (log: { action: string; object: string }) =>
        `${log.action} ${log.object}`,
    )
    const dates: string[] = combined.body.data.map(
      (log: { createdAt: string }) => log.createdAt,
    )
    const actions: string[] = byAction.body.data.map(
      (log: { action: string }) => log.action,
    )

    expect(pairs.sort()).toEqual(['CREATE ROW', 'DELETE FIELD'])
    expect(dates).toEqual([...dates].sort())
    expect(actions).toEqual([...actions].sort().reverse())
    expect(trashed.statusCode).toBe(200)
    for (const response of invalid) {
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
    expect(byAdmin.statusCode).toBe(200)
  })
})
