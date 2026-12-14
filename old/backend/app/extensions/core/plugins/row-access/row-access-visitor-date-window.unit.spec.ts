import type { RowGuardSettings } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { Translate } from '#core/i18n'
import { TableFactory } from '#database/factories/table.factory'
import { RowAccessControlGuard } from '#extensions/core/plugins/row-access/guard.service'
import { RowAccessProvisionerContract } from '#extensions/core/plugins/row-access/row-access-provisioner.contract'
import type { DateContract } from '#services/date/date.contract'
import DateService from '#services/date/date.service'
import { fromContainer } from '#tests/di-fixtures'
import { guardContext, makeRow } from '#tests/row-access-guard-fixtures'

/**
 * For a visitor (no userId) `adjustListQuery` returned `{}` whenever
 * visibility and fieldVisibility were off, so the configured date window never
 * reached the public listing, while `canRead` denied the same rows on the
 * detail route.
 */

/** Neither `adjustListQuery` nor `canRead` touch the provisioner. */
class UnusedProvisioner extends RowAccessProvisionerContract {
  async provision(_t: Translate): Promise<never> {
    throw new Error('provision is not exercised here')
  }
}

const dateService = fromContainer<DateContract>(DateService)

const table = TableFactory.makeTable({})
const visitor = guardContext({ userId: undefined })

function makeGuard(): RowAccessControlGuard {
  return new RowAccessControlGuard(new UnusedProvisioner(), dateService())
}

const SETTINGS: RowGuardSettings = {
  visibility: {
    enabled: false,
    fieldSlug: '',
    values: [],
    groupMatrix: {},
    defaultValue: null,
  },
  fieldVisibility: { enabled: false, fieldSlug: '' },
  creatorBypass: { enabled: true },
  dateWindow: { mode: 'createdAt-sliding', slidingDays: 30 },
}

describe('row-access > visitor listing honours the date window', () => {
  it('canRead denies an out-of-window row to a visitor', () => {
    const old = makeRow({ createdAt: new Date('2000-01-01T00:00:00Z') })

    expect(makeGuard().canRead(old, visitor, table, SETTINGS)).toBe('deny')
  })

  it('adjustListQuery adds the same window to the visitor list query', () => {
    const query = makeGuard().adjustListQuery({}, visitor, table, SETTINGS)

    expect(query).toEqual({
      createdAt: { $gte: expect.any(Date) },
    })
  })

  it('without any restrictive mode the visitor list stays unrestricted', () => {
    const query = makeGuard().adjustListQuery({}, visitor, table, {
      ...SETTINGS,
      dateWindow: { mode: 'off' },
    })

    expect(query).toEqual({})
  })
})
