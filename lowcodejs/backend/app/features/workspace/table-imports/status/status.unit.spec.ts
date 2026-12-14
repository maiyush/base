import { TABLE_IMPORT_STATUS, TABLE_IMPORT_STEP } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import WorkspaceTableImportStatusUseCase from '#features/workspace/table-imports/status/status.use-case'
import { TableRepository } from '#repositories/table/table.repository'
import { TableImportMemoryRepository } from '#repositories/table-import/table-import.memory.repository'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { OWNER, seedImport, STRANGER } from '#tests/table-import-fixtures'

const TABLE_ID = '00000000000000000000cc01'

/** The slug of the table the import created, as the repository answers it. */
const TABLES = {
  slugOf: async (): Promise<string> => 'criaturas',
}

function build(
  tableImports: TableImportMemoryRepository,
): WorkspaceTableImportStatusUseCase {
  return configureServiceTest({
    service: WorkspaceTableImportStatusUseCase,
    mocks: [
      provide(TableImportRepository, tableImports),
      provide(TableRepository, TABLES),
    ],
  })
}

describe('file-import > status', () => {
  it('answers the progress the worker recorded', async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)
    await tableImports.recordProgress(
      session.id,
      TABLE_IMPORT_STEP.IMPORTING_RECORDS,
      { processed: 1, total: 2, errors: 0 },
    )

    const result = await build(tableImports).execute({
      importId: session.id,
      actor: actorOf(OWNER),
    })

    expect(result.isRight() && result.value).toEqual({
      importId: session.id,
      status: TABLE_IMPORT_STATUS.RUNNING,
      step: TABLE_IMPORT_STEP.IMPORTING_RECORDS,
      processed: 1,
      total: 2,
      errors: 0,
      tableSlug: null,
    })
  })

  it('answers the slug of the table a finished import created', async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)
    await tableImports.recordOutcome(session.id, {
      table: TABLE_ID,
      failures: [],
      total: 2,
      failed: 0,
      committedAt: new Date('2026-10-16T12:00:00.000Z'),
    })

    const result = await build(tableImports).execute({
      importId: session.id,
      actor: actorOf(OWNER),
    })

    expect(result.isRight() && result.value).toMatchObject({
      status: TABLE_IMPORT_STATUS.COMPLETED,
      tableSlug: 'criaturas',
    })
  })

  it("answers 404 for someone else's session", async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)

    const result = await build(tableImports).execute({
      importId: session.id,
      actor: actorOf(STRANGER),
    })

    expect(result.isLeft() && result.value.code).toBe('FILE_IMPORT_NOT_FOUND')
  })
})
