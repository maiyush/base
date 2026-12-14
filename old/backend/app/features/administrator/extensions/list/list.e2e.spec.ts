import { AREA_CAPABILITY, EXTENSION_TABLE_SCOPE_MODE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createOutsider,
} from '#tests/auth-fixtures'
import {
  bindExtensionState,
  ROW_GUARD_SETTINGS,
  seedRowAccessPlugin,
} from '#tests/extension-seed-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'

describe('E2E Extension List Controller', () => {
  beforeEach(async () => {
    await stores.extensionWorkspaceStates.collection().deleteMany({})
    await stores.extensions
      .collection()
      .deleteMany({ extensionId: 'row-access' })
  })

  afterAll(async () => {
    await stores.extensions
      .collection()
      .deleteMany({ extensionId: 'row-access' })
  })

  describe('GET /extensions', () => {
    it('lists the catalog with the state of the current environment', async () => {
      const { cookies } = await createAuthenticatedUser()
      const extension = await seedRowAccessPlugin()

      const response = await supertest(kernel.server)
        .get('/extensions')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      const listed = response.body.find(
        (item: { _id: string }) => item._id === extension._id.toString(),
      )
      expect(listed).toMatchObject({ pkg: 'core', extensionId: 'row-access' })
    })

    // The row-access matrix is MANAGE_PLUGINS-only on the active
    // route, and the list handed it to anyone with MANAGE_TOOLS.
    it('blanks tableSettings for MANAGE_TOOLS without MANAGE_PLUGINS', async () => {
      const master = await createAuthenticatedUser()
      const extension = await seedRowAccessPlugin()
      const { table } = await seedTable({ owner: master.user._id })
      const tableId = table._id.toString()
      await bindExtensionState(extension._id, {
        enabled: true,
        tableScope: {
          mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC,
          tableIds: [tableId],
        },
        tableSettings: { [tableId]: ROW_GUARD_SETTINGS },
      })
      const tools = await createAuthenticatedUserInGroup({
        groupSlug: 'ferramentas',
        groupName: 'Ferramentas',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_TOOLS],
        email: 'ferramentas@lowcodejs.test',
      })

      const asTools = await supertest(kernel.server)
        .get('/extensions')
        .set('Cookie', tools.cookies)
      expect(asTools.statusCode).toBe(200)
      const hidden = asTools.body.find(
        (item: { _id: string }) => item._id === extension._id.toString(),
      )
      expect(hidden.tableSettings).toEqual({})

      const asMaster = await supertest(kernel.server)
        .get('/extensions')
        .set('Cookie', master.cookies)
      expect(asMaster.statusCode).toBe(200)
      const shown = asMaster.body.find(
        (item: { _id: string }) => item._id === extension._id.toString(),
      )
      expect(Object.keys(shown.tableSettings)).toEqual([tableId])
    })

    it('403 for whoever does not have MANAGE_TOOLS', async () => {
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/extensions')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get('/extensions')

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The catalog in the API suite (EXT-01): each item with the shape and the state of the
 * plane, sorted by package, type and name; core is born enabled and apps/forms
 * disabled; the manifests declare who sees and where they appear.
 */
describe('E2E Extension List catalog', () => {
  beforeEach(async () => {
    await stores.extensionWorkspaceStates.collection().deleteMany({})
  })

  type CatalogItem = {
    _id: string
    pkg: string
    type: string
    extensionId: string
    name: string
    enabled: boolean
    available: boolean
    permissions?: { view?: string[] }
    slots?: string[]
  }

  it('shape, order, factory state and manifests of each extension', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .get('/extensions')
      .set('Cookie', cookies)
    const catalog: CatalogItem[] = response.body
    const byId = (id: string): CatalogItem | undefined =>
      catalog.find((item) => item.extensionId === id)
    const sorted = [...catalog].sort(
      (left, right) =>
        left.pkg.localeCompare(right.pkg) ||
        left.type.localeCompare(right.type) ||
        left.name.localeCompare(right.name),
    )
    const expected: Array<[string, string, string]> = [
      ['dashboard', 'apps', 'MODULE'],
      ['passwords', 'apps', 'MODULE'],
      ['register-ip', 'apps', 'PLUGIN'],
      ['repository', 'core', 'MODULE'],
      ['welcome', 'core', 'MODULE'],
      ['copy-record-link', 'core', 'PLUGIN'],
      ['print-table', 'core', 'PLUGIN'],
      ['bpm-modeler', 'core', 'TOOL'],
      ['clone-table', 'core', 'TOOL'],
      ['doc-transcription', 'core', 'TOOL'],
      ['generate-test-data', 'core', 'TOOL'],
      ['installation-import', 'core', 'TOOL'],
      ['tables-import-export', 'core', 'TOOL'],
      ['cascade-dropdown', 'forms', 'PLUGIN'],
      ['conditional-fields', 'forms', 'PLUGIN'],
    ]

    expect(catalog.map((item) => item._id)).toEqual(
      sorted.map((item) => item._id),
    )
    for (const item of catalog) {
      expect(item.available, item.extensionId).toBe(true)
      expect(['PLUGIN', 'MODULE', 'TOOL']).toContain(item.type)
      expect(item).toHaveProperty('manifestSnapshot')
      expect(item).toHaveProperty('tableScope')
    }
    for (const [id, pkg, type] of expected) {
      const item = byId(id)
      expect(item, id).toMatchObject({ pkg, type, enabled: pkg === 'core' })
    }
    expect(byId('dashboard')?.permissions?.view).toEqual([
      'MASTER',
      'ADMINISTRATOR',
    ])
    expect(byId('doc-transcription')?.permissions?.view).toEqual([
      'MASTER',
      'ADMINISTRATOR',
    ])
    expect(byId('passwords')?.permissions?.view ?? []).toEqual([])
    expect(byId('copy-record-link')?.slots).toEqual(['table.row.actions'])
    expect(byId('register-ip')?.slots).toEqual(['table.row.actions'])
    expect(byId('print-table')?.slots).toEqual(['table.actions'])
    expect(byId('cascade-dropdown')?.slots).toEqual([
      'table.field.relationship.config',
    ])
    expect(byId('conditional-fields')?.slots).toEqual(['table.fields.manage'])
    expect(byId('doc-transcription')?.slots).toEqual(['table.row.create'])
  })
})
