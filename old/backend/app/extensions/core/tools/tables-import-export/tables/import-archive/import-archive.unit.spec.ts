import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { left, right } from '#core/either'
import HTTPException from '#exceptions/http.exception'
import ImportFilesService from '#extensions/core/tools/tables-import-export/import-files.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import TablesImportExportTableImportArchiveUseCase from './import-archive.use-case'
import TablesImportExportTableImportUseCase from '../import/import.use-case'

type Outcome = 'imported' | 'refused' | 'thrown'

const STORAGES = ['s-1', 's-2']

function setup(outcome: Outcome): {
  readonly discarded: string[][]
  readonly useCase: TablesImportExportTableImportArchiveUseCase
} {
  const discarded: string[][] = []
  const IMPORT_BY_OUTCOME = {
    imported: async (): Promise<ReturnType<typeof right>> =>
      right({ tableId: 't-1', slug: 'pedidos', importedRows: 2 }),
    refused: async (): Promise<ReturnType<typeof left>> =>
      left(HTTPException.Conflict('existe', 'TABLE_ALREADY_EXISTS')),
    thrown: async (): Promise<never> => {
      throw new Error('connection reset')
    },
  } satisfies Record<Outcome, () => Promise<unknown>>
  const useCase = configureServiceTest({
    service: TablesImportExportTableImportArchiveUseCase,
    mocks: [
      provide(ImportFilesService, {
        open: async (): Promise<ReturnType<typeof right>> =>
          right({
            fileContent: '{}',
            storageIds: STORAGES,
            restored: 2,
            skipped: 0,
          }),
        discard: async (ids: string[]): Promise<void> => {
          discarded.push(ids)
        },
      }),
      provide(TablesImportExportTableImportUseCase, {
        execute: IMPORT_BY_OUTCOME[outcome],
      }),
    ],
  })
  return { discarded, useCase }
}

function payload(): Parameters<
  TablesImportExportTableImportArchiveUseCase['execute']
>[0] {
  return { archive: Buffer.from('zip'), actor: actorOf('u-1') }
}

describe('tables-import-export > import-archive', () => {
  it('keeps the restored files when the import succeeds', async () => {
    const { discarded, useCase } = setup('imported')

    const result = await useCase.execute(payload())

    expect(result.value).toMatchObject({ restoredFiles: 2, skippedFiles: 0 })
    expect(discarded).toEqual([])
  })

  it('discards the written storages when the import refuses', async () => {
    const { discarded, useCase } = setup('refused')

    const result = await useCase.execute(payload())

    expect(result.value).toMatchObject({ code: 'TABLE_ALREADY_EXISTS' })
    expect(discarded).toEqual([STORAGES])
  })

  it('answers 500 and discards the written storages when the import throws', async () => {
    const { discarded, useCase } = setup('thrown')

    const result = await useCase.execute(payload())

    expect(result.value).toMatchObject({
      status: 500,
      code: 'IMPORT_TABLE_ARCHIVE_ERROR',
    })
    expect(discarded).toEqual([STORAGES])
  })
})
