import type { TableImportCommitBody } from '@lowcodejs/shared'
import { FIELD_TYPE, TABLE_IMPORT_EXTENSION } from '@lowcodejs/shared'

import type { TableImportCreateInput } from '#domain/table-import/table-import.entity'
import { TableImport } from '#domain/table-import/table-import.entity'
import type { TableImportRepository } from '#repositories/table-import/table-import.repository'

/** Ids as the validator lets them through (ObjectId hex). */
export const OWNER = '00000000000000000000aa01'
export const STRANGER = '00000000000000000000aa02'
export const STORAGE = '00000000000000000000dd01'

/** The rows of `criaturas.csv`: a header and two data rows. */
export const CSV_ROWS: string[][] = [
  ['Nome', 'Tipo'],
  ['Grifo', 'Ave'],
  ['Hidra', 'Serpente'],
]

/** `criaturas.csv` as it is uploaded. */
export const CSV_BUFFER = Buffer.from(
  CSV_ROWS.map((row) => row.join(',')).join('\n'),
)

/**
 * The storage as the import sees it: the raw file it saved, and nothing else.
 * `saveBuffer` always answers `STORAGE`.
 */
export class StorageDouble {
  readonly files = new Map<string, Buffer>()

  constructor(held: Buffer | null = CSV_BUFFER) {
    if (held) this.files.set(STORAGE, held)
  }

  async saveBuffer(input: { buffer: Buffer }): Promise<string> {
    this.files.set(STORAGE, input.buffer)
    return STORAGE
  }

  async readBuffer(storageId: string): Promise<Buffer | null> {
    return this.files.get(storageId) ?? null
  }
}

/** A column as the commit body describes it (delimiter as the token). */
export type CommitColumn = TableImportCommitBody['columns'][number]

/** A text column of the commit body. */
export function textColumn(
  index: number,
  name: string,
  overrides: Partial<CommitColumn> = {},
): CommitColumn {
  return {
    index,
    name,
    type: FIELD_TYPE.TEXT_SHORT,
    format: null,
    included: true,
    multiple: false,
    normalizeCase: true,
    delimiter: null,
    options: [],
    relation: null,
    ...overrides,
  }
}

/** A live session of `OWNER`, opened by the upload of `criaturas.csv`. */
export async function seedImport(
  tableImports: TableImportRepository,
  overrides: Partial<TableImportCreateInput> = {},
): Promise<TableImport> {
  const tableImport = TableImport.create({
    id: tableImports.nextId(),
    owner: OWNER,
    file: {
      name: 'criaturas.csv',
      size: 42,
      extension: TABLE_IMPORT_EXTENSION.CSV,
    },
    storage: STORAGE,
    sheets: [],
    delimiter: ',',
    encoding: 'utf-8',
    totalRows: CSV_ROWS.length,
    ...overrides,
  })
  await tableImports.create(tableImport)
  return tableImport
}
