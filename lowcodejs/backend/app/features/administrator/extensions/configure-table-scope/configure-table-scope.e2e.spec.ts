import { EXTENSION_TYPE, EXTENSION_TABLE_SCOPE_MODE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  bindExtensionState,
  ROW_GUARD_SETTINGS,
  seedRowAccessPlugin,
} from '#tests/extension-seed-fixtures'
import { stores, orFail } from '#tests/stores-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

const GHOST_TABLE = '64f0000000000000000000f9'

describe('E2E Extension Configure Table Scope Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.extensionWorkspaceStates.collection().deleteMany({})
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

  describe('PATCH /extensions/:_id/table-scope', () => {
    it('binds the plugin to the chosen tables', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const extension = await seedRowAccessPlugin()
      const { table } = await seedTable({ owner: user._id })

      const response = await supertest(kernel.server)
        .patch(`/extensions/${extension._id}/table-scope`)
        .set('Cookie', cookies)
        .send({
          mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC,
          tableIds: [table._id.toString()],
        })

      expect(response.statusCode).toBe(200)
      const state = await stores.extensionWorkspaceStates
        .collection()
        .findOne({ extension: extension._id })
      expect(state?.tableScope).toEqual({
        mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC,
        tableIds: [table._id.toString()],
      })
    })

    it('unbinding deletes the settings and frees the toggle', async () => {
      // After a bulk-table-settings the settings stayed stored
      // forever: no route cleaned them and the toggle read them as a live binding.
      const { cookies, user } = await createAuthenticatedUser()
      const extension = await seedRowAccessPlugin()
      const { table } = await seedTable({ owner: user._id })
      await bindExtensionState(extension._id, {
        enabled: true,
        tableScope: {
          mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC,
          tableIds: [table._id.toString()],
        },
        tableSettings: { [table._id.toString()]: ROW_GUARD_SETTINGS },
      })

      const unbound = await supertest(kernel.server)
        .patch(`/extensions/${extension._id}/table-scope`)
        .set('Cookie', cookies)
        .send({ mode: EXTENSION_TABLE_SCOPE_MODE.NONE, tableIds: [] })
      expect(unbound.statusCode).toBe(200)

      const state = await stores.extensionWorkspaceStates
        .collection()
        .findOne({ extension: extension._id })
      expect(state?.tableSettings).toEqual({})

      const toggled = await supertest(kernel.server)
        .patch(`/extensions/${extension._id}/toggle`)
        .set('Cookie', cookies)
        .send({ enabled: false })
      expect(toggled.statusCode).toBe(200)
      expect(toggled.body.enabled).toBe(false)
    })

    it('404 TABLE_NOT_FOUND for a table that does not exist in this environment', async () => {
      const { cookies } = await createAuthenticatedUser()
      const extension = await seedRowAccessPlugin()

      const response = await supertest(kernel.server)
        .patch(`/extensions/${extension._id}/table-scope`)
        .set('Cookie', cookies)
        .send({
          mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC,
          tableIds: [GHOST_TABLE],
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
      const state = await stores.extensionWorkspaceStates
        .collection()
        .findOne({ extension: extension._id })
      expect(state?.tableScope?.tableIds ?? []).not.toContain(GHOST_TABLE)
    })

    it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
      const { cookies } = await createAuthenticatedUser()
      const extension = await seedRowAccessPlugin()

      const response = await supertest(kernel.server)
        .patch(`/extensions/${extension._id}/table-scope`)
        .set('Cookie', cookies)
        .send({ mode: 'todas', tableIds: [] })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors).toHaveProperty('mode')
      expect(
        await stores.extensionWorkspaceStates
          .collection()
          .countDocuments({ extension: extension._id }),
      ).toBe(0)
    })

    it('404 EXTENSION_NOT_FOUND for a non-existent extension', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/extensions/507f1f77bcf86cd799439011/table-scope')
        .set('Cookie', cookies)
        .send({ mode: EXTENSION_TABLE_SCOPE_MODE.NONE, tableIds: [] })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('EXTENSION_NOT_FOUND')
    })

    it('400 TABLE_SCOPE_NOT_APPLICABLE for an extension that is not a plugin', async () => {
      const { cookies } = await createAuthenticatedUser()
      const extension = await seedRowAccessPlugin({
        type: EXTENSION_TYPE.TOOL,
      })

      const response = await supertest(kernel.server)
        .patch(`/extensions/${extension._id}/table-scope`)
        .set('Cookie', cookies)
        .send({ mode: EXTENSION_TABLE_SCOPE_MODE.NONE, tableIds: [] })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('TABLE_SCOPE_NOT_APPLICABLE')
    })

    it('403 for whoever does not have MANAGE_PLUGINS', async () => {
      const extension = await seedRowAccessPlugin()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .patch(`/extensions/${extension._id}/table-scope`)
        .set('Cookie', outsider.cookies)
        .send({ mode: EXTENSION_TABLE_SCOPE_MODE.NONE, tableIds: [] })

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .patch('/extensions/507f1f77bcf86cd799439011/table-scope')
        .send({ mode: EXTENSION_TABLE_SCOPE_MODE.NONE, tableIds: [] })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('the table scope of an extension does not leak ids of the other environment', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const table = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Escopo Alpha' })

    expect(table.statusCode).toBe(201)

    const extension = await orFail(
      stores.extensions.collection().findOne({ type: 'PLUGIN' }),
    )

    const configured = await supertest(kernel.server)
      .patch(`/extensions/${extension._id.toString()}/table-scope`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ mode: 'specific', tableIds: [table.body._id] })

    expect(configured.statusCode).toBe(200)

    const fromBeta = await supertest(kernel.server)
      .get('/extensions')
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    const inBeta = fromBeta.body.find(
      (item: { _id: string }) => item._id === extension._id.toString(),
    )
    expect(inBeta.tableScope.tableIds).not.toContain(table.body._id)
  })
})

