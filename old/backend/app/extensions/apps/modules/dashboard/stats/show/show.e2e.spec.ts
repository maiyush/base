import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import { stores } from '#tests/stores-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'

/**
 * The dashboard in the API suite (MOD-02): the shape of the statistics, the new table
 * in the recent activity and the role guard (only MASTER and ADMINISTRATOR).
 */
describe('E2E Dashboard Stats Show', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await TenantScope.runInInstallationScope(() =>
      stores.extensionWorkspaceStates.collection().deleteMany({}),
    )
    await setExtensionEnabled({ extensionId: 'dashboard' })
  })

  function stats(cookies: string[]): supertest.Test {
    return supertest(kernel.server)
      .get('/e/apps/dashboard/stats')
      .set('Cookie', cookies)
  }

  it('totals, six months, users by status and the new table in the activity', async () => {
    const { cookies } = await createAuthenticatedUser()

    const before = await stats(cookies)
    const table = await provisionTable(cookies, 'Painel Nova')
    const after = await stats(cookies)

    expect(before.statusCode).toBe(200)
    const body = before.body
    expect(Object.keys(body.totals).sort()).toEqual([
      'activeUsers',
      'records',
      'tables',
      'users',
    ])
    expect(body.tablesPerMonth).toHaveLength(6)
    expect(body.usersByStatus).toMatchObject([
      { status: 'ACTIVE', value: body.totals.activeUsers },
      {
        status: 'INACTIVE',
        value: body.totals.users - body.totals.activeUsers,
      },
    ])
    expect(body.recentActivity.length).toBeLessThanOrEqual(10)
    expect(after.body.totals.tables).toBe(body.totals.tables + 1)
    expect(JSON.stringify(after.body.recentActivity)).toContain(
      `table-${table._id}`,
    )
  })

  it('an account without an administrator role gets 403', async () => {
    await createAuthenticatedUser()
    const member = await createAuthenticatedUserInGroup({
      groupSlug: 'painel-comum',
      groupName: 'Comum',
      permissionSlugs: [],
      email: 'painel-comum@lowcodejs.test',
    })

    const response = await stats(member.cookies)

    expect(`${response.statusCode} ${response.body.code}`).toBe('403 FORBIDDEN')
  })
})
