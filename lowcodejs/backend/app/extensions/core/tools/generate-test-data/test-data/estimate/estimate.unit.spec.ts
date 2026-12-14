import { ACCESS_DENIAL, TABLE_ID_DENIAL } from '@lowcodejs/shared'
import type { Table, TableIdDenial } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import TestDataEstimateService from '#extensions/core/tools/generate-test-data/test-data-estimate.service'
import PermissionService from '#services/permission/permission.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import GenerateTestDataTestDataEstimateUseCase from './estimate.use-case'

const TABLE = TableFactory.makeTable({
  _id: 'tbl-1',
  fields: [FieldFactory.makeTextShortField()],
})

/**
 * The real estimate (pure arithmetic over the table) and the permission
 * answered at the boundary: `access` is what `accessToTableId` decides.
 */
function setup(
  access: () => Promise<Either<TableIdDenial, Table>>,
): GenerateTestDataTestDataEstimateUseCase {
  return configureServiceTest({
    service: GenerateTestDataTestDataEstimateUseCase,
    mocks: [
      provide(
        TestDataEstimateService,
        configureServiceTest({ service: TestDataEstimateService }),
      ),
      provide(PermissionService, { accessToTableId: access }),
    ],
  })
}

const PAYLOAD = { tableId: 'tbl-1', quantity: 100 }

describe('generate-test-data > estimate', () => {
  it('answers the estimate of the table the actor may write', async () => {
    const result = await setup(async () => right(TABLE)).execute(
      PAYLOAD,
      actorOf('u-1'),
    )

    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject({
      requested: 100,
      realTargetQuantity: 100,
      willSimulate: false,
    })
  })

  it('answers 404 for a table out of reach, like one that does not exist', async () => {
    const result = await setup(async () =>
      left(TABLE_ID_DENIAL.TABLE_NOT_FOUND),
    ).execute(PAYLOAD, actorOf('u-1'))

    expect(result.value).toMatchObject({
      status: 404,
      code: 'TABLE_NOT_FOUND',
    })
  })

  it('answers 403 when the actor may not create rows', async () => {
    const result = await setup(async () =>
      left(ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS),
    ).execute(PAYLOAD, actorOf('u-1'))

    expect(result.value).toMatchObject({ status: 403 })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await setup(() =>
      Promise.reject(new Error('mongo down')),
    ).execute(PAYLOAD, actorOf('u-1'))

    expect(result.value).toMatchObject({
      status: 500,
      code: 'GENERATE_TEST_DATA_ERROR',
    })
  })
})
