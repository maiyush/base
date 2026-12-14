import { ROLE, TABLE_PERMISSION, TABLE_PROFILE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { left } from '#core/either'
import { FieldFactory } from '#database/factories/field.factory'
import { UserFactory } from '#database/factories/user.factory'
import ImportRelationshipsService from '#extensions/core/tools/tables-import-export/import-relationships.service'
import { ImportTableSocketContract } from '#extensions/core/tools/tables-import-export/import-table-socket.contract'
import { ImportTableSocketFake } from '#extensions/core/tools/tables-import-export/import-table-socket.fake'
import { TableRepository } from '#repositories/table/table.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { seedTable } from '#tests/table-fixtures'
import {
  exportedField,
  packageHeader,
  packagedTable,
} from '#tests/table-package-fixtures'
import { seedUser } from '#tests/user-fixtures'
import { seedPermissions, seedSystemGroup } from '#tests/user-group-fixtures'

import TablesImportExportTableImportUseCase from './import.use-case'

const MASTER = '0000000000000000000000a1'
const REGISTERED = '0000000000000000000000a2'
const JOB = 'job-1'

type World = Readonly<{ w: MemoryWorld; socket: ImportTableSocketFake }>

/** A MASTER and a REGISTERED account; `pedidos` of the MASTER, with a title. */
async function world(): Promise<World> {
  const w = new MemoryWorld()
  const master = await seedSystemGroup(w.userGroups, ROLE.MASTER)
  await seedUser(w.users, { id: MASTER, group: master })
  // The collaborator profile crosses the global capability (decision #65): the
  // REGISTERED group is what lets this EDITOR create rows.
  const granted = await seedPermissions(w.permissions, [
    TABLE_PERMISSION.CREATE_ROW,
  ])
  const registered = await seedSystemGroup(w.userGroups, ROLE.REGISTERED, [
    ...granted.values(),
  ])
  await seedUser(w.users, { id: REGISTERED, group: registered })
  seedTable(w.tables, {
    name: 'Pedidos',
    slug: 'pedidos',
    owner: UserFactory.makeUser({ _id: MASTER }),
    members: [
      { user: MASTER, profile: TABLE_PROFILE.OWNER },
      { user: REGISTERED, profile: TABLE_PROFILE.EDITOR },
    ],
    fields: [
      FieldFactory.makeTextShortField({ _id: 'f-titulo', slug: 'titulo' }),
    ],
  })
  return { w, socket: new ImportTableSocketFake() }
}

function setup(
  { w, socket }: World,
  extra: Parameters<MemoryWorld['build']>[1] = [],
): TablesImportExportTableImportUseCase {
  return w.build(TablesImportExportTableImportUseCase, [
    provide(ImportTableSocketContract, socket),
    ...extra,
  ])
}

/** The packaged `slug` table (one title field) with two rows. */
function tarefas(slug = 'tarefas'): ReturnType<typeof packagedTable> {
  return packagedTable({
    slug,
    name: 'Tarefas',
    structure: { fields: [exportedField()] },
    extra: {
      data: {
        totalRows: 2,
        rows: [{ titulo: 'Lavar' }, { titulo: 'Passar' }],
      },
    },
  })
}

/** A structure package of the `slug` table of `tarefas`. */
function structurePackage(slug = 'tarefas'): Record<string, unknown> {
  return {
    header: packageHeader({ exportType: 'full' }),
    tables: [tarefas(slug)],
    menus: [],
  }
}

/** A data-only package with one row for `slug`. */
function dataPackage(slug = 'pedidos'): Record<string, unknown> {
  return {
    header: packageHeader({ exportType: 'data' }),
    tables: [
      {
        tableSlug: slug,
        tableName: 'Pedidos',
        data: { totalRows: 1, rows: [{ titulo: 'Novo pedido' }] },
      },
    ],
    menus: [],
  }
}

function payload(
  fileContent: Record<string, unknown>,
  actorId = MASTER,
): Parameters<TablesImportExportTableImportUseCase['execute']>[0] {
  return { fileContent, actor: actorOf(actorId), jobId: JOB }
}

function titles(w: MemoryWorld, slug: string): unknown[] {
  return w.rows.of(slug).map((row) => row.titulo)
}

describe('tables-import-export > tables > import', () => {
  it('creates the packaged table with its rows and closes the job feed', async () => {
    const world_ = await world()

    const result = await setup(world_).execute(payload(structurePackage()))

    expect(result.value).toMatchObject({
      slug: 'tarefas',
      importedFields: 1,
      importedRows: 2,
      importedMenus: 0,
    })
    expect(titles(world_.w, 'tarefas')).toEqual(['Lavar', 'Passar'])
    expect(world_.socket.events.at(-1)).toMatchObject({
      userId: MASTER,
      event: 'completed',
      payload: { job_id: JOB, importedRows: 2 },
    })
  })

  it('renames the table by the legacy `name`', async () => {
    const world_ = await world()

    const result = await setup(world_).execute({
      ...payload(structurePackage()),
      name: 'Afazeres',
    })

    expect(result.value).toMatchObject({ slug: 'afazeres' })
  })

  it('imports data only into an existing table the actor writes', async () => {
    const world_ = await world()

    const result = await setup(world_).execute(payload(dataPackage()))

    expect(result.value).toMatchObject({
      slug: 'pedidos',
      importedFields: 0,
      importedRows: 1,
    })
    expect(titles(world_.w, 'pedidos')).toEqual(['Novo pedido'])
  })

  it('counts a data row the row guard refuses as failed, and goes on', async () => {
    const world_ = await world()
    world_.w.restrictRows().createDenied = 'Fechado'

    const result = await setup(world_).execute(
      payload(dataPackage(), REGISTERED),
    )

    expect(result.value).toMatchObject({ importedRows: 0 })
    expect(titles(world_.w, 'pedidos')).toEqual([])
  })

  it('answers 400 without an actor id', async () => {
    const result = await setup(await world()).execute(
      payload(structurePackage(), ''),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'OWNER_ID_REQUIRED',
    })
  })

  it('answers 400 for a package of another platform', async () => {
    const result = await setup(await world()).execute(
      payload({ ...structurePackage(), header: { platform: 'outra' } }),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'INVALID_PLATFORM',
    })
  })

  it('answers 422 for a package out of the export shape', async () => {
    const result = await setup(await world()).execute(
      payload({ ...structurePackage(), tables: [{ structure: 'tabela' }] }),
    )

    expect(result.value).toMatchObject({
      status: 422,
      code: 'INVALID_IMPORT_STRUCTURE',
    })
  })

  it('answers 400 for a data-only package above the row ceiling', async () => {
    const rows = Array.from({ length: 100_001 }, () => ({ titulo: 'x' }))
    const result = await setup(await world()).execute(
      payload({
        ...dataPackage(),
        tables: [
          { tableSlug: 'pedidos', data: { totalRows: rows.length, rows } },
        ],
      }),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'PACKAGE_TOO_LARGE',
    })
  })

  it('answers 400 for a data-only package without table identity', async () => {
    const result = await setup(await world()).execute(
      payload({
        ...dataPackage(),
        tables: [{ tableSlug: '', data: { totalRows: 0, rows: [] } }],
      }),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'DATA_TABLE_IDENTITY_MISSING',
    })
  })

  it('answers 400 naming the data tables that do not exist', async () => {
    const result = await setup(await world()).execute(
      payload(dataPackage('sumida')),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'IMPORT_TABLES_NOT_FOUND',
      errors: { tables: 'sumida' },
    })
  })

  it('refuses data into a table the actor cannot add rows to', async () => {
    const world_ = await world()
    seedTable(world_.w.tables, { name: 'Alheia', slug: 'alheia' })

    const result = await setup(world_).execute(
      payload(dataPackage('alheia'), REGISTERED),
    )

    expect(result.value).toMatchObject({ status: 404 })
  })

  it('refuses the structure import without CREATE_TABLE', async () => {
    const world_ = await world()

    const result = await setup(world_).execute(
      payload(structurePackage(), REGISTERED),
    )

    expect(result.value).toMatchObject({ status: 403 })
    expect(await world_.w.tables.detailBySlug('tarefas')).toBeNull()
  })

  it('answers 400 when the first packaged table has no structure', async () => {
    const result = await setup(await world()).execute(
      payload({
        ...structurePackage(),
        tables: [
          { tableSlug: 'pedidos', data: { totalRows: 0, rows: [] } },
          tarefas(),
        ],
      }),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'STRUCTURE_REQUIRED',
    })
  })

  it('answers 400 for a reserved table slug', async () => {
    const result = await setup(await world()).execute(
      payload(structurePackage('paginated')),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'INVALID_TABLE_SLUG',
    })
  })

  it('answers 400 when the table slug already exists', async () => {
    const result = await setup(await world()).execute(
      payload(structurePackage('pedidos')),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'TABLE_SLUG_ALREADY_EXISTS',
    })
  })

  it('undoes the import when a packaged relationship is refused', async () => {
    const world_ = await world()
    const result = await setup(world_, [
      provide(ImportRelationshipsService, {
        resolvePackageRelationships: async (): Promise<void> => undefined,
        bindPackageRelationships: async () => left({ code: 'TABLE_NOT_FOUND' }),
      }),
    ]).execute(payload(structurePackage()))

    expect(result.value).toMatchObject({
      status: 500,
      code: 'IMPORT_TABLE_ERROR',
    })
    // Mongo runs without a transaction (DECISIONS #69): the table the import
    // created is purged by hand.
    expect(await world_.w.tables.slugsStartingWith('tarefas')).toEqual([])
  })

  it('answers its own 500 and fails the job feed on an unexpected failure', async () => {
    const world_ = await world()
    const result = await setup(world_, [
      provide(TableRepository, {
        detailBySlug: (): Promise<never> => Promise.reject(new Error('down')),
        activeDetailBySlug: (): Promise<never> =>
          Promise.reject(new Error('down')),
      }),
    ]).execute(payload(structurePackage()))

    expect(result.value).toMatchObject({
      status: 500,
      code: 'IMPORT_TABLE_ERROR',
    })
    expect(world_.socket.events.at(-1)).toMatchObject({ event: 'error' })
  })

  it('answers its own 500 when the data import fails halfway', async () => {
    const world_ = await world()
    const result = await setup(world_, [
      provide(ImportRelationshipsService, {
        stripRelationshipFields: (row: Record<string, unknown>) => row,
        backfillRelationships: (): Promise<never> =>
          Promise.reject(new Error('down')),
      }),
    ]).execute(payload(dataPackage()))

    expect(result.value).toMatchObject({
      status: 500,
      code: 'IMPORT_TABLE_ERROR',
    })
    expect(world_.socket.events.at(-1)).toMatchObject({ event: 'error' })
  })
})
