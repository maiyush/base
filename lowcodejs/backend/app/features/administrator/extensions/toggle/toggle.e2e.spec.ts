import { EXTENSION_TABLE_SCOPE_MODE } from '@lowcodejs/shared'
import type { Row } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createOutsider,
} from '#tests/auth-fixtures'
import { resetSuite, resetTableSuite } from '#tests/database-fixtures'
import {
  ROW_GUARD_SETTINGS,
  seedRowAccessPlugin,
} from '#tests/extension-seed-fixtures'
import { stores, orFail } from '#tests/stores-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

/**
 * C19: turning off the extension deleted the row guard of the tables bound to
 * it, and the trigger was `PATCH /extensions/:_id/toggle`, which requires only
 * `MANAGE_TOOLS`.
 *
 * The spec covers both halves of the fix. The first is the refusal: the route no longer
 * deactivates an extension with an active table binding. The second is the net
 * under it: even with the extension deactivated straight in the database -- a dump
 * restore, a manual edit, an earlier version of the code --, the confidential row
 * stays closed. Against the old code both fail: the toggle answered
 * 200 and the read started returning `true`.
 */

const TABLE_ID = '64f0000000000000000000f1'
const OTHER_TABLE = '64f0000000000000000000f2'
const PLUGIN_KEY = 'core:row-access'

// The visibility guard does not read the table: only the `_id` matters.
const table = TableFactory.makeTable({ _id: TABLE_ID })

function makeRow(visibility: string): Row {
  return {
    _id: '64f0000000000000000000aa',
    visibility,
    createdAt: new Date(),
    updatedAt: null,
    trashedAt: null,
  }
}

async function bindTable(extensionId: string, enabled: boolean): Promise<void> {
  await stores.extensionWorkspaceStates.collection().updateOne(
    { extension: extensionId },
    {
      $set: {
        enabled,
        tableScope: {
          mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC,
          tableIds: [TABLE_ID],
        },
        tableSettings: { [TABLE_ID]: ROW_GUARD_SETTINGS },
      },
    },
    { upsert: true },
  )
}

