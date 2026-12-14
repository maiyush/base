import { text } from 'node:stream/consumers'

import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import CsvExportService from '#services/csv-export/csv-export.service'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import FieldService from '#services/field/field.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import type { GroupWorld } from '#tests/row-group-fixtures'
import {
  failingGroupWorld,
  GROUP_ROW_ID,
  groupMocks,
  seedGroupWorld,
} from '#tests/row-group-fixtures'
import { csvExport, fieldServiceFor } from '#tests/row-read-fixtures'

import WorkspaceRowGroupExportCsvUseCase from './export-csv.use-case'

const NOW = new Date('2026-10-16T12:00:00Z')

function world(): GroupWorld {
  return seedGroupWorld()
}

function setup(
  w: GroupWorld,
  csv: CsvExportService | object = csvExport(NOW),
): WorkspaceRowGroupExportCsvUseCase {
  return configureServiceTest({
    service: WorkspaceRowGroupExportCsvUseCase,
    mocks: [
      ...groupMocks(w),
      provide(FieldService, fieldServiceFor(w.memory.fields, NOW)),
      provide(CsvExportService, csv),
      provide(DateContract, new DateFake(NOW)),
    ],
  })
}

const PAYLOAD = {
  slug: 'pedidos',
  rowId: GROUP_ROW_ID,
  groupSlug: 'itens',
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

describe('group > export-csv', () => {
  it('streams the live items, without the stored password', async () => {
    const result = await setup(world()).execute(PAYLOAD)

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    const csv = await text(result.value)
    const lines = csv.trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain('2')
    expect(csv).not.toContain('hash:segredo')
  })

  it('answers 422 above the export limit', async () => {
    const real = csvExport(NOW)

    const result = await setup(world(), {
      exceedsLimit: (): boolean => true,
      limitMessage: () => real.limitMessage(),
    }).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 422,
      code: 'EXPORT_LIMIT_EXCEEDED',
    })
  })

  it.each([
    ['table', { slug: 'sumida' }, 'TABLE_NOT_FOUND'],
    ['hidden group', { groupSlug: 'notas' }, 'GROUP_NOT_FOUND'],
    ['row', { rowId: '00000000000000000000bb09' }, 'ROW_NOT_FOUND'],
  ])('answers 404 for a %s', async (_, change, code) => {
    const result = await setup(world()).execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({ status: 404, code })
  })

  it('answers 404 for a parent row the guard hides', async () => {
    const w = world()
    w.memory.restrictRows().hidden.add(GROUP_ROW_ID)

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await setup(failingGroupWorld()).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_GROUP_EXPORT_CSV_ERROR',
    })
  })
})
