import { ACCESS_DENIAL, TABLE_ID_DENIAL } from '@lowcodejs/shared'
import type { Table } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { left, right } from '#core/either'
import { FieldFactory } from '#database/factories/field.factory'
import { UserFactory } from '#database/factories/user.factory'
import CloneRelationshipRemapperService from '#extensions/core/tools/clone-table/clone-relationship-remapper.service'
import { CARDS_TEMPLATE_ID } from '#extensions/core/tools/clone-table/clone-table.constants'
import TableTemplateService from '#extensions/core/tools/clone-table/templates/table-template.service'
import TemplateFieldService from '#extensions/core/tools/clone-table/templates/template-field.service'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import PermissionService from '#services/permission/permission.service'
import RelationshipRemapService from '#services/relationship-remap/relationship-remap.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import SlugService from '#services/slug/slug.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { seedTable, tableMocks } from '#tests/table-fixtures'
import { stubFieldVisibility } from '#tests/unit-fixtures'
import { seedUser } from '#tests/user-fixtures'

import CloneTableTableCloneUseCase from './clone.use-case'

const ACTOR = 'u-1'
const NOW = new Date('2026-10-16T12:00:00Z')

type World = {
  readonly tables: TableMemoryRepository
  readonly fields: FieldMemoryRepository
  readonly users: UserMemoryRepository
  readonly rows: RowMemoryRepository
  /** Tables the actor reads; `rowsReadable` also lets it read the rows. */
  readonly readable: Set<string>
  readonly rowsReadable: Set<string>
  clientes: Table
  pedidos: Table
}

/**
 * `clientes` (of someone else, with a password) and `pedidos`, whose
 * relationship points to `clientes`; two rows in `clientes`.
 */
async function world(
  tables: TableMemoryRepository = new TableMemoryRepository(),
): Promise<World> {
  const customers = seedTable(tables, {
    name: 'Clientes',
    slug: 'clientes',
    owner: UserFactory.makeUser({ _id: 'outro' }),
    fields: [
      FieldFactory.makeTextShortField({ _id: 'f-nome', slug: 'nome' }),
      FieldFactory.makePasswordField({ _id: 'f-senha', slug: 'senha' }),
    ],
  })
  const orders = seedTable(tables, {
    name: 'Pedidos',
    slug: 'pedidos',
    fields: [
      FieldFactory.makeRelationshipField(
        {
          table: { _id: customers._id, slug: 'clientes' },
          field: { _id: 'f-nome', slug: 'nome' },
          order: 'asc',
        },
        { _id: 'f-cliente', slug: 'cliente' },
      ),
    ],
  })
  const rows = new RowMemoryRepository()
  rows.seed(
    'clientes',
    { _id: 'r-1', nome: 'Ana', senha: 'hash:x' },
    { _id: 'r-2', nome: 'Bia' },
  )
  const users = new UserMemoryRepository()
  await seedUser(users, { id: ACTOR })
  return {
    tables,
    fields: new FieldMemoryRepository(),
    users,
    rows,
    readable: new Set([customers._id, orders._id]),
    rowsReadable: new Set([customers._id]),
    clientes: customers,
    pedidos: orders,
  }
}

function setup(
  w: World,
  remapper?: Pick<CloneRelationshipRemapperService, 'remap'>,
): CloneTableTableCloneUseCase {
  const date = new DateFake(NOW)
  const slug = configureServiceTest({
    service: SlugService,
    mocks: [provide(DateContract, date)],
  })
  // The world binds the rest of the graph; the spec's own repositories win.
  return new MemoryWorld({ now: NOW }).build(CloneTableTableCloneUseCase, [
    provide(RowRepository, w.rows),
    provide(SlugService, slug),
    provide(
      TableTemplateService,
      configureServiceTest({
        service: TableTemplateService,
        mocks: [
          provide(TableRepository, w.tables),
          provide(FieldRepository, w.fields),
        ],
      }),
    ),
    provide(PermissionService, {
      accessToTableId: async (input: {
        readonly tableId: string
        readonly requiredPermission: string
      }) => {
        const table = await w.tables.activeDetail(input.tableId)
        if (!table || !w.readable.has(input.tableId))
          return left(TABLE_ID_DENIAL.TABLE_NOT_FOUND)
        if (
          input.requiredPermission === 'VIEW_ROW' &&
          !w.rowsReadable.has(input.tableId)
        )
          return left(ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS)
        if (input.requiredPermission === 'UPDATE_TABLE')
          return left(ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS)
        return right(table)
      },
    }),
    provide(
      CloneRelationshipRemapperService,
      remapper ??
        configureServiceTest({
          service: CloneRelationshipRemapperService,
          mocks: [
            provide(
              RelationshipRemapService,
              configureServiceTest({
                service: RelationshipRemapService,
                mocks: [
                  ...tableMocks(w.tables, w.fields),
                  provide(TableRepository, w.tables),
                  provide(FieldRepository, w.fields),
                ],
              }),
            ),
          ],
        }),
    ),
    provide(TableRepository, w.tables),
    provide(FieldRepository, w.fields),
    provide(UserRepository, w.users),
    provide(
      TemplateFieldService,
      configureServiceTest({
        service: TemplateFieldService,
        mocks: [provide(FieldRepository, w.fields)],
      }),
    ),
    // The real guard over an empty world: no plugin bound, every row allowed.
    provide(RowAccessGuardService, new MemoryWorld().rowAccessGuard()),
    provide(FieldVisibilityService, stubFieldVisibility([])),
    provide(UserGroupAuthorityService, {
      isPrivileged: async (): Promise<boolean> => false,
    }),
    provide(UnitOfWork, new MemoryUnitOfWork()),
  ])
}