/**
 * row-access does not apply "all tables" (F-028): the `all` scope is
 * refused and the binding that already existed keeps holding the toggle (EXT-02 of the
 * API suite).
 */
describe('E2E Extension Table Scope all on a row guard', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.extensionWorkspaceStates.collection().deleteMany({})
    await stores.extensions
      .collection()
      .deleteMany({ extensionId: 'row-access' })
  })

  it('400 TABLE_SCOPE_ALL_NOT_SUPPORTED and the toggle stays 409', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const extension = await seedRowAccessPlugin()
    const { table } = await seedTable({ owner: user._id })
    const at = `/extensions/${extension._id}`
    await supertest(kernel.server)
      .patch(`${at}/table-scope`)
      .set('Cookie', cookies)
      .send({
        mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC,
        tableIds: [table._id.toString()],
      })

    const all = await supertest(kernel.server)
      .patch(`${at}/table-scope`)
      .set('Cookie', cookies)
      .send({ mode: EXTENSION_TABLE_SCOPE_MODE.ALL })
    const off = await supertest(kernel.server)
      .patch(`${at}/toggle`)
      .set('Cookie', cookies)
      .send({ enabled: false })

    expect(`${all.statusCode} ${all.body.code}`).toBe(
      '400 TABLE_SCOPE_ALL_NOT_SUPPORTED',
    )
    expect(`${off.statusCode} ${off.body.code}`).toBe(
      '409 EXTENSION_HAS_TABLE_BINDING',
    )
  })
})

/**
 * The print-table table scope in the API suite (EXT-03): specific, all
 * and none, the body and the id outside the schema, and a tool or module without scope.
 */
describe('E2E Extension Table Scope print-table', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.extensionWorkspaceStates.collection().deleteMany({})
  })

  async function catalogId(extensionId: string): Promise<string> {
    const extension = await orFail(
      stores.extensions.collection().findOne({ extensionId }),
    )
    return extension._id.toString()
  }

  function scope(cookies: string[], id: string, body: object): supertest.Test {
    return supertest(kernel.server)
      .patch(`/extensions/${id}/table-scope`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('specific, all and none; none clears the settings', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const printTable = await catalogId('print-table')
    const { table } = await seedTable({ owner: user._id })
    const tableId = table._id.toString()

    const specific = await scope(cookies, printTable, {
      mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC,
      tableIds: [tableId],
    })
    const all = await scope(cookies, printTable, {
      mode: EXTENSION_TABLE_SCOPE_MODE.ALL,
    })
    const none = await scope(cookies, printTable, {
      mode: EXTENSION_TABLE_SCOPE_MODE.NONE,
    })

    expect(specific.statusCode).toBe(200)
    expect(specific.body.tableScope).toEqual({
      mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC,
      tableIds: [tableId],
    })
    expect(specific.body.enabled).toBe(true)
    expect(all.statusCode).toBe(200)
    expect(none.statusCode).toBe(200)
    expect(none.body.tableSettings).toEqual({})
  })

  it('body and id outside the schema 422; tool and module 400', async () => {
    const { cookies } = await createAuthenticatedUser()
    const printTable = await catalogId('print-table')
    // `specific` without a list or with an empty list is accepted by the validator.
    const invalid = [
      { mode: 'talvez' },
      { mode: 'specific', tableIds: ['abc'] },
      {},
    ]

    for (const body of invalid) {
      const response = await scope(cookies, printTable, body)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(body),
      ).toBe('422 VALIDATION_ERROR')
    }
    const malformed = await scope(cookies, 'abc', { mode: 'none' })
    const tool = await scope(cookies, await catalogId('clone-table'), {
      mode: 'none',
    })
    const module = await scope(cookies, await catalogId('dashboard'), {
      mode: 'none',
    })

    expect(`${malformed.statusCode} ${malformed.body.code}`).toBe(
      '422 VALIDATION_ERROR',
    )
    for (const response of [tool, module]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '400 TABLE_SCOPE_NOT_APPLICABLE',
      )
    }
  })
})
