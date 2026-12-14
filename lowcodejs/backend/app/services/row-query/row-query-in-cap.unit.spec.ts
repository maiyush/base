/// <reference types="vite/client" />
import type { Field, FieldConfigurationRelationship } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeAll, describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import FieldFilterService from '#services/field-filter/field-filter.service'
import RowQueryService from '#services/row-query/row-query.service'
import { fromContainer, provide, useContainer } from '#tests/di-fixtures'

/**
 * `?relacionamento=<id>,<id>,...` became an `$in` of whatever size the client
 * sent: `String(value).split(',')` without any cap. A hundred thousand ids in a GET
 * are an `$in` of a hundred thousand elements, and Mongo scans the index for each one.
 *
 * The second side of the same `split`: an id outside the hex format reaches the
 * ObjectId path and becomes a `CastError` — 500 for what is invalid client input.
 */

const RELATION_CONFIG: FieldConfigurationRelationship = {
  table: { _id: 'tbl-1', slug: 'obra' },
  field: { _id: 'fld-1', slug: 'nome' },
  order: 'asc',
}

// The real graph, through the same production registry (`di-registry`).
beforeAll(async () => {
  await useContainer()
})

/**
 * The real builder; only the relationship is a double (OWNS_FK: the fragment is
 * `null` and the filter stays on the row itself).
 */
function makeBuilder(): RowQueryService {
  return configureServiceTest({
    service: RowQueryService,
    mocks: [provide(RowRepository, new RowMemoryRepository())],
  })
}

const field: Field = FieldFactory.makeRelationshipField(RELATION_CONFIG, {
  slug: 'relacionamento',
})

const objectId = (index: number): string => index.toString(16).padStart(24, '0')

describe('row-query > teto do $in', () => {
  it('refuses more than 200 ids in the relationship filter', async () => {
    const ids = Array.from({ length: 201 }, (_, index) => objectId(index))

    const built = await makeBuilder().build({ relacionamento: ids.join(',') }, [
      field,
    ])

    expect(built.isLeft()).toBe(true)
    expect(built.value).toEqual({ max: 200, slug: 'relacionamento' })
  })

  it('accepts exactly 200 ids', async () => {
    const ids = Array.from({ length: 200 }, (_, index) => objectId(index))

    const built = await makeBuilder().build({ relacionamento: ids.join(',') }, [
      field,
    ])

    if (built.isLeft()) throw new Error('200 ids cabem no teto')
    expect(built.value['relacionamento']).toEqual({ $in: ids })
  })

  it('discards an id outside the format instead of letting it become a CastError', async () => {
    const valid = objectId(1)

    const built = await makeBuilder().build(
      { relacionamento: `${valid},nao-e-um-id,../../etc/passwd` },
      [field],
    )

    if (built.isLeft()) throw new Error('um id cabe no teto')
    expect(built.value['relacionamento']).toEqual({ $in: [valid] })
  })
})
describe('field-filter > teto do $in', () => {
  const service = fromContainer<FieldFilterService>(FieldFilterService)

  it('refuses more than 200 values in refIn', () => {
    const values = Array.from({ length: 201 }, (_, index) => `v${index}`)

    const refIn = service().refIn(values.join(','))

    expect(refIn.isLeft()).toBe(true)
    expect(refIn.value).toEqual({ max: 200 })
  })

  it('accepts exactly 200 values', () => {
    const values = Array.from({ length: 200 }, (_, index) => `v${index}`)

    expect(service().refIn(values.join(',')).value).toEqual({ $in: values })
  })
})
