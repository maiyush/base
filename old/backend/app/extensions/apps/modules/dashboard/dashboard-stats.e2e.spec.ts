import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createIsolatedPair,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import { stores } from '#tests/stores-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

/**
 * `GET /e/apps/dashboard/stats`: counts tables, users and records. The
 * record count goes through the table store, in the database the installation
 * chose — that is why the spec covers both drivers.
 */
describe('E2E Dashboard Stats Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.workspaceMembers.collection().deleteMany({})
    await stores.workspaces.collection().deleteMany({})
    await TenantScope.runInInstallationScope(() =>
      stores.extensionWorkspaceStates.collection().deleteMany({}),
    )
  })

  it('counts tables, users and records', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await setExtensionEnabled({ extensionId: 'dashboard' })
    await seedTable({
      owner: user._id,
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    for (const name of ['a', 'b']) {
      const created = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ nome: name })
      expect(created.statusCode).toBe(201)
    }

    const response = await supertest(kernel.server)
      .get('/e/apps/dashboard/stats')
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(200)
    expect(response.body.totals).toMatchObject({
      tables: 1,
      users: 1,
      records: 2,
    })
    expect(Array.isArray(response.body.recentActivity)).toBe(true)
  })

  it('disabled answers 404; without a session 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const disabled = await supertest(kernel.server)
      .get('/e/apps/dashboard/stats')
      .set('Cookie', cookies)
    expect(disabled.statusCode).toBe(404)

    const anonymous = await supertest(kernel.server).get(
      '/e/apps/dashboard/stats',
    )
    expect(anonymous.statusCode).toBe(401)
  })

  /**
   * `users` is not scoped: the account belongs to the installation. Without filtering by
   * membership, an environment's dashboard counted and listed by name every
   * user of the installation, including members of other environments.
   */
  it('in the environment it counts and lists only its members', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { alpha, beta } = await createIsolatedPair('dashboard', [])
    await setExtensionEnabled({
      extensionId: 'dashboard',
      workspace: alpha.workspace,
    })

    const response = await supertest(kernel.server)
      .get('/e/apps/dashboard/stats')
      .set('Cookie', cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(200)
    expect(response.body.totals).toMatchObject({ users: 1, activeUsers: 1 })
    const descriptions = response.body.recentActivity.map(
      (item: { description: string }) => item.description,
    )
    expect(descriptions.join(' ')).toContain(alpha.member.user.name)
    expect(descriptions.join(' ')).not.toContain(beta.member.user.name)
  })
})
