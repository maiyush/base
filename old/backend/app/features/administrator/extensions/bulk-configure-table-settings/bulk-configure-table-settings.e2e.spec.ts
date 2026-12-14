import supertest from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import {
  ROW_GUARD_MANIFEST,
  ROW_GUARD_SETTINGS,
  seedRowAccessPlugin,
} from '#tests/extension-seed-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'

/**
 * The batch stored `tableSettings[tableId]` and put the id in `tableScope`
 * **before** reading the table: an id that does not exist became orphan settings,
 * counted as applied and entered the guard's scope. And the map key was
 * any string -- one that is not an ObjectId brought the whole batch down with 500
 * on the table read.
 */

const GHOST_TABLE = '64f0000000000000000000f9'

describe('E2E Extension Bulk Configure Table Settings Controller', () => {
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

  it('a table that does not exist stores no settings nor enters the scope', async () => {
    const { cookies } = await createAuthenticatedUser()
    const extension = await seedRowAccessPlugin(ROW_GUARD_MANIFEST)

    const response = await supertest(kernel.server)
      .patch(`/extensions/${extension._id}/bulk-table-settings`)
      .set('Cookie', cookies)
      .send({ tableSettings: { [GHOST_TABLE]: ROW_GUARD_SETTINGS } })

    expect(response.statusCode).toBe(200)
    expect(response.body.applied).toBe(0)
    expect(response.body.skipped).toBe(1)
    // The reason is the table, and not the settings: with invalid settings the batch
    // skipped before reaching the table, and the case passed for the wrong reason.
    expect(response.body.errors).toEqual([
      `tableId=${GHOST_TABLE}: tabela não encontrada`,
    ])

    const state = await stores.extensionWorkspaceStates
      .collection()
      .findOne({ extension: extension._id })
    expect(state?.tableSettings?.[GHOST_TABLE]).toBeUndefined()
    expect(state?.tableScope?.tableIds ?? []).not.toContain(GHOST_TABLE)
  })

  it('the first configuration of a real table applies and enters the scope', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const extension = await seedRowAccessPlugin(ROW_GUARD_MANIFEST)
    const { table } = await seedTable({
      owner: user._id,
      slug: 'guardada-em-lote',
      name: 'Guardada em lote',
      fields: [],
    })
    const tableId = table._id.toString()

    const response = await supertest(kernel.server)
      .patch(`/extensions/${extension._id}/bulk-table-settings`)
      .set('Cookie', cookies)
      .send({ tableSettings: { [tableId]: ROW_GUARD_SETTINGS } })

    expect(response.statusCode).toBe(200)
    expect(response.body).toMatchObject({ applied: 1, skipped: 0 })

    const state = await stores.extensionWorkspaceStates
      .collection()
      .findOne({ extension: extension._id })
    expect(state?.tableSettings?.[tableId]).toBeDefined()
    expect(state?.tableScope?.tableIds).toContain(tableId)
  })

  it('a key that is not a table id is refused on validation', async () => {
    const { cookies } = await createAuthenticatedUser()
    const extension = await seedRowAccessPlugin(ROW_GUARD_MANIFEST)

    const response = await supertest(kernel.server)
      .patch(`/extensions/${extension._id}/bulk-table-settings`)
      .set('Cookie', cookies)
      .send({ tableSettings: { 'nao-e-id': ROW_GUARD_SETTINGS } })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(
      await stores.extensionWorkspaceStates
        .collection()
        .countDocuments({ extension: extension._id }),
    ).toBe(0)
  })

  it('answers 404 EXTENSION_NOT_FOUND for an id that does not exist', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/extensions/507f1f77bcf86cd799439011/bulk-table-settings')
      .set('Cookie', cookies)
      .send({ tableSettings: { [GHOST_TABLE]: ROW_GUARD_SETTINGS } })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('EXTENSION_NOT_FOUND')
  })

  it('answers 400 TABLE_SCOPE_NOT_APPLICABLE for a plugin that is no row guard and writes nothing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const extension = await seedRowAccessPlugin()
    const { table } = await seedTable({
      owner: user._id,
      slug: 'sem-guarda',
      name: 'Sem guarda',
      fields: [],
    })

    const response = await supertest(kernel.server)
      .patch(`/extensions/${extension._id}/bulk-table-settings`)
      .set('Cookie', cookies)
      .send({ tableSettings: { [table._id.toString()]: ROW_GUARD_SETTINGS } })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('TABLE_SCOPE_NOT_APPLICABLE')
    expect(
      await stores.extensionWorkspaceStates
        .collection()
        .countDocuments({ extension: extension._id }),
    ).toBe(0)
  })

  it('answers 403 to whom lacks MANAGE_PLUGINS and writes nothing', async () => {
    await createAuthenticatedUser()
    const outsider = await createOutsider()
    const extension = await seedRowAccessPlugin(ROW_GUARD_MANIFEST)

    const response = await supertest(kernel.server)
      .patch(`/extensions/${extension._id}/bulk-table-settings`)
      .set('Cookie', outsider.cookies)
      .send({ tableSettings: { [GHOST_TABLE]: ROW_GUARD_SETTINGS } })

    expect(response.statusCode).toBe(403)
    expect(
      await stores.extensionWorkspaceStates
        .collection()
        .countDocuments({ extension: extension._id }),
    ).toBe(0)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .patch('/extensions/507f1f77bcf86cd799439011/bulk-table-settings')
      .send({ tableSettings: {} })

    expect(response.statusCode).toBe(401)
  })
})

/**
 * The batch in the API suite (EXT-03): a tool without scope, id and body outside the
 * schema, a ceiling of 500 tables and the empty batch that applies nothing.
 */
describe('E2E Extension Bulk Table Settings suite cases', () => {
  beforeEach(async () => {
    await resetSuite(stores.extensionWorkspaceStates)
    await stores.extensions
      .collection()
      .deleteMany({ extensionId: 'row-access' })
  })

  function bulk(cookies: string[], id: string, body: object): supertest.Test {
    return supertest(kernel.server)
      .patch(`/extensions/${id}/bulk-table-settings`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('tool 400; id, null map, value and more than 500 tables 422; empty applies nothing', async () => {
    const { cookies } = await createAuthenticatedUser()
    const guard = await seedRowAccessPlugin(ROW_GUARD_MANIFEST)
    const id = guard._id.toString()
    const clone = await orFail(
      stores.extensions.collection().findOne({ extensionId: 'clone-table' }),
    )
    const many = Object.fromEntries(
      Array.from({ length: 501 }, (_, index) => [
        index.toString(16).padStart(24, '0'),
        {},
      ]),
    )

    const tool = await bulk(cookies, clone._id.toString(), {
      tableSettings: { [GHOST_TABLE]: {} },
    })
    const invalid = [
      await bulk(cookies, 'abc', { tableSettings: {} }),
      await bulk(cookies, id, { tableSettings: null }),
      await bulk(cookies, id, { tableSettings: { [GHOST_TABLE]: 'x' } }),
      await bulk(cookies, id, { tableSettings: many }),
    ]
    const empty = await bulk(cookies, id, { tableSettings: {} })

    expect(`${tool.statusCode} ${tool.body.code}`).toBe(
      '400 TABLE_SCOPE_NOT_APPLICABLE',
    )
    for (const response of invalid) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '422 VALIDATION_ERROR',
      )
    }
    expect(empty.statusCode).toBe(200)
    expect(empty.body).toEqual({ applied: 0, skipped: 0, errors: [] })
  })
})
