import { text } from 'node:stream/consumers'

import { RELATIONSHIP_ON_DELETE } from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import FieldService from '#services/field/field.service'
import { FILTER_MAX_IN_VALUES } from '#services/field-filter/field-filter.service'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'
import {
  csvExport,
  fieldServiceFor,
  rowNestedProjection,
} from '#tests/row-read-fixtures'
import { stubFieldVisibility } from '#tests/unit-fixtures'

import WorkspaceRowExportCsvUseCase from './export-csv.use-case'

const NOW = new Date('2026-10-16T12:00:00Z')

/**
 * `clientes` with `nome`, the hidden `salario`, a password `senha`, a
 * relationship `cidade` and a dropdown `tipo`: two live rows in departments
 * `a` and `b`, and one in the trash.
 */
function world(): MemoryWorld {
  const w = new MemoryWorld({ now: NOW })
  w.tables.seed(
    TableFactory.makeTable({
      slug: 'clientes',
      fields: [
        FieldFactory.makeTextShortField({ slug: 'nome' }),
        FieldFactory.makeTextShortField({ slug: 'setor' }),
        FieldFactory.makeTextShortField({ slug: 'salario' }),
        FieldFactory.makePasswordField({ slug: 'senha' }),
        FieldFactory.makeRelationshipField(
          {
            table: { _id: '00000000000000000000bb01', slug: 'cidades' },
            field: { _id: 'f-cidade-nome', slug: 'nome' },
            order: 'asc',
            onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
          },
          { _id: 'f-cidade', slug: 'cidade' },
        ),
        FieldFactory.makeDropdownField([], { _id: 'f-tipo', slug: 'tipo' }),
      ],
    }),
  )
  w.rows.of('clientes').push(
    makeRow({
      _id: 'r-1',
      nome: 'Ana',
      setor: 'a',
      salario: '9000',
      senha: 'hash:x',
    }),
    makeRow({ _id: 'r-2', nome: 'Bia', setor: 'b' }),
    makeRow({ _id: 'r-3', nome: 'Cid', setor: 'a', trashedAt: new Date(0) }),
  )
  return w
}

function setup(
  w: MemoryWorld,
  csv: CsvExportService | object = csvExport(NOW),
  extra: ReadonlyArray<ServiceMock> = [],
): WorkspaceRowExportCsvUseCase {
  const visibility = stubFieldVisibility(['salario'])
  return w.build(WorkspaceRowExportCsvUseCase, [
    provide(FieldService, fieldServiceFor(new FieldMemoryRepository(), NOW)),
    provide(FieldVisibilityService, visibility),
    provide(
      RowNestedProjectionService,
      rowNestedProjection(visibility, w.tables),
    ),
    provide(CsvExportService, csv),
    ...extra,
  ])
}

/** `count` comma-separated ids, one past the cap of a filter. */
function ids(count: number): string {
  return Array.from({ length: count }, (_, index) =>
    (index + 1).toString(16).padStart(24, '0'),
  ).join(',')
}

const PAYLOAD = {
  query: { slug: 'clientes' },
  actor: actorOf('u-1'),
}

async function csvOf(w: MemoryWorld): Promise<string> {
  const result = await setup(w).execute(PAYLOAD)
  if (result.isLeft()) throw new Error(result.value.code)
  return text(result.value)
}

describe('rows > export-csv', () => {
  it('streams the live rows without the hidden field nor the password hash', async () => {
    const csv = await csvOf(world())

    const lines = csv.trim().split('\n')
    expect(lines).toHaveLength(3)
    expect(csv).toContain('Ana')
    expect(csv).toContain('Bia')
    expect(csv).not.toContain('Cid')
    expect(csv).not.toContain('9000')
    expect(csv).not.toContain('hash:x')
  })

  it('exports only the rows the guard lets the actor see', async () => {
    const w = world()
    w.restrictRows().listQuery = { setor: 'b' }

    const csv = await csvOf(w)

    expect(csv).toContain('Bia')
    expect(csv).not.toContain('Ana')
  })

  it('answers 400 naming the field whose filter has too many values', async () => {
    const result = await setup(world()).execute({
      ...PAYLOAD,
      query: { ...PAYLOAD.query, cidade: ids(FILTER_MAX_IN_VALUES + 1) },
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FILTER_TOO_MANY_VALUES',
      errors: { cidade: expect.stringContaining(String(FILTER_MAX_IN_VALUES)) },
    })
  })

  it('answers 400 without a field when the overflow is of a reference', async () => {
    const result = await setup(world()).execute({
      ...PAYLOAD,
      query: { ...PAYLOAD.query, tipo: ids(FILTER_MAX_IN_VALUES + 1) },
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FILTER_TOO_MANY_VALUES',
    })
    expect(result.value).not.toHaveProperty('errors.tipo')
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

  it('answers 404 for a table that does not exist', async () => {
    const result = await setup(world()).execute({
      ...PAYLOAD,
      query: { slug: 'sumida' },
    })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await setup(world(), csvExport(NOW), [
      provide(TableRepository, {
        activeDetailBySlug: (): Promise<never> =>
          Promise.reject(new Error('mongo down')),
      }),
    ]).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_EXPORT_CSV_ERROR',
    })
  })
})
