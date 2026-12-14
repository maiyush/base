import {
  TABLE_PERMISSION,
  EXTENSION_TABLE_SCOPE_MODE,
  FIELD_NATIVE_LIST,
} from '@lowcodejs/shared'
import type { RowGuardSettings } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import { cleanDynamicCollections } from '#tests/database-fixtures'
import { bindExtensionState } from '#tests/extension-seed-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  publicPermissions,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

const SETTINGS: RowGuardSettings = {
  visibility: {
    enabled: false,
    fieldSlug: '',
    values: [],
    groupMatrix: {},
    defaultValue: null,
  },
  fieldVisibility: { enabled: false, fieldSlug: '' },
  creatorBypass: { enabled: false },
  dateWindow: { mode: 'createdAt-sliding', slidingDays: 30 },
}

/**
 * The anonymous listing of a public table skipped the row-access
 * date window that the detail route (`canRead`) enforces.
 */
describe('E2E row-access > visitor listing honours the date window', () => {
  beforeEach(async () => {
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await cleanDynamicCollections()
    await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.extensionWorkspaceStates.collection().deleteMany({}),
    )
  })

  it('an anonymous visitor does not list rows outside the window', async () => {
    const { table } = await seedTable({
      owner: new ObjectId().toString(),
      permissions: publicPermissions(
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
      ),
      fields: [...FIELD_NATIVE_LIST, fieldPayload()],
    })
    const tableId = table._id.toString()

    await (
      await rowCollection(table)
    ).insertMany([
      {
        _id: new ObjectId().toString(),
        name: 'expired',
        createdAt: new Date('2000-01-01T00:00:00Z'),
      },
      {
        _id: new ObjectId().toString(),
        name: 'current',
        createdAt: new Date(),
      },
    ])

    const extension = await orFail(
      stores.extensions
        .collection()
        .findOne({ pkg: 'core', extensionId: 'row-access' }),
    )
    await bindExtensionState(
      extension._id,
      {
        enabled: true,
        tableScope: {
          mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC,
          tableIds: [tableId],
        },
        tableSettings: { [tableId]: SETTINGS },
      },
      { installationScope: true },
    )

    const response = await supertest(kernel.server).get(
      '/tables/products/rows/paginated',
    )

    expect(response.statusCode).toBe(200)
    const names = response.body.data.map((row: { name: string }) => row.name)
    expect(names).toEqual(['current'])
  })
})