describe('E2E Extension Toggle Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.extensionWorkspaceStates)
    await stores.extensions
      .collection()
      .deleteMany({ extensionId: 'row-access' })
  })

  afterAll(async () => {
    await stores.extensions
      .collection()
      .deleteMany({ extensionId: 'row-access' })
    await stores.extensionWorkspaceStates.collection().deleteMany({})
  })

  it('refuses to deactivate an extension with an active table binding', async () => {
    const { cookies } = await createAuthenticatedUser()
    const extension = await seedRowAccessPlugin()
    await bindTable(extension._id, true)

    const response = await supertest(kernel.server)
      .patch(`/extensions/${extension._id}/toggle`)
      .set('Cookie', cookies)
      .send({ enabled: false })

    expect(response.status).toBe(409)
    expect(response.body.code).toBe('EXTENSION_HAS_TABLE_BINDING')
    const state = await stores.extensionWorkspaceStates
      .collection()
      .findOne({ extension: extension._id })
    expect(state?.enabled).toBe(true)
  })

  it('answers 404 EXTENSION_NOT_FOUND for an id that does not exist', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/extensions/507f1f77bcf86cd799439011/toggle')
      .set('Cookie', cookies)
      .send({ enabled: false })

    expect(response.status).toBe(404)
    expect(response.body.code).toBe('EXTENSION_NOT_FOUND')
  })

  it('answers 400 EXTENSION_UNAVAILABLE when enabling one without manifest and writes nothing', async () => {
    const { cookies } = await createAuthenticatedUser()
    const extension = await seedRowAccessPlugin({
      enabled: false,
      available: false,
    })

    const response = await supertest(kernel.server)
      .patch(`/extensions/${extension._id}/toggle`)
      .set('Cookie', cookies)
      .send({ enabled: true })

    expect(response.status).toBe(400)
    expect(response.body.code).toBe('EXTENSION_UNAVAILABLE')
    expect(
      await stores.extensionWorkspaceStates
        .collection()
        .countDocuments({ extension: extension._id }),
    ).toBe(0)
  })

  it('answers 422 VALIDATION_ERROR naming the field', async () => {
    const { cookies } = await createAuthenticatedUser()
    const extension = await seedRowAccessPlugin()

    const response = await supertest(kernel.server)
      .patch(`/extensions/${extension._id}/toggle`)
      .set('Cookie', cookies)
      .send({})

    expect(response.status).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('enabled')
  })

  it('answers 403 to whom lacks MANAGE_TOOLS and writes nothing', async () => {
    await createAuthenticatedUser()
    const outsider = await createOutsider()
    const extension = await seedRowAccessPlugin()

    const response = await supertest(kernel.server)
      .patch(`/extensions/${extension._id}/toggle`)
      .set('Cookie', outsider.cookies)
      .send({ enabled: false })

    expect(response.status).toBe(403)
    expect(
      await stores.extensionWorkspaceStates
        .collection()
        .countDocuments({ extension: extension._id }),
    ).toBe(0)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .patch('/extensions/507f1f77bcf86cd799439011/toggle')
      .send({ enabled: false })

    expect(response.status).toBe(401)
  })

  it('deactivates when the scope was unbound first', async () => {
    const { cookies } = await createAuthenticatedUser()
    const extension = await seedRowAccessPlugin()

    await stores.extensionWorkspaceStates.collection().updateOne(
      { extension: extension._id },
      {
        $set: {
          enabled: true,
          tableScope: { mode: EXTENSION_TABLE_SCOPE_MODE.NONE, tableIds: [] },
          tableSettings: {},
        },
      },
      { upsert: true },
    )

    const response = await supertest(kernel.server)
      .patch(`/extensions/${extension._id}/toggle`)
      .set('Cookie', cookies)
      .send({ enabled: false })

    expect(response.status).toBe(200)
    expect(response.body.enabled).toBe(false)
  })

  it('an extension deactivated in the database does NOT release the confidential row', async () => {
    const extension = await seedRowAccessPlugin()
    const guard = getInstanceByToken<RowAccessGuardService>(
      RowAccessGuardService,
    )

    expect(guard.getGuard(PLUGIN_KEY)).not.toBeNull()

    const ctx = {
      user: undefined,
      userId: '64f0000000000000000000bb',
      // In the group that sees `PUBLIC`, and outside the one that sees `CONFIDENTIAL`. The
      // matrix maps value -> groups that may see, and a list without the actor's group
      // denies: without this the actor saw **nothing**, and the spec measured the guard
      // denying everything instead of denying only the confidential one.
      groupIds: new Set<string>(['grupo-qualquer']),
      isPrivileged: false,
    }

    // On and bound: the guard denies the confidential row and allows the public one.
    await bindTable(extension._id, true)
    expect(
      await guard.composeReadDecision(
        TABLE_ID,
        makeRow('CONFIDENTIAL'),
        ctx,
        table,
      ),
    ).toBe(false)
    expect(
      await guard.composeReadDecision(TABLE_ID, makeRow('PUBLIC'), ctx, table),
    ).toBe(true)

    // Turned off outside the route: the confidential row stays closed, and the
    // listing returns no row at all.
    await bindTable(extension._id, false)
    expect(
      await guard.composeReadDecision(
        TABLE_ID,
        makeRow('CONFIDENTIAL'),
        ctx,
        table,
      ),
    ).toBe(false)
    expect(
      await guard.composeReadDecision(TABLE_ID, makeRow('PUBLIC'), ctx, table),
    ).toBe(false)

    const query = await guard.composeListQuery(TABLE_ID, {}, ctx, table)
    expect(query.$and).toEqual([{ _id: { $in: [] } }])

    // A table nobody configured stays allowed: decision #2 still holds.
    expect(
      await guard.composeReadDecision(
        OTHER_TABLE,
        makeRow('CONFIDENTIAL'),
        ctx,
        TableFactory.makeTable({ _id: OTHER_TABLE }),
      ),
    ).toBe(true)
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('turning off an extension in one environment does not turn it off in the other', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const extension = await orFail(
      stores.extensions.collection().findOne({ enabled: true }),
    )

    const toggled = await supertest(kernel.server)
      .patch(`/extensions/${extension._id.toString()}/toggle`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ enabled: false })

    expect(toggled.statusCode).toBe(200)
    expect(toggled.body.enabled).toBe(false)

    const fromBeta = await supertest(kernel.server)
      .get('/extensions')
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    expect(fromBeta.statusCode).toBe(200)
    const inBeta = fromBeta.body.find(
      (item: { _id: string }) => item._id === extension._id.toString(),
    )
    expect(inBeta.enabled).toBe(true)
  })
})

