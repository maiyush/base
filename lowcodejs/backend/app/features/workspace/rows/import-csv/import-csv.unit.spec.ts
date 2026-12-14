import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { CsvImportQueueContract } from '#services/csv-import-queue/csv-import-queue.contract'
import { CsvImportQueueFake } from '#services/csv-import-queue/csv-import-queue.fake'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import WorkspaceRowImportCsvUseCase from './import-csv.use-case'

const WORKSPACE = { _id: 'ws-1', dataDatabase: 'lowcode_ws_1' }

function setup(
  queue: CsvImportQueueFake,
  tables: TableRepository = new TableMemoryRepository(),
): WorkspaceRowImportCsvUseCase {
  return configureServiceTest({
    service: WorkspaceRowImportCsvUseCase,
    mocks: [
      provide(TableRepository, tables),
      provide(CsvImportQueueContract, queue),
      provide(DateContract, new DateFake(new Date('2026-10-16T12:00:00Z'))),
    ],
  })
}

function customers(): TableMemoryRepository {
  const tables = new TableMemoryRepository()
  tables.seed(TableFactory.makeTable({ slug: 'clientes' }))
  return tables
}

const PAYLOAD = {
  slug: 'clientes',
  actor: actorOf('u-1'),
  csvContent: 'nome\nAna',
  workspace: WORKSPACE,
} as const

describe('rows > import-csv', () => {
  it('enqueues the CSV with the actor, the plane and the browser time zone', async () => {
    const queue = new CsvImportQueueFake()

    const result = await setup(queue, customers()).execute({
      ...PAYLOAD,
      timeZone: 'America/Sao_Paulo',
      headerTimeZone: 'Europe/Lisbon',
    })

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(await queue.findPayload(result.value.jobId)).toEqual({
      slug: 'clientes',
      actorUserId: 'u-1',
      locale: 'pt-BR',
      csvContent: 'nome\nAna',
      workspace: WORKSPACE,
      timeZone: 'America/Sao_Paulo',
    })
  })

  it('falls back to the header time zone when the query has none valid', async () => {
    const queue = new CsvImportQueueFake()

    const result = await setup(queue, customers()).execute({
      ...PAYLOAD,
      timeZone: 'Lugar/Nenhum',
      headerTimeZone: 'Europe/Lisbon',
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect((await queue.findPayload(result.value.jobId))?.timeZone).toBe(
      'Europe/Lisbon',
    )
  })

  it('answers 400 for an empty CSV and enqueues nothing', async () => {
    const queue = new CsvImportQueueFake()

    const result = await setup(queue, customers()).execute({
      ...PAYLOAD,
      csvContent: '  \n ',
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'INVALID_CSV_FILE',
    })
    expect(queue.enqueued.size).toBe(0)
  })

  it('answers 404 for a table that does not exist and enqueues nothing', async () => {
    const queue = new CsvImportQueueFake()

    const result = await setup(queue).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
    expect(queue.enqueued.size).toBe(0)
  })

  it('answers its own 500 when the queue refuses the job', async () => {
    const failing = new (class extends CsvImportQueueFake {
      override enqueue(): Promise<never> {
        return Promise.reject(new Error('redis down'))
      }
    })()

    const result = await setup(failing, customers()).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_IMPORT_CSV_ERROR',
    })
  })
})
