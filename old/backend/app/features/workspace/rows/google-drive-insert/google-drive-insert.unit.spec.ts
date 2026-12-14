import { FIELD_FORMAT, right } from '@lowcodejs/shared'
import type { Field, GoogleDriveFields, Row, Table } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { GoogleDriveContract } from '#services/google-drive/google-drive.contract'
import type { GoogleDriveFile } from '#services/google-drive/google-drive.contract'
import { GoogleDriveFake } from '#services/google-drive/google-drive.fake'
import I18nService from '#services/i18n/i18n.service'
import RowEditService from '#services/row-edit/row-edit.service'
import type { RowCreateInput } from '#services/row-edit/row-edit.service'
import RowProjectionService from '#services/row-projection/row-projection.service'
import { StorageContract } from '#services/storage/storage.contract'
import { StorageFake } from '#services/storage/storage.fake'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { seedTable } from '#tests/table-fixtures'

import WorkspaceRowGoogleDriveInsertUseCase from './google-drive-insert.use-case'

const FILE_A = '1AbCdEfGhIjKlMnOpQrStUv'
const FILE_B = '1ZzZzZzZzZzZzZzZzZzZzZz'
const MISSING = '1MmMmMmMmMmMmMmMmMmMmMm'

function driveFile(id: string, name: string): GoogleDriveFile {
  return {
    id,
    name,
    mimeType: 'application/pdf',
    ownerName: 'Jess Hemerly',
    modifiedTime: '2026-09-10T10:00:00.000Z',
    webViewLink: `https://drive.google.com/file/d/${id}/view`,
    thumbnailLink: `https://lh3.googleusercontent.com/${id}=s220`,
  }
}

/** A Storage that refuses every write, like a volume the API user cannot write to. */
class RefusingStorage extends StorageFake {
  override saveBuffer(): Promise<string> {
    return Promise.reject(
      new Error("EACCES: permission denied, open '/app/_storage/x.webp'"),
    )
  }
}

const FIELDS: Field[] = [
  FieldFactory.makeTextShortField({ _id: 'f-titulo', slug: 'titulo' }),
  FieldFactory.makeTextShortField({
    _id: 'f-link',
    slug: 'link',
    format: FIELD_FORMAT.URL,
  }),
  FieldFactory.makeFileField({ _id: 'f-capa', slug: 'capa' }),
]

type Built = {
  readonly useCase: WorkspaceRowGoogleDriveInsertUseCase
  readonly drive: GoogleDriveFake
  readonly storage: StorageFake
  readonly writes: RowCreateInput[]
  readonly table: Table
}

function build(options: {
  readonly mapped?: boolean
  /** A table saved before the integration: its document has no `googleDriveFields` at all. */
  readonly legacy?: boolean
  readonly access?: 'ok' | 'invalid' | 'not-configured'
  readonly failing?: boolean
  readonly thumbnail?: Buffer
  /** The Storage refuses to save the cover. */
  readonly storageRefuses?: boolean
  /** A write the table refuses: the row whose title equals this. */
  readonly refuse?: string
}): Built {
  let name: string | null = 'f-titulo'
  if (options.mapped === false) name = null
  let googleDriveFields: GoogleDriveFields | undefined = {
    name,
    mimeType: null,
    owner: null,
    modifiedTime: null,
    link: 'f-link',
    thumbnail: 'f-capa',
  }
  if (options.legacy) googleDriveFields = undefined
  const tables = new TableMemoryRepository()
  const table = seedTable(tables, {
    slug: 'arquivos',
    fields: FIELDS,
    googleDriveFields,
  })
  const drive = new GoogleDriveFake({
    access: options.access,
    failing: options.failing,
    thumbnail: options.thumbnail,
    files: [driveFile(FILE_A, 'Alfa.pdf'), driveFile(FILE_B, 'Beta.pdf')],
  })
  let storage = new StorageFake()
  if (options.storageRefuses) storage = new RefusingStorage()
  const writes: RowCreateInput[] = []

  const useCase = configureServiceTest({
    service: WorkspaceRowGoogleDriveInsertUseCase,
    mocks: [
      provide(TableRepository, tables),
      provide(GoogleDriveContract, drive),
      provide(StorageContract, storage),
      provide(I18nService, {
        translator: (): ((key: string) => string) => (key: string) => key,
      }),
      provide(RowEditService, {
        // The return type is explicit: inferred, the `isLeft` of the refusal and the `right(...)`
        // refer to each other and `tsc` answers TS7023.
        create: async (input: RowCreateInput): Promise<unknown> => {
          writes.push(input)
          if (input.data.titulo === options.refuse) {
            return {
              isLeft: () => true,
              value: { code: 'INVALID', errors: { titulo: 'x' } },
            }
          }
          return right({
            row: { _id: `row-${writes.length}`, ...input.data },
            table,
          })
        },
      }),
      provide(RowProjectionService, {
        detail: async (row: Row) => row,
      }),
    ],
  })

  return { useCase, drive, storage, writes, table }
}

