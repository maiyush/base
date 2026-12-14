import {
  ROW_STATUS,
  STORAGE_LOCATION,
  STORAGE_MIGRATION_STATUS,
  STORAGE_OPTIMIZATION,
  STORAGE_STATUS,
} from '@lowcodejs/shared'
import type { Row, Setting, Storage } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import RowService from '#services/row/row.service'
import SettingService from '#services/setting/setting.service'
import { StorageContract } from '#services/storage/storage.contract'
import { StorageFake } from '#services/storage/storage.fake'
import TypeGuardService from '#services/type-guard/type-guard.service'
import { provide } from '#tests/di-fixtures'
import { seedTable } from '#tests/table-fixtures'
import { seedWorkspace } from '#tests/workspace-fixtures'

import RepositoryCatalogPublishUseCase from './publish.use-case'

const AT = new Date('2026-10-16T12:00:00Z')

type World = {
  readonly workspaces: WorkspaceMemoryRepository
  readonly tables: TableMemoryRepository
  readonly storage: StorageFake
  readonly rows: Row[]
  readonly useCase: RepositoryCatalogPublishUseCase
}

/**
 * Workspaces, tables and package bytes in memory; the rows of the catalog
 * table come from the row module, answered at its contract.
 */
function setup(published = true): World {
  const workspaces = new WorkspaceMemoryRepository()
  const tables = new TableMemoryRepository()
  const storage = new StorageFake()
  const rows: Row[] = []
  return {
    workspaces,
    tables,
    storage,
    rows,
    useCase: configureServiceTest({
      service: RepositoryCatalogPublishUseCase,
      mocks: [
        provide(WorkspaceRepository, workspaces),
        provide(TableRepository, tables),
        provide(StorageContract, storage),
        provide(TypeGuardService, new TypeGuardService()),
        provide(RowService, {
          findMany: async (): Promise<Row[]> => rows,
        }),
        // The Setting of the default workspace, the plane the use-case enters.
        provide(SettingService, {
          current: async (): Promise<Partial<Setting>> => ({
            REPOSITORY_CATALOG_PUBLISHED: published,
          }),
        }),
      ],
    }),
  }
}

/** The default workspace with the `apps` table, as a publishing hub has. */
async function seedHub(world: World): Promise<void> {
  const workspace = await seedWorkspace(world.workspaces, { isDefault: true })
  await TenantScope.runWithWorkspaceScope(workspace.plane(), () =>
    seedTable(world.tables, { slug: 'apps' }),
  )
}

function storageItem(id: string): Storage {
  return {
    _id: id,
    url: `https://hub.example.com/storage/${id}.json`,
    filename: `${id}.json`,
    mimetype: 'application/json',
    originalName: 'pacote.json',
    size: 10,
    location: STORAGE_LOCATION.LOCAL,
    migration_status: STORAGE_MIGRATION_STATUS.IDLE,
    status: STORAGE_STATUS.UPLOADED,
    uploadId: null,
    partSize: null,
    optimization: STORAGE_OPTIMIZATION.SKIPPED,
    owner: null,
    createdAt: AT,
    updatedAt: null,
    trashedAt: null,
    trashed: false,
  }
}

async function packageWith(storage: StorageFake, pkg: object): Promise<string> {
  return storage.saveBuffer({
    buffer: Buffer.from(JSON.stringify(pkg)),
    originalName: 'pacote.json',
    mimetype: 'application/json',
    ownerId: 'owner-1',
    optimization: STORAGE_OPTIMIZATION.SKIPPED,
  })
}

describe('repository > catalog > publish', () => {
  it('publishes only the published rows, with the author name and nothing else', async () => {
    const world = setup()
    await seedHub(world)
    const plain = await packageWith(world.storage, { tables: [] })
    world.rows.push(
      {
        _id: 'app-1',
        status: ROW_STATUS.PUBLISHED,
        nome: 'CRM',
        autor: { _id: 'u1', name: 'Ana', email: 'ana@example.com' },
        arquivo: [storageItem(plain)],
        interno: 'nao publica',
        createdAt: AT,
        updatedAt: null,
        trashedAt: null,
      },
      {
        _id: 'app-2',
        status: ROW_STATUS.DRAFT,
        nome: 'Rascunho',
        createdAt: AT,
        updatedAt: null,
        trashedAt: null,
      },
    )

    const result = await world.useCase.execute({ locale: 'pt-BR' })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data).toEqual([
      {
        _id: 'app-1',
        status: ROW_STATUS.PUBLISHED,
        nome: 'CRM',
        autor: [{ name: 'Ana' }],
        arquivo: [
          {
            url: `https://hub.example.com/storage/${plain}.json`,
            originalName: 'pacote.json',
            size: 10,
          },
        ],
      },
    ])
  })

  it('marks as not installable a package that carries method code', async () => {
    const world = setup()
    await seedHub(world)
    const withCode = await packageWith(world.storage, {
      tables: [{ structure: { methods: { beforeSave: { code: 'x()' } } } }],
    })
    world.rows.push({
      _id: 'app-1',
      status: ROW_STATUS.PUBLISHED,
      arquivo: [storageItem(withCode)],
      createdAt: AT,
      updatedAt: null,
      trashedAt: null,
    })

    const result = await world.useCase.execute({ locale: 'pt-BR' })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data[0]).toMatchObject({
      installable: false,
      notInstallableReason: 'REPOSITORY_PACKAGE_CARRIES_CODE',
    })
  })

  it('answers 404 REPOSITORY_CATALOG_NOT_PUBLISHED while the setting is off (F7-08)', async () => {
    const world = setup(false)
    await seedHub(world)
    world.rows.push({
      _id: 'app-1',
      status: ROW_STATUS.PUBLISHED,
      nome: 'CRM',
      createdAt: AT,
      updatedAt: null,
      trashedAt: null,
    })

    const result = await world.useCase.execute({ locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'REPOSITORY_CATALOG_NOT_PUBLISHED',
    })
  })

  it('answers 503 REPOSITORY_NO_DEFAULT_WORKSPACE without a default workspace', async () => {
    const world = setup()

    const result = await world.useCase.execute({ locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 503,
      code: 'REPOSITORY_NO_DEFAULT_WORKSPACE',
    })
  })

  it('answers 404 REPOSITORY_CATALOG_TABLE_NOT_FOUND without the apps table', async () => {
    const world = setup()
    await seedWorkspace(world.workspaces, { isDefault: true })

    const result = await world.useCase.execute({ locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'REPOSITORY_CATALOG_TABLE_NOT_FOUND',
    })
  })
})
