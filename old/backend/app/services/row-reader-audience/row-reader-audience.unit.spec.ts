import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { UserFactory } from '#database/factories/user.factory'
import PermissionService from '#services/permission/permission.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowReaderAudienceService from '#services/row-reader-audience/row-reader-audience.service'
import { provide } from '#tests/di-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'

function build(input: {
  allowed: boolean
  hidden: boolean
}): RowReaderAudienceService {
  return configureServiceTest({
    service: RowReaderAudienceService,
    mocks: [
      provide(PermissionService, {
        authorize: async (): Promise<{ allowed: boolean }> => ({
          allowed: input.allowed,
        }),
      }),
      provide(RowAccessGuardService, {
        assertCanReadParentRow: async (): Promise<{ code: string } | null> => {
          if (input.hidden) return { code: 'ROW_NOT_FOUND' }
          return null
        },
      }),
    ],
  })
}

const ROW = makeRow({ _id: 'card-1' })

describe('RowReaderAudienceService.canRead', () => {
  it('reads who has VIEW_ROW and passes the row guard', async () => {
    const audience = build({ allowed: true, hidden: false })
    expect(
      await audience.canRead(
        UserFactory.makeUser(),
        TableFactory.makeTable(),
        ROW,
      ),
    ).toBe(true)
  })

  it('without VIEW_ROW on the table, does not read', async () => {
    const audience = build({ allowed: false, hidden: false })
    expect(
      await audience.canRead(
        UserFactory.makeUser(),
        TableFactory.makeTable(),
        ROW,
      ),
    ).toBe(false)
  })

  it('with the row hidden by the guard (folder, own only), does not read', async () => {
    const audience = build({ allowed: true, hidden: true })
    expect(
      await audience.canRead(
        UserFactory.makeUser(),
        TableFactory.makeTable(),
        ROW,
      ),
    ).toBe(false)
  })
})