const PAYLOAD = { name: 'Copia', actor: actorOf(ACTOR) }

describe('clone-table > tables > clone', () => {
  it('clones the table with its fields, owned by the actor', async () => {
    const w = await world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      baseTableId: w.clientes._id,
    })

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    const clone = await w.tables.activeDetailBySlug('copia')
    expect(clone?.name).toBe('Copia')
    expect(clone?.owner?._id).toBe(ACTOR)
    expect(Object.keys(result.value.fieldIdMap)).toEqual(
      expect.arrayContaining(['f-nome', 'f-senha']),
    )
  })

  it('copies the rows, without the passwords of a table of someone else', async () => {
    const w = await world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      baseTableId: w.clientes._id,
      copyDataTableIds: [w.clientes._id],
    })

    expect(result.isRight()).toBe(true)
    expect(w.rows.of('copia')).toEqual([
      expect.objectContaining({ nome: 'Ana', senha: null }),
      expect.objectContaining({ nome: 'Bia' }),
    ])
  })

  it('clones the related table too, each with the prefix', async () => {
    const w = await world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      baseTableId: w.pedidos._id,
    })

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.tables?.map((table) => table.slug)).toEqual([
      'copia-pedidos',
      'copia-clientes',
    ])
  })

  it('clones a built-in template', async () => {
    const w = await world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      baseTableId: CARDS_TEMPLATE_ID,
    })

    expect(result.isRight()).toBe(true)
    expect(await w.tables.activeDetailBySlug('copia')).not.toBeNull()
  })

  it('answers 409 when the name is taken, and creates nothing', async () => {
    const w = await world()
    seedTable(w.tables, { name: 'Copia', slug: 'copia' })

    const result = await setup(w).execute({
      ...PAYLOAD,
      baseTableId: w.clientes._id,
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'TABLE_ALREADY_EXISTS',
    })
  })

  it('answers 404 for a base table the actor does not reach', async () => {
    const w = await world()
    w.readable.delete(w.clientes._id)

    const result = await setup(w).execute({
      ...PAYLOAD,
      baseTableId: w.clientes._id,
    })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
    expect(await w.tables.activeDetailBySlug('copia')).toBeNull()
  })

  it('answers 403 when the actor asks the data of a table whose rows it does not read', async () => {
    const w = await world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      baseTableId: w.pedidos._id,
      copyDataTableIds: [w.pedidos._id],
    })

    expect(result.value).toMatchObject({ status: 403 })
  })

  it('answers 422 for a source row with a key the driver cannot hold', async () => {
    const w = await world()
    w.rows.seed('clientes', { _id: 'r-3', 'a.b': 'x' })

    const result = await setup(w).execute({
      ...PAYLOAD,
      baseTableId: w.clientes._id,
      copyDataTableIds: [w.clientes._id],
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'INVALID_RAW_DOCUMENT_KEY',
    })
  })

  it('answers 400 without the actor id', async () => {
    const w = await world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      baseTableId: w.clientes._id,
      actor: actorOf(''),
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'OWNER_ID_REQUIRED',
    })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends TableMemoryRepository {
      override activeDetail(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()
    const w = await world(failing)

    const result = await setup(w).execute({
      ...PAYLOAD,
      baseTableId: w.clientes._id,
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'CLONE_TABLE_ERROR',
    })
  })

  it('purges the tables and fields it created when a later step throws', async () => {
    const w = await world()
    const tablesBefore = (await w.tables.listActive()).length

    const result = await setup(w, {
      remap: (): Promise<never> => Promise.reject(new Error('remap failed')),
    }).execute({ ...PAYLOAD, baseTableId: w.pedidos._id })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'CLONE_TABLE_ERROR',
    })
    expect(await w.tables.listActive()).toHaveLength(tablesBefore)
    expect(w.fields.all()).toEqual([])
  })
})
