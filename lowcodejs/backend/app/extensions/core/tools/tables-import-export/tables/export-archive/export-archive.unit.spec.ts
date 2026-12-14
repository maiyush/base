import { buffer } from 'node:stream/consumers'

import { configureServiceTest } from 'fastify-decorators/testing'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'

import {
  EXPORT_FILES_MAX_COUNT,
  EXPORT_PACKAGE_ENTRY,
} from '#extensions/core/tools/tables-import-export/export-files.service'
import ExportFilesService from '#extensions/core/tools/tables-import-export/export-files.service'
import TablesImportExportTableExportUseCase from '#extensions/core/tools/tables-import-export/tables/export/export.use-case'
import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { StorageContract } from '#services/storage/storage.contract'
import { StorageFake } from '#services/storage/storage.fake'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { seedUploaded } from '#tests/storage-fixtures'
import type { ExportWorld } from '#tests/table-export-fixtures'
import {
  EXPORT_ACTOR,
  exportUseCaseFor,
  seedExportWorld,
} from '#tests/table-export-fixtures'

import TablesImportExportTableExportArchiveUseCase from './export-archive.use-case'

/** A storage id nobody uploaded. */
const MISSING = 'ffffffffffffffffffffffff'

type World = ExportWorld & {
  readonly storages: StorageRepository
  readonly bytes: StorageFake
}

async function world(
  storages: StorageRepository = new StorageMemoryRepository(),
): Promise<World> {
  const exported = await seedExportWorld({
    tables: new TableMemoryRepository(),
    rows: new RowMemoryRepository(),
    menus: new MenuMemoryRepository(),
    users: new UserMemoryRepository(),
  })
  return { ...exported, storages, bytes: new StorageFake() }
}

/** The real export and the real file plan over the memory storage. */
function setup(w: World): TablesImportExportTableExportArchiveUseCase {
  return configureServiceTest({
    service: TablesImportExportTableExportArchiveUseCase,
    mocks: [
      provide(TablesImportExportTableExportUseCase, exportUseCaseFor(w)),
      provide(
        ExportFilesService,
        configureServiceTest({
          service: ExportFilesService,
          mocks: [
            provide(StorageRepository, w.storages),
            provide(StorageContract, w.bytes),
          ],
        }),
      ),
    ],
  })
}

const PAYLOAD = {
  exportType: 'full',
  acknowledgeMissingRelationships: false,
  actor: actorOf(EXPORT_ACTOR),
  slug: 'clientes',
} as const

describe('tables-import-export > tables > export-archive', () => {
  it('zips the package with the files the rows cite, skipping the missing', async () => {
    const storages = new StorageMemoryRepository()
    const w = await world(storages)
    const id = await seedUploaded(storages)
    w.bytes.objects.set(`acme/${id}.pdf`, {
      body: Buffer.from('%PDF'),
      mimetype: 'application/pdf',
    })
    w.rows.seed('clientes', { _id: 'r-1', nome: 'Ana', anexo: [id, MISSING] })

    const result = await setup(w).execute(PAYLOAD)

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value).toMatchObject({ filesIncluded: 1, filesSkipped: 1 })
    expect(result.value.filename).toMatch(
      /^clientes-full-\d{4}-\d{2}-\d{2}\.zip$/,
    )
    const zip = await JSZip.loadAsync(await buffer(result.value.stream))
    expect(zip.file(EXPORT_PACKAGE_ENTRY)).not.toBeNull()
  })

  it('answers the refusal of the export itself', async () => {
    const result = await setup(await world()).execute({
      ...PAYLOAD,
      slug: 'sumida',
    })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('refuses more files than the archive carries', async () => {
    const w = await world()
    w.rows.seed('clientes', {
      _id: 'r-1',
      anexo: Array.from({ length: EXPORT_FILES_MAX_COUNT + 1 }, () => MISSING),
    })

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 422,
      code: 'EXPORT_FILES_LIMIT_EXCEEDED',
    })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends StorageMemoryRepository {
      override findUploaded(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()
    const w = await world(failing)
    w.rows.seed('clientes', { _id: 'r-1', anexo: [MISSING] })

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'EXPORT_TABLE_ARCHIVE_ERROR',
    })
  })
})
