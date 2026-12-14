import {
  FIELD_TYPE,
  TABLE_STYLE,
  TABLE_IMPORT_EXTENSION,
  TABLE_IMPORT_STATUS,
} from '@lowcodejs/shared'
import type { TableImportColumnConfig } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { TableImportPlan } from './table-import.entity'
import { TableImport } from './table-import.entity'

const COMMITTED = new Date('2026-10-16T12:00:00.000Z')

function column(
  index: number,
  name: string,
  included = true,
): TableImportColumnConfig {
  return {
    index,
    name,
    type: FIELD_TYPE.TEXT_SHORT,
    format: null,
    included,
    multiple: false,
    normalizeCase: true,
    delimiter: null,
    options: [],
    relation: null,
  }
}

function session(): TableImport {
  return TableImport.create({
    id: 'import-1',
    owner: 'user-1',
    file: {
      name: 'a.xlsx',
      size: 10,
      extension: TABLE_IMPORT_EXTENSION.XLSX,
    },
    storage: 'storage-1',
    sheets: [
      { id: 'sheet-1', name: 'Plan1' },
      { id: 'sheet-2', name: 'Plan2' },
    ],
    delimiter: null,
    encoding: 'utf-8',
    totalRows: 12,
  })
}

function plan(overrides: Partial<TableImportPlan> = {}): TableImportPlan {
  return {
    listName: 'Criaturas',
    style: TABLE_STYLE.LIST,
    selectedSheetId: null,
    headerRowIndex: 1,
    columns: [column(0, 'Nome'), column(1, 'Tipo')],
    jobId: 'job-1',
    ...overrides,
  }
}

describe('TableImport', () => {
  it('is born PENDING on the first sheet, with no plan nor job', () => {
    expect(session().snapshot()).toMatchObject({
      status: TABLE_IMPORT_STATUS.PENDING,
      selectedSheetId: 'sheet-1',
      headerRowIndex: 0,
      totalRows: 12,
      jobId: null,
      table: null,
      columns: [],
      counters: { processed: 0, total: 0, errors: 0 },
    })
  })

  it('recordReading keeps how the analysis read the file', () => {
    const tableImport = session()

    tableImport.recordReading({
      selectedSheetId: 'sheet-2',
      delimiter: ';',
      encoding: 'latin1',
      headerRowIndex: 2,
      totalRows: 7,
    })

    expect(tableImport.snapshot()).toMatchObject({
      selectedSheetId: 'sheet-2',
      delimiter: ';',
      encoding: 'latin1',
      headerRowIndex: 2,
      totalRows: 7,
    })
  })

  describe('requireIncluded', () => {
    it('answers the included columns', () => {
      const result = TableImport.requireIncluded([
        column(0, 'Nome'),
        column(1, 'Tipo', false),
      ])

      expect(result.isRight() && result.value.map((item) => item.name)).toEqual(
        ['Nome'],
      )
    })

    it('refuses when no column is included', () => {
      const result = TableImport.requireIncluded([column(0, 'Nome', false)])

      expect(result.isLeft() && result.value.code).toBe('FILE_IMPORT_NO_FIELDS')
    })
  })

  describe('plan', () => {
    it('takes the plan and the job, and starts over from the data rows', () => {
      const tableImport = session()

      const result = tableImport.plan(plan())

      expect(result.isRight()).toBe(true)
      expect(tableImport.jobId).toBe('job-1')
      expect(tableImport.snapshot()).toMatchObject({
        listName: 'Criaturas',
        style: TABLE_STYLE.LIST,
        selectedSheetId: 'sheet-1',
        headerRowIndex: 1,
        status: TABLE_IMPORT_STATUS.PENDING,
        counters: { processed: 0, total: 12, errors: 0 },
        failures: [],
      })
    })

    it('switches to the sheet the commit names', () => {
      const tableImport = session()

      tableImport.plan(plan({ selectedSheetId: 'sheet-2' }))

      expect(tableImport.snapshot().selectedSheetId).toBe('sheet-2')
    })

    it('refuses a plan with no included column', () => {
      const tableImport = session()

      const result = tableImport.plan(
        plan({ columns: [column(0, 'Nome', false)] }),
      )

      expect(result.isLeft() && result.value.code).toBe('FILE_IMPORT_NO_FIELDS')
      expect(tableImport.jobId).toBeNull()
    })

    it('refuses two included columns with the same name, case and spaces aside', () => {
      const tableImport = session()

      const result = tableImport.plan(
        plan({ columns: [column(0, 'Nome'), column(1, ' NOME ')] }),
      )

      expect(result.isLeft() && result.value).toEqual({
        code: 'FILE_IMPORT_DUPLICATED_FIELD',
        name: ' NOME ',
      })
      expect(tableImport.jobId).toBeNull()
    })

    it('ignores a repeated name on a column left out', () => {
      const result = session().plan(
        plan({ columns: [column(0, 'Nome'), column(1, 'nome', false)] }),
      )

      expect(result.isRight()).toBe(true)
    })
  })

  describe('outcomeOf', () => {
    it('is COMPLETED when no row failed', () => {
      expect(
        TableImport.outcomeOf({
          table: 'table-1',
          failures: [],
          total: 5,
          failed: 0,
          committedAt: COMMITTED,
        }),
      ).toEqual({
        status: TABLE_IMPORT_STATUS.COMPLETED,
        step: null,
        table: 'table-1',
        failures: [],
        counters: { processed: 5, total: 5, errors: 0 },
        committedAt: COMMITTED,
      })
    })

    it('is PARTIAL when any row failed', () => {
      const failure = { row: 2, column: 'Nome', value: '', reason: 'vazio' }

      expect(
        TableImport.outcomeOf({
          table: 'table-1',
          failures: [failure],
          total: 5,
          failed: 1,
          committedAt: COMMITTED,
        }),
      ).toMatchObject({
        status: TABLE_IMPORT_STATUS.PARTIAL,
        failures: [failure],
        counters: { processed: 5, total: 5, errors: 1 },
      })
    })
  })
})
