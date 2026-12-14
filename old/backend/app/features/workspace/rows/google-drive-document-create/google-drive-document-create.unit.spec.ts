import { FIELD_FORMAT, GOOGLE_DOCUMENT_KIND, right } from '@lowcodejs/shared'
import type { GoogleDriveFields, Row } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { GoogleDriveContract } from '#services/google-drive/google-drive.contract'
import { GoogleDriveFake } from '#services/google-drive/google-drive.fake'
import I18nService from '#services/i18n/i18n.service'
import RowEditService from '#services/row-edit/row-edit.service'
import type { RowCreateInput } from '#services/row-edit/row-edit.service'
import RowProjectionService from '#services/row-projection/row-projection.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { seedTable } from '#tests/table-fixtures'

import WorkspaceRowGoogleDriveDocumentCreateUseCase from './google-drive-document-create.use-case'

function build(options: {
  readonly access?: 'ok' | 'invalid'
  readonly failing?: boolean
  /** A table saved before the integration: its document has no `googleDriveFields` at all. */
  readonly legacy?: boolean
}): {
  readonly useCase: WorkspaceRowGoogleDriveDocumentCreateUseCase
  readonly drive: GoogleDriveFake
  readonly writes: RowCreateInput[]
} {
  let googleDriveFields: GoogleDriveFields | undefined = {
    name: 'f-titulo',
    mimeType: null,
    owner: null,
    modifiedTime: null,
    link: 'f-link',
    thumbnail: null,
  }
  if (options.legacy) googleDriveFields = undefined
  const tables = new TableMemoryRepository()
  const table = seedTable(tables, {
    slug: 'arquivos',
    fields: [
      FieldFactory.makeTextShortField({ _id: 'f-titulo', slug: 'titulo' }),
      FieldFactory.makeTextShortField({
        _id: 'f-link',
        slug: 'link',
        format: FIELD_FORMAT.URL,
      }),
    ],
    googleDriveFields,
  })
  const drive = new GoogleDriveFake({
    access: options.access,
    failing: options.failing,
  })
  const writes: RowCreateInput[] = []

  const useCase = configureServiceTest({
    service: WorkspaceRowGoogleDriveDocumentCreateUseCase,
    mocks: [
      provide(TableRepository, tables),
      provide(GoogleDriveContract, drive),
      provide(I18nService, {
        translator: (): ((key: string) => string) => (key: string) => key,
      }),
      provide(RowEditService, {
        create: async (
          input: RowCreateInput,
        ): Promise<ReturnType<typeof right>> => {
          writes.push(input)
          return right({ row: { _id: 'row-1', ...input.data }, table })
        },
      }),
      provide(RowProjectionService, { detail: async (row: Row) => row }),
    ],
  })

  return { useCase, drive, writes }
}

const PAYLOAD = {
  slug: 'arquivos',
  accessToken: 'ya29.token',
  title: 'Ata da reunião',
  kind: GOOGLE_DOCUMENT_KIND.DOCUMENT,
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

describe('WorkspaceRowGoogleDriveDocumentCreateUseCase', () => {
  it('creates the document in the Drive and a row that links it', async () => {
    const { useCase, drive, writes } = build({})

    const result = await useCase.execute(PAYLOAD)

    expect(result.isRight()).toBe(true)
    expect(drive.created).toEqual([
      { title: 'Ata da reunião', kind: GOOGLE_DOCUMENT_KIND.DOCUMENT },
    ])
    expect(writes[0]?.data.titulo).toBe('Ata da reunião')
    expect(writes[0]?.data.link).toContain(
      'https://docs.google.com/document/d/',
    )
    expect(JSON.stringify(writes)).not.toContain('ya29.token')
  })

  it('answers 422, never a crash, for a legacy table saved without any Drive mapping', async () => {
    const { useCase, drive, writes } = build({ legacy: true })

    const result = await useCase.execute(PAYLOAD)

    expect(result.isLeft() && result.value.code).toBe(
      'GOOGLE_DRIVE_MAPPING_REQUIRED',
    )
    expect(drive.created).toEqual([])
    expect(writes).toHaveLength(0)
  })

  it('creates no row when the token is refused or Google fails', async () => {
    const refused = build({ access: 'invalid' })
    const down = build({ failing: true })

    const refusedResult = await refused.useCase.execute(PAYLOAD)
    const downResult = await down.useCase.execute(PAYLOAD)

    expect(refusedResult.isLeft() && refusedResult.value.code).toBe(
      'GOOGLE_DRIVE_TOKEN_INVALID',
    )
    expect(refused.drive.created).toEqual([])
    expect(downResult.isLeft() && downResult.value.code).toBe(
      'GOOGLE_DRIVE_UNAVAILABLE',
    )
    expect(down.writes).toHaveLength(0)
  })
})
