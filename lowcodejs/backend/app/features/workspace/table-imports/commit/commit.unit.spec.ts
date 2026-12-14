import {
  left,
  right,
  TABLE_STYLE,
  ACCESS_DENIAL,
  TABLE_IMPORT_DELIMITER,
  TABLE_IMPORT_ON_MISSING,
  TABLE_IMPORT_RELATION_MODE,
  TABLE_IMPORT_STATUS,
} from '@lowcodejs/shared'
import type { Either, TableIdDenial } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import WorkspaceTableImportCommitUseCase from '#features/workspace/table-imports/commit/commit.use-case'
import { TableImportMemoryRepository } from '#repositories/table-import/table-import.memory.repository'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import type { FileImportJobPayload } from '#services/file-import-queue/file-import-queue.contract'
import { FileImportQueueContract } from '#services/file-import-queue/file-import-queue.contract'
import PermissionService from '#services/permission/permission.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  OWNER,
  seedImport,
  STRANGER,
  textColumn,
} from '#tests/table-import-fixtures'

/**
 * The `commit` used to decide by reading and then writing: two simultaneous
 * requests (the double click on "Importar") read the same state and enqueued
 * two jobs, the same file imported twice. The claim is now one conditional
 * write; the memory repository honors the same promise, with no yield
 * between its check and its write.
 */

class QueueDouble {
  readonly enqueued: FileImportJobPayload[] = []
  private sequence = 0

  nextJobId(): string {
    this.sequence += 1
    return `import-${this.sequence}`
  }

  async enqueue(payload: FileImportJobPayload): Promise<string> {
    await Promise.resolve()
    this.enqueued.push(payload)
    return payload.jobId ?? this.nextJobId()
  }
}

/** A queue that is down: the claim must be released. */
class FailingQueueDouble extends QueueDouble {
  override async enqueue(): Promise<string> {
    await Promise.resolve()
    throw new Error('queue down')
  }
}

/** The access to a relation's target table, granted or refused. */
class PermissionDouble {
  constructor(private readonly denial: TableIdDenial | null = null) {}

  async accessToTableId(): Promise<Either<TableIdDenial, null>> {
    if (this.denial) return left(this.denial)
    return right(null)
  }
}

function build(
  tableImports: TableImportMemoryRepository,
  queue: QueueDouble = new QueueDouble(),
  permission: PermissionDouble = new PermissionDouble(),
): WorkspaceTableImportCommitUseCase {
  return configureServiceTest({
    service: WorkspaceTableImportCommitUseCase,
    mocks: [
      provide(FileImportQueueContract, queue),
      provide(PermissionService, permission),
      provide(TableImportRepository, tableImports),
    ],
  })
}

type Payload = Parameters<WorkspaceTableImportCommitUseCase['execute']>[0]

function commitPayload(
  importId: string,
  overrides: Partial<Payload> = {},
): Payload {
  return {
    importId,
    actor: actorOf(OWNER),
    listName: 'Criaturas',
    sheetId: null,
    headerRowIndex: 0,
    style: TABLE_STYLE.LIST,
    columns: [
      {
        ...textColumn(0, 'Nome'),
        delimiter: TABLE_IMPORT_DELIMITER.SEMICOLON,
      },
    ],
    ...overrides,
  }
}

/** A column that links to an existing table. */
const LINKED = {
  ...textColumn(1, 'Tipo'),
  relation: {
    mode: TABLE_IMPORT_RELATION_MODE.LINK_EXISTING,
    targetTableId: '00000000000000000000cc01',
    targetTableName: null,
    matchFieldId: null,
    onMissing: TABLE_IMPORT_ON_MISSING.LEAVE_EMPTY,
  },
}

describe('file-import > commit', () => {
  it('stores the plan with the delimiter as the character and enqueues it', async () => {
    const tableImports = new TableImportMemoryRepository()
    const queue = new QueueDouble()
    const session = await seedImport(tableImports)

    const result = await build(tableImports, queue).execute(
      commitPayload(session.id),
    )

    expect(result.isRight() && result.value).toEqual({
      importId: session.id,
      jobId: 'import-1',
    })
    expect(queue.enqueued).toHaveLength(1)
    const stored = await tableImports.detail(session.id)
    expect(stored).toMatchObject({
      listName: 'Criaturas',
      style: TABLE_STYLE.LIST,
      status: TABLE_IMPORT_STATUS.PENDING,
      jobId: 'import-1',
      counters: { processed: 0, total: 3, errors: 0 },
      failures: [],
    })
    expect(stored?.columns[0]?.delimiter).toBe(';')
  })

  it('enqueues one job only when two commits arrive together', async () => {
    const tableImports = new TableImportMemoryRepository()
    const queue = new QueueDouble()
    const session = await seedImport(tableImports)
    const useCase = build(tableImports, queue)

    const [first, second] = await Promise.all([
      useCase.execute(commitPayload(session.id)),
      useCase.execute(commitPayload(session.id)),
    ])

    expect(first.isRight()).toBe(true)
    expect(second.isRight()).toBe(true)
    // The same file cannot become two tables.
    expect(queue.enqueued).toHaveLength(1)
    const jobIds = [first, second].flatMap((result) => {
      if (result.isLeft()) return []
      return [result.value.jobId]
    })
    expect(new Set(jobIds).size).toBe(1)
  })

  it('releases the claim when enqueueing the job fails', async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)

    const result = await build(tableImports, new FailingQueueDouble()).execute(
      commitPayload(session.id),
    )

    expect(result.isLeft() && result.value.code).toBe(
      'WORKSPACE_TABLE_IMPORT_COMMIT_ERROR',
    )
    expect((await tableImports.detail(session.id))?.jobId).toBeNull()
  })

  it("answers 404 for someone else's session", async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)

    const result = await build(tableImports).execute(
      commitPayload(session.id, { actor: actorOf(STRANGER) }),
    )

    expect(result.isLeft() && result.value.code).toBe('FILE_IMPORT_NOT_FOUND')
  })

  it('answers 400 with no included column, before the access check', async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)

    const result = await build(
      tableImports,
      new QueueDouble(),
      new PermissionDouble(ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS),
    ).execute(
      commitPayload(session.id, {
        columns: [{ ...LINKED, included: false }],
      }),
    )

    expect(result.isLeft() && result.value.code).toBe('FILE_IMPORT_NO_FIELDS')
    expect((await tableImports.detail(session.id))?.jobId).toBeNull()
  })

  it('answers 403 for a foreign target before the duplicated name', async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)

    const result = await build(
      tableImports,
      new QueueDouble(),
      new PermissionDouble(ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS),
    ).execute(
      commitPayload(session.id, {
        columns: [LINKED, { ...textColumn(2, ' tipo ') }],
      }),
    )

    expect(result.isLeft() && result.value.code).toBe(
      'INSUFFICIENT_PERMISSIONS',
    )
  })

  it('answers 409 for a repeated field name and claims nothing', async () => {
    const tableImports = new TableImportMemoryRepository()
    const queue = new QueueDouble()
    const session = await seedImport(tableImports)

    const result = await build(tableImports, queue).execute(
      commitPayload(session.id, {
        columns: [textColumn(0, 'Nome'), textColumn(1, ' nome ')],
      }),
    )

    expect(result.isLeft() && result.value.code).toBe(
      'FILE_IMPORT_DUPLICATED_FIELD',
    )
    expect(result.isLeft() && result.value.message).toBe(
      'O campo " nome " aparece mais de uma vez.',
    )
    expect(queue.enqueued).toHaveLength(0)
    expect((await tableImports.detail(session.id))?.jobId).toBeNull()
  })
})
