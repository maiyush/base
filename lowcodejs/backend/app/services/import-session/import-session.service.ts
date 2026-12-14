import type { TableImport } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import SpreadsheetReaderService from '#services/spreadsheet-reader/spreadsheet-reader.service'
import type { SpreadsheetReadResult } from '#services/spreadsheet-reader/spreadsheet-reader.service'
import { StorageContract } from '#services/storage/storage.contract'

export type ImportSessionReadInput = {
  readonly sheetId: string | null
  readonly delimiter: string | null
  readonly headerRowIndex: number
}

export type ImportSessionRead = {
  kind: 'read'
  read: SpreadsheetReadResult
  /** The chosen header row. */
  header: string[]
  /** The rows below the header. */
  data: string[][]
}

/** What the read needs from the session: the stored file and its extension. */
export type ImportSessionSource = Pick<TableImport, 'storage' | 'file'>

/**
 * Why the read did not happen: the file was already discarded (no storage or no
 * binary) or the header row does not exist in it.
 */
export type ImportSessionReadFailure =
  { kind: 'expired' } | { kind: 'header-out-of-range' }

/**
 * The spreadsheet import session file reread, on the routes side:
 * `analyze` and `preview-column` repeated the same read. The session itself comes from
 * `TableImportRepository`.
 *
 * **It does not build HTTPException**: the OpenAPI generator attributes every error of the
 * file of an injected service to every route that injects it, and the 410/400 of
 * `analyze` would appear in `status`. The session returns the outcome and each route
 * builds its own error (the `analyze` 400 points to the field; the `preview-column` one
 * does not).
 */
@Service()
export default class ImportSessionService {
  constructor(
    private readonly reader: SpreadsheetReaderService,
    private readonly storage: StorageContract,
  ) {}

  /** Reads the session file and splits header and data. */
  async readSession(
    document: ImportSessionSource,
    input: ImportSessionReadInput,
  ): Promise<ImportSessionRead | ImportSessionReadFailure> {
    let buffer: Buffer | null = null
    if (document.storage) {
      buffer = await this.storage.readBuffer(document.storage)
    }
    if (!buffer) return { kind: 'expired' }

    const read = await this.reader.read({
      buffer,
      extension: document.file.extension,
      sheetId: input.sheetId,
      delimiter: input.delimiter,
    })

    const header = read.rows[input.headerRowIndex]
    if (!header) return { kind: 'header-out-of-range' }

    return {
      kind: 'read',
      read,
      header,
      // Everything above the header is discarded: it is what the step 2 selector
      // promises when the file has a title or blank rows at the top.
      data: read.rows.slice(input.headerRowIndex + 1),
    }
  }
}