/**
 * Turning on and off in the API suite (EXT-02): the response carries the state and the
 * manifest, the module route follows the state immediately, turning on again is
 * idempotent; the body and the id outside the schema are 422; MANAGE_TOOLS turns on but
 * does not configure scope, MANAGE_PLUGINS configures but neither turns on nor lists.
 */
describe('E2E Extension Toggle flow', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.extensionWorkspaceStates.collection().deleteMany({})
  })

  async function extensionId(id: string): Promise<string> {
    const extension = await orFail(
      stores.extensions.collection().findOne({ extensionId: id }),
    )
    return extension._id.toString()
  }

  function toggle(cookies: string[], id: string, body: object): supertest.Test {
    return supertest(kernel.server)
      .patch(`/extensions/${id}/toggle`)
      .set('Cookie', cookies)
      .send(body)
  }

  function stats(cookies: string[]): supertest.Test {
    return supertest(kernel.server)
      .get('/e/apps/dashboard/stats')
      .set('Cookie', cookies)
  }

  it('turns on the dashboard with the manifest, idempotent; turned off goes back to 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const dashboard = await extensionId('dashboard')

    const on = await toggle(cookies, dashboard, { enabled: true })
    const statsOn = await stats(cookies)
    const again = await toggle(cookies, dashboard, { enabled: true })
    const active = await supertest(kernel.server)
      .get('/extensions/active')
      .set('Cookie', cookies)
    const off = await toggle(cookies, dashboard, { enabled: false })
    const statsOff = await stats(cookies)

    expect(on.statusCode).toBe(200)
    expect(on.body).toMatchObject({ extensionId: 'dashboard', enabled: true })
    expect(on.body).toHaveProperty('manifestSnapshot')
    expect(statsOn.statusCode).toBe(200)
    expect(again.statusCode).toBe(200)
    expect(
      active.body.map((item: { extensionId: string }) => item.extensionId),
    ).toContain('dashboard')
    expect(off.body.enabled).toBe(false)
    expect(`${statsOff.statusCode} ${statsOff.body.code}`).toBe(
      '404 EXTENSION_NOT_ACTIVE',
    )
  })

  it('enabled outside the type and a malformed id are 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const dashboard = await extensionId('dashboard')

    const wrongType = await toggle(cookies, dashboard, { enabled: 'talvez' })
    const malformed = await toggle(cookies, 'abc', { enabled: true })

    for (const response of [wrongType, malformed]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '422 VALIDATION_ERROR',
      )
    }
  })

  it('MANAGE_TOOLS turns on without configuring scope; MANAGE_PLUGINS configures without turning on nor listing', async () => {
    await createAuthenticatedUser()
    const printTable = await extensionId('print-table')
    const tools = await createAuthenticatedUserInGroup({
      groupSlug: 'so-ferramentas',
      groupName: 'Ferramentas',
      permissionSlugs: ['MANAGE_TOOLS'],
      email: 'so-ferramentas@lowcodejs.test',
    })
    const plugins = await createAuthenticatedUserInGroup({
      groupSlug: 'so-plugins',
      groupName: 'Plugins',
      permissionSlugs: ['MANAGE_PLUGINS'],
      email: 'so-plugins@lowcodejs.test',
    })
    const patch = (
      cookies: string[],
      action: string,
      body: object,
    ): supertest.Test =>
      supertest(kernel.server)
        .patch(`/extensions/${printTable}/${action}`)
        .set('Cookie', cookies)
        .send(body)

    const responses = [
      await patch(tools.cookies, 'toggle', { enabled: true }),
      await patch(tools.cookies, 'table-scope', { mode: 'none' }),
      await patch(tools.cookies, 'bulk-table-settings', { tableSettings: {} }),
      await patch(plugins.cookies, 'table-scope', { mode: 'none' }),
      await patch(plugins.cookies, 'toggle', { enabled: true }),
      await supertest(kernel.server)
        .get('/extensions')
        .set('Cookie', plugins.cookies),
    ]

    expect(responses.map((response) => response.statusCode)).toEqual([
      200, 403, 403, 200, 403, 403,
    ])
  })

  it('clone-table turned off answers 404 on the tool', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Base Clone')
    await toggle(cookies, await extensionId('clone-table'), { enabled: false })

    const response = await supertest(kernel.server)
      .post('/tools/clone-table')
      .set('Cookie', cookies)
      .send({ baseTableId: table._id, name: 'Nao Clona' })

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '404 EXTENSION_NOT_ACTIVE',
    )
  })
})
