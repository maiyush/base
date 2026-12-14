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
 * The visibility branch of `canWrite` read `readVisibility(payload, ...)` -- the
 * **payload**. The value stored on the current row was never consulted, and
 * `dateWindow` was not evaluated on any write. Without a creator-bypass match
 * the guard fell into `abstain`, which the service treats as allow (decision #2).
 *
 * Result: a `PUT /tables/<slug>/rows/<id>` whose `data` did not touch the
 * visibility field passed -- and, since the 200 returns the row, the update was
 * also the read path `canRead` denied.
 */

/** The guard does not touch the provisioner in `canWrite`; see `makeGuard`. */
class UnusedProvisioner extends RowAccessProvisionerContract {
  async provision(_t: Translate): Promise<never> {
    throw new Error('provision nao e exercitado por canWrite')
  }
}

// `canWrite` only passes the table on to `canRead`, which does not read it.
const table = TableFactory.makeTable({})

const dateService = fromContainer<DateContract>(DateService)

function makeGuard(): RowAccessControlGuard {
  return new RowAccessControlGuard(new UnusedProvisioner(), dateService())
}

/** Visibility on, `CONFIDENTIAL` only for the board group. */
const SETTINGS: RowGuardSettings = {
  visibility: {
    enabled: true,
    fieldSlug: 'visibility',
    values: ['PUBLIC', 'CONFIDENTIAL'],
    // `[]` does not mean "everyone": `ctxCanSeeValue` rejects an empty list. PUBLIC
    // must cite both groups to be visible to both.
    groupMatrix: {
      PUBLIC: ['grupo-comercial', 'grupo-diretoria'],
      CONFIDENTIAL: ['grupo-diretoria'],
    },
    defaultValue: 'PUBLIC',
  },
  fieldVisibility: { enabled: false, fieldSlug: '' },
  // Off on purpose: with it on the creator bypass would answer
  // first, and the branch under test would not be reached.
  creatorBypass: { enabled: false },
  dateWindow: { mode: 'off' },
}

const outsider = guardContext({
  userId: 'fora-da-diretoria',
  groupIds: new Set<string>(['grupo-comercial']),
})

const insider = guardContext({
  userId: 'da-diretoria',
  groupIds: new Set<string>(['grupo-diretoria']),
})

const secretRow = makeRow({ _id: 'row-1', visibility: ['CONFIDENTIAL'] })
const publicRow = makeRow({ _id: 'row-2', visibility: ['PUBLIC'] })

describe('row-access > canWrite looks at the current row', () => {
  it('denies the update of a row the actor cannot read, even without touching the visibility', () => {
    const decision = makeGuard().canWrite(
      secretRow,
      outsider,
      table,
      { campo: 'sobrescrito' },
      'update',
      SETTINGS,
    )

    expect(decision).toEqual({
      decision: 'deny',
      reason: 'ROW_WRITE_RESTRICTED',
    })
  })

  it('denies the delete for the same reason', () => {
    const decision = makeGuard().canWrite(
      secretRow,
      outsider,
      table,
      null,
      'delete',
      SETTINGS,
    )

    expect(decision.decision).toBe('deny')
  })

  it('denies when the time window has already closed over the current row', () => {
    const decision = makeGuard().canWrite(
      makeRow({
        _id: 'row-3',
        visibility: ['PUBLIC'],
        createdAt: new Date('2020-01-01'),
      }),
      outsider,
      table,
      { campo: 'x' },
      'update',
      {
        ...SETTINGS,
        dateWindow: { mode: 'createdAt-sliding', slidingDays: 1 },
      },
    )

    expect(decision.decision).toBe('deny')
  })

  it('allows the update of the row the actor sees', () => {
    const decision = makeGuard().canWrite(
      publicRow,
      outsider,
      table,
      { campo: 'ok' },
      'update',
      SETTINGS,
    )

    expect(decision.decision).toBe('abstain')
  })

  it('allows the confidential row for whoever is in its group', () => {
    const decision = makeGuard().canWrite(
      secretRow,
      insider,
      table,
      { campo: 'ok' },
      'update',
      SETTINGS,
    )

    expect(decision.decision).toBe('abstain')
  })

  it('create has no current row and keeps evaluating only the payload', () => {
    const denied = makeGuard().canWrite(
      null,
      outsider,
      table,
      { visibility: ['CONFIDENTIAL'] },
      'create',
      SETTINGS,
    )
    expect(denied.decision).toBe('deny')

    const allowed = makeGuard().canWrite(
      null,
      outsider,
      table,
      { visibility: ['PUBLIC'] },
      'create',
      SETTINGS,
    )
    expect(allowed.decision).toBe('abstain')
  })
})
