import {
  FIELD_TYPE,
  TABLE_STYLE,
  TABLE_IMPORT_STATUS,
  TABLE_IMPORT_STEP,
} from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import type { TableImport } from '#domain/table-import/table-import.entity'
import { stores } from '#tests/stores-fixtures'
import { seedImport } from '#tests/table-import-fixtures'

import { TableImportMemoryRepository } from './table-import.memory.repository'
import TableImportMongoRepository from './table-import.mongo.repository'
import type { TableImportRepository } from './table-import.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): TableImportRepository =>
    getInstanceByToken<TableImportRepository>(TableImportMongoRepository),
  memory: (): TableImportRepository => new TableImportMemoryRepository(),
} satisfies Record<string, () => TableImportRepository>

const OWNER = '00000000000000000000aa01'
const STRANGER = new ObjectId().toHexString()
const TABLE = new ObjectId().toHexString()
const COMMITTED = new Date('2026-10-16T12:00:00.000Z')

describe.each(Object.entries(IMPLEMENTATIONS))(
  'TableImportRepository (%s)',
  (_name, make) => {
    let tableImports: TableImportRepository

    beforeEach(async () => {
      await stores.tableImports.collection().deleteMany({})
      tableImports = make()
    })

    function planned(tableImport: TableImport, jobId: string): TableImport {
      const result = tableImport.plan({
        listName: 'Criaturas',
        style: TABLE_STYLE.LIST,
        selectedSheetId: null,
        headerRowIndex: 0,
        columns: [
          {
            index: 0,
            name: 'Nome',
            type: FIELD_TYPE.TEXT_SHORT,
            format: null,
            included: true,
            multiple: false,
            normalizeCase: true,
            delimiter: ';',
            options: [],
            relation: null,
          },
        ],
        jobId,
      })
      if (result.isLeft()) throw new Error(result.value.code)
      return result.value
    }

    it('create then findOwned returns the same state', async () => {
      const created = await seedImport(tableImports)

      const found = await tableImports.findOwned({
        id: created.id,
        owner: OWNER,
      })

      expect(found?.snapshot()).toMatchObject({
        id: created.id,
        owner: OWNER,
        file: { name: 'criaturas.csv', size: 42 },
        delimiter: ',',
        totalRows: 3,
        status: TABLE_IMPORT_STATUS.PENDING,
        jobId: null,
        columns: [],
      })
    })

    it("another owner's session reads as missing", async () => {
      const created = await seedImport(tableImports)

      const scope = { id: created.id, owner: STRANGER }
      expect(await tableImports.findOwned(scope)).toBeNull()
      expect(await tableImports.detailOwned(scope)).toBeNull()
    })

    it('saveReading writes how the analysis reads the file', async () => {
      const created = await seedImport(tableImports)
      created.recordReading({
        selectedSheetId: null,
        delimiter: ';',
        encoding: 'latin1',
        headerRowIndex: 1,
        totalRows: 2,
      })

      await tableImports.saveReading(created)

      expect(await tableImports.detail(created.id)).toMatchObject({
        delimiter: ';',
        encoding: 'latin1',
        headerRowIndex: 1,
        totalRows: 2,
      })
    })

    it('claimPlan wins once, and releaseJob opens the door again', async () => {
      const created = await seedImport(tableImports)

      expect(await tableImports.claimPlan(planned(created, 'job-1'))).toBe(true)
      expect(await tableImports.claimPlan(planned(created, 'job-2'))).toBe(
        false,
      )
      expect(await tableImports.detail(created.id)).toMatchObject({
        jobId: 'job-1',
        listName: 'Criaturas',
        counters: { processed: 0, total: 3, errors: 0 },
      })

      await tableImports.releaseJob(created.id)

      expect((await tableImports.detail(created.id))?.jobId).toBeNull()
    })

    it('progress lands only while the import is active', async () => {
      const active = await seedImport(tableImports)
      const done = await seedImport(tableImports)
      await tableImports.recordOutcome(done.id, {
        table: TABLE,
        failures: [],
        total: 3,
        failed: 0,
        committedAt: COMMITTED,
      })
      const counters = { processed: 1, total: 3, errors: 0 }
      const step = TABLE_IMPORT_STEP.IMPORTING_RECORDS

      await tableImports.recordProgress(active.id, step, counters)
      await tableImports.recordProgress(done.id, step, counters)

      expect(await tableImports.detail(active.id)).toMatchObject({
        status: TABLE_IMPORT_STATUS.RUNNING,
        step,
        counters,
      })
      expect(await tableImports.detail(done.id)).toMatchObject({
        status: TABLE_IMPORT_STATUS.COMPLETED,
        step: null,
        table: TABLE,
        counters: { processed: 3, total: 3, errors: 0 },
        committedAt: COMMITTED,
      })
    })

    it('markFailed, releaseFile and delete', async () => {
      const created = await seedImport(tableImports)

      await tableImports.markFailed(created.id)
      await tableImports.releaseFile(created.id)

      expect(await tableImports.findActiveView(created.id)).toMatchObject({
        status: TABLE_IMPORT_STATUS.FAILED,
        step: null,
        storage: null,
      })

      await tableImports.delete(created.id)

      expect(await tableImports.detail(created.id)).toBeNull()
    })

    it('listStale answers the sessions created before the cutoff', async () => {
      const created = await seedImport(tableImports)
      const later = new Date(Date.now() + 60 * 60 * 1000)

      const stale = await tableImports.listStale(later, 10)
      const none = await tableImports.listStale(new Date(0), 10)

      expect(stale.map((item) => item._id)).toEqual([created.id])
      expect(none).toEqual([])
    })
  },
)