const PAYLOAD = {
  slug: 'arquivos',
  accessToken: 'ya29.token',
  fileIds: [FILE_A, FILE_B],
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

describe('WorkspaceRowGoogleDriveInsertUseCase', () => {
  it('creates one row per file, filled by the table mapping', async () => {
    const { useCase, writes } = build({})

    const result = await useCase.execute(PAYLOAD)

    expect(result.isRight()).toBe(true)
    expect(writes.map((write) => write.data)).toEqual([
      {
        titulo: 'Alfa.pdf',
        link: `https://drive.google.com/file/d/${FILE_A}/view`,
      },
      {
        titulo: 'Beta.pdf',
        link: `https://drive.google.com/file/d/${FILE_B}/view`,
      },
    ])
    expect(result.isRight() && result.value.failed).toEqual([])
  })

  it('never lets the Google token travel to the row services', async () => {
    const { useCase, writes } = build({})

    await useCase.execute(PAYLOAD)

    expect(JSON.stringify(writes)).not.toContain('ya29.token')
  })

  it('copies the thumbnail into the Storage and links it in the cover field', async () => {
    const { useCase, writes, storage } = build({
      thumbnail: Buffer.from([1, 2]),
    })

    await useCase.execute({ ...PAYLOAD, fileIds: [FILE_A] })

    expect(writes[0]?.data.capa).toEqual(['storage-1'])
    expect(await storage.readBuffer('storage-1')).toEqual(Buffer.from([1, 2]))
  })

  it('creates the row without the cover when the thumbnail is unavailable', async () => {
    const { useCase, writes } = build({})

    await useCase.execute({ ...PAYLOAD, fileIds: [FILE_A] })

    expect(writes[0]?.data).not.toHaveProperty('capa')
  })

  it('creates the row without the cover when the Storage refuses to save it', async () => {
    const { useCase, writes } = build({
      thumbnail: Buffer.from([1, 2]),
      storageRefuses: true,
    })

    const result = await useCase.execute(PAYLOAD)

    expect(result.isRight() && result.value.created).toHaveLength(2)
    expect(writes.map((write) => write.data)).toEqual([
      {
        titulo: 'Alfa.pdf',
        link: `https://drive.google.com/file/d/${FILE_A}/view`,
      },
      {
        titulo: 'Beta.pdf',
        link: `https://drive.google.com/file/d/${FILE_B}/view`,
      },
    ])
  })

  it('lists the files Google did not give and the ones the table refused, and keeps going', async () => {
    const { useCase, writes } = build({ refuse: 'Alfa.pdf' })

    const result = await useCase.execute({
      ...PAYLOAD,
      fileIds: [FILE_A, MISSING, FILE_B],
    })

    expect(writes).toHaveLength(2)
    expect(result.isRight() && result.value.created).toHaveLength(1)
    expect(result.isRight() && result.value.failed).toEqual([
      { fileId: MISSING, name: null },
      { fileId: FILE_A, name: 'Alfa.pdf' },
    ])
  })

  it('refuses a table whose title is not mapped, before touching Google', async () => {
    const { useCase, drive } = build({ mapped: false })

    const result = await useCase.execute(PAYLOAD)

    expect(result.isLeft() && result.value.code).toBe(
      'GOOGLE_DRIVE_MAPPING_REQUIRED',
    )
    expect(drive.tokens).toEqual([])
  })

  it('answers 422, never a crash, for a legacy table saved without any Drive mapping', async () => {
    const { useCase, drive } = build({ legacy: true })

    const result = await useCase.execute(PAYLOAD)

    expect(result.isLeft() && result.value.code).toBe(
      'GOOGLE_DRIVE_MAPPING_REQUIRED',
    )
    expect(result.isLeft() && result.value.status).toBe(422)
    expect(drive.tokens).toEqual([])
  })

  it('refuses a token that is not this instance, and an integration that is off', async () => {
    const invalid = build({ access: 'invalid' })
    const off = build({ access: 'not-configured' })

    const invalidResult = await invalid.useCase.execute(PAYLOAD)
    const offResult = await off.useCase.execute(PAYLOAD)

    expect(invalidResult.isLeft() && invalidResult.value.code).toBe(
      'GOOGLE_DRIVE_TOKEN_INVALID',
    )
    expect(invalidResult.isLeft() && invalidResult.value.status).toBe(403)
    expect(offResult.isLeft() && offResult.value.code).toBe(
      'GOOGLE_DRIVE_NOT_CONFIGURED',
    )
    expect(invalid.writes).toHaveLength(0)
  })

  it('answers 502 when Google is down', async () => {
    const { useCase, writes } = build({ failing: true })

    const result = await useCase.execute(PAYLOAD)

    expect(result.isLeft() && result.value.code).toBe(
      'GOOGLE_DRIVE_UNAVAILABLE',
    )
    expect(writes).toHaveLength(0)
  })

  it('answers 404 for a table that does not exist', async () => {
    const { useCase } = build({})

    const result = await useCase.execute({ ...PAYLOAD, slug: 'nao-existe' })

    expect(result.isLeft() && result.value.code).toBe('TABLE_NOT_FOUND')
  })
})
