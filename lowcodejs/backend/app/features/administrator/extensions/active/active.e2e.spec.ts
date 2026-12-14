import { EXTENSION_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'

// A table id that does not exist: deleted before the `table.removed` subscriber.
const DEAD_TABLE_ID = '64f0000000000000000000d1'

/**
 * `GET /extensions/active`: the loader catalog (all available
 * extensions) with the environment's `enabled`. No spec until now; the loader
 * stores through the store and the route reads through `find` + `entities`.
 */
describe('E2E Extension Active Controller', () => {
  beforeEach(async () => {
    await resetSuite()
    await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.extensionWorkspaceStates.collection().deleteMany({}),
    )
  })

  it('lists the catalog loaded from the filesystem, each item with pkg/type/extensionId', async () => {
    const { cookies } = await createAuthenticatedUser()
    const response = await supertest(kernel.server)
      .get('/extensions/active')
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(200)
    expect(Array.isArray(response.body)).toBe(true)
    expect(response.body.length).toBeGreaterThan(0)
    const cloneTable = response.body.find(
      (item: { extensionId: string }) => item.extensionId === 'clone-table',
    )
    expect(cloneTable).toMatchObject({ pkg: 'core', type: 'TOOL' })
    expect(cloneTable).toHaveProperty('enabled')
    expect(cloneTable).not.toHaveProperty('manifestSnapshot')
  })

  it('omits from the scope and the settings the table that no longer exists', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedTable({ owner: user._id })
    const liveId = table._id.toString()
    await stores.extensions
      .collection()
      .deleteMany({ extensionId: 'scope-spec' })
    const extension = await stores.extensions.create({
      pkg: 'core',
      type: EXTENSION_TYPE.PLUGIN,
      extensionId: 'scope-spec',
      name: 'Scope (spec)',
      version: '1.0.0',
      enabled: true,
      available: true,
      tableScope: { mode: 'none', tableIds: [] },
      tableSettings: {},
      manifestSnapshot: {},
      permissions: { view: [] },
    })
    await stores.extensionWorkspaceStates.collection().updateOne(
      { extension: extension._id },
      {
        $set: {
          enabled: true,
          tableScope: { mode: 'specific', tableIds: [DEAD_TABLE_ID, liveId] },
          tableSettings: { [DEAD_TABLE_ID]: {}, [liveId]: {} },
        },
      },
      { upsert: true },
    )

    const response = await supertest(kernel.server)
      .get('/extensions/active')
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(200)
    const found = response.body.find(
      (item: { extensionId: string }) => item.extensionId === 'scope-spec',
    )
    expect(found.tableScope.tableIds).toEqual([liveId])
    expect(Object.keys(found.tableSettings)).toEqual([liveId])

    await stores.extensions
      .collection()
      .deleteMany({ extensionId: 'scope-spec' })
  })

  it('requires authentication', async () => {
    const response = await supertest(kernel.server).get('/extensions/active')
    expect(response.statusCode).toBe(401)
  })
})

/**
 * The active ones in the API suite (EXT-01): only those enabled, available and visible
 * to the actor, without the manifest; what only the administrator sees stays out for the
 * regular one.
 */
describe('E2E Extension Active visibility', () => {
  beforeEach(async () => {
    await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.extensionWorkspaceStates.collection().deleteMany({}),
    )
  })

  type ActiveItem = {
    _id: string
    extensionId: string
    enabled: boolean
    available: boolean
    permissions?: { view?: string[] }
  }

  it('only enabled and visible to the actor; doc-transcription only for the administrator', async () => {
    const { cookies } = await createAuthenticatedUser()
    const member = await createAuthenticatedUserInGroup({
      groupSlug: 'registrado-ext',
      groupName: 'Registrado',
      permissionSlugs: [],
      email: 'registrado-ext@lowcodejs.test',
    })
    const active = (who: string[]): supertest.Test =>
      supertest(kernel.server).get('/extensions/active').set('Cookie', who)

    const forMember: ActiveItem[] = (await active(member.cookies)).body
    const forMaster: ActiveItem[] = (await active(cookies)).body

    for (const item of forMember) {
      expect(item, item.extensionId).not.toHaveProperty('manifestSnapshot')
      expect(item.enabled && item.available, item.extensionId).toBe(true)
      expect(item.permissions?.view ?? []).not.toContain('MASTER')
    }
    expect(forMember.map((item) => item.extensionId)).not.toContain(
      'doc-transcription',
    )
    expect(forMaster.map((item) => item.extensionId)).toContain(
      'doc-transcription',
    )
  })
})
